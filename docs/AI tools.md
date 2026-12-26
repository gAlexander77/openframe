---
tags: [ai, analysis, silence, scenes, beats, loudness, ducking, matting, sync]
created: 2026-10-13
updated: 2026-10-17
status: living
---

# AI tools

The first local "AI" tools: **Remove silences**, **Split scenes**, **Beat
markers**, **Normalize loudness** and **Auto ducking**. None of them is a neural network. Each one is a small piece of
classic signal processing that runs on the user's machine, in the webview,
with no model download, no key and no network. Choices and sources are in
[[AI and automation]] §2.3, §2.5 and §2.6; this note is what we actually
built, its parameters and defaults, and where each idea came from.
**Remove background** is the exception: a segmentation model, downloaded
once and run on this machine (see its section). So is **Hide faces**, whose small
face detector ships with the app.

Code: the algorithms are pure TypeScript in `src/lib/analysis/` (tested on
synthetic signals), the decoding is `src/engine/analyze.ts`, and the app
glue is `src/state/ai.ts`.

## Remove silences

`src/lib/analysis/silence.ts`. The audio is decoded to mono at 16 kHz, cut
into 20 ms windows, and each window's RMS level is measured in dBFS.

1. **Threshold relative to the noise floor.** The noise floor is the 10th
   percentile of the window levels: the quietest tenth of the clip, which in
   any recording with pauses is room tone. The threshold is the floor + 8 dB,
   clamped to −50…−30 dBFS. The clamp matters at both ends: digital silence
   has a floor of −∞ (so the threshold would be meaningless), and a clip
   with no pauses has a "floor" that is speech (so the threshold would cut
   words). An absolute threshold (`thresholdDb`) overrides all of this.
2. **Hysteresis.** A silence starts when the level drops 3 dB below the
   threshold and ends when it reaches the threshold, so a level hovering at
   the threshold does not chatter into dozens of tiny cuts.
3. **Blips.** A loud run shorter than 100 ms (a click, a tap on the desk)
   does not split a pause in two.
4. **Minimum length and padding.** Pauses shorter than 0.4 s stay (they are
   the rhythm of speech). Longer ones are cut, minus 0.1 s of padding on
   each side that touches speech, so words keep their breath and attack.
   The start and end of the file get no padding.

| Option | Default | UI |
|---|---|---|
| `window` | 0.02 s | — |
| `marginDb` | 8 dB over the floor | — |
| `minDb` / `maxDb` | −50 / −30 dBFS | — |
| `biasDb` | 0 | Sensitivity: 0…100 maps to −8…+8 dB (higher cuts quieter sound) |
| `thresholdDb` | automatic | Agents only |
| `hysteresisDb` | 3 dB | — |
| `minSilence` | 0.4 s | Min pause |
| `padding` | 0.1 s | Padding |
| `minSpeech` | 0.1 s | — |

Where it came from: ffmpeg's `silencedetect` (an RMS gate with a minimum
duration) for the core, and the editor variant in [[AI and automation]]
§2.3 (floor-relative threshold, clamp, hysteresis, padding) for everything
an editor needs on top. Cuts fall inside the silence, so the joins need no
crossfade to avoid clicks.

**Gaps.** Energy cannot tell a pause with music or traffic under it from
speech. A voice activity model (Silero VAD, MIT, 2 MB) is the planned
upgrade; it replaces step 1 and keeps steps 2–4.

## Split scenes

`src/lib/analysis/scenes.ts`, a port of PySceneDetect's ContentDetector,
FlashFilter and AdaptiveDetector (see the credits below). Frames are
decoded 128 px wide, converted to HSV in OpenCV's 8-bit ranges (H 0–179,
S and V 0–255, which is what PySceneDetect's thresholds are tuned in), and
each frame gets a **content score**: the mean absolute per-pixel difference
from the previous frame, averaged over H, S and V. Only the scores are
kept, so analysis memory does not grow with the video's length. On the
desktop FFmpeg decodes the frames and Rust scores them
(`src-tauri/src/scenes.rs`, [[ADR-160 Scene scores come from FFmpeg on the
desktop]]); without FFmpeg, and in the browser, the webview does both. The
cuts are decided in one place either way.

- **AdaptiveDetector (default).** A frame is a cut when its score is at
  least 3× the mean of its 2 neighbors on each side *and* at least 15. A
  fast pan or handheld shake scores high on every frame, so its ratio stays
  near 1; a cut stands out from both sides. The tests pin exactly this
  case: the content detector sees a pan as two cuts, the adaptive one does
  not.
- **ContentDetector.** A cut is any frame scoring 27 or more. Simpler,
  zero latency, fooled by motion. Offered for footage the adaptive detector
  under-cuts.
