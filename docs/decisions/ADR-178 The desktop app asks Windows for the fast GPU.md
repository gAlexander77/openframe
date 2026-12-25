# The desktop app asks Windows for the fast GPU

2026-12-25 · Accepted

On a laptop with two graphics chips the desktop app ran on the slow one:
preview, export, optical flow and the models that remove a background. The
compositor has always asked for `powerPreference: "high-performance"`, and
WebView2 gives the integrated chip anyway, for WebGL and for WebGPU. Nobody had
looked: the browser drives start Edge with `--force_high_performance_gpu`, so
every number taken there was the other chip's.

**Decision.** The main window passes `--force_high_performance_gpu` to WebView2
(`additionalBrowserArgs` in `tauri.conf.json`). That setting replaces Tauri's own
arguments, so they are repeated beside it. On a computer with one chip it
changes nothing.

**Measured** in the development build, the same work on each chip of one laptop
(Intel Arc Pro Graphics, NVIDIA RTX 500 Ada with 4 GB), the app started again
for every round, other work running:

| Median (range) | Integrated | Fast |
|---|---|---|
| 1080p export, 10 s, blur, glow and a title | 5.5 s (4.6-6.5) | 3.7 s (3.3-4.7) |
| 4K export, 5 s, four blurred layers | 11.7 s (9.7-12.7) | 7.3 s (6.4-10.3) |
| Remove background, frames a second | 2.3 (1.7-2.8) | 4.2 (3.9-4.5) |

On the fast chip `viewer-compare` plays in real time, which it did not in the
desktop app before, and `export-intact` finds no damaged frame.

**What it costs.** Battery: the fast chip is awake while the app is open, as with
any editor. Its memory is its own and smaller than what the integrated chip may
borrow; four 4K layers with a blur each fit in 4 GB.

**When the GPU goes away.** A driver that resets, or runs out of memory, takes
everything on the chip with it. The viewer then stayed black until the app was
started again, whichever chip it was on. Now:

- The viewer and the source monitor keep their canvas and start their renderer
  again when the chip is back. The still a frame is compared with is gone, so
  that comparison ends.
- What was drawn here and not decoded from a file is empty afterwards: titles,
  timeline pictures, a compound clip's strip. One signal (`onGpuLost`) has each
  cache forget them, and 2D canvases (the ruler, the meter, curves) are painted
  again when the browser says they were emptied.
- Drawing on a lost chip is an error, so an export, a GIF or a still stops and
  says why. The browser draws nothing and reports nothing, and a GIF was
  finished with empty frames and called done.
- Browsers refuse WebGL to a page that lost the GPU twice in two minutes, until
  it is loaded again. That guards against hostile pages, and this window only
  ever shows the app, so it passes `--disable-domain-blocking-for-3d-apis` too.
  In a browser, a viewer that is still empty after ten seconds says so and
  offers to reload.

`gpu-lost.js` ends the browser's GPU process twice and compares the viewer, the
ruler, both kinds of strip, the meter, a scope and the source monitor with what
they showed before.

**Limits.** Microsoft does not promise that WebView2 will keep a Chromium switch:
if it goes, the app is as fast as before and nothing breaks. Two builds of the
app with different arguments cannot be open at once on the same data folder, as
WebView2 refuses the second. Preferences can give the battery back
([[ADR-180 Saving battery is a choice made before the window opens]]).
