# ADR-168: Masters are encoded by FFmpeg, and exports wait in one queue

2026-12-24. Accepted. Amends [[ADR-161 The encoder is given pixels, not a GPU canvas]]
(color tags) and [[ADR-014 Export is a deterministic frame loop]] (who encodes).
How frames are laid out and sent has changed since:
[[ADR-175 The GPU packs a master's frames as FFmpeg encodes them]], which also
found that the way to FFmpeg was the limit after all.

## Context

Premiere, Resolve, VEGAS and Final Cut hand work on as ProRes or DNxHR, export
a title with nothing behind it, and take several exports at once. We wrote
delivery files only (H.264, HEVC, VP9, AV1), always over the project's
background, one at a time, with the dialog in the way.

## Masters: ProRes 422 HQ, ProRes 4444, DNxHR HQX

**Desktop only, through the FFmpeg the app already finds** (`master.rs`,
`engine/export.ts`). The webview has no encoder for them. The frame loop, the
mix and the `.part` file that is renamed when complete are the ones every
export has.

**Raw RGBA frames go over a WebSocket on 127.0.0.1**, not `invoke`. Rust
answers each message when FFmpeg has taken it, so at most three frames wait.
Measured from the page in a release build with mostly flat frames, so that the
way there is the limit and not the encoder, machine in use:

| Way | 1080p | 4K |
|---|---|---|
| `invoke`, raw body, one at a time | 6.9 fps, 57 MB/s | 2.1 fps |
| `invoke`, three at a time | 10.7 fps, 89 MB/s | 2.7 fps |
| Socket into ProRes 422 HQ | 67.7 fps, 562 MB/s | 19.9 fps |
| Socket into ProRes 4444 with alpha | 67.6 fps | 17.3 fps |
| Socket into DNxHR HQX | 62.6 fps | 11.9 fps |

A whole export of ten seconds of 1080p footage ran at 23.1 (ProRes), 23.4
(4444) and 22.9 fps (DNxHR) against 25.2 for H.264: decoding and drawing are
the limit, not the way to FFmpeg. The socket is bound to loopback, takes one
connection, and wants a random token in its address and the app's own origin.
The protocol is written by hand in `master.rs`; a crate would be a new
dependency for the few parts of it one page needs.

**`prores_aw`, not `prores_ks`**: 88 against 27 fps on 1080p footage with
noise, and closer to the source (58.2 against 54.5 dB). DNxHR HQX has one
encoder, and on the same footage it is the slow one: 14 fps.

**Bits.** The compositor draws at 8 bits and all three are given 10, which
keeps the drawn picture exact through the change to YUV; it adds no detail,
and the dialog says so. Sound is 24-bit PCM.

**Checked** against the viewer's own picture, frames 0, 45 and 89 of 90:
ProRes 422 HQ 55.8 to 60.1 dB, 4444 59.8 to 63.3, DNxHR 55.3 to 60.2, H.264 at
its usual rate 36.7 to 44.3, mean color error 0.02 levels or less in the
masters. Ten flashes and ten beeps are at the same times as in the source, to
the frame and to the sample; 300 frames are 480,000 samples.

## Color: video levels, in every format

Masters are written at BT.709 video levels and tagged so. The other formats
are too since ADR-169, transparent WebM included; before, H.264, VP9 and AV1
were all full range, under a full range tag. HEVC could not be measured here:
this machine's browser does not encode it.

*A trap:* this record first said that H.264 had video levels under a full
range tag. The frames had been read through FFmpeg's `scale` filter, which
converts the range on its own. Read levels with `extractplanes=y`.

## Transparency: straight alpha, asked for at export

**A checkbox in the export dialog** (Background > Transparent), not a project
setting: the same project is delivered both ways, and `Project.background`
keeps its meaning. ProRes 4444 and VP9 in WebM only; elsewhere it is disabled,
and agents get the reason. The dialog's picture shows a checkerboard. The
viewer does not.

**The file holds straight alpha**, which is what ProRes 4444 and WebM readers
expect. Ours is premultiplied, so a shader divides it out. Two things make
fringes, and both are handled there: a clear pixel has no color, and
half-size chroma and compression mix it into the edge, so clear pixels take
the color of the nearest drawn ones. The WebM frames are converted to YUV by
us (`lib/yuv.ts`), since mediabunny's RGBA path loses the color tag.

Checked by laying the file over white, black and blue with ffmpeg and
comparing with what the app draws over the same background (soft shadow, glow,
feathered ellipse, 60% rectangle, sticker, `scripts/drive/export-alpha.js`):

| | PSNR | Pixels over 10 levels too dark |
|---|---|---|
| Frame before encoding | 64 to 80 dB | 0 |
| ProRes 4444 | 59.5 to 60.1 dB | 0 |
| WebM | 46.5 dB | 22 to 40 of 921,600 |
| WebM, clear pixels left black | 44.5 dB | 31 to 46 |

**Limit:** light that is added (a glow brighter than its own opacity) has no
exact straight form. Its alpha is raised until it fits: right over black,
slightly too opaque over white.

## The queue

**One lock, one job registry, one list.** `lib/turns.ts` is the turn every
export takes, queued or not. A queued export is a job (`state/jobs.ts`), so
`job_status` and `cancel_job` already work on it. `state/exportQueue.ts` is
the list a person reads: a button in the title bar, on Home as in the editor.
Home's **Export selected** and `export_projects` go through it.

**A queued export is of the project as it was when it was added.** Later edits
are not in the file, and both dialogs say so. The other choice, reading the
project when its turn comes, would export half an edit. Project documents are
never changed in place (ADR-005), so the snapshot costs nothing.

**One failure stops nothing.** A project that cannot be read or planned is
listed as failed, and the next one runs. Closing the window while something
runs asks once; the second close leaves. The queue is kept between runs of the
app since [[ADR-177 Queued exports outlive the app, and wait to be asked]].

**Found on the way:** Home's Export selected had stopped working: it was tied
to the open project's work, and on Home there is none, so it ended at once
with "signal is aborted without reason".

## Consequences

- `scripts/drive/export-alpha.js` and `scripts/drive/export-queue.js` run in
  the web build. Masters have Rust tests that encode and read back; whole
  exports of them are checked in the desktop app.
- Playwright attached to the desktop app copies every socket frame to itself:
  masters export at half speed and may never answer. See [[Driving the app]].
- `--render` writes masters too, and since ADR-177 a transparent background.
- A second export to a file still being written is refused.