- **Minimum scene length** (0.5 s, PySceneDetect's 15 frames at 30 fps).
  The content detector applies it through the FlashFilter: in *merge* mode
  (default) a burst of cuts closer together than the minimum (a strobe, a
  flash-frame edit) becomes one cut at the burst's last frame; *suppress*
  keeps the first. Like PySceneDetect, the first cut must also be the
  minimum length from the start of the clip.

| Option | Default | UI |
|---|---|---|
| `detector` | `adaptive` | Detector: Adaptive / Fixed |
| `adaptiveThreshold` | 3.0 | Sensitivity: 0…100 maps to 6.0…1.5 (halving per 50) |
| `threshold` (content) | 27 | Sensitivity: 0…100 maps to 38…19 |
| `minContentVal` | 15 | Sensitivity: 0…100 maps to 21…11 |
| `windowWidth` | 2 frames | — |
| `minScene` | 0.5 s | Min scene |
| `filter` | `merge` | — |

Output: the clip is split at each cut (`split_at_times`), or markers are
dropped there (`add_markers`), Premiere's "Scene Edit Detection" options.

**Gaps.** No edge component (PySceneDetect's default weight for it is 0
anyway). Dissolves and fades are not cuts to this detector; PySceneDetect's
ThresholdDetector (fades to black) and TransNetV2 (MIT, gradual
transitions) are the upgrades listed in [[AI and automation]] §2.5.

## Beat markers

`src/lib/analysis/beats.ts`. The audio is decoded to mono at 22.05 kHz.

1. **Onset strength (spectral flux).** Hann-windowed 1024-point FFTs, 100
   frames a second, magnitudes summed into 64 mel-spaced bands (30 Hz to
   11 kHz), log-compressed (`log1p(100·x)`), and the increases from the
   previous frame summed. Mel bands matter: with plain FFT bins a hi-hat's
   noise covers hundreds of bins and outvotes the kick drum that carries
   the beat. Frames are centered, so the flux peaks a little before the
   attack; 8 ms is added back (measured on the test click tracks).
2. **Tempo.** Autocorrelation of the onset envelope (smoothed with a 20 ms
   Gaussian first, or a period of 46.9 frames splits its peak between lags
   46 and 47 and the doubled period wins), weighted by a log-normal prior
   centered on 120 BPM with one octave of spread, over 40–240 BPM. The
   peak is refined to a fraction of a frame by parabolic interpolation.
3. **Beat tracking.** Ellis's dynamic programming tracker, as in librosa's
   `beat_track`: each frame's score is its onset strength plus the best
   earlier beat between half and twice a period back, penalized by
   `tightness · log(gap / period)²` (tightness 100). Backtracking from the
   end yields the chain of beats that best balances landing on onsets with
   keeping time.
   - *Last beat:* librosa starts from the latest strong peak. Beats and
     off-beats form two chains with the same period, and whichever ends
     later would win; we take the strongest peak within a period of the
     end instead (pinned by a test).
   - *Trim:* leading and trailing beats weaker than half the RMS onset
     strength at the beats are dropped (count-ins, fade-outs, and the
     phantom beat the DP places one period after the music stops).
4. **BPM.** 60 / the least-squares slope of beat time against beat index,
   which averages out each beat's 10 ms frame grid.

| Option | Default | UI |
|---|---|---|
| `minBpm` / `maxBpm` | 40 / 240 | — |
| `priorBpm` | 120 | — |
| `tightness` | 100 | — |
| marker every N beats | 1 | Every: 1, 2 or 4 beats |

Measured on synthetic loops (kick, high-passed hat on the off-beat, a held
chord): 90, 100 and 128 BPM come out within 0.1 BPM, every beat within
5 ms of the truth.

Where it came from: spectral flux onset detection (Bello et al., "A
Tutorial on Onset Detection in Music Signals", 2005; log compression after
Böck and Widmer), the tempo prior and the DP tracker from Ellis (2007) and
their librosa implementation (ISC license; we read its documentation and
behavior, no code was copied). Beat This! (MIT) is the planned upgrade for
downbeats and tempo changes; madmom (non-commercial models), aubio (GPL)
and Essentia (AGPL) are ruled out ([[AI and automation]] §2.6).

Since ADR-165 the tempo's score adds the lags of two and four beats
(Percival and Tzanetakis 2014), a song read at half its tempo is doubled when
kick and snare take turns on and between the beats, and the tracker follows a
tempo that moves ([[ADR-165 A sound is known by its gaps, its beat and its held notes, and bars come from the whole song]]).

**Gaps.** Bars and song parts
are the next section's. The Beat markers card and `mark_beats` now read
the song as `analyze_music` does (the next section) and mark its beats
following the clip: moved, trimmed, split or sped up, the markers stay on
the song's beats ([[ADR-101 A song's markers follow its clip, its grid can be given, and designed layouts refit as designed]]).

## Music structure (analyze_music)

`musicStructure` in `src/lib/analysis/beats.ts`, for epic edits: the
beats above, grouped the way Final Cut's beat grid shows a song (parts,
bars, beats). `analyze_music` answers in timeline seconds and can drop
Beat, Bar, Phrase, section and Drop markers, one undo step.

