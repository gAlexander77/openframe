//! Per-frame scene scores of a video file: the numbers
//! `src/lib/analysis/scenes.ts` finds cuts in, from frames FFmpeg decodes and
//! shrinks (ADR-160). The webview reads every 4K frame back from the GPU,
//! slower than the file plays. Only the scores cross IPC; scenes.ts still
//! decides where the cuts are.
//!
//! The score is PySceneDetect's ContentDetector (BSD 3-Clause, Copyright (C)
//! 2014, Brandon Castellano; the full notice is in docs/AI tools.md).

use crate::{
    ffmpeg,
    shotlog::{read_block, Running, Shotlog},
};
use serde::Serialize;
use std::{
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::ChildStderr,
    sync::{
        mpsc::{channel, Sender},
        Arc,
    },
    time::{Duration, Instant},
};
use tauri::ipc::Channel;

#[derive(Serialize, Debug)]
pub struct Scores {
    /// Seconds in the file's own clock, one per decoded frame.
    times: Vec<f64>,
    /// Content score against the frame before; the first is 0.
    scores: Vec<f32>,
}

/// What to score: container seconds [from, to), each frame shrunk to
/// `width` x `height` as displayed.
#[derive(Clone, Copy)]
struct Window {
    from: f64,
    to: f64,
    width: u32,
    height: u32,
}

impl Window {
    fn check(&self) -> Result<(), String> {
        if !(self.from.is_finite()
            && self.to.is_finite()
            && 0.0 <= self.from
            && self.from < self.to)
        {
            return Err("Scene scores need a start and a later end, in seconds".into());
        }
        if ![self.width, self.height]
            .iter()
            .all(|n| (1..=1024).contains(n))
        {
            return Err("Scene scores need a picture 1 to 1024 pixels a side".into());
        }
        Ok(())
    }
}

/// Ways to decode, fastest first: input options, and the filter that samples
/// a frame down to the grid where it was decoded. One a machine or a codec
/// lacks fails within half a second and the next is tried; the last reads
/// anything (ADR-160 has their times).
const DECODERS: [(&[&str], &str); 4] = [
    (
        &["-hwaccel", "cuda", "-hwaccel_output_format", "cuda"],
        "scale_cuda=W:H:interp_algo=nearest:format=yuv420p,hwdownload",
    ),
    (
        &["-hwaccel", "qsv", "-hwaccel_output_format", "qsv"],
        "vpp_qsv=w=W:h=H:format=nv12,hwdownload,format=nv12",
    ),
    (&["-hwaccel", "auto"], "scale=W:H:flags=neighbor"),
    (&[], "scale=W:H:flags=neighbor"),
];

/// 8-bit HSV as OpenCV has it (H 0..179, S and V 0..255): scenes.ts rgbaToHsv.
fn rgb_to_hsv(rgb: &[u8], hsv: &mut [u8]) {
    let pixels = rgb.as_chunks::<3>().0.iter();
    for (p, out) in pixels.zip(hsv.as_chunks_mut::<3>().0) {
        let (r, g, b) = (p[0] as f64, p[1] as f64, p[2] as f64);
        let v = p[0].max(p[1]).max(p[2]);
        let d = (v - p[0].min(p[1]).min(p[2])) as f64;
        let mut h = 0.0;
        if d > 0.0 {
            h = if v == p[0] {
                (60.0 * (g - b)) / d
            } else if v == p[1] {
                120.0 + (60.0 * (b - r)) / d
            } else {
                240.0 + (60.0 * (r - g)) / d
            };
            if h < 0.0 {
                h += 360.0;
            }
        }
        let half = (h / 2.0 + 0.5) as u8;
        out[0] = if half >= 180 { 0 } else { half };
        out[1] = if v == 0 {
            0
        } else {
            ((255.0 * d) / v as f64 + 0.5) as u8
        };
        out[2] = v;
    }
}

/// The mean over H, S and V of the mean absolute difference: scenes.ts
/// contentScore with its default weights.
fn content_score(previous: &[u8], current: &[u8]) -> f32 {
    let sum: u64 = previous
        .iter()
        .zip(current)
        .map(|(a, b)| a.abs_diff(*b) as u64)
        .sum();
    (sum as f64 / (current.len() / 3) as f64 / 3.0) as f32
}

/// Read ffmpeg's log to its end: the time of every frame showinfo names goes
/// to `times`, and the last errors are the answer.
fn read_times(stderr: ChildStderr, times: Sender<f64>) -> String {
    let mut base = 0.0;
    let mut errors: Vec<String> = Vec::new();
    for line in BufReader::new(stderr).split(b'\n').map_while(Result::ok) {
        let line = String::from_utf8_lossy(&line);
        if line.starts_with("[Parsed_showinfo") {
            let after = |key| Some(line.split_once(key)?.1.trim_start());
            if let Some(b) = after("config in time_base:") {
                base = b
                    .split(',')
                    .next()
                    .and_then(ffmpeg::rate)
                    .unwrap_or_default();
            } else if let Some(pts) = after(" pts:")
                .and_then(|p| p.split(' ').next())
                .and_then(|p| p.parse::<i64>().ok())
            {
                let _ = times.send(pts as f64 * base);
            }
        } else if line.contains("[error]") || line.contains("[fatal]") {
            errors.push(line.trim_end().to_string());
        }
    }
    errors[errors.len().saturating_sub(6)..].join("\n")
}

