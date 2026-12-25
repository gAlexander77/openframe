//! Master files (ADR-168): ProRes and DNxHR, which no webview encodes. The
//! page sends the frames it drew, whole, and FFmpeg writes them into the
//! export's part file (export.rs), which is committed or dropped as any
//! other export is.
//!
//! Frames come over a WebSocket on 127.0.0.1 made for this one export: raw
//! `invoke` bodies move 60 to 110 MB/s on WebView2, a socket several times
//! that (docs/research/Tauri desktop media.md, section 2.3). The page sends
//! the sound (interleaved f32), then "picture", then the frames (laid out as
//! `encoder` says), then "end". Every message is answered once it has been
//! taken, which is the page's backpressure. A socket that closes before "end"
//! (a cancel, a reload) ends FFmpeg.

use crate::{
    export::{Encoder, Exports},
    ffmpeg, mcp,
};
use serde::Deserialize;
use std::{
    fs::File,
    io::{BufReader, Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::Manager;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Codec {
    Prores,
    Prores4444,
    Dnxhr,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Spec {
    codec: Codec,
    width: u32,
    height: u32,
    /// Frames a second, as a fraction.
    fps: (u32, u32),
    /// Whether sound comes before the picture.
    sound: bool,
    /// ProRes 4444: keep the frames' (straight) alpha.
    alpha: bool,
}

const SAMPLE_RATE: &str = "48000";
/// How long the page has to connect once it has the address.
const CONNECT: Duration = Duration::from_secs(20);

/// How the page lays out its frames (engine/export.ts), the pixels FFmpeg has
/// to turn them into, and the encoder with its arguments. All three carry 10
/// bits: the app draws 8, so this adds no detail, it only keeps the change
/// from RGB to YCbCr from rounding any away. 4:2:2 arrives converted, as v210.
/// 4:4:4 at 10 bits would be more bytes than the RGB it is made from, and the
/// bytes are what takes time, so FFmpeg converts that (ADR-175).
/// `prores_aw`, not `prores_ks`: 3 to 14 times as fast here, and closer to
/// the source (ADR-168).
fn encoder(spec: &Spec) -> (&'static str, Option<&'static str>, &'static str) {
    const PRORES_4444: &str = "-c:v prores_aw -profile:v 4 -vendor apl0";
    match (spec.codec, spec.alpha) {
        (Codec::Prores, _) => ("-f v210", None, "-c:v prores_aw -profile:v 3 -vendor apl0"),
        (Codec::Prores4444, false) => (
            "-f rawvideo -pix_fmt rgb24",
            Some("yuv444p10le"),
            PRORES_4444,
        ),
        (Codec::Prores4444, true) => (
            "-f rawvideo -pix_fmt rgba",
            Some("yuva444p10le"),
            PRORES_4444,
        ),
        (Codec::Dnxhr, _) => ("-f v210", None, "-c:v dnxhd -profile:v dnxhr_hqx"),
    }
}

fn args(spec: &Spec, sound: &Path, out: &Path) -> Vec<std::ffi::OsString> {
    let (frames, convert, encoder) = encoder(spec);
    let mut a: Vec<std::ffi::OsString> = Vec::new();
    let mut push = |s: &str| a.extend(s.split_whitespace().map(std::ffi::OsString::from));
    push("-hide_banner -y -loglevel error");
    push(&format!(
        "{frames} -video_size {}x{} -framerate {}/{} -i pipe:0",
        spec.width, spec.height, spec.fps.0, spec.fps.1
    ));
    if spec.sound {
        push(&format!("-f f32le -ar {SAMPLE_RATE} -ac 2 -i"));
        a.push(sound.into());
    }
    let mut push = |s: &str| a.extend(s.split_whitespace().map(std::ffi::OsString::from));
    push("-map 0:v:0");
    if spec.sound {
        push("-map 1:a:0 -c:a pcm_s24le");
    }
    let convert = convert.map_or(String::new(), |pixels| {
        format!("scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format={pixels},")
    });
    // Tagged on the frames, so the stream and the container agree.
    push(&format!(
        "-vf {convert}setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"
    ));
    push(encoder);
    push("-fps_mode passthrough -f mov");
    a.push(out.into());
    a
}

// ---- the socket (RFC 6455, the half of it a browser needs) -------------------

/// Why an encode stopped.
#[derive(Debug, PartialEq)]
enum Stop {
    /// The page closed the socket: a cancel, or a reload.
    Gone,
    Failed(String),
}

#[derive(Debug, PartialEq)]
enum Message {
    Data,
    Text(String),
}

/// SHA-1, only because the WebSocket handshake asks for it: it proves a
/// WebSocket server answered, it guards nothing. The token does that.
fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h: [u32; 5] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    let mut m = data.to_vec();
    m.push(0x80);
    m.resize(m.len().next_multiple_of(64), 0);
    if m.len() - data.len() < 9 {
        m.resize(m.len() + 64, 0);
    }
    let end = m.len();
    m[end - 8..].copy_from_slice(&(data.len() as u64 * 8).to_be_bytes());
    for block in m.as_chunks::<64>().0 {
        let mut w = [0u32; 80];
        for (w, b) in w.iter_mut().zip(block.as_chunks().0) {
            *w = u32::from_be_bytes(*b);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let [mut a, mut b, mut c, mut d, mut e] = h;
        for (i, w) in w.iter().enumerate() {
            let (f, k) = match i / 20 {
                0 => ((b & c) | (!b & d), 0x5a827999),
                1 => (b ^ c ^ d, 0x6ed9eba1),
                2 => ((b & c) | (b & d) | (c & d), 0x8f1bbcdc),
                _ => (b ^ c ^ d, 0xca62c1d6u32),
            };
            let t = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(*w);
            (e, d, c, b, a) = (d, c, b.rotate_left(30), a, t);
        }
        for (h, v) in h.iter_mut().zip([a, b, c, d, e]) {
            *h = h.wrapping_add(v);
        }
    }
    let mut out = [0; 20];
    for (o, h) in out.as_chunks_mut().0.iter_mut().zip(h) {
        *o = h.to_be_bytes();
    }
    out
}

fn base64(data: &[u8]) -> String {
    const SET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for c in data.chunks(3) {
        let n = u32::from_be_bytes([
            0,
            c[0],
            c.get(1).copied().unwrap_or(0),
            c.get(2).copied().unwrap_or(0),
        ]);
        for i in 0..4 {
            out.push(if i <= c.len() {
                SET[(n >> (18 - 6 * i)) as usize & 63] as char
            } else {
                '='
            });
        }
    }
    out
}

/// What the server answers a handshake's `Sec-WebSocket-Key` with.
fn accept_key(key: &str) -> String {
    base64(&sha1(
        format!("{key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11").as_bytes(),
    ))
}

/// Wait for the page's connection: the one that names the token, from the
/// app's own origin. Anything else on the port is refused.
fn connect(listener: &TcpListener, token: &str) -> Option<TcpStream> {
    listener.set_nonblocking(true).ok()?;
    let until = Instant::now() + CONNECT;
    while Instant::now() < until {
        let Ok((mut s, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(5));
            continue;
        };
        let _ = s.set_nonblocking(false);
        let _ = s.set_nodelay(true);
        let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
        let Ok(req) = mcp::read_request(&s) else {
            continue;
        };
        let ours = req.path.trim_start_matches('/') == token
            && mcp::origin_allowed(req.headers.get("origin"));
        let (true, Some(key)) = (ours, req.headers.get("sec-websocket-key")) else {
            let _ = s.write_all(
                b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
            continue;
        };
        let _ = s.set_read_timeout(None);
        let hello = format!(
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
            accept_key(key)
        );
        return s.write_all(hello.as_bytes()).is_ok().then_some(s);
    }
    None
}

/// Browsers mask what they send; `data` starts where the mask does.
fn unmask(data: &mut [u8], mask: [u8; 4]) {
    let wide = u64::from_ne_bytes([
        mask[0], mask[1], mask[2], mask[3], mask[0], mask[1], mask[2], mask[3],
    ]);
    let (words, rest) = data.as_chunks_mut();
    for w in words {
        *w = (u64::from_ne_bytes(*w) ^ wide).to_ne_bytes();
    }
    for (b, m) in rest.iter_mut().zip(mask.iter().cycle()) {
        *b ^= m;
    }
}

/// Read one message, handing a binary one to `sink` as it arrives: a frame
/// is never held here whole.
fn message(
    r: &mut impl Read,
    buf: &mut [u8],
    sink: &mut dyn FnMut(&[u8]) -> std::io::Result<()>,
) -> Result<Message, Stop> {
    let gone = |_| Stop::Gone;
    let mut text: Option<Vec<u8>> = None;
    loop {
        let mut head = [0; 2];
        r.read_exact(&mut head).map_err(gone)?;
        let (last, op) = (head[0] & 0x80 != 0, head[0] & 0x0f);
        let mut left = match head[1] & 0x7f {
            126 => {
                let mut n = [0; 2];
                r.read_exact(&mut n).map_err(gone)?;
                u16::from_be_bytes(n) as u64
            }
            127 => {
                let mut n = [0; 8];
                r.read_exact(&mut n).map_err(gone)?;
                u64::from_be_bytes(n)
            }
            n => n as u64,
        };
        // Closed, or not a browser.
        if op == 8 || head[1] & 0x80 == 0 {
            return Err(Stop::Gone);
        }
        let mut mask = [0; 4];
        r.read_exact(&mut mask).map_err(gone)?;
        if op == 1 {
            text = Some(Vec::new());
        }
        while left > 0 {
            let n = left.min(buf.len() as u64) as usize;
            let part = &mut buf[..n];
            r.read_exact(part).map_err(gone)?;
            unmask(part, mask);
            left -= n as u64;
            match &mut text {
                _ if op > 8 => {} // a ping or a pong
                Some(t) if t.len() + n > 64 => return Err(Stop::Gone),
                Some(t) => t.extend_from_slice(part),
                None => sink(part).map_err(|e| Stop::Failed(e.to_string()))?,
            }
        }
        if last && op < 8 {
            return Ok(text.map_or(Message::Data, |t| {
                Message::Text(String::from_utf8_lossy(&t).into_owned())
            }));
        }
    }
}

/// Answer a message. The page may have gone meanwhile; the next read says so.
fn say(mut s: &TcpStream, text: &str) {
    let bytes = &text.as_bytes()[..text.len().min(60_000)];
    let mut frame = vec![0x81];
    if bytes.len() < 126 {
        frame.push(bytes.len() as u8);
    } else {
        frame.push(126);
        frame.extend((bytes.len() as u16).to_be_bytes());
    }
    frame.extend(bytes);
    let _ = s.write_all(&frame);
}

/// Say goodbye; the page's `close` then means ffmpeg has let go. Frames still
/// on their way are taken first: a socket closed on unread bytes is reset, and
/// the page never sees the error it was just told.
fn close(mut s: &TcpStream) {
    let _ = s.write_all(&[0x88, 0]);
    let _ = s.shutdown(Shutdown::Write);
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = std::io::copy(&mut s, &mut std::io::sink());
}

// ---- the encode ------------------------------------------------------------------

/// Where the sound of a master waits while `out` is written.
pub fn sound_beside(out: &Path) -> PathBuf {
    let mut sound = out.as_os_str().to_owned();
    sound.push(".sound");
    PathBuf::from(sound)
}

/// Take the sound and the frames from `s` and have FFmpeg write `out`.
fn encode(
    s: &TcpStream,
    ffmpeg: &Path,
    spec: &Spec,
    out: &Path,
    adopt: &dyn Fn(&Encoder),
) -> Result<(), Stop> {
    let sound = sound_beside(out);
    let done = encode_with(s, ffmpeg, spec, out, &sound, adopt);
    if spec.sound {
        let _ = std::fs::remove_file(&sound);
    }
    done
}

fn encode_with(
    s: &TcpStream,
    ffmpeg: &Path,
    spec: &Spec,
    out: &Path,
    sound: &Path,
    adopt: &dyn Fn(&Encoder),
) -> Result<(), Stop> {
    let failed = |e: std::io::Error| Stop::Failed(e.to_string());
    // A multiple of the mask's four bytes, so each read starts where it does.
    let mut buf = vec![0; 1 << 18];
    let mut r = BufReader::with_capacity(1 << 16, s);
    // The whole mix first, in a file: FFmpeg reads its inputs by turns, and
    // two pipes fed by one page could each wait for the other.
    if spec.sound {
        let mut file = File::create(sound).map_err(failed)?;
        while let Message::Data = message(&mut r, &mut buf, &mut |b| file.write_all(b))? {
            say(s, "");
        }
    } else {
        message(&mut r, &mut buf, &mut |_| Ok(()))?;
    }
    let mut child = ffmpeg::command(ffmpeg)
        .args(args(spec, sound, out))
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()
        .map_err(|e| Stop::Failed(ffmpeg::spawn_error(ffmpeg, e)))?;
    let mut frames = child.stdin.take().expect("piped");
    let mut stderr = child.stderr.take().expect("piped");
    let child = Arc::new(Mutex::new(child));
    adopt(&child);
    say(s, "");
    // Drained on its own thread, or a chatty ffmpeg fills the pipe and stops.
    let errors = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    });
    let fed = loop {
        match message(&mut r, &mut buf, &mut |b| frames.write_all(b)) {
            Ok(Message::Data) => say(s, ""),
            Ok(Message::Text(_)) => break Ok(()),
            Err(e) => break Err(e),
        }
    };
    drop(frames); // the end of the picture
    if fed == Err(Stop::Gone) {
        let _ = child.lock().unwrap().kill();
    }
    // Never held while waiting: the export may be dropped meanwhile.
    let status = loop {
        if let Some(status) = child.lock().unwrap().try_wait().map_err(failed)? {
            break status;
        }
        std::thread::sleep(Duration::from_millis(5));
    };
    let errors = errors.join().unwrap_or_default();
    if fed == Err(Stop::Gone) {
        return fed;
    }
    if status.success() && fed.is_ok() {
        return Ok(());
    }
    // FFmpeg's own words say more than the broken pipe they left behind.
    let lines: Vec<&str> = errors.lines().collect();
    let last = lines[lines.len().saturating_sub(4)..].join("\n");
    Err(Stop::Failed(if last.is_empty() {
        format!("ffmpeg exited with {status}")
    } else {
        last
    }))
}

/// Start writing export `id` as a master; answers the address the page sends
/// its frames to. The page names a codec, never an argument or a path.
#[tauri::command]
pub async fn master_begin(
    app: tauri::AppHandle,
    id: u32,
    spec: Spec,
    exports: tauri::State<'_, Exports>,
) -> Result<String, String> {
    if spec.fps.0 == 0 || spec.fps.1 == 0 || spec.width == 0 || spec.height == 0 {
        return Err("a master needs a size and a frame rate".into());
    }
    let out = exports.part(id)?;
    let ffmpeg = ffmpeg::tool(&app, "ffmpeg");
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = mcp::random_token();
    let url = format!("ws://127.0.0.1:{port}/{token}");
    std::thread::spawn(move || {
        let Some(s) = connect(&listener, &token) else {
            return;
        };
        drop(listener);
        let adopt = |c: &Encoder| {
            app.state::<ffmpeg::Ffmpeg>().adopt(&c.lock().unwrap());
            app.state::<Exports>().encoded_by(id, c);
        };
        match encode(&s, &ffmpeg, &spec, &out, &adopt) {
            Ok(()) => say(
                &s,
                &std::fs::metadata(&out).map_or(0, |m| m.len()).to_string(),
            ),
            Err(Stop::Failed(e)) => say(&s, &format!("error: {e}")),
            Err(Stop::Gone) => {}
        }
        close(&s);
    });
    Ok(url)
}

/// Whether this FFmpeg can make the masters: missing, too old or built without
/// them, the export dialog says so instead of offering them.
#[tauri::command]
pub async fn master_ready(app: tauri::AppHandle) -> bool {
    static READY: AtomicBool = AtomicBool::new(false);
    if READY.load(Ordering::Relaxed) {
        return true;
    }
    let ffmpeg = ffmpeg::tool(&app, "ffmpeg");
    let ready = tauri::async_runtime::spawn_blocking(move || {
        [Codec::Prores, Codec::Dnxhr]
            .iter()
            .all(|&codec| makes(&ffmpeg, codec).unwrap_or(false))
    })
    .await
    .unwrap_or(false);
    READY.store(ready, Ordering::Relaxed);
    ready
}

/// One black frame, by the arguments an export has: the list of encoders does
/// not say whether the rest is understood (`-fps_mode` came with FFmpeg 5.1).
fn makes(ffmpeg: &Path, codec: Codec) -> std::io::Result<bool> {
    let spec = Spec {
        codec,
        width: 256,
        height: 128,
        fps: (30, 1),
        sound: false,
        alpha: false,
    };
    let name = format!("openframe-master-{}-{codec:?}.mov", std::process::id());
    let out = std::env::temp_dir().join(name);
    let mut child = ffmpeg::command(ffmpeg)
        .args(args(&spec, Path::new(""), &out))
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    // v210: 128 bytes for each 48 pixels of a row.
    let fed = child
        .stdin
        .take()
        .expect("piped")
        .write_all(&vec![0; 256usize.div_ceil(48) * 128 * 128]);
    let made = child.wait()?.success() && fed.is_ok();
    let _ = std::fs::remove_file(&out);
    Ok(made)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn spec(codec: Codec, alpha: bool) -> Spec {
        Spec {
            codec,
            width: 256,
            height: 128,
            fps: (30000, 1001),
            sound: true,
            alpha,
        }
    }

    #[test]
    fn answers_a_websocket_handshake() {
        // RFC 6455's own example.
        assert_eq!(
            accept_key("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
        // Lengths around the block's padding.
        let hex = |d: &[u8]| {
            sha1(d)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
        };
        assert_eq!(hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
        assert_eq!(
            hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "84983e441c3bd26ebaae4aa1f95129e5e54670f1"
        );
    }

    /// A message as a browser sends it: masked, and split in frames.
    fn sent(op: u8, data: &[u8], split: usize) -> Vec<u8> {
        let mask = [7, 80, 201, 33];
        let mut out = Vec::new();
        let count = data.chunks(split).count().max(1);
        for i in 0..count {
            let part = data.chunks(split).nth(i).unwrap_or(&[]);
            out.push(if i == 0 { op } else { 0 } | if i + 1 == count { 0x80 } else { 0 });
            out.push(0x80 | 127);
            out.extend((part.len() as u64).to_be_bytes());
            out.extend(mask);
            out.extend(part.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
        }
        out
    }

    #[test]
    fn reads_what_a_browser_sends() {
        let data: Vec<u8> = (0..1003u32).map(|n| (n * 7) as u8).collect();
        let mut wire = sent(2, &data, 401);
        wire.extend(sent(9, b"ping", 99));
        wire.extend(sent(1, b"end", 99));
        wire.extend(sent(8, b"", 99));
        let mut r = &wire[..];
        let (mut buf, mut got) = (vec![0; 64], Vec::new());
        let mut next = |r: &mut &[u8]| {
            message(r, &mut buf, &mut |b| {
                got.extend_from_slice(b);
                Ok(())
            })
        };
        assert_eq!(next(&mut r), Ok(Message::Data));
        assert_eq!(next(&mut r), Ok(Message::Text("end".into())));
        assert_eq!(next(&mut r), Err(Stop::Gone), "closed");
        assert_eq!(next(&mut r), Err(Stop::Gone), "nothing left");
        assert_eq!(got, data);
    }

    #[test]
    fn command_lines_name_the_format_and_its_colors() {
        let line = |s: &Spec| {
            args(s, Path::new("a.sound"), Path::new("a.part"))
                .iter()
                .map(|a| a.to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join(" ")
        };
        let hq = line(&spec(Codec::Prores, false));
        // Frames that arrive as 10-bit 4:2:2 are not converted again.
        assert!(hq.contains("-f v210 -video_size 256x128 -framerate 30000/1001 -i pipe:0"));
        assert!(hq.contains("-ac 2 -i a.sound") && hq.contains("-c:a pcm_s24le"));
        assert!(!hq.contains("scale=") && hq.contains("colorspace=bt709"));
        assert!(hq.ends_with("-f mov a.part"));
        let clear = line(&spec(Codec::Prores4444, true));
        assert!(clear.contains("-pix_fmt rgba ") && clear.contains("format=yuva444p10le"));
        let full = line(&spec(Codec::Prores4444, false));
        assert!(full.contains("-pix_fmt rgb24 ") && full.contains("format=yuv444p10le"));
        let silent = Spec {
            sound: false,
            ..spec(Codec::Dnxhr, false)
        };
        assert!(line(&silent).contains("-f v210 ") && line(&silent).contains("dnxhr_hqx"));
        assert!(!line(&silent).contains("a.sound"));
    }

    /// Run one encode against a page made of threads; answers what it said.
    fn page(spec: &Spec, out: &Path, sent_bytes: Vec<u8>) -> Option<Result<(), Stop>> {
        let (ffmpeg, _) = ffmpeg::test_tools()?;
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let at = listener.local_addr().unwrap();
        let client = std::thread::spawn(move || {
            // Refused: no token. Then the page itself.
            let ask = |path: &str| {
                let mut c = TcpStream::connect(at).unwrap();
                let hello = format!("GET /{path} HTTP/1.1\r\nHost: x\r\nOrigin: http://tauri.localhost\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n");
                c.write_all(hello.as_bytes()).unwrap();
                let mut head = [0; 12];
                c.read_exact(&mut head).unwrap();
                (c, String::from_utf8_lossy(&head).into_owned())
            };
            assert_eq!(ask("guess").1, "HTTP/1.1 403");
            let (mut c, head) = ask("secret");
            assert_eq!(head, "HTTP/1.1 101");
            // Answers are read away so neither side waits on a full buffer.
            let mut back = c.try_clone().unwrap();
            let reader = std::thread::spawn(move || {
                let _ = std::io::copy(&mut back, &mut std::io::sink());
            });
            let _ = c.write_all(&sent_bytes);
            let _ = c.shutdown(std::net::Shutdown::Write);
            reader.join().unwrap();
        });
        let s = connect(&listener, "secret").unwrap();
        let done = encode(&s, &ffmpeg, spec, out, &|_| {});
        drop(s);
        client.join().unwrap();
        Some(done)
    }

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("of-master-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// A frame of two colors, side by side, as the page lays it out.
    fn frame(spec: &Spec, left: [u8; 4], right: [u8; 4]) -> Vec<u8> {
        let px = |x: u32| if x < spec.width / 2 { left } else { right };
        let row: Vec<u8> = match encoder(spec).0 {
            // Cb Y Cr Y..., three to a word, rows padded to 48 pixels.
            "-f v210" => {
                let sample = |i: u32| {
                    let x = if i % 2 == 1 { i / 2 } else { i / 4 * 2 };
                    let [r, g, b, _] = px(x).map(|c| f64::from(c) / 255.0);
                    let y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    (match i % 4 {
                        0 => 512.0 + 896.0 * (b - y) / 1.8556,
                        2 => 512.0 + 896.0 * (r - y) / 1.5748,
                        _ => 64.0 + 876.0 * y,
                    })
                    .round() as u32
                };
                (0..spec.width.div_ceil(48) * 32)
                    .map(|n| sample(n * 3) | sample(n * 3 + 1) << 10 | sample(n * 3 + 2) << 20)
                    .flat_map(u32::to_le_bytes)
                    .collect()
            }
            "-f rawvideo -pix_fmt rgb24" => (0..spec.width)
                .flat_map(|x| px(x).into_iter().take(3))
                .collect(),
            _ => (0..spec.width).flat_map(px).collect(),
        };
        row.repeat(spec.height as usize)
    }

    const RIGHT: [u8; 4] = [200, 40, 90, 255];

    /// Frames of one gray each, half see-through, beside a color, and their
    /// sound.
    fn film(spec: &Spec, frames: u8) -> Vec<u8> {
        let mut wire = sent(2, &vec![0; 48048 * 8 * 12 / 30], 1 << 16);
        wire.extend(sent(1, b"picture", 99));
        for n in 0..frames {
            let left = [n * 20, n * 20, n * 20, 128];
            wire.extend(sent(2, &frame(spec, left, RIGHT), 1 << 16));
        }
        wire
    }

    #[test]
    fn writes_each_format_with_its_frames_sound_and_colors() {
        let d = dir("formats");
        for (codec, alpha, name, pix) in [
            (Codec::Prores, false, "prores", "yuv422p10le"),
            (Codec::Prores4444, false, "prores", "yuv444p1"),
            (Codec::Prores4444, true, "prores", "yuva444p1"),
            (Codec::Dnxhr, false, "dnxhd", "yuv422p10le"),
        ] {
            let out = d.join(format!("{codec:?}-{alpha}.part"));
            let mut wire = film(&spec(codec, alpha), 12);
            wire.extend(sent(1, b"end", 99));
            match page(&spec(codec, alpha), &out, wire) {
                None => return eprintln!("skipped: needs ffmpeg"),
                Some(r) => assert_eq!(r, Ok(())),
            }
            let (ffmpeg, ffprobe) = ffmpeg::test_tools().unwrap();
            let probed = Command::new(ffprobe)
                .args([
                    "-v",
                    "error",
                    "-count_frames",
                    "-show_streams",
                    "-of",
                    "json",
                ])
                .arg(&out)
                .output()
                .unwrap();
            let v: serde_json::Value = serde_json::from_slice(&probed.stdout).unwrap();
            let (video, audio) = (&v["streams"][0], &v["streams"][1]);
            assert_eq!(video["codec_name"], name);
            assert!(video["pix_fmt"].as_str().unwrap().starts_with(pix));
            assert_eq!(video["nb_read_frames"], "12");
            assert_eq!(video["r_frame_rate"], "30000/1001");
            for key in ["color_space", "color_transfer", "color_primaries"] {
                assert_eq!(video[key], "bt709", "{key}");
            }
            assert_eq!(video["color_range"], "tv");
            assert_eq!(audio["codec_name"], "pcm_s24le");
            // The sixth frame is the sixth gray, and its alpha is kept.
            let raw = Command::new(ffmpeg)
                .args(["-v", "error", "-i"])
                .arg(&out)
                .args(["-vf", "select=eq(n\\,5),scale=in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=rgba"])
                .args(["-frames:v", "1", "-f", "rawvideo", "-"])
                .output()
                .unwrap()
                .stdout;
            let at = |x: usize| &raw[4 * (64 * 256 + x)..][..4];
            let (px, right) = (at(100), at(200));
            assert!(px[..3].iter().all(|c| c.abs_diff(100) <= 1), "{px:?}");
            let near = |(a, b): (&u8, &u8)| a.abs_diff(*b) <= 2;
            assert!(right.iter().zip(&RIGHT).all(near), "{codec:?} {right:?}");
            // Decoded at 12 bits, 128 reads as 128.03 and may round up.
            assert!(px[3].abs_diff(if alpha { 128 } else { 255 }) <= 1, "{px:?}");
        }
        let left = std::fs::read_dir(&d).unwrap().flatten();
        assert!(left
            .map(|e| e.file_name().into_string().unwrap())
            .all(|n| !n.ends_with(".sound")));
    }

    #[test]
    fn masters_are_offered_by_an_ffmpeg_that_makes_them() {
        assert!(makes(Path::new("no-such-ffmpeg"), Codec::Prores).is_err());
        let Some((ffmpeg, _)) = ffmpeg::test_tools() else {
            return;
        };
        for codec in [Codec::Prores, Codec::Dnxhr] {
            assert!(makes(&ffmpeg, codec).unwrap(), "{codec:?}");
        }
    }

    #[test]
    fn a_page_that_leaves_ends_the_encode() {
        let d = dir("gone");
        let out = d.join("cut.part");
        let spec = spec(Codec::Prores, false);
        if let Some(r) = page(&spec, &out, film(&spec, 3)) {
            assert_eq!(r, Err(Stop::Gone));
            assert!(!d.join("cut.part.sound").exists());
            std::fs::remove_file(&out).expect("ffmpeg has let go of the file");
        }
    }

    #[test]
    fn ffmpegs_own_error_is_the_message() {
        let out = dir("bad").join("no such folder").join("x.part");
        let silent = Spec {
            sound: false,
            ..spec(Codec::Prores, false)
        };
        let mut wire = sent(1, b"picture", 99);
        wire.extend(sent(2, &frame(&silent, RIGHT, RIGHT), 1 << 16));
        wire.extend(sent(1, b"end", 99));
        if let Some(r) = page(&silent, &out, wire) {
            let Err(Stop::Failed(e)) = r else {
                panic!("{r:?}")
            };
            assert!(e.contains("No such file or directory"), "{e}");
        }
    }

    #[test]
    fn a_page_still_sending_hears_why_it_stopped() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let mut c = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (s, _) = listener.accept().unwrap();
        let mut sends = c.try_clone().unwrap();
        let sending = std::thread::spawn(move || sends.write_all(&vec![0; 32 << 20]));
        std::thread::sleep(Duration::from_millis(200)); // the buffers are full
        let told = std::thread::spawn(move || {
            say(&s, "error: disk full");
            close(&s);
        });
        std::thread::sleep(Duration::from_millis(200)); // the page looks late
        let mut heard = [0; 18];
        c.read_exact(&mut heard).expect("not reset");
        assert_eq!(&heard[2..], b"error: disk full");
        sending.join().unwrap().expect("all of it was taken");
        c.shutdown(Shutdown::Both).unwrap();
        told.join().unwrap();
    }
}