1. **Beats** as above, but the tracker's trim is replaced by a gentler
   one (a tenth of the RMS onset strength, not half): the strict trim
   dropped a quiet intro's beats, and a song's parts need them. **One
   phase** (`keepPhase`): when 70% of the beats sit within a tenth of a
   beat of one line (one tempo, found by consensus so an off run cannot
   tilt it), a run of four or more a quarter beat off it is moved onto
   it. An intro of pads and off-beat hats with no kick had its beats and
   bars half a beat late (the promo's Liftoff, 233 ms at 128 BPM).
   A song's grid given with `set_music_grid` (tempo, a downbeat, parts)
   replaces all of this for every clip of it (ADR-101).
2. **Per-beat features.** The beat's loudness (RMS dB) and its spectral
   shape: 12 mel bands from 2048-point windows half a window apart
   across the beat, averaged as power. The band levels compare in dB
   floored 60 dB under the loudest, so a band that is silent somewhere
   moves a mean by what it lost.
3. **Novelty.** At each beat, the RMS dB difference between the two bars
   after it and the two before (Foote's idea, as a moving pair of
   windows). A song changes part where it peaks.
4. **Bars.** Every bar votes alike for which beat of four is the first
   (`barPhase`, ADR-165): the kick (what starts below 130 Hz and lasts), a
   snare on both two and four (what starts from 1.5 to 6 kHz and lasts: a
   kick's beater is as bright but over in 10 ms), the chord changing (twelve
   pitch classes, two beats against two), accents, and parts starting at
   novelty peaks of 3 dB or more. A phase must lead the first beat's by 0.2,
   or the first beat starts bar one. Before the drums, beats are counted
   back from the ones after them to where the sound starts.
5. **Phrases** are every fourth bar, counted from where the parts change.
6. **Sections** start at bar lines with novelty of 3 dB or more, at least
   four bars apart. Each is named by its loudness against the loudest
   (within 0.15 of it, about 4 dB, is a drop); a quiet part before a drop
   is a build if it rises 3 dB or more, else the intro when first; one
   after a drop is a breakdown, the last one quieter than the one before
   an outro, the rest verses. **The drop** is the biggest rise (3 dB or
   more, two bars after against two before) into a drop section.
7. **Hits:** onset envelope peaks two deviations above its mean, 100 ms
   apart, on or off the beat.

Measured: beat-128.m4a reads 128 BPM, one section, no drop, bars from the
first beat; synthetic songs (`musicStructure.test.ts`) find an 18 dB drop
to the beat, a breakdown between two drops, a swelling build, and the bar
line after a one-beat pickup.

Three early versions read structure that was not there, all by measuring
at the wrong place: a 20-a-second frame grid falls at a different spot in each beat at 128
BPM, and the pattern repeats every eight beats, so it read as accents;
four fixed spots per beat missed the off-beat hat in some beats and not
others, the same way; and a window reaching past a beat's end heard the
next beat's attack, so a part seemed to start a beat early. Pure test
tones also beat against each other in patterns that repeat every few
beats, which is why accents need a clear lead.

**Gaps.** 4/4 only; section names come from loudness alone,
so a loud verse reads as a drop. Beat This! (MIT) remains the upgrade for
downbeats in real music.

## Normalize loudness

`src/lib/analysis/loudness.ts`, CapCut's "Normalize loudness" measured the
broadcast way (ITU-R BS.1770 / EBU R128, [[AI and automation]] §2.10).

1. **Measure.** The clip's source window streams through a meter at the
   source's own rate and channels (nothing is held but one number per
   100 ms): K-weighting (a +4 dB shelf above ~1.7 kHz and a 38 Hz
   high-pass, coefficients computed for any rate as libebur128 does; at
   48 kHz they equal the standard's table), mean square per 100 ms,
   400 ms blocks overlapping 75%, an absolute gate at −70 LUFS and a
   relative gate 10 LU under the mean. Channels are summed; **mono counts
   twice** because it plays on both speakers — the same reading as
   `ffmpeg -af ebur128=dualmono=true`.
2. **Set the volume.** `target − measured` dB, held back so the true
   peak (4x oversampled, `src/lib/analysis/truePeak.ts`) stays under its
   ceiling, −1 dBTP or ATSC's −2 at −24, and within the inspector's
   −60…+12 dB. All selected clips in one undo step ("Normalize loudness
   of 2 clips"). `spec` (online, ebu_r128, atsc_a85) names a delivery
   spec's target and ceiling
   ([[ADR-061 Delivery holds the true peak and says whether it passes]]).

| Option | Default | UI |
|---|---|---|
| target | −14 LUFS | Social −14, Podcast −16, TV (EU) −23, TV (US) −24 |
| peak ceiling | −1 dBTP (true peak); −2 at −24 | — |

Measured: the fixtures read −14.17 and −14.63 LUFS where ffmpeg's
`ebur128` reads −14.2 and −14.6; a stereo clip normalized to −16 and
exported measures −16.0 LUFS in ffmpeg.

**Gaps.** Surround weights (1.41 on the rear pair, no LFE) need the
channel layout; clips with volume keyframes are skipped; track volume and
a clip's filters, echo and reverb are not taken into account (each clip
is measured alone, through its compressor): `measure_loudness` reads the
mix as it exports.

## Auto ducking

`src/lib/analysis/duck.ts`. Select the music; every other clip with sound
that plays with it (not muted or disabled) is listened to for speech with
the silence detector above (speech = wherever it finds no silence). The
music then gets **volume keyframes** — editable afterwards in the keyframe
panel, unlike CapCut's ducking, which is a switch you cannot shape:

- down by the depth (Light 6, **Medium 12**, Strong 18 dB; guides put
  music 10–15 dB under dialogue) from 0.1 s before each stretch of speech
  (attack, so the first word is clear) to its end;
- back up over 0.4 s (release);
- pauses shorter than attack + release + 0.6 s stay ducked, so the music
  does not pump between sentences.

Existing volume keyframes on the music are replaced, in one undo step
("Duck under speech"). Measured on the fixtures: four 1.6 s bursts of
speech every 3 s give four dips, −12.00 dB inside speech and 0 dB in every
pause, and the exported music is 12.0 dB quieter under speech than in the
pauses.

**Gaps.** Every other audible clip counts as speech, music included; a
speech/music classifier is the upgrade. One depth for the whole clip.

## Stabilize

`src/lib/analysis/camera.ts` (measuring), `src/lib/analysis/stabilize.ts`
(smoothing), `src/engine/camera.ts` and its worker ([[ADR-170 Stabilization
steadies shift, roll and zoom inside the clip's frame]]). CapCut's Stabilize
(Video > Basic, or the AI tools card).

**Measuring.** Every frame of the clip's source range is read as gray, 512
pixels on its long side. The most textured point of each 32-pixel cell is
followed into the next frame (Lucas and Kanade, four sizes, coarse to fine),
and the one shift, turn and zoom that most points agree on is the camera's:
random sample consensus, then ten rounds of a fit in which each point counts
by how exactly it can be placed, how well it agrees, how near the picture's
edge it is (a subject stands in the middle) and how well its part of the
picture has followed the camera so far. Where nothing
agrees (a cut, a flash) the path breaks, and each side is smoothed alone.

**Smoothing.** The camera's place, roll and zoom are smoothed over time
(Least cropping 8, **Recommended** 20, Most stable 45 frames at 30 fps,
scaled to the footage's rate), and each frame stores what puts it on the
smooth path, with the least zoom that covers the frame at every one, capped
per level (8, 15, 30%). A path that needs more is held at the cap and
smoothed again, 24 times over, so it slides along the limit instead of
bumping into it.

**Drawing.** The correction is part of the layer's source in the render plan:
the shader reads another part of the source frame, so the clip's own edges,
crop, masks, border and keyframes stand still, and preview and export agree.
Corrections are looked up per source frame, by its own time where a phone
varied its frame rate, never blended: shake can reverse every frame.

On synthesized shake of 12 px, 2 degrees and 2% (1280 x 720), what is left at
the picture's corners fell from 13.7 px to 0.3; shifting alone left 12.4.
`scripts/drive/stabilize.js` measures it in the rendered viewer and checks
the edges of every exported frame.

**Gaps.** One motion for the whole picture: a rolling shutter's skew and
parallax remain. Where too little background shows to tell a turn (a face
before a bare wall, in noise), only the shift is steadied. The analysis
covers the clip's range; lengthening the clip later needs Stabilize again.

## Deflicker

`src/lib/analysis/flicker.ts` ([[ADR-185 A picture is repaired from its own
frames, inside its own frame]]). Video > Basic, or the AI tools card. Every
frame of the clip's source range, and of 5 seconds past either end, is read as
gray, 64 x 36, in 144 patches. The
light's change from one frame to the next is the median change of the patches,
so what moves has no say. The sum of the changes is smoothed over about a second
and each frame gets the gain that puts it on the smooth path. Cuts, from the
scene detector (on pictures brought to the same light), start over; light more
than a fifth off the path (a flash, a lamp) is left, unless it swings that far more
than six times in two seconds. Under 0.3% of flicker the clip is not touched. The
answer has `flicker_percent`, `left_percent` and `flashes`.

**Gaps.** One gain for the whole picture: the bands a rolling shutter draws under
mains light stay. Lengthening the clip by more than 5 seconds needs Deflicker
again.

## Hide faces

`src/lib/hideFaces.ts`, `src/lib/facesShown.ts`, `scanFaces` in `src/engine/faces.ts`,
`src/engine/faceCover.ts` ([[ADR-183 Faces are found, not guessed]]). AI tools card,
`hide_faces`. What the clips of a file show of it, and a second past their ends, is read
once, and all of a photo or a GIF; eight to ten times a second, and on the first and the last
frame of each shot, YuNet looks for faces at 960 and at 320 pixels. Where a face of one look
is not within its own width of any in the next, or the other way round, every frame between
the two is looked at (`strays`). The finds of a shot are linked by how near and how alike in
size they are. Where two could be either, both paths end and new ones begin, so that no path
goes from one person to another. Between the end of one and the start of the next, all the way
from the one to the other is covered, over up to 1.5 seconds without a find. A path is
held 0.4 seconds past both
ends, 0.2 of them over a cut (up to 1.5 when a face is found again where it was), as what
looks like one can be a blended frame. Where the
pictures just before and after a cut are alike but for their light (`likeness`), it was a
flash and is none. Each face becomes an oval by source second, over all it passes in 0.15 seconds before and
after and larger while it is not found, kept on the media file (`Asset.hideFaces`) with the
seconds that were looked at and what the file held then (`contentOf`, as footage search knows
a file); the store keeps every import of one file on the same record. `checkHidden` compares
that with the file when a project is opened, before the Check and before an export, and not
while playing.
The engine paints the covers on each frame as it comes out of
the decoder, before anything else is done with it. The answer has `faces`, `covers`,
`none_found`, `maybe` and `bare_exports` (still in the queue from before); `uncover` takes covers off by name, `off` shows every face again.

**Gaps.** It misses faces: turned away, cut by the edge, small, dark, partly covered; for
those there is an adjustment layer with a blur and a tracked mask. It covers some things
that are no face. It takes about twice the clip's length. Videos only, not photos.

## Tracking

`src/lib/analysis/track.ts`, `src/lib/follow.ts`, `src/state/tracking.ts`.
CapCut's Tracking (Text/Sticker > Tracking there; Animation > Tracking
here): select a title, sticker or picture over a video, *Pick subject*
puts a yellow box on the viewer, drag it onto the subject and size it,
then *Track*. The video under the layer (the main track's first) is
decoded from the playhead to the end of the shorter clip as 320 px wide
gray frames; the box's pixels are matched by normalized cross-correlation
in a window around their last place (sub-pixel by a parabola through the
peak). The path becomes the layer's position keyframes, smoothed and
thinned to a handful ([[ADR-054 Tracking writes position keyframes]]).
Measured by the drive on `person-pan.mp4` (the photo slides one source
pixel a frame): 60 frames later the title had moved 0.0614 of the canvas
for 0.0625, and kept 5 keys.

**Grow with it** and **Turn with it** (`size`, `turn`) read the subject's size and
angle as well ([[ADR-186 A pinned title can grow with its subject, and a dissolve ends
the shot]]). A cut or a dissolve in the video ends the path.

**Gaps.** Forward only; reversed and frozen clips are refused. Moving the followed video later does not move
the pin: track again.

## Auto reframe

The AI tools card (and `auto_reframe`): pick 9:16, 1:1, 4:5 or Keep, then
Reframe. The canvas takes the shape with its short side kept, and every
selected clip, or every one on the main track, fills it on its subject
([[ADR-164 Auto reframe finds the subject by itself]]). Four small frames a
second are looked at (two past 12 s). `src/lib/analysis/subject.ts` scores
what stands out in each: color walled off from the border, the unusual
detail, skin's hue, and what moves apart from the camera. Where there are faces they
lead instead of all that ([[ADR-183 Faces are found, not guessed]]). The path through
the shot pays for every pan, so a still subject gets a still frame;
`src/lib/autoFrame.ts` thins the path to a few keys on a smooth curve. Hard
cuts inside a clip are found to the frame, and burned-in bars are left out.

With a box, the tracker above follows what is in it instead: Animation >
Tracking > Keep subject centered, or `box`
([[ADR-054 Tracking writes position keyframes]]). When its match is lost it
now searches the whole picture for the subject, and the frames between are
bridged. Measured by the drive
on `person-pan.mp4` reframed from 16:9 to 9:16: the picture slid 0.1961
of the canvas in 60 frames for the true 0.1975, with two keys.

Where much of the picture stands out, the frame is pulled to the center, and
stays there when no window holds half of it: the busier the picture, the more
it takes to leave the middle. "high" means a person or something that moves is
in the frame with four fifths of all that stands out.

**Gaps.** Without a face it finds what stands out, not who matters: scenery, a
small figure in the dark and sand (which has skin's hue) can fool it. On busy
pictures without one it is no better than a center crop. Of two sharp faces the
larger leads, whoever speaks. It says "low" or "medium" on
most of those ([[Finding the subject 2026-12-24]] has the
numbers). One subject at a time: of two that do not fit, it keeps the
stronger and says where the other is. The box tracker still does not see
cuts, so split scenes before using a box.

## Sync audio

`src/lib/analysis/sync.ts`, `src/lib/project/sync.ts`. CapCut's Sync
video and audio, Resolve's Auto Sync Audio > Based on Waveform,
PluralEyes: select a separately recorded sound (a lav, a recorder) and
the video it was recorded with, right-click, *Sync audio by waveform* (or
*Sync audio and mute camera sound*); the AI tools card does the same for
the selected audio clip and the selected video, or the video with sound
that plays with it longest.

Both clips' source windows are decoded to mono at 4 kHz. Two microphones
hear one take differently (gain, EQ, noise, room), so the samples are
not compared; their onsets are: each sound becomes the mel-band spectral
flux envelope of Beat markers (40 bands, a 64 ms window every 10 ms),
which drops a gain or a static EQ because each is a constant per band in
the log. One FFT cross-correlates the two envelopes at every lag where
they overlap by a second or more; each lag is normalized over its own
overlap and scaled by the square root of how much of the shorter sound
it covers, and a parabola through the best lag refines it between
frames. The first frames do not count: a window filling up at the start
reads as an attack, and every pair of sounds would match there.

**Confidence is the margin, not the peak.** At its best lag an unrelated
sound still scores 0.13 to 0.28 (speech against speech, music, a steady
tone); a true match 0.5 to 0.93, and over a short overlap the best wrong
lag rises with it. What separates them is how far the best lag stands
above the best one at least 0.15 s away: 0.46 to 0.74 for one take (0.32
with only a third of it overlapping, in the unit test), 0.00 to 0.06 for
every unrelated pair of fixtures. Below 0.15 the tool refuses
("The two sounds don't match clearly enough to sync"), as it does for a
sound that repeats (a click track matches every beat equally) and for a
video without sound of its own.

**Exact, not to the nearest frame.** A clip starts on a whole frame, so
rounding the start would leave up to half a frame (17 ms at 30 fps). The
command `sync_to_clip` starts the clip on the nearest frame and moves its
in-point by the rest. Sound before the timeline's start (the recorder ran
before the camera) is trimmed off the head, a taken spot puts it on a
new track below, and *mute camera sound* sets the video's volume to 0
(its volume keyframes go). One undo step ("Sync audio").

Measured by `scripts/drive/audio-sync.js` in Edge on `sync-camera.mp4`
(thin, roomy AAC) and `sync-lav.wav` (warm, quieter, pink noise; started
1.37 s earlier): offset 1.3692 s, 0.8 ms early, confidence 0.74, 0.24 s
for 12 s of camera against 19 s of lav. On the same files decoded by
ffmpeg (Node), a 3 s piece of the camera found its place in the lav, and
in ten minutes of noise around it, 1.2 ms early (confidence 0.54, 0.47).
The unit tests hold 2 ms with gain, EQ, echoes and noise (5 ms in heavy
noise).

**Gaps.** One constant offset: a recorder whose clock drifts (a few
milliseconds a minute on cheap ones) slides out of sync over a long take
(fit the drift from several windows). Only the clips' windows are
searched, so a trimmed audio clip must still cover the take. Both clips
need the same constant speed, forward. Clips on the main track are not
moved (the magnet would close the gap back): sync the other clip to them.
The match runs on the main thread: 0.4 s per ten minutes of recorder
(measured in Node).

## Reduce noise

CapCut's Reduce noise and Isolate voice, Premiere's Enhance Speech, Resolve's
Voice Isolation. **Take out** chooses what goes and **Strength** how much of it
(Light 0.5, **Medium** 0.75, Strong 1):

- **Background** (the default): everything but the voice, also what changes:
  traffic, crowds, clatter, wind, rain, music.
- **Voice**: the opposite, the background without the voice, for dubbing over a
  scene.
- **Hiss, hum**: only what never changes. Music and other sounds stay, and
  nothing is downloaded.

The first two run DeepFilterNet3 (`src/lib/analysis/voice.ts` around the network
in `engine/denoise.worker.ts`), 9 MB from Hugging Face on first use, then
offline. Why that model, how it was measured against the others and what it does
to clean speech, music and captions: [[ADR-184 Reduce noise keeps the voice,
whatever is behind it]]. In short, at Strong, over speech in twelve kinds of
noise:

| Voice over noise | Before | Hiss, hum | Background |
|---|---|---|---|
| 0 dB (as loud) | -1.6 dB, PESQ 1.08 | 2.2 dB, 1.20 | **10.7 dB, 1.85** |
| 5 dB | 3.4 dB, 1.15 | 7.5 dB, 1.43 | **14.0 dB, 2.27** |
| 15 dB | 13.4 dB, 1.67 | 16.9 dB, 2.27 | **20.1 dB, 3.17** |

(The first number is SI-SDR, how far the voice stands above everything that is
not the voice; PESQ rates how it sounds, 1 to 4.6.)

- **Medium leaves a quarter** of what it takes out, 12 dB down. It sounds more
  natural than silence between the words, and captions read it best: with
  the voice as loud as the noise Whisper gets 12.7 % of the words wrong, against
  16.8 % before and 18.4 % at Strong.
- **Nobody speaking.** Music and ambience come out nearly silent. The app then
  says that hardly any voice was found, and to use Hiss, hum.
- **Long clips** go through in blocks of 20 seconds, each hearing the four
  seconds before it, so nothing is ever whole in memory. Hiss, hum still reads
  the whole clip first.

**Hiss, hum** (`src/lib/analysis/denoise.ts`) is a spectral gate, as Audacity's
Noise Reduction: 2048-point frames at a quarter hop learn
the noise's spectrum from the quietest tenth of the frames wholly inside
the audio (edge frames are part zero padding and would always look
quietest, which halved the measured noise and the reduction in the first
version). Each frame then keeps a frequency in proportion to how far it
stands above that noise (the strength sets how far above, and
what a noise-only frequency keeps: 1 − 0.9 × strength), smoothed over
three bins and over time (open at once, close slowly) so it does not
warble. Measured in the unit test: hiss in the pauses drops by more
than 9 dB while a tone keeps over 85 % of its level.

Hiss, hum learns one answer from the channels' mix and applies it to both
sides; the network cleans the sum and the difference of the sides, each on its
own, so a voice in the middle is found under any noise around it. Surround
sound is folded to stereo as it plays: the center, where a film's dialogue is,
and the surrounds 3 dB down in the sides, without the subwoofer.

Either way the clip then plays a new WAV of exactly its source window
("name (noise reduced).wav" or "(voice removed)"), sample for sample, and
keeps everything else it had: volume, fades, EQ, filters, pitch and keyframes.
A video's own sound is extracted to an audio clip first, as CapCut does, so the
picture keeps its file; the two stay linked and move together. A video whose
sound is muted is refused, since its sound is elsewhere. One undo step
("Reduce noise").

**Gaps.** Someone else talking nearby is a voice too, and stays in part. Echo is
not taken out. Clips with a
speed curve or reversed sound are refused. **Filler words** ("um", "uh")
are not offered: Whisper, our caption model, leaves most of them out of
its transcripts, so a remover built on it would miss them.
## Remove background

CapCut's Video > Remove BG > Auto removal: the person (or the main subject)
stays and everything behind them shows the tracks below. The inspector's
Video tab has it as the **Remove BG** sub-tab, with Chroma key under it,
and the AI tools tab has a card for it.

- **Model** ([[ADR-032 Remove BG runs ormbg on WebGPU, MediaPipe on WASM]]):
  ormbg (1024², Apache-2.0, 88 MB) where WebGPU has fp16 shaders, else
  MediaPipe Selfie Segmentation (256², Apache-2.0, 0.5 MB). It is
  downloaded on first use with its own progress stage and works offline
  after that. If ormbg cannot run on the GPU, the light model takes over
  and the toast says so.
- **Once per clip** ([[ADR-033 Mattes are made once and stored as grayscale video]]):
  the clip's source window is decoded at the model's size, each frame runs
  in `src/engine/matte.worker.ts`, and the mattes are steadied over time.
  A per-pixel median of three frames removes one-frame pops with no lag;
  then changes under 24/255 are held back by up to 60%, which damps edge
  shimmer without ghosting a moving edge (`src/lib/matte.ts`). The result
  is encoded as a grayscale MP4 stored like imported media. The clip
  references it as `cutout` ([[Project format]]); preview and export read
  it beside the source and multiply it into alpha.
- **Switch behavior**: On makes the matte, or reuses one that covers the
  clip (its own, a split half's, or one made this session). Off keeps it,
  so On again is instant. A clip trimmed past its matte shows those frames
  whole and the inspector offers **Update**.
- **Measured** in Edge on 2026-10-16 (bg-removal drive; the fixture is a
  CC0 portrait panned one pixel a frame, `person-pan.mp4`): 180 frames in
  15 s with ormbg on WebGPU (13 fps), or 3.4 s with MediaPipe forced onto
  WASM (75 fps). The first use added a 3 s download. Both models got every
  scored face, jacket, foliage and column point right, and the viewer,
  an exported still and the rendered MP4 agree point for point. Playback
  with the matte dropped no frames. While ormbg worked, the longest gap
  between animation frames was 75 ms.
- **Limits**: ormbg is trained on people. It handles one clear object (an
  apple, a cat, a teapot) but not a scene without a subject. MediaPipe
  finds people only.
- **Text behind the subject** (agents: `text_behind_subject`) reuses the
  same matte: a silent copy of the video with the matte on goes on a track
  above the titles, grouped with the original (no canvas fill, which would
  cover the titles), as one undo step (`src/lib/ads.ts` putBehindSubject).
  The text-behind drive measured the light model headless: 13 to 15 s with
  the first download, the title's yellow gone over the jacket and kept
  beside the face. A photo has no matte video: the model runs on it once
  and the cut-out is a new PNG with transparency (`cutOutImage` in
  `src/engine/cutout.ts`), drawn above the title like any picture. With the title hidden, the copy over the original
  changes no pixel by more than 3 of 765: the matte's edges add no fringe.
  The copy sits above the titles, so above a grade kept under them: it
  takes that grade (look, sliders, LUT, effects) as its own, and the answer
  says where the copy went and what it took. check_project and
  export_versions render the title alone and the copy alone to measure how
  much of the letters the subject covers; from 25% a version shows the
  title in front ([[ADR-103 Checks see inside compounds, and versions refit cards, scrims and titles as the check judges them]]).

## Voiceover: pauses, finish and review

The voice model (Kokoro-82M) reads a line whole; what follows is sample
math on its output (`src/lib/voiceScript.ts`, `voiceTake.ts`,
`analysis/speech.ts`, `voiceReview.ts`; [[ADR-083 Voiceover lines are directed in the script and keep it]],
[[ADR-084 Voiceover is read at full precision and finished like a recording]],
measurements in [[Natural voiceover 2026-10-19]]).

**Finding the voice's pauses.** A 10 ms RMS envelope in dBFS. Speech is
any window louder than 35 dB under the line's loud part (its 90th
percentile window). A pause is a *dip*: windows 28 dB under the loud part
lasting 0.12 s, or 0.06 s when 38 dB down. Kokoro's pause at a short
sentence's end is often an 80 ms dip to -67 dBFS rather than silence;
stop consonants' closures (30-90 ms) are shallower or shorter.

**Matching pauses to the script.** Each comma, colon, semicolon, dash and
sentence end inside the line is placed by its share of the letters before
it; each dip by its share of the voiced time before it (pauses of 0.1 s
or more taken out). An in-order alignment (dynamic programming) pairs
them, each pair scoring the dip's length (up to 0.4 s) less the distance
between the shares, within 0.2; the best total wins, so a long pause a
little off (words before a pause are drawn out) beats a short closure
right on the place.

**Setting a pause's length.** The matched dip keeps its first and last
40 ms (the decay of the word before, the lead-in of the word after), each
faded over half that, and its middle is replaced by silence of the right
length, or cut out. The words are the same samples. A mark that matched
no dip reads the line as two parts at that boundary (the first ending on
a comma) and joins them with exactly the mark's silence between the
speech, cutting quiet ends shorter when they already exceed it.

**The natural finish.** Low cut (RBJ high-pass, 80 Hz, Q 0.707) and
presence (RBJ peaking, 3.5 kHz, +2 dB, Q 0.9); trim to the speech with a
60 ms lead-in and a 200 ms tail; gain to -23 LUFS (BS.1770, mono)
holding the sample peak under -1 dBFS; pink room tone (Paul Kellet's
filter, seeded by the line's text) at -72 dBFS RMS added under the whole
take; raised-cosine fades of 12 ms in and 30 ms out.

**Landing a pace** ([[ADR-096 A voice's pace, a song's grid and a mix's balance are measured where they apply]]).
With no speed given, a line aims at the middle of its band (narration
2.3-2.8 words a second over its speech, unless asked otherwise). The
first read's speed is guessed from its syllables at Heart's 4.6 a second
at speed 1, less the pauses the finish will set; the read is measured
(first word to last, after the finish's pauses) and read again at
speed x voiced / wanted, where voiced is the span less the pauses set to
a length (they do not scale with speed) and wanted is words / aim less
the same pauses. Up to three reads, speeds 0.6-1.3, the read nearest the
band kept; the audio is never stretched.

**Hearing it back.** Whisper (`whisper-base.en_timestamped`) on each
clip's own file at 16 kHz. The script and what was heard are lowered to
words (punctuation out, numbers spelled, % and & said) and aligned by edit
distance in which up to three words on either side may match when they
run together ("open frame" = "openframe", "m c p" = "mcp"); neighboring
differences merge, and one short word a letter off is minor. The script
is compared as written and as respelled for the voice; the closer wins.
Pace is words, and syllables (vowel groups, silent e and -es/-ed
handled), over the speech span and over the clip, judged in words a
second against the line's band (a miss beyond a tenth of the band's edge
fails; within it, advice); syllables only catch long words rushed (over
5.8 a second). Pitch is YIN (40 ms windows, 60-400 Hz, threshold 0.15)
with windows more than 1.8 times off the median dropped as octave
errors; the range is the 10th to 90th percentile in semitones. Loudness
and true peak come from rendering the voice's track alone over the line
from its first word to its last as export does (`measureMix`), and the
margin over the music from the music tracks alone over the same span
(the line window). A fix for a thin margin is `duck_under_speech
min_line_lu` 10, the music's current dip kept as the least.

## In the app and for agents

- **Panel:** the library's *AI tools* tab (`src/components/AiToolsTab.tsx`).
  A banner names the selected clip; each tool card says what it needs,
  opens its settings in a small popover, shows progress with a cancel
  button while it runs, and keeps its last result ("Removed 4 silences,
  4.9 s shorter"). *Auto captions* opens the Captions tab; *Auto reframe*
  reframes for real now (below). *Tracking* sits in the pinned layer's
  Animation tab, not here, since it starts from the layer.
- **One undo step per run**, labeled with what happened ("Remove 4
  silences", "Split into 5 scenes", "Mark 43 beats"), built from the
  registry commands `cut_ranges`, `split_at_times` and `add_markers`
  ([[ADR-019 Smart edits compile to commands, one undo step]]).
- **Automation:** `window.videoEditor.analyze.silences | scenes |
  beats(clipId?, options?)` return results in source seconds without
  editing ([[ADR-017 Analysis edits take source seconds]]);
  `window.videoEditor.ai.removeSilences | splitScenes | markBeats` analyze
  and apply. Omitting `clipId` uses the selected clip.
  `ai.normalizeLoudness(clipIds?, { target })` takes a list and returns
  each clip's measured LUFS, gain and whether the peak held it back;
  `ai.duckUnderSpeech(clipId?, { depth })` returns the dips and keys made.
  `ai.reduceNoise(clipId?, { strength, remove })` (`remove`: background,
  voice or steady; unset, always 0.75 and background, whatever the card is set
  to) returns the new file and clip and what it `removed`.
  `ai.stabilizeClip(clipId?, { level })` and `ai.deflickerClip(clipId?,
  { off })` stabilize the picture and even out its light.
  `ai.hideFaces(clipId?, { style, uncover, off })` covers the faces it finds in
  the clip's file and says where it found none.
  `ai.syncAudio(clipId?, { videoId, muteCamera })` syncs an audio clip to
  a video by waveform and returns the offset, confidence and new place.
  `ai.removeBackground(clipId?)` makes (or reuses) the matte and turns it
  on, returning the frames, speed, model and device, or `cached: true`;
  the `set_background_removal` command turns an existing matte off and on.
- **MCP:** the same ten as tools for external agents — `remove_silences`,
  `split_scenes`, `mark_beats`, `normalize_loudness`, `duck_under_speech`,
  `reduce_noise`, `stabilize_clip`, `hide_faces`, `sync_audio`, `remove_background`
  (snake_case options; unset ones keep the panel's defaults, except
  `reduce_noise`'s, which are its own) — and
  `analyze_music` (`ai.analyzeMusic(clipId?, { markers })`).
- **Epic edit:** an agent makes a beat-synced montage with
  `analyze_music` (markers bars and drop), `fit_music` (`drop_at`, before
  cutting), `cut_to_beats`, `add_beat_hits`, `set_speed_ramp`,
  `add_cinematic_bars`, `add_sound_effect` with `end_at` (a riser into a
  cut) and `fit_music` again to end on a bar ([[Features]], Epic edits).
  `scripts/drive/epic-edit.js` does all of it through MCP calls alone and
  checks every cut lands within a frame of a true beat.
- **Proof:** `scripts/drive/ai-tools.js` runs every tool on fixtures with
  known answers (`node scripts/make-fixtures.mjs`) and once through the
  panel. Measured in Edge on 2026-10-14: silences exactly 1.7–2.9, 4.7–5.9,
  7.7–8.9 and 10.7–12 s (4.9 s removed, video and its sound cut together);
  scene cuts on the exact frames (2.5, 5, 8, 10 s) with both detectors,
  360 frames analyzed in about 0.7 s; 128 BPM with all 43 beats within
  5 ms.

## Decoding

`src/engine/analyze.ts` opens its own mediabunny Input per job (playback
decoders never move), decodes only the clip's source window, and keeps
only what the algorithm needs ([[ADR-018 Local analysis is our own signal
processing in the webview]]):

- **Audio:** channels averaged to mono, resampled by a box filter (each
  output sample is the mean of the input samples in its slot) to 16 kHz
  for silence and 22.05 kHz for beats.
- **Video:** every frame drawn 128 px wide by mediabunny's `CanvasSink`,
  converted to HSV, scored against the previous frame, then dropped.

**AAC priming (measured).** AAC encoders put 1024 samples of priming
before the audio; an MP4 edit list says to skip them. mediabunny honors
the edit list by giving that first packet a *negative* timestamp
(−21.3 ms at 48 kHz, −23.2 ms at 44.1 kHz on our fixtures, video at 0).
Mapping the first timestamp to source time 0, as `media.ts` and
`thumbs.ts` do, puts the priming at 0 and every sound 21 ms late: the
silence edges and beats came out 21 ms late until the analysis decoder
switched to mapping timestamp 0 (or a later first timestamp, for streams
that start late) to source 0. Beat error on the 128 BPM fixture went from
27 ms to 5 ms. The same offset is likely in playback and waveforms.

## Credits: PySceneDetect

The scene detector reimplements, in TypeScript, the algorithms of
PySceneDetect (<https://github.com/Breakthrough/PySceneDetect>), read from
its main branch in October 2026, which is distributed under this license:

```text
BSD 3-Clause License

Copyright (C) 2014, Brandon Castellano

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

The shipped app must carry this notice in its about box or third-party
notices file once that exists.

Playback prepares upcoming video decoders before their cuts (ADR-074).
This improves live review of long-GOP footage; exported frames still use
the same frame plan and source times.

`analyze_music` now reports `drops` in chronological timeline seconds while
keeping `drop` as the biggest rise. Section bounds follow bars or phrases,
and two-bar breakdowns are retained. Drop markers cover every detected drop.

`measure_loudness {by_track: true}` reports every audio track's integrated
LUFS, maximum short-term LUFS and loudness range; `per_second: true` adds
full three-second windows sampled each second (the timestamp is the window
end). Muted or excluded-by-solo tracks report silence. Stems are measured
before master export normalization. When Voiceover and music tracks
exist, `balance` reports the voice over the music in three named windows
(ADR-096): `program` (the integrated difference over the whole stretch),
`speech` (both stems' 100 ms steps over the lines, each from its first
word to its last, taken together) and `per_line` (each line alone: the
lowest, median and highest margin). A line is a voice clip, trimmed to
where its stem sounds within 40 dB of its loudest. Track names supply
roles: Voiceover is dialog; other audio tracks except Sound effects/SFX
are music. This convention is not automatic speech/music classification.

`duck_under_speech {clip_id, voice_above_music_lu: 10}` measures the voice
and selected music clip, chooses attenuation up to 40 dB and measures the
result before applying editable keys, all from one render of each stem
over the lines. It answers depth and the speech window's balance, its
target and whether it met it within 0.5 LU, plus the lines' margins.
`min_line_lu: N` holds every line to N LU: each line (a voice clip's
speech, pauses under a second bridged) gets its own depth, deepened by
what it lacks and measured again (up to four passes); nearby lines share
a dip, the level moving in the pause between them. Without a target,
fixed-depth ducking behaves as before.