/// Decode and score the window with one of DECODERS.
fn decode(
    (state, running): (&Shotlog, &Running),
    ffmpeg: &Path,
    path: &Path,
    w: Window,
    (hardware, sample): (&[&str], &str),
    progress: &dyn Fn(usize),
) -> Result<Scores, String> {
    let (from, to) = (w.from.to_string(), w.to.to_string());
    // The file's own timestamps, and its pixels unturned (scores do not
    // depend on where a pixel is, and ffmpeg cannot turn a frame on the GPU).
    let mut input = vec!["-hide_banner", "-nostdin", "-nostats"];
    input.extend(["-v", "level+info", "-copyts", "-noautorotate"]);
    if w.from > 0.0 {
        // From the keyframe before; what precedes the window is dropped below.
        input.extend(["-seek_timestamp", "1", "-noaccurate_seek", "-ss", &from]);
    }
    input.extend(hardware);
    input.push("-i");
    // One sample a pixel. A mean of several calms the grain that scenes.ts'
    // lowest score for a cut was set with, and a cut between two dark shots
    // fell below it (ADR-160).
    let sample = sample
        .replace('W', &w.width.to_string())
        .replace('H', &w.height.to_string());
    let filter = format!(
        "trim=end={to},{sample},format=yuv420p,scale={}:{}:flags=neighbor:in_color_matrix=bt709,format=rgb24,showinfo",
        w.width, w.height
    );
    let output = [
        "-map",
        "0:V:0",
        "-vf",
        &filter,
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "-",
    ];
    let (send, times) = channel();
    let mut process = state.spawn_draining(ffmpeg, &input, path, &output, running, |stderr| {
        read_times(stderr, send)
    })?;

    let mut rgb = vec![0; (w.width * w.height * 3) as usize];
    let (mut previous, mut current) = (rgb.clone(), rgb.clone());
    let mut scores: Vec<f32> = Vec::new();
    let mut shown = Instant::now();
    loop {
        running.check()?;
        let n = read_block(&mut process.stdout, &mut rgb)?;
        if n == 0 {
            break;
        }
        if n != rgb.len() {
            return Err("Truncated video frame".into());
        }
        rgb_to_hsv(&rgb, &mut current);
        scores.push(if scores.is_empty() {
            0.0
        } else {
            content_score(&previous, &current)
        });
        std::mem::swap(&mut previous, &mut current);
        if shown.elapsed() >= Duration::from_millis(100) {
            progress(scores.len());
            shown = Instant::now();
        }
    }
    process.finish(running)?;
    window(times.into_iter().collect(), scores, w)
}

/// The frames of [from, to), starting with the one on screen at `from` as
/// the webview's decoder does.
fn window(mut times: Vec<f64>, mut scores: Vec<f32>, w: Window) -> Result<Scores, String> {
    if times.is_empty() || times.len() != scores.len() {
        return Err(format!(
            "ffmpeg gave {} frames and {} times",
            scores.len(),
            times.len()
        ));
    }
    let end = times.partition_point(|&t| t < w.to);
    // A microsecond of slack: a frame's time and `from` round apart.
    let start = times[..end]
        .partition_point(|&t| t <= w.from + 1e-6)
        .saturating_sub(1);
    times.truncate(end);
    scores.truncate(end);
    times.drain(..start);
    scores.drain(..start);
    if let Some(first) = scores.first_mut() {
        *first = 0.0;
    }
    Ok(Scores { times, scores })
}

fn measure(
    state: &Shotlog,
    tools: (&Path, &Path),
    path: &Path,
    mut w: Window,
    job: &str,
    progress: &dyn Fn(f64),
) -> Result<Scores, String> {
    w.check()?;
    if !path.is_file() {
        return Err(format!("{} is not a file", path.display()));
    }
    state.run(job, |running| {
        let video = ffmpeg::probe(tools.1, path)?
            .video
            .ok_or("The file has no video stream")?;
        if video.rotation % 180 != 0 {
            (w.width, w.height) = (w.height, w.width);
        }
        let total = (w.to - w.from) * video.fps.unwrap_or(30.0);
        let progress = |n: usize| progress((n as f64 / total).min(0.999));
        let mut result = Err(String::new());
        for decoder in DECODERS {
            running.check()?;
            result = decode((state, running), tools.0, path, w, decoder, &progress);
            if result.is_ok() {
                break;
            }
        }
        result
    })
}

#[tauri::command(rename_all = "snake_case")]
#[allow(clippy::too_many_arguments)]
pub async fn scene_scores(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<Shotlog>>,
    path: PathBuf,
    from: f64,
    to: f64,
    width: u32,
    height: u32,
    job: String,
    on_progress: Channel<f64>,
) -> Result<Scores, String> {
    let state = state.inner().clone();
    let tools = (ffmpeg::tool(&app, "ffmpeg"), ffmpeg::tool(&app, "ffprobe"));
    let window = Window {
        from,
        to,
        width,
        height,
    };
    tauri::async_runtime::spawn_blocking(move || {
        measure(&state, (&tools.0, &tools.1), &path, window, &job, &|f| {
            let _ = on_progress.send(f);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Fixture {
        rgb: [Vec<u8>; 2],
        hsv: [Vec<u8>; 2],
        score: f64,
    }

    // scenes.test.ts reads the same file: one answer in both languages.
    #[test]
    fn scores_match_the_webviews() {
        let f: Fixture =
            serde_json::from_str(include_str!("../../src/lib/analysis/scenes.fixture.json"))
                .unwrap();
        let hsv = f.rgb.map(|rgb| {
            let mut hsv = vec![0; rgb.len()];
            rgb_to_hsv(&rgb, &mut hsv);
            hsv
        });
        assert_eq!(hsv, f.hsv);
        assert!((content_score(&hsv[0], &hsv[1]) as f64 - f.score).abs() < 1e-4);
    }

    #[test]
    fn refuses_windows_and_sizes_out_of_range() {
        let w = |from, to, width, height| {
            Window {
                from,
                to,
                width,
                height,
            }
            .check()
        };
        assert!(w(0.0, 10.0, 128, 72).is_ok());
        assert!(w(-1.0, 10.0, 128, 72).is_err());
        assert!(w(5.0, 5.0, 128, 72).is_err());
        assert!(w(0.0, f64::NAN, 128, 72).is_err());
        assert!(w(0.0, f64::INFINITY, 128, 72).is_err());
        assert!(w(0.0, 10.0, 0, 72).is_err());
        assert!(w(0.0, 10.0, 128, 4096).is_err());
    }

    #[test]
    fn a_window_starts_with_the_frame_on_screen_there() {
        let w = Window {
            from: 0.25,
            to: 0.5,
            width: 1,
            height: 1,
        };
        let times = vec![0.0, 0.1, 0.2, 0.3, 0.4, 0.5];
        let got = window(times, vec![0.0, 1.0, 2.0, 3.0, 4.0, 5.0], w).unwrap();
        assert_eq!(got.times, [0.2, 0.3, 0.4]);
        assert_eq!(got.scores, [0.0, 3.0, 4.0]);
        assert!(window(vec![0.0], vec![0.0, 1.0], w).is_err());
    }

    /// Three colors, 2 s each, the last at a third of the frame rate.
    #[test]
    fn finds_the_cuts_of_a_variable_frame_rate_file() {
        let Some((ffmpeg, ffprobe)) = ffmpeg::test_tools() else {
            eprintln!("Skipping scene score test: ffmpeg/ffprobe is missing");
            return;
        };
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join(format!("../scratch/scene-tests-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("vfr.mp4");
        let out = ffmpeg::command(&ffmpeg)
            .args(["-y", "-v", "error", "-f", "lavfi", "-i"])
            .arg(
                "testsrc2=size=640x360:rate=30:duration=6,hue=h='floor(t/2)*97',\
                 select='lt(t,4)+not(mod(n,3))'",
            )
            .args(["-c:v", "libx264", "-pix_fmt", "yuv420p"])
            .args(ffmpeg::spelled(
                &ffmpeg,
                ["-fps_mode", "vfr"].map(Into::into),
            ))
            .arg(&file)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let state = Shotlog::default();
        let score = |from, to| {
            let w = Window {
                from,
                to,
                width: 128,
                height: 72,
            };
            measure(&state, (&ffmpeg, &ffprobe), &file, w, "scenes", &|_| {}).unwrap()
        };
        let cuts = |s: &Scores| -> Vec<f64> {
            let pairs = s.times.iter().zip(&s.scores);
            pairs.filter(|(_, s)| **s > 15.0).map(|(t, _)| *t).collect()
        };
        let all = score(0.0, 6.0);
        assert_eq!(all.times.len(), 140);
        assert!((all.times[121] - all.times[120] - 0.1).abs() < 1e-3);
        assert_eq!(cuts(&all).len(), 2, "{all:?}");
        for (found, cut) in cuts(&all).iter().zip([2.0, 4.0]) {
            assert!((found - cut).abs() < 1e-3, "{found} instead of {cut}");
        }
        // Whichever decoders this machine has, they agree; software always runs.
        let ran = DECODERS.iter().filter(|&&decoder| {
            let w = Window {
                from: 0.0,
                to: 6.0,
                width: 128,
                height: 72,
            };
            let running = Running::default();
            let one = decode((&state, &running), &ffmpeg, &file, w, decoder, &|_| {});
            one.map(|s| assert_eq!((&s.times, cuts(&s)), (&all.times, cuts(&all))))
                .is_ok()
        });
        assert!(ran.count() >= 1);
        // From the middle of a shot: the same times, and no cut at its start.
        let part = score(3.0, 5.0);
        assert!((part.times[0] - 3.0).abs() < 1e-3);
        assert!(part.times.last().unwrap() < &5.0);
        assert_eq!(cuts(&part), cuts(&all)[1..]);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
