# History — how this got built

A narrative log of each build round with its intent, for archaeology that
`git log` is too terse for. Newest last.

## 2026-10-13

- **Project created** — the owner asked for "a modern CapCut" with VEGAS
  Pro and Premiere depth, desktop and web, AI features and automation
  pipelines, dark UI with clean animation, built the way TermHQ is built.
  Stack and conventions carried over unchanged from TermHQ
  ([[ADR-001 Tauri v2 and React, the TermHQ stack]]).
- **Research round** — five parallel research passes before any engine
  code: CapCut's desktop UX, pro NLE depth, the browser media stack, Tauri
  media plumbing, and AI/automation. Each landed as a note in `research/`.
- **The core, test-first** — integer-frame time with SMPTE drop-frame
  ([[ADR-004 Timeline time is integer frames]]), the project document and
  its trust boundary (`normalizeProject` lets agents write minimal JSON),
  keyframes by parameter path, and every trim mode as a pure op with exact
  frame tests: split, overwrite/insert, ripple delete, ripple/roll/slip/
  slide, speed, freeze, detach audio. CapCut's magnet and *linkage* became
  one `settle()` step every edit path runs through, after realizing that
  without linkage a ripple strands every title on the wrong shot.
- **Agents first** — the owner asked that the product be ready for MCP-
  driven agents and generative models like CapCut's Seedance, so the command
  registry with JSON Schemas came before most UI
  ([[ADR-006 Every edit is a named command with a JSON Schema]]).
- **Desktop first, all local** — the owner's direction mid-round: desktop is
  the product, the web build a client-only subset, all compute on the
  user's hardware ([[ADR-003 Desktop first, one build, a platform seam]]).
- **The engine** — mediabunny decode cursors, a WebGL2 compositor with
  premultiplied alpha and 19 effects / 20 transitions / 17 looks, Web Audio
  scheduling on the audible clock ([[ADR-002 The media engine lives in the
  webview]]). CapCut's palette and in-app shortcut list were adopted from the
  research's pixel samples so CapCut users feel at home.
- **The editor** — library, viewer with on-canvas handles, timeline (snap,
  magnet, linkage, preview axis, blade, marquee, Alt-drag duplicate), the
  inspector to CapCut's tab matrix, autosave and a home screen.

### Lessons paid for in this round

- **Exact-edge frame lookups land one frame early.** Containers stamp frame
  59 at 30208/15360 s, two ulps after 59/30; MKV rounds to milliseconds.
  Center sampling fixed 1x but hit source boundaries at 2x. The answer is a
  quarter source-frame past the edge (`plan.ts`). Found only because the
  framecode fixture encodes each frame's number in pixels
  (`scripts/drive/framecode.js`): visual checks would never have caught it.
- **Never `loseContext()` on unmount.** React StrictMode mounts twice and a
  canvas returns the same, now dead, WebGL context — every shader compile
  then fails with a `null` info log.
- **Global CSS must load before component CSS.** Importing `App` before
  `app.css` let `.btn` silently beat component rules of equal specificity.
- **`getOutputTimestamp()` can come from another time base** (headless, no
  audio device: `performanceTime` 0). Sanity-check the audible clock
  against `currentTime` or playback jumps to the end.
- **A grid item's intrinsic height beats `aspect-ratio`.** Portrait
  thumbnails stretched their 16:10 cards; absolutely placed images fix it.
- **Shared Playwright browser:** research agents must not use it (the owner's
  rule, and it collided with product checks). Parallel agents use
  playwright-core with the system Edge instead.

## 2026-10-14

- **Parallel rounds in worktrees** — after the core landed, agents built in
  their own worktrees under `<worktrees>\video-editor\` and were
  merged one by one:
  - **Desktop platform** — the desktop build stopped borrowing the web
    platform: media by id over a `media:` protocol, projects as JSON files
    Rust saves atomically, exports as positional writes into a `.part` file,
    OS drops by path, FFmpeg proxies for what WebCodecs cannot decode, and a
    real CSP ([[ADR-010 Desktop media is served by id over a media protocol]]
    to ADR-013).
  - **Export** — a deterministic per-frame loop on a private canvas, sound
    in 10 s offline windows, codecs by what the device can encode, AAC delay
    measured per device (0 native vs 1024 WASM), `render()` for automation,
    CapCut's export dialog; proved frame-exact and sample-synced by
    `scripts/drive/export.js` (ADR-014 to ADR-016).
  - **Local AI tools** — remove silences, split scenes, beat markers from
    our own signal processing, one undo step each ([[AI tools]], ADR-017 to
    ADR-019).
  - **Shortcuts panel** — written by Codex (GPT 6.1); its sandbox could not
    write the main repository's `.git`, so the commit happened here.
- **MCP and Copilot** — the protocol as one pure handler over the command
  registry, with `preview_frame` so agents see their own work
  ([[ADR-008 MCP is a handler over the command registry]]); an in-app
  Copilot driving it with a model on this machine (Ollama / LM Studio).
- **Canvas fill** — CapCut's blurred or colored fill behind letterboxed
  clips.
- **Pro color** — HSL, curves, color wheels and .cube LUTs in Lumetri's
  order, plus waveform, parade, vectorscope and histogram scopes, proven
  against a CPU reference on color bars by `scripts/drive/color.js`
  ([[ADR-020 The grade lives in adjust, in Lumetri's order]] to ADR-022).
- **Stickers, templates and truthful previews** — about 140 local
  stickers rendered to PNG image assets, 16 word-art looks and 12 animated
  title templates built from ordinary clips, and library cards drawn by
  the real compositor — which showed that every wipe ran backwards
  ([[ADR-025 Stickers and templates are ordinary clips]],
  [[ADR-026 Library previews are drawn by the engine]]).
- **Speed ramps and reverse** — CapCut's Curve speed with presets and a
  graph, exponential between points and anchored to clip frames so trims
  keep the ramp; reverse from backward GOP windows (1.3–2.9 ms a frame
  instead of 26–57 ms per backward seek); pitch kept by WSOLA or let go
  like tape; every frame of a ramp and a reverse proven by framecode, and
  a reversed export reads 299 down to 240 frame for frame
  ([[ADR-027 Speed curves are exponential and anchored to clip frames]],
  [[ADR-028 Reverse and retimed sound are made in the engine]]).
- **UX audit** — a first-time CapCut user's walk at five window sizes:
  38 ranked findings in [[UX audit 2026-10-14]], 23 fixed (viewer fit,
  narrow windows, phantom inspector edits, keys on sliders and on Home,
  holding the last frame, keyboard and on-screen menus, Media lists every
  import, contrast, tooltips).
- **Typing on the canvas** — double-click a title or caption, or press
  Enter, and type where it sits: an invisible text field rides on the
  engine's own text, measured within a pixel line by line; the inspector's
  Text box became live too, and each session is one undo step
  ([[ADR-030 The canvas text editor is a transparent textarea over the engine's text]],
  [[ADR-031 Typing into a text clip is one live session]]).
- **Keyframes you can shape** — CapCut's keyframe panel docked under the
  tracks on their time axis, draggable diamonds, easing presets stored as
  CSS beziers, a section keyframe, and `move_keyframe`,
  `set_keyframe_ease` and `remove_keyframes`
  ([[ADR-023 The keyframe panel docks under the timeline tracks]],
  [[ADR-024 Keyframes are selected by path and frame, and keys come first]]).
- **Desktop verified live** — in the Tauri app over the WebView2 debug
  port: a ProRes 422 file imports by path, gets an FFmpeg proxy and shows
  the right frame; the project autosaves, survives a restart, reopens from
  the home screen and plays from the cached proxy without re-encoding.
- **Release build checked** — the shipped CSP blocked Copilot's local
  model server; then Ollama's CORS refused the release origin
  (`http://tauri.localhost`), which dev never shows because its
  `localhost:1420` origin is allowed. Copilot's calls now go through Rust
  (`model_request`, the two model ports only). In the release exe: ProRes
  through its proxy, auto captions word for word, and a Copilot title in
  11 s, with no CSP violations.
- **Agents from outside** — "Allow AI agents" opens a token-locked MCP
  server on `127.0.0.1:47280` plus a `--mcp-stdio` bridge
  ([[ADR-009 Agents reach the app over local MCP, opt-in]]), and
  `video-editor --render project.json --out file` renders headless with
  the export dialog's own engine ([[ADR-029 Headless rendering reuses the app]],
  [[Automation]]).

### Lessons paid for in this round

- **AAC starts before zero.** Its priming packet is stamped -21.3 ms and is
  never presented; using each track's first timestamp as time 0 played all
  sound 21 ms late. One origin per file, the earliest first timestamp
  clamped at 0, now serves playback, waveforms, filmstrips and analysis.
- **`Output.cancel()` closes the stream rather than aborting it**, so a
  canceled export looks finished; abort the target yourself.
- **Windows renames** fail with os error 5 when the target is held and 32
  when the source is; retry both. `ffmpeg -encoders` lists AMF on machines
  where it fails — trial-encode before trusting an encoder.
- **Git Bash heredocs collapse `\\` to `\`**; write scripts that need
  backslashes with an editor or a Python file, not a heredoc.
- **Escape in a popover must be caught in the capture phase**, or the app's
  deselect shortcut fires too; an animated card is a stacking context, so a
  popover inside it needs the card raised.
- **Playwright-launched pages always report visible**; test hidden-window
  behavior from a hand-launched browser over raw CDP.
- **A 9B local model with 30 tools wanders** — it called freeze, marker
  and transition tools instead of adding the title it was asked for.
- **Memory** — five agents each running Vite and a browser left about 5 GB
  free and Claude Code reaped dev servers; size parallel rounds to the
  machine.
- **A windows-subsystem exe has no console**: run from a terminal, its
  `println!` goes nowhere unless it calls `AttachConsole(ATTACH_PARENT_PROCESS)`;
  pipes from a parent process work regardless. Inherited pipes also make a
  release build usable as an MCP stdio server without a second binary.
- **Number ADRs before agents fork**: the headless ADR was first written
  as 020, which the color agent already held; reserve ranges per agent
  and take the next free number on main.
- **Canvas and CSS place text differently vertically**: the canvas
  centers each line on the em box, CSS on ascent plus descent (6.1 px apart
  at 96 px Inter Bold); measure it from the font with the canvas API.
  Measure alignment at a large size and at more than one viewer zoom.
- **Leaving a text field fires too late to end an edit**: the click that
  moved focus already ran; end the session in the capture phase.
  Playwright hides the caret in screenshots unless `caret: "initial"`.
- **A conflict resolver must handle CRLF files**: a regex written for
  `
` matched nothing in the CRLF `.gitignore`, reported "no markers left",
  and the markers were committed. After any merge, `git grep -n "^<<<<<<< "`.
- **Test the release build, not just dev**: the CSP only bites there, and
  the origin changes from `http://localhost:1420` to
  `http://tauri.localhost`, which local servers' CORS lists may refuse.
- **Fit the viewer to the content box**, not the panel; `:first-of-type`
  counts per parent; disabled buttons never get hover.
- **Centered WSOLA grains make slow-motion sound early** (90 ms at 0.1x):
  cap each grain at its 3/4 point, and skip the search in silence and at
  onsets.
- **Two agents fixed the same AAC-priming bug** on separate branches; the
  merge kept main's shared media origin. Land cross-cutting fixes on main
  early and tell running agents.
- **Previews built on the real pipeline are regression tests**: the
  engine-drawn wipe cards exposed that all four wipes ran backwards.
- **A fresh WebGL context compiles its shaders in the first render**
  (~300 ms); compile ahead with `KHR_parallel_shader_compile`. Reading back
  or uploading a GPU-backed 2D canvas stalls ~70 ms; `willReadFrequently`
  keeps it on the CPU.
- **CSS `steps(n, jump-none)` shows n positions including both ends**, so
  the step count must equal the frame count. **`Path2D` compound fills**
  need every part wound the same way, or the overlap comes out empty.
- **A `sampler3D` may never share a texture unit with a `sampler2D`** in
  WebGL2: pin every sampler to its own unit and bind 1x1 stand-ins when a
  grade part is off.
- **Vite adds `?t=` to modules it hot-reloaded**, so a drive importing
  `/src/engine/player.ts` gets a second, empty instance; take the exact URL
  from `performance.getEntriesByType("resource")`.
- **Python writes CRLF on Windows** unless the file is opened with
  `newline=''` (or `'
'`).
- **`shell.css` loads after component CSS**, so a generic rule there
  (`.menu-item`) silently beats a component rule of equal specificity;
  scope component rules.
- **Piping `tsc` into `tail` hides its exit code**; a commit went in with a
  type error. Check the status, not the last lines.
- **During a drag, compute from the clip as it was at pointer-down**; refs
  updated on every render point at the already-moved clip and the motion
  compounds.
- **WebView2 prints `Failed to unregister class Chrome_WidgetWin_0`** on
  stderr when the app exits from a command; it is harmless — judge a
  headless run by its exit code and JSON lines.

### OpenFrame documentation handoff

- **Owner chose OpenFrame** as the product name. Documentation now uses the
  chosen identity; the coordinated runtime/package/binary rename is pending
  in [[Renaming]], including saved-data and automation compatibility. The
  current repository remains `gAlexander77/video-editor`.
- **AI development experiment disclosed** in README and [[AI development]]:
  the implementation was developed using Claude Code and Codex, with a human
  owner setting direction and giving feedback. Documentation is working
  memory for users, contributors, and resumed agents, recording decisions,
  evidence, and lessons rather than treating plans as shipped behavior.
- **GPL-3.0-only selected by the owner** and applied through LICENSE and the
  README grant. [[Release preparation]] records the remaining manifest,
  attribution, packaging, and corresponding-source work. The owner explicitly
  requested that the repository stay private; no public release was made.
- **Desktop priority reaffirmed** after discussing uncertainty about web
  development. ADR-003 remains current. The next agent should log actual web
  capability checks separately; no browser-first switch was implemented.
- **Continuity protected**: [[Next agent handoff]], root `AGENTS.md`, and
  `CLAUDE.md` tell the resumed agent to preserve paused Claude Code work and
  existing worktrees. User and contributor guides were added. This was a
  documentation/licensing pass without app changes, pushes, or process
  interruptions. It was initially prepared without commits; the owner then
  authorized committing the handoff locally. Existing `.gitignore` merge markers were observed
  and logged for the owning agent, not repaired here.

## 2026-10-16 — Claude Code reviews the Codex pass

Codex worked on main from 2026-10-14 to 2026-10-16 (32 local commits): the
guide's eight tasks, then owner-approved additions — caption worker
recovery, New/Open from Home, the desktop header, effect stack controls,
copy/paste effects, presets, Paste Attributes, composition guides, marker
management and export, media filters, folders and favorites, Save a copy,
relinking, the source monitor and the two-up trim preview. Its log is
`CODEX_GUIDE.md` §7 and [[Development pass 2026-10-16]].

Claude Code reviewed every commit (four parallel readers, each finding
checked in the code) and ran all drives headless. Type-check, 397 unit
tests and the production build passed; 27 web drives passed. Fixed, each
with a check that fails without the fix where one could be built:

- **Imports on Home returned nothing.** Tying imports to the open document
  session made `window.videoEditor.import` and MCP `import_media` answer
  `[]` with no project open; the export drive broke on it. They now throw
  "No project is open".
- **Effect edits closed gaps.** They went through `edit()`, whose magnet
  settle compacts the main track; effects are metadata and use
  `store.edit`, as ADR-043 already prescribed for presets.
- **One unreadable preset erased the library** on the next save; entries
  are now read one by one and unreadable ones are written back.
- **Autosave chained saves** while edits arrived during a write (only a
  waiting navigation must drain); **a Copilot turn edited the next
  project** after a switch; **relink accepted a short file** when the
  original's duration was unknown.
- Smaller: pasted fades overlapping, trim previews holding WebGL contexts,
  a stale frame after a decode error, the source monitor's clock and NTSC
  timecode, timeline menu at the wrong frame during playback or under a
  header, zoom jumping to a marker, moves pausing playback, marquee
  Escape, Home stealing focus, Manage media re-probing, FFmpeg conversions
  outliving their project, effect previews after relink.

### Lessons paid for in this round

- **A new guard needs the callers that run where it bites.** The session
  guard was right for delayed work but also caught synchronous automation
  on Home; a drive that was never re-run hid it. Re-run every drive after
  cross-cutting changes, not only the new ones.
- **`edit()` is for timing edits.** Its settle applies the magnet; a
  metadata change through it silently compacts gaps.
- **Load stored collections entry by entry** and keep what you cannot read;
  all-or-nothing parsing turns one bad entry into total loss on the next
  write.
- **`git show rev:file > file` under Vite** serves an empty module until
  the next change (truncate, then write); swap files in one write.
- **The owner's dev app shares :1420**: every save under `src/` hot-reloads
  their window.
- **Not fixed, needs a desktop test:** nothing saves when the window
  closes, so an edit within the 800 ms autosave delay is lost on close.
  The fix (an `onCloseRequested` handler that awaits `saveNow`) needs the
  `core:window:allow-destroy` permission and a desktop run; a handler that
  fails would leave a window that cannot close.

## 2026-10-16 — Timeline UX finished

The `timeline-ux` branch, parked on 2026-10-14 with UX-14 and UX-12 done,
was merged up to main and finished: the four timeline findings of
[[UX audit 2026-10-14]] are fixed.

- **Linkage** binds a clip to the shot under most of it, so a music bed no
  longer follows the first shot
  ([[ADR-035 Linkage binds a clip to the shot under most of it]]).
- **Drops** above the tracks make a picture-in-picture overlay, and every
  library drag previews where it lands by drawing a dry run of the drop
  itself: the magnet's cut with the later shots sliding aside, the new
  track a busy row opens, the clip an effect attaches to, the cut a
  transition takes ([[ADR-046 A drop preview is a dry run of the drop]]).
  Drops no longer fall back to the selection or the playhead.
- **A new title shows**: adding one at the playhead plays its In animation
  once, silently, and parks where it has settled
  ([[ADR-047 A new title shows by playing its In animation]]).
- `scripts/drive/timeline-ux.js` proves each with real pointer drags and
  compares every drop with its preview. The lessons are in the audit's
  Lessons section.

## 2026-10-16 — Canvas tools: crop, masks, several pictures

Build-order items 2, 9 and 18 of [[Feature gaps 2026-10-16]], on the
`canvas-tools` branch.

- **Crop on the canvas** (CapCut's Crop): the toolbar's crop button or the
  inspector's opens a crop mode that shows the whole picture with the crop
  over it, eight handles, the ratios and Reset/Cancel/Done under the
  viewer, and `set_crop` for agents
  ([[ADR-048 Crop is cut from the source and edited on a copy]]).
- **Masks** draw on the viewer while the Mask tab is open, with handles to
  move, size, turn, feather and round them; heart and star join the
  shapes, rectangles get round corners, and `set_mask` covers them all
  ([[ADR-049 Masks turn rigidly and grow shapes without new fields]]).
- **Several pictures** selected (or a group) get one box: drag to move
  them with snapping, a corner to scale them about its center.
- `scripts/drive/canvas-tools.js` checks every handle against the box it
  draws and the pixels the compositor renders.

Lessons:

- **Crop before flip.** The compositor mirrored a flipped picture inside
  its cropped box, so the kept part slid. Premiere crops the source and
  then flips; doing the same keeps the kept part where the uncropped
  picture showed it, which a crop mode that dims the rest needs.
- **Rotate masks in pixels, not fractions.** Rotating in layer fractions
  shears every shape on a non-square picture. Measuring in layer heights
  and coming back to fractions along the mask's axes fixes rotation and
  leaves every unrotated mask pixel-identical.
- **Offered keyframes must play.** The mask sliders offered keyframes and
  the keyframe panel named the paths, but the plan passed the stored mask
  through; nothing caught it until handles needed the animated value.
- **A session copy beats a long gesture.** A crop mode held open over a
  store gesture would have had its base replaced by any other drag; a
  copy in the store, drawn by the player as an override, cannot collide.
- Drives: a new overlay track lands on top, so pick clips by a property
  (their color), not by their order in `describe()`; scope a role query
  to its toolbar when a section toggle shares the name ("Crop").

## 2026-10-16 — Compound clips finished

The `compound-clips` branch, parked on 2026-10-14 with the format and ops,
was merged up to main as it moved and finished
([[ADR-037 Compound clips are nested timelines composited to a texture]]).
Select clips on any tracks and press Alt+G (CapCut's chord; main's Ctrl+G
is Group): they become one green clip playing a nested timeline, whose own
speed, transform, opacity, blend, color, effects and volume act on the
whole. Double-click opens it, a breadcrumb leads back out, Alt+Shift+G
breaks it apart, one undo history covers every level, and save, export,
OTIO (a nested Stack) and agents (`create_compound_clip`,
`break_compound_clip`, `edit_compound`) take the whole project.
`scripts/drive/compound-clips.js` proves the viewer, scopes and export are
pixel- and sample-identical to the un-nested timeline.

### Lessons paid for in this round

- **A rendered texture is not an uploaded image.** A framebuffer's rows
  run bottom-up and its pixels are premultiplied; an image uploaded with
  `UNPACK_FLIP_Y` off runs top-down, straight alpha. Reading the nested
  composite as a layer source takes a V flip and an un-premultiply in the
  layer shader (`u_fbo`), or the nest draws upside down with dark edges.
  Done right, the nested and flat composites match to the bit at full
  opacity.
- **Undo must snapshot the document, not the view.** With the store's
  `project` as the open compound's view, every op and panel worked
  unchanged, but undo entries of views would restore the wrong timeline
  after moving between levels. Whole-document entries, with the view
  re-derived on undo, make one history; only an undo that removes the open
  compound steps out.
- **A view cannot judge what the document no longer uses.** Pruning
  compounds nothing plays must run on the whole document (root edits,
  leaving a compound): inside one, the view cannot see the timelines above,
  so everything outside it looks unused.
- **Per-timeline rules must be per timeline.** Main's solo and transition
  crossfades arrived during the work, computed over `p.tracks`. Inside a
  compound clip they apply to the nested timeline's own tracks, and an
  overlap measured in its seconds shrinks through a sped-up compound clip;
  the sounding clip now carries its overlap, so the mixer needs no lookup.
- **A fixed grid row count is a layout contract.** The timeline panel is
  `grid-template-rows: 38px 1fr auto`; adding a breadcrumb row gave it the
  `1fr` and squeezed the tracks. `:has(> .tl-path)` adds the row only when
  the breadcrumb is there.
- **The session scratchpad is shared between agents.** A helper script
  with a generic name (`ed.py`) replaced another agent's; prefix scratch
  files per branch (`cc_`).

## 2026-10-16 — CapCut parity pass (Claude Code)

The owner compared our Transform section with CapCut's (no align row),
asked for every missing feature to be found and built, styling fixed
across the app, and everything merged into main. The survey is
[[Feature gaps 2026-10-16]]; three agents finished the parked branches
and the canvas tools in their own worktrees while this session built the
rest on main. Shipped here: align and distribute
([[ADR-045 Align measures the resting box, one clip to the canvas]]),
edge and layer snapping, arrow nudge, flip, Fit/Fill/Stretch, Uniform
scale, the player's Ratio and zoom menus, Loop and Play in to out,
voiceover recording, Close gap and frame nudges, Replace clip, sound
crossfades under transitions, track solo/rename/volume/height, grouping,
proportional panels with layout presets (UX-30), custom shortcuts, GIF
export and export presets, imported and installed fonts, hover scrub on
media cards, Reduce noise and Stabilize. Merged from the agents: the
styling pass ([[UI polish 2026-10-16]]), timeline UX (ADR-046, ADR-047),
canvas tools (ADR-048, ADR-049) and compound clips (ADR-037).

### Lessons paid for in this round

- **Clipping one axis needs `overflow-x: clip`.** The timeline toolbar
  had `overflow: hidden` to keep narrow windows tidy, which also hid the
  tool picker's menu (Select, Blade, Ripple, Roll, Slip, Slide) since the
  day it was written. `clip` on one axis leaves the other visible.
- **A grid's auto track grows to its item.** The viewer centered the
  picture with `place-items: center`; zoomed past the stage, the track
  grew to the picture and started at the left edge, so Ctrl+wheel zoomed
  away from the pointer. `grid-template: minmax(0, 1fr) / minmax(0, 1fr)`
  plus `unsafe center` keeps it centered while it overflows.
- **Per-frame data is looked up per frame.** Stabilization first
  interpolated its corrections at the plan's quarter-frame-ahead source
  time, blending a quarter of the next frame's move into every frame; a
  shake that reverses each frame kept half its amplitude. Nearest frame:
  6.16 px of jitter became 0.06.
- **Zero padding looks like silence.** The noise gate learned the noise
  from the quietest frames, which were the half-empty edge frames, and
  took out half as much as it should; only frames wholly inside the audio
  count now.
- **A steep curve amplifies the reference's rounding.** The color drive
  grades the 8-bit readback on the CPU and compares it with the GPU's
  exact texels; through a square root near black that is four levels.
  The proportional layout resized the viewer, sampled the ramp there and
  failed a check that had passed by luck.
- **A capture-phase key handler that stops propagation silences its own
  fields.** The export dialog stops every key at the window; the preset
  name field's Enter and Escape never reached it until it opted out.
- **Write watched files atomically, and retry the rename.** Python's
  `open("w")` truncates before writing, and Vite served the empty module
  (trap 10 again); a temp file plus `os.replace` fixes that, and on
  Windows the rename fails while Vite has the file open, so it retries.
- **Shell traps on Windows.** Git Bash heredocs choke on non-ASCII ("…")
  and collapse `\`; backticks inside a double-quoted `python -c` are
  command substitution and silently ate command names in Features.md.
  Edits with symbols go in a script file or through the editor tools.
- **Agents share the session scratchpad.** One agent's `ed.py` replaced
  this session's; scratch files carry a per-agent prefix now.
- **The remote moved without this session.** `origin/main` was updated by
  a push from this clone at 18:50 (to `1e0dbe9`), not by Claude Code;
  nothing else was pushed.

## 2026-10-16 — Remove BG finished

The `bg-removal` branch, parked on 2026-10-14 with the matte pipeline
written but never run, was merged up to main and finished as CapCut's
Video > Remove BG > Auto removal (also an AI tools card, the
`remove_background` MCP tool and the `set_background_removal` command).

- **Model** ([[ADR-032 Remove BG runs ormbg on WebGPU, MediaPipe on WASM]]):
  ormbg (Apache-2.0) where WebGPU has fp16 shaders, MediaPipe Selfie
  (Apache-2.0) elsewhere and as the fallback when ormbg cannot run. BRIA's
  RMBG models were rejected because their weights are non-commercial.
  BiRefNet_lite (MIT) exceeded this GPU's storage-buffer limit under
  WebGPU.
- **Mattes** ([[ADR-033 Mattes are made once and stored as grayscale video]]):
  made once per clip, steadied over time, and stored as a grayscale MP4
  beside the media. Preview and export read the matte through the same
  cursors, so they agree. A broken reference is dropped on load, and frames
  past the matte show whole.
- **Proof**: `scripts/drive/bg-removal.js`, 11 checks, all passing
  headless in Edge. With Hugging Face blocked, the first use fails with a
  message to check the connection. Then it downloads (3 s), processes 180
  frames (13 fps on WebGPU), and puts magenta exactly where the photo's
  background was in the viewer, an exported still and a rendered MP4.
  Off/on and undo work, playback drops no frames, the card cancels, and
  the project survives save, reload and reopen; opening another project
  mid-matte cancels the job and leaves the new one untouched. MediaPipe
  forced onto WASM ran at 75 fps with the same score. Run once outside the
  drive: Edge with no GPU chose MediaPipe on WASM (94 fps), and corrupt
  ormbg weights fell back to it with a toast that says so. The regression
  drives (framecode, export, align, keyframes, color, effect-stack,
  timeline-ux, ai-tools, web-capabilities, and main's compound-clips,
  stabilize, reduce-noise and canvas-tools) pass on the merged branch.

### Lessons paid for in this round

- **transformers.js chains sessions as `chain = chain.then(next)`**: one
  failed session creation fails every later load in that worker with the
  same error. The fallback model failed with ormbg's protobuf error until
  the page started a fresh worker after any model failure.
- **Weight download progress by bytes, not by file**: the config JSON
  finishes first, and averaging files read 100% before the weights had
  started, then fell to 51%.
- **A decode cursor holds its last frame past the end**. That is right for
  a source, but wrong for a matte on a clip trimmed longer: the plan has to
  decide coverage, not the cursor.
- **`edit()` is for timing edits, again**: the parked switch went through
  it, so with the magnet on, turning Remove BG on or off closed every gap
  on the main track. Look changes use `store.edit`, like the inspector's
  `patchClip`. The drive now puts a gap on the main track and checks that
  it survives (the check fails on the old code).
- **`normalizeClip` keeps unknown keys**, so every new optional clip field
  needs its own check at the trust boundary, or an agent's half-written
  field reaches the engine.
- **Drives must not remove React's DOM nodes** (clearing toasts by hand
  threw `removeChild` and stopped the app rendering). Filter old toasts by
  text instead.
- **A module imported from a drive after HMR is a different instance**
  (`?t=`), so changing its exports does not reach the app. Simulate
  failures at the network (`context.route`) instead: a 4 KB body where the
  weights go is a corrupt model, and an aborted request is an offline
  first use. Routing on the context catches the worker's fetches.
- **`page.evaluate` cannot import a bare specifier** under Vite. Take the
  optimized-dependency URL from a module the app already serves.
- **ormbg handles a clear object, MediaPipe only people**: one run on four
  object photos cut out the apple, the cat and the teapot cleanly with
  ormbg. MediaPipe missed the teapot entirely. Neither handled a scene
  with no subject.

### Later the same evening

Background removal landed from its branch (ADR-032, ADR-033: ormbg on
WebGPU, MediaPipe Selfie as the fallback, both Apache-2.0), with text to
speech (Kokoro-82M, ADR-050), the spoken-word caption highlight, the
anchor point, and four effects (Reduce image noise, Motion blur, Sketch,
Halftone). All 50 web drives passed on main.

- **Bisect the merge, then profile.** After the compound-clips merge,
  reversed 1080p ramp playback dropped 5 to 9 frames (0 before). `git
  bisect run` with the speed drive found the merge that combined the
  branch with main's later features, neither of which failed alone; a CPU
  profile over CDP then showed React rebuilding the timeline every frame.
  The timeline component had subscribed to the playhead since day one only
  to hand the selected clip's keyframe diamonds their frame; moving that
  subscription into the diamonds brought drops back to 0.
- **Install while a dev server runs: add, never clean.** `npm ci` deletes
  `node_modules` first; with two Vite servers holding files it stopped
  half way and left `vite/client` missing. `npm install` restored it.

### Late evening: the rest of the survey's P1 list

Sixteen more features, each its own commit with a drive: Rate stretch
(Shift+R), a three-band EQ, Auto adjust, Lift and Extract (; and '),
keyboard reach for timeline clips (UX-33), Remove filler words, a LUFS
line under the meter, Insert and Overwrite from the source monitor (, and
.), bigger hit targets (UX-31), Preferences for default lengths, snapping
to the visible guides, a typed Duration in the Speed tab, clip color
labels, one-word captions, and track pan. The UX audit has no open items
left, and the survey's stale rows were brought up to date.

- **Measure the recognizer before building on it.** Kokoro spoke a line
  full of fillers and every Whisper size transcribed it: tiny drops all of
  them, base and small keep "um" but never write "uh", "hmm" comes back as
  "hum" and "er" as "or". The tool says so instead of promising them all
  ([[Filler words]]).
- **Cut between words with a margin.** Cutting a filler right up to the
  next word's stamped start nipped "well" into "while"; a 40 ms guard on
  each side fixed it, and consecutive fillers must be bounded by the
  nearest real words, not by each other.
- **A stopped filter has a long tail.** The live LUFS meter read
  "M -1221.2" after a stop: the K-weighting's decaying output squared to
  tiny numbers. Anything under BS.1770's -70 LUFS gate is shown as a dash.
- **Dialogs keep the app's shortcuts out on purpose**, so keys meant for
  the dialog's own job (the source monitor's , and .) must be resolved
  inside it; `actionFor(e)` reads the keymap there.
- **A probe drive can import the app's own modules**: `await
  import("/src/engine/transcribe.ts")` inside `page.evaluate` made the
  Whisper experiment a ten-line throwaway. But once a file has been hot
  updated, Vite serves the app `/src/x.ts?t=...`, and a plain import gets
  a second copy with its own state: the undo-history drive's edits went to
  a store the app never saw. Stateful modules must be imported by the URL
  the app loaded (the `mod()` helper in `speed.js` and `undo-history.js`).
- **A ChannelSplitter is always "discrete".** Setting its interpretation
  to "speakers" throws, which the channel-fill drive's first export hit.
  A stereo GainNode in front (explicit, "speakers") upmixes a mono file so
  filling from either side keeps it whole.
- **Effects cannot draw a layer's border**: they run on the layer after it
  is placed on the canvas and never see its rectangle. Rounded corners
  already exist through the rectangle mask's radius, and border and
  shadow belong in the layer shader.

## 2026-10-17 — An agent makes a whole video

Claude made a 36-second promo for RacePulse (a sim racing overlay app)
entirely over MCP: screen recordings framed and zoomed, seven voice lines
with matching captions, titles with animations, dissolves, a music bed
ducked under the voice. It worked, and it showed where the agent surface
was thin. This round fixes what it found.

- **Copilot is now the AI assistant.** The owner renamed it: Microsoft and
  GitHub both ship products called Copilot. The panel, the title bar
  button, the code (`AssistantPanel`, `state/assistant.ts`,
  `lib/assistant.ts`) and the living docs changed; History, ADRs and
  research notes keep the old word because they record what was true then.
  The model choice moved to the `assistant` storage key, still reading
  `copilot` so nobody has to pick it again.
- **What the promo taught the agent surface** (ADR-052). Each edit
  answered with the whole timeline (about 8 KB, some 40 times); now it
  answers with what changed, usually under 300 bytes. Nine animations took
  nine calls; `batch` makes them one call and one undo step. Checking the
  cut took a dozen single frames; `preview_frames` is one contact sheet.
  Framing a screen recording's panel meant working out scale and offsets
  by hand, right-aligning so no black band showed; `frame_region` takes a
  rectangle of the picture and does that math, still or as a push-in.
  Captions over busy footage needed a box the agent could not ask for;
  `style.background` (and stroke, shadow) now can. And the agent could not
  export at all: the dialog wants a person. `export_video` writes into the
  Videos folder, choosing only the file name, never replacing a file.
- **`describe_project` was silent about animations, positions and text
  styles**, found when a `batch` of `set_animation` answered "unchanged".
  It reports them now, so the change summary does too.
- **Export loudness missed its target by 3 dB.** The promo's mix measured
  -20 LUFS and gain alone stopped at -17.1, held by speech peaks. A limiter
  now holds the raised peaks: export renders the whole mix once to measure
  it anyway, so the limiter sees every peak in advance and starts each
  reduction before it (the ponytail comment had named this upgrade). The
  promo now measures -14.3 LUFS in ffmpeg with peaks at -0.9 dBTP.
- **The voice sets the timing now.** In the promo, each line was planned
  into a slot, and the generated voices came out longer (5.07 s for a
  4.5 s slot), so every voice and caption had to be moved by hand.
  `add_voiceover` speaks the whole script first, lays the lines end to end
  at their real lengths with captions to match, and answers where each one
  landed; the picture is cut to the voice, as an editor would.
- **Video Editor is now OpenFrame.** The owner asked for the full rename:
  the app, window, binary (`openframe.exe`), crate, npm package, MCP
  server name, FFmpeg override and docs, and the GitHub repository
  (`gAlexander77/openframe`, private, new description). The app
  identifier stays `com.alex.video-editor`: it is the folder every project
  lives in, and every saved project was still listed after the switch.
  `window.videoEditor`, the old FFmpeg variable, the effect-preset key and
  OTIO metadata keep working (docs/Renaming.md lists each and why).
- **A second video, made with the new tools: an OpenFrame promo.** The
  footage is OpenFrame itself: the web build in headless Edge, recorded
  through the page's own screencast (JPEG frames with their timestamps,
  assembled by ffmpeg at 30 fps), with the RacePulse promo open in it.
  `add_voiceover` set the timing (eight lines, 52 s, in ten seconds); the
  whole cut, framing, titles, transitions and mix went in through MCP in
  under a second of tool time. It found three more things:
  - **A title is placed by its center**, so section tags of different
    lengths never shared a left edge. `align_clips` takes a `margin` now:
    it already measured the real box, and now stops inside the edge.
  - **Mono was measured twice.** The meter counted a mono clip as EBU's
    dual mono (full level in both speakers), but the mix pans mono through
    Web Audio's equal-power panner, -3 dB each side. `normalize_loudness`
    judged every mono voice and mic recording 3 dB louder than it plays;
    the export's mix came out 3 dB under the voices' "level". Every channel
    counts once now.
  - **A peaky voice stops export loudness short.** Kokoro's male voice
    runs about 20 dB from peak to loudness; reaching -14 LUFS under a -1 dB
    peak needs 7.5 dB of limiting, past the limiter's 6 dB cap, so the
    promo exported at -15.8 LUFS (the note says so). A speech compressor
    before the limiter is the fix when it matters.
  - **One move per frame_region** made the assistant shot (a tall, narrow
    panel) two clips: onto the panel's header, then down to the prompt as
    it is typed. A split costs nothing visible in continuous footage.
- **Public.** After the rename the owner made the repository public, to
  share the experiment. A scan of the whole history first: no keys or
  tokens, every commit under the GitHub noreply address, the promo the only
  large file. There is still no packaged release; the docs say so.
- **A compressor, and Enhance voice.** The promo's -15.8 LUFS came from
  synthetic speech peaking far over its loudness. Every editor we imitate
  evens speech out first, so OpenFrame does too: the platform's
  DynamicsCompressorNode after the EQ, in preview, export and loudness
  measurement alike (ADR-053), with Enhance voice, Gentle and Strong, and
  `add_voiceover` using it by default. The promo now exports at -14.1 LUFS
  with 1.1 dB of limiting. The first presets added 4 to 12 dB of makeup
  and the voices measured -12.5 LUFS with peaks past full scale: Web
  Audio's compressor already makes up about 0.6 of its own reduction, so
  the presets add none.

## 2026-10-17 — The improvements branch (Claude Code)

The owner asked for research into what is still missing and for
Playwright checks that the styling and the workflows are right, all on a
branch (`improvements`), committed locally and never pushed. A fresh
desk survey (everyday gaps the 2026-10-16 survey missed) and a code audit
(features only an agent can reach, keys no menu shows) set the order.

- **Two drives had gone stale, not the product.** The baseline run of all
  72 web drives on this branch failed two: `ai-tools` still expected mono
  speech to read as dual mono (-14.2 LUFS; it reads -17.2 since mono is
  measured as it plays) and `export-loudness` still expected export to
  stop under the peak ceiling (a limiter holds the peaks now, and the note
  says "normalized to"). Both changed with the product earlier the same
  day; their drives were not rerun. Run the whole suite after changing
  shared audio paths, not only the drive of the feature.
- **Tracking** (ADR-054). A title or sticker follows a subject in the
  video under it: a box on the viewer, template matching on small gray
  frames, and position keyframes. The first run kept a key on every frame:
  the tracker's sub-pixel jitter (a tenth of an analysis pixel is half a
  canvas pixel at 320 px wide) beat the half-pixel thinning. A light
  binomial smoothing first left 5 keys for the drive's 3 seconds.
- **Remove media.** Nothing removed an imported file: no command, and
  media cards had no menu. Cards now have one, and Manage media clears the
  unused. The project summary counted "1 files" and included stickers the
  library hides; it says "1 file" and counts what the library lists. A
  screenshot taken right after opening a menu shows nothing: menus pop in
  over 180 ms, so drives wait before capturing.
- **Names and keys a screen reader and a rebinding could not see.** A
  code audit found the Text tab's B, I and U buttons and its AA, aa and
  Aa case buttons named only by those letters (a screen reader read "B");
  they are drawn icons now, with names and tips. The trim tools' T, R, Y
  and U were typed into the tool picker and went stale once a key was
  rebound; the picker shows the key as bound. Add marker, the marker
  arrows, Extract audio, Duplicate, Delete and the shortcuts button now
  show their keys, through one `tipFor` beside `chordFor` (the player had
  its own copy). Linkage, Preview axis and the keyframe panel were
  toolbar-only; the Timeline and View menus list them.
- **Several clips at once.** With two or more clips selected the
  inspector offered only Duplicate, Delete, Align and the clipboards, so
  setting ten clips' volume took ten edits. The rows the clips share now
  set them all (Premiere 25's Properties panel), each keyed at its own
  frame when keyframed, with "Mixed" where they disagree.
- **Type where to go.** The player's timecode was display only; it is a
  field on click now, read as Premiere reads it (1000 is 10:00, +15
  moves fifteen frames). The markers' time field gets the same digit rule.
- **Save a frame from the player.** A still was only in the export
  dialog, at its resolution; the transport's camera button, the File menu
  and Mod+Shift+E (Premiere's Export Frame) save the frame at the
  project's size.
- **What only an agent could do.** The code audit listed commands no
  button reached. Now in the UI: a solid color layer (Adjustment tab), the
  canvas size in pixels, deleting the markers a search shows (after Beat
  markers drop forty), and aligning inside the title-safe line. Going the
  other way, `set_project` said it set the frame rate and could not; it
  takes one of the app's rates now. Add track stays agent-only on purpose:
  the timeline tidies empty tracks away, as CapCut does, so a button would
  add a track that vanished.
- **A pipette on every color field.** The native color dialog on Windows
  has no screen picker, so matching a title to the footage meant guessing
  hex values. WebView2 has the EyeDropper API; each color field offers it
  where it exists. Headless browsers have no screen to sample, so the
  drive stands in a picker with a known answer.
- **A styling sweep, and what it found.** A new drive checks 129 states
  (every tab, menu and dialog at three window sizes, the smallest the
  desktop window's minimum) for clipped and spilling text, overlapping and
  cut-off controls, unnamed controls and contrast. Before this round's
  fixes it found the project Name field unnamed; after them it caught
  three regressions of this round: the new clickable timecode kept the
  browser's gray button face (cyan on gray, 2.4:1), the media card's new
  menu ignored Escape and clicks elsewhere (it now shares `useDismiss`
  with the toolbar's menus), and the save-frame button pushed the total
  timecode out of the transport at the minimum window (its container
  breakpoints were remeasured). Its first versions were slow and noisy:
  pressing Escape after every step deselected the clip, so each inspector
  tab waited out a 30 s timeout, and a pairwise overlap check that
  recomputed clipping per pair took ten minutes; memoized, it takes one.
- **Sync audio by waveform.** A lav or recorder lines up with the camera's
  own sound by cross-correlating onset envelopes (Beat markers' spectral
  flux), then lands exact to the sample: the start on a whole frame, the
  in-point taking up the rest. The correlation peak alone could not tell
  one take from two: unrelated fixtures still peaked at 0.13 to 0.28, and a
  short true overlap's best wrong lag rises too. The margin over the best
  lag 0.15 s away separates them (0.46 to 0.74 against 0.06 at most), so
  that is the confidence. Measured on the new fixture pair (one take
  through a thin camera mic and a noisy lav, 1.37 s apart): 0.8 ms early.
- **A guide for vertical apps.** Creators keep titles clear of TikTok's,
  Reels' and Shorts' buttons and captions; Kapwing and others draw those
  zones, no editor we imitate does. The guides menu has one now, shading
  what the apps cover and snapping to the clear area. The apps publish
  margins only for ads, and third-party guides disagree (TikTok's right
  column is 100 to 180 px depending on the source), so the guide takes the
  largest of each side; editors can still check the upload in each app.
- **Rename and duplicate from the home screen.** Cards could only be
  deleted; renaming meant opening the project, and a variant meant Save a
  copy from inside it. Both are card buttons now, built on the platform's
  load and save so desktop and web agree. A drive caught that the card,
  itself a button, takes its children's labels into its own name, so
  "Rename X" matched two elements until the drive asked for exact names.
- **Auto reframe, from the tracker.** The "Coming soon" card works now:
  the canvas takes 9:16, 1:1 or 4:5, the clip fills it and keeps the
  subject at the center with smoothed, clamped position keys, the same
  path Tracking pins layers to. No face or saliency model: the subject is
  whatever starts in the middle, or a box the user places in the
  inspector. The tracking module was split so both use one core
  (`trackPath`, `applyTrack`).
- **Fade a video's sound on the timeline.** The volume line and fade
  knobs drew only on audio clips, so a video's own sound had to be faded
  in the inspector. The selected video's waveform strip has them now
  (Premiere's audio handles). The strip is 14 px for 48 dB, so the first
  drive's 5 px drag took 17 dB off; the line now moves at a quarter of
  the pointer there, and 5 px is 4 dB.
- **A full run, from a snapshot.** All 82 web drives ran against a
  detached copy of the branch on its own server, so editing could go on
  meanwhile (a drive's page reloads if `src/` changes under it). 80
  passed. `project-copy` looked up the Save a copy field by the name
  "Project name", which the inspector's Name field now also has (the
  sweep had found it unnamed); the drive asks the dialog now.
  `clip-focus` checked focus straight after an arrow key, but focus moves
  in the next animation frame (27 to 40 ms headless) and the extra
  inspector work this round lost the race; it waits for focus now.
- **Saved text styles.** A title's look could be copied with Paste
  attributes but not kept: CapCut saves text presets and Premiere has
  Text Styles. The Text tab saves a style under a name in this viewer's
  storage, and a chip with an "Aa" sample (on black or white, whichever
  its color reads on) gives it to a title in one undo step.
- **Magnify.** Premiere 26.3's lens, used constantly in tutorials and
  screen recordings, is one more effect shader: a circle whose picture is
  scaled up about its center. The effect pass's v_uv runs bottom-up, so
  Center Y (from the top) flips; the drive pins that by checking the lens
  changes pixels near the top and none near the bottom. Its first check
  read eight color bars as seven and sampled one bar both ways.
- **Record the camera or the screen.** Tutorial makers record their
  screen and themselves; CapCut has Record. Media > Record does both with
  MediaRecorder, preferring MP4 (Chromium writes it since 126, so the take
  seeks without a scan), and imports the take like a dropped file at the
  playhead it started from. The voiceover recorder was not reused: its
  worklet exists to place audio to the sample, and a video take has no
  such need. The drive records the runner's fake camera and microphone;
  the desktop app's permissions wait for a desktop check.
- **Sound effects, made locally.** Whooshes, pops and dings are in almost
  every short, and CapCut's are a cloud library. Eight are synthesized
  from sines and seeded noise (a swept band-pass for the whooshes, a
  pitch-dropping sine for the pop, inharmonic partials for the bell), so
  each is the same on every machine and free of any license. The Audio
  tab's empty drop box was 180 px tall and pushed them out of view; it is
  one line there now. Record moved out of the Audio tab, where it made
  little sense.
- **Caption looks.** Styling captions meant styling one and pressing
  Apply to all; CapCut and Resolve 20 offer templates. Six looks now sit
  in the Captions tab, each a whole style and a height (so Boxed drops
  the outline it replaces) with a CSS sample on its card, and Word pop
  carries the spoken-word highlight. Per-word motion stays for later.
- **Linked picture and sound.** Extract audio split the sound off for
  good, so a moved shot left its sound behind unless linkage happened to
  carry it. Groups already behaved like Premiere's links (select, move and
  delete together, Alt takes one, trims per clip), so the extracted pair
  is grouped, and Premiere's red out-of-sync counts show when one side
  moves alone. One fix on the way: Alt-click did not narrow a selection
  that already held the clip, which is exactly how one side of a selected
  pair is taken. The drive's first clicks landed on the selected sound
  clip's volume line, which takes the pointer in the clip's middle.
- **Motion path.** Tracking and Auto reframe write position keys that
  were only visible as diamonds in the keyframe panel. A selected picture
  with position keys now shows Premiere's dashed motion path and key dots
  on the viewer. Its drive learned that a level line has a zero-height
  box, which Playwright calls hidden: it waits for the line to exist.
- **Two audit leftovers.** Enter in a caption only finished the edit, a
  ponytail note waiting on CapCut's split at the caret; `splitCaption`
  now splits where the next word is spoken, keeping each half's word
  timings, and the editor moves to the second half. And the transcript
  card dropped reversed and speed-curved clips without a word; it says
  how many it leaves out and why.

## 2026-10-18 — Tools an AI model can make a professional video with (Claude Code)

The owner asked for MCP tooling and features good enough for an AI
model to make a professional ad or an epic edit, documented so any model
knows how to use each tool, with research into how professionals work.
A research pass ([[Pro workflows 2026-10-18]]) set the list; four agents
built toolkits in parallel worktrees (epic edits, ads, compositing, sound
and delivery) while the MCP layer was rebuilt here.

- **The MCP guide** ([[ADR-055 The MCP guide is generated from the tools]]).
  - A model now gets `help`, three prompts, guide resources and a
    catalog of every name the tools accept.
  - Before, `list_catalog` named four kinds of thing; the rest (templates,
    looks, sound effects, fonts, speed presets, blend modes, `set_param`
    paths) could not be discovered.
  - The reference and the playbook are generated and tested. The test
    caught a wrong example on its first run: `batch` steps take `command`,
    not `name`.
- **What the inspector could do and agents could not:** blend modes,
  chroma key, canvas fill and duplicating clips. Also sound fades:
  `set_param` takes them in frames, while every other time in the API is
  seconds, a trap for any model; `set_fades` takes seconds.
- **Safe areas** follow SMPTE ST 2046-1 now: 93% action and 90% title,
  not the old 90% and 80%. The research caught it; "Inside title safe"
  and the guides moved.
- **Looking and checking like an editor.**
  - `preview_media` shows an imported video's own frames, so a model can
    choose moments before cutting.
  - `preview_motion` shows consecutive frames of a stretch, with the
    cuts and beat markers in it, so a model can see whether a cut lands
    on the beat.
  - `check_project` measures the playbook's rules and names the fixing
    tool for each finding. Its drive breaks three rules, fixes them with
    the named tools, and passes.
  - The sheets had a transparent ground, so white-edged frames (the
    framecode fixture) ran together. They sit on dark gray now.
- **Epic edits, for agents first.** A beat-synced montage took dozens of
  calls (mark beats, read markers, place every shot, keyframe every hit),
  so agents did not make one. Six tools now cover it: `analyze_music`
  (the song as data: beats, bars, phrases, sections, the drop),
  `cut_to_beats`, `add_beat_hits`, `add_cinematic_bars`, `set_speed_ramp`
  and `fit_music`, with whip, zoom punch and spin blur transitions, seven
  more synthesized sounds and `end_at` so a riser peaks on the drop.
  `scripts/drive/epic-edit.js` builds a 13 s edit through MCP calls alone;
  every cut lands within 17 ms of a true beat.
- **Downbeats come from where a song changes.** Accents alone (onset
  strength, bass, how much the sound changes) picked the wrong beat of
  four on the beat-128 loop, where nothing marks the bar: three ways of
  measuring each beat at a different place in it (a frame grid, four
  fixed spots, windows reaching into the next beat) made patterns that
  repeat every few beats and read as accents. Measured across the whole
  beat, inside it, and averaged as power, the loop has no accent; a part
  changing (two bars against two bars, 3 dB or more) is the strongest
  cue and votes first. Averaging band levels in dB let a silent band in
  one beat (the last beat's cut-off hat) move a mean by 100 dB and invent
  a section; power averages with a floor do not.
- **A hit fades by its effects, not its opacity.** A flash made as an
  adjustment layer fading out by opacity would cross-fade a zoom on the
  same layer into a ghost of two pictures, so every hit keyframes its own
  amounts (the flash: exposure, brightness and whites) from the peak on
  the beat to nothing. Adjustment layers on their own track meant a title
  added later landed among the hits (the first free track from the top);
  new titles and media now skip tracks of adjustment layers.
- **Flashes keep to three a second** (WCAG 2.3.1, Three Flashes): beat
  hits drop the flash from a beat that would break the limit, counting
  flashes already on the timeline, and the strobe effect starts at 2 a
  second, its range kept.
- **Zero crossings misread pitch in a mix.** Checking which second of a
  song plays by its pitch, the export read 236 Hz for a 220 Hz tone: the
  mix's faint hiss adds crossings. Autocorrelation reads 220.2. The sound
  effects test had one `expect` per sample; with seven more sounds it took
  over five seconds, and one `every` makes it two.
- **What the contact sheet showed.** The end-to-end drive's first sheet
  had the opening title across the subject's face and the same fractal
  in five shots of sixteen (three fixtures share one picture). Moving the
  title to the lower third and giving the one real take three framings
  with `frame_region` punch-ins fixed both; agents with little footage can
  do the same. A transition drive that put a color clip before a picture
  found no cut to transition: color clips land on an overlay track, not
  the main one, and `set_transition` answers `unchanged`.
- **MCP without the desktop app.** `scripts/mcp-web.mjs` serves the web
  build's MCP over HTTP from a headless browser ([[Driving the app]]), so
  a model can be tested against the tools exactly as a client sees them.
- **Sound design for trailers and ads** (ADR-060). A low-pass and
  high-pass with a keyframeable cutoff, a reverb, an echo and a tape stop
  on any clip with sound, one command each, so an agent can make the
  "muffled build, open on the drop" in one call (`sweep`). Lessons: echo
  and reverb sit after the clip's volume so their tails ring past its end
  (Premiere's clip-effect tails stop at the edit, a known complaint), and
  that forced a change to export, whose 10 s audio windows each started
  silent: a reverb would have been cut at every window edge. Windows now
  pre-roll by the longest tail. Web Audio's low/high-pass `Q` is a
  resonance in dB, not a Q (-3.01 dB is Butterworth's 0.707). A cutoff
  swept linearly in Hz sounds open almost at once, so keys move on a log
  scale. The reverb's two sides first came out correlated 0.5: a Lehmer
  generator seeded with s and 2s gives the same stream doubled. A tape
  stop cannot be a playbackRate ramp, because the scheduler places
  constant-rate chunks; it is the retimer's varispeed at a slowing clock,
  and its drive checks the pitch at five moments against the map (within
  1.3%).
- **Delivery to a spec** (ADR-061). Export's limiter held sample peaks
  while every broadcast spec is in dBTP; it now holds the 4x-oversampled
  true peak (a 49-tap windowed sinc, as libebur128 makes its own rather
  than BS.1770's example table; within 0.05 dB on EBU Tech 3341's tests),
  and lands on the ceiling with no margin. -24 LKFS (ATSC A/85, -2 dBTP)
  joined the targets. `measure_loudness` gives an agent integrated
  loudness, Tech 3342 loudness range (written from its MATLAB listing),
  maxima, true peak and pass or fail against online, EBU R128 or ATSC,
  also as an export at a target would deliver it. Its drive checks each
  figure against the exported WAV read independently, with the true peak
  from `decodeAudioData` into a 192 kHz context. The first mix it built
  summed to +3.1 dBFS and the WAV clipped, which no figure had said: the
  report now flags `clips`.
- **Kinetic typography, for ads.** Titles animate per letter, word or
  line with a stagger and an order, the shape of After Effects' range
  selectors rather than a fixed list: any catalog animation plays per
  unit, and the presets (typewriter, word pop...) are catalog entries
  with a unit. The plan says which animation runs and how far; the text
  rasterizer draws each unit, so preview and export agree (the drive
  compares the viewer with an exported still of the same frame). Three
  things the first version got wrong: a highlight swept in vanished the
  frame it finished, because a settled title rasterized as a plain still
  (a sweep is part of the look at rest, so it is drawn at its end, still
  cacheable); a title with a marker in and an underline out drew only one
  of them; and per-unit frames, each a new raster, would have filled the
  compositor's 256 keyed textures, so a moving frame is uploaded unkeyed.
  A gradient fill must stay put while letters travel through it: each
  unit maps the gradient's ends through the inverse of its own transform.
- **A brand kit and ad elements.** The kit lives in the project (two fonts,
  colors by role, logo variants), and the elements (end card, lower third,
  offer badge, call to action, logo reveal) are ordinary text, solid and
  picture clips laid out inside the title-safe area, so nothing new
  renders or saves. Buttons and badges are text with a background box, not
  masked solids: a box measured in canvas fractions stretches when the
  frame changes shape, a text box does not. Two lessons from the drive's
  screenshots: a glow effect left on a logo smears it (the flare now fades
  to nothing), and a Details section that mounted collapsed before an
  agent set the kit stayed collapsed (it remounts when a kit arrives).
- **Text behind the subject.** A copy of the video with Remove
  background's matte, on a track above the title, is the whole effect;
  `removeBackground` was split so the matte can be made first and the copy
  added in the same undo step. A dark line at the frame's top edge in the
  first screenshot was the viewer's overlay, not the picture: with the
  title hidden the copy over the original differs by at most 3 of 765.
  Product ads are often stills, and a picture clip has no matte: the
  model runs on the photo once and the copy is a new PNG with the
  background transparent, so nothing new had to be taught to the
  renderer.
- **Deliverables without touching the master.** Every version (shape,
  cut-down, textless) is a project document computed from the master
  (`src/lib/versions.ts`) and handed to the exporter, which already takes
  any project: nothing to restore afterwards, no undo steps, and the user
  can keep editing. Refitting measured in pixels against the short side is
  what keeps a 9:16 title the size it was on 16:9 (sizes are pixels at a
  1080-tall frame, so a literal copy would be 1.8 times larger on a
  1920-tall one); full-frame footage instead keeps covering, its push-in
  keyframes scaled and clamped so no frame shows an empty band. A cut-down
  keeps the opening and the end card and lifts the middle out of the
  picture tracks only; the music is cut at the new end and faded, since a
  jump in the music is worse than an early fade. On the web each file goes
  through the save dialog, which a browser opens only after a click; the
  drive stands in a dialog that keeps the bytes and ffprobe reads them.
- **What the ad's contact sheets caught.** `ad-spot` makes a 15 s ad with
  MCP calls alone and saves `preview_frames` and `export_versions check`
  sheets to look at. They showed four things no assertion did: a yellow
  kicker label vanished over a pink, busy shot (labels are boxed in the
  accent color now, with a readable label color); a 16:9 headline refit to
  9:16 kept its pixels and broke into a word a line (a refit line wider
  than the new safe area now shrinks to fit, to three quarters at most);
  a boxed title whose letters fade in showed its empty box first (the
  box's opacity follows the most visible unit); and the lower third and
  the end card's website ran small (60/38 and 40 pixels now). An agent
  had no seconds-based fade for music either: fades are frames through
  `set_param`. This branch added `set_audio_fade` for it while the MCP
  lane added `set_fades` for the same reason; the merge kept one
  (`set_fades`, each fade at most half the clip) so a model is not left
  choosing between twins.
- **Graphics and compositing** (ADR-056 to ADR-059, ADR-062). An agent making ads
  and title sequences needed After Effects' basics: shape layers (a color
  clip with a `shape`, drawn as signed distances, with gradient, outline
  and Trim Paths' draw-on), track mattes (alpha, luma, inverted; the clip
  above or a named one, not drawn itself), motion blur from movement
  (placements sampled over the shutter, summed in half float), mirror and
  repeat edges, spring, elastic and bounce eases, and seeded wiggle. Each
  is a command; one drive builds a 6-second logo reveal and lower third
  through MCP alone and saves its contact sheet. Lessons:
  - *A solid drew nothing once motion blur was on.* Solids and shapes bind
    no texture, so unit 0 still held the half-float target being summed
    into; WebGL refused every draw with only a console warning ("Feedback
    loop formed between Framebuffer and active Texture"). A layer with no
    texture of its own binds a blank one.
  - *`texture()` inside a loop cost a second of compile.* Averaging the
    transition pass over the shutter in a loop of uniform length made
    ANGLE's D3D compiler unroll it, every transition included: 1053 ms to
    build the program. A separate program with only the moving transitions
    and `textureLod` (no gradients, so the loop stays a loop) builds in
    ~70 ms, and only when used. The shape code got its own build of the
    layer shader for the same reason (it added ~45 ms to every compile).
  - *Averages belong in float.* Additive blending into RGBA8, each sample
    at 1/32 opacity, rounds every share: a flat area drifts by several
    levels. The sum goes to an RGBA16F target and is copied back once.
  - *Wiggle's amplitude was not reached.* Two octaves of Perlin noise
    passed 0.75 of the amplitude one time in a thousand, so a 40-pixel
    shake wandered 25. Scaled by 1.3 and clamped, the amplitude is a
    ceiling the shake meets.
  - *The color bars change rows at mid-height.* A drive comparing the
    viewer (702 px wide) with export's still (854) at y 0.5 read the 75%
    row in one and the 100% row in the other and looked like a 13% color
    shift. Sample off row boundaries; the two paths then agree to the
    level.
  - *Agents cannot space letters.* The text style schema has no
    `letterSpacing` (nor `lineHeight`), though the document does; the
    lower-third drive wanted tracked capitals. Left for the text work.
- **A blind test of the tools.** A fresh agent given only the MCP
  connection, through `scripts/mcp-web.mjs`, made a 15 s ad and a 15 s epic
  edit from the fixtures: 180 calls, both passing `check_project`, rated 5
  and 6 out of 10 (synthetic footage, and a mix it could not measure; the
  merged toolkits since add `measure_loudness`, ad end cards and a brand
  kit). Its findings, fixed:
  - `set_filter`, and `set_animation` on a picture, answered
    `unchanged` though they worked. `describe_project` showed no filter,
    and a picture has no `animIn` key until one is set. It shows both now.
  - App tools skipped argument checks: `preview_frame {time}` drew a
    black frame instead of an error. They are validated like commands
    now, and an unknown argument names the known ones.
  - A clip at 6.9 s for 2.05 s and the next at 8.95 s left one black
    frame between them, because each length was rounded on its own.
    Ends are rounded from start + duration now.
  - `batch` steps can name clips earlier steps added ("$1"), so a title
    and its animations are one call. An app tool in a batch says it runs
    on its own.
  - `add_voiceover` lines start on their words: the voice model pads
    about 0.5 s of silence, which put every reported time and caption
    early. A line's `caption` can differ from its words ("20% off").
  - Also fixed:
    - `add_sound_effect` takes a volume;
    - ducking ignores sound effects (12 "voices" were whooshes);
    - the keyframed-loudness refusal says what to do;
    - `preview_media` shows photos;
    - marker edits answer with the markers that changed, not all of them;
    - `slip_clip`;
    - epic hits are named like `add_effect`'s (rgbSplit, zoomBlur);
    - the ad playbook puts the grade's adjustment clip down before
      titles;
    - the epic playbook says how to make a drop in a flat loop;
    - the design rules stopped citing a file a client cannot read.
  - Not done: undoing a voiceover leaves its speech files in the library;
    beat markers outlive the music `fit_music` trims.
- **A second blind test, on the merged build.** Another fresh agent made a
  12 s 9:16 coffee ad and a 20 s epic edit: 245 calls, 6 errors, both
  checks passing. Its findings, fixed here (the rest in the next commit):
  - Effect parameters could not be changed. The guide said
    `effects.<index>.<param>`, but paths are stored by effect id, and
    `describe_project` showed no effect values, so every attempt answered
    `unchanged`. Paths now take the stack index, the id or the effect
    type. A wrong effect or parameter is an error that lists what exists,
    and `describe_project` shows each effect's values.
  - `check_project` measured a title's raster, margin included. An
    outline or shadow adds room for itself, so turning one on flagged a
    centered title and turning it off cleared it. The check measures the
    letters (with any box or outline) now, and each finding gives the
    measured box and which zone it crossed. The 9:16 zones are named:
    top 14%, bottom 35%, left 11%, right 19%.
  - Captions on 9:16 sat in the apps' caption zone, at y 0.36 or 0.25.
    On a tall canvas they now sit at y 0.05, wrapped to the column
    between the side rails, and the check covers captions.
  - **Smaller fixes:**
    - The size floor scales with the canvas: 40 px on a 1080 short side,
      which is size 23 on 9:16.
    - Countdown digits, half-beat cuts, and text on its own solid card
      are no longer flagged.
    - An export limited to -1 dBTP measured -0.9996 and failed its own
      check. The limiter now aims 0.1 dB under the ceiling, and the
      check compares at the precision it prints.
    - The server says up front when this build cannot export.
    - `move_track`, and `"$2.track"` in batch.
    - `add_sound_effect` answers where the sound landed, as `clip_id`
      like the rest of the API.
    - Kinetic presets are in the catalog.
    - The design rules give 9:16 text sizes.
    - The social-short playbook no longer sends a model to a UI tab.
  - `save_project_copy` saves the open project as a copy and opens it,
    for a version that needs hand work after `export_versions`.
- **Polish from the second blind test**, by a parallel agent:
  - **Versions:** `export_versions` lays out a group, such as an ad
    element, as one unit, anchored where it sat
    ([[ADR-063 Versions fit a group as one unit]]). A 9:16 end card's
    url, button and headline overlapped on 16:9, 1:1 and 4:5: text kept
    its size against the short side while its spacing stayed a fraction
    of the height.
  - **Ad elements:**
    - they hold the size floor (`minTextSize`, 40 px at a 1080 short
      side), and `check_project` uses the same floor;
    - the end card sits on the center line, the badge in its half;
    - text over footage gets a thin outline as well as its shadow;
    - the brand's label role went from 34 to 40.
  - **Duotone** follows the standard hue wheel; it ran backwards. Older
    projects' duotones look mirrored: hue h now looks as 360 - h did.
  - **`preview_frame` and the contact sheets** render through the export
    path at the width asked. They read the viewer's on-screen canvas,
    222 pixels wide on 9:16.
  - **`set_hsl` on an adjustment clip** worked all along: -30 is a 9
    degree turn. Its description says so now.

- **A launch film, edited through MCP** ([[Launch film through MCP 2026-10-18]]).
  The owner asked for a new, fully professional promo, made with the MCP
  tools, and for every limit met.
  - **The film:** 56 s, 1080p, -14.0 LUFS. Kinetic type on a dark,
    drifting light; UI footage in floating windows and macro push-ins;
    one feature a bar of an original 120 BPM track; an agent filling a
    timeline live; an end card. Two optional voiced versions (George,
    Heart) on project copies.
  - **How:** agents recorded crisp 2560x1440 footage of the web build
    (CC0 and public-domain demo media) and synthesized the music; the
    edit itself was about 90 MCP calls, most of them batches.
  - **Limits found**, each with a suggested fix in the note:
    - no soft light: blur tops out near 20 px, and there are no radial
      gradients;
    - one font weight, and one color per title;
    - no picture shadow or perspective;
    - `export_versions` cannot re-lay out keyframed precomps;
    - keyframes on paths that do not animate are accepted silently;
    - keyframe values are invisible in answers;
    - `analyze_music` misses a drop and a breakdown;
    - `check_project` reports contrast and shot counts it never looked
      at;
    - voice-to-music balance has to be computed by hand;
    - answers grow with compounds;
    - sound effects take one call each.

## 2026-10-18 — The second improvements branch and the website (Claude Code)

The owner asked for:
- a second improvements branch: the AI assistant's tab and prompt box
  fixed, an easy way to add the MCP server to the Codex CLI, and a pass
  over the whole app for bugs, missing features and the right icons;
- a product website, in its own folder beside the app.

Lanes ran in parallel worktrees, each with its own Vite port, and were
merged into `improvements-2` one at a time. Codex took three lanes from
written plans: engine, core fixes, and icons and layout. Its sandbox
cannot write the git index, so the lead reviewed, gated and committed
its work from the message it left.

- **The assistant docks as a column**
  ([[ADR-064 The AI assistant docks as a column the editor makes room for]]).
  - It was a drawer over the inspector, the zoom controls and the
    loudness meter. Now the editor lays out as if the window were
    narrower.
  - The prompt box grows to five lines beside a send button of the same
    height. Busy shows the steps and a Stop.
  - "Add to Codex" and "Add to Claude Code" run the CLI's own `mcp add`
    from Rust, never over an existing entry
    ([[ADR-065 One-click agent setup runs the agent's own CLI]]).
- **The launch film's MCP limits, acted on.** Keyframes are refused on
  paths that do not animate ([[ADR-066 Keyframes are refused where nothing moves and shown in answers]]).
  Answers show keys, there is one ease vocabulary, and edits answer only
  the compounds they changed. Sounds are placed in one call.
  - `check_project` measures the frame behind a title and the music's
    last seconds ([[ADR-068 check_project measures the picture and the sound it judges]]).
  - `export_versions` re-lays out keyframed windows
    ([[ADR-067 Versions lay keyframed motion out again around its rest]]).
- **Engine** (Codex) ([[ADR-074 Prepare preview decoders before their first visible frame]],
  [[ADR-075 Measure music structure and voice balance on the timeline]]):
  - the next clip's decoder is prepared before a cut, so a long-GOP
    stall fell from 628 ms to 38 ms;
  - `analyze_music` reports every drop and two-bar sections;
  - loudness is measured per track;
  - `duck_under_speech` meets a voice-over-music target.
- **Render** ([[ADR-069 Large blurs run on a downsampled pyramid]], [[ADR-070 Drop shadows are cast by the finished picture]],
  [[ADR-071 Keyed title styles redraw the title]]): every gap the launch film
  needed a sprite or a workaround for:
  - blur to a 300 px radius, with old projects pixel-identical;
  - radial and feathered shapes;
  - drop shadows;
  - font weights 100-900;
  - keyframed size, spacing and color on titles;
  - perspective tilt.
- **Core fixes from the audit** (Codex):
  - viewer clicks hit-test the clip under the pointer;
  - a shot can be dragged to the front;
  - the stray 0 is gone;
  - adding a title leaves the playhead where it was;
  - a music bed over several shots stays put;
  - a transition opens its settings;
  - agent edits get readable undo labels.
- **Editor UX** ([[ADR-072 One drag is one undo step and a typed value is kept]],
  [[ADR-073 Templates land as a block and the web keeps what it imports]]):
  - one slider or color drag is one undo step everywhere (the Duration
    slider made eight);
  - animation presets preview on pick, with tiles drawn from their own
    numbers;
  - templates land grouped above the footage;
  - typed values survive a click away;
  - the export dialog says what a 9:16 preset does on a 16:9 project;
  - web URL imports are kept in browser storage;
  - untouched new projects are discarded.
- **The website** ([[ADR-076 The website is a static Astro site that reads docs at build time]],
  [[ADR-077 The website deploys to GitHub Pages from main]]):
  - an Astro site in `openframe-website/`, in the app's own look, with
    the launch film, nine feature loops and a docs section rendered from
    `docs/`, including the searchable MCP reference;
  - full SEO, and Lighthouse 96-100 on mobile;
  - it sells the app as an open-source experiment, built and filmed by
    AI agents, and tells people to build it from source;
  - Pages deploys it only when the site or the docs change.

- **Icons and layout** (Codex):
  - one meaning-to-icon table, `docs/Icons.md`, applied across the app;
  - the trim tools are drawn instead of lettered;
  - Reset and Rotate, AI and effects, and snapping and tracking no
    longer share icons;
  - track headers show what they hold;
  - one empty state everywhere;
  - the library's tabs are all visible;
  - the inspector fits at 1100x680;
  - segmented controls take arrow keys;
  - toolbar buttons disable when they can't act.
- **Everyday features**:
  - rename clips and media;
  - a real About dialog, with credits generated at build time;
  - Go to start and Go to end, and a Preferences gear;
  - Recently deleted on Home, with Undo
    ([[ADR-078 Deleted projects wait in Recently deleted, marked in their summary]]);
  - a fuller clip menu;
  - audio scrubbing
    ([[ADR-079 Audio scrubbing plays snippets through the playback scheduler]]);
  - MP3 export, and captions burned in or written as an SRT beside the
    file ([[ADR-080 MP3 by LAME in WebAssembly, captions leave an export four ways]]).

- **One folder per project**
  ([[ADR-081 The app and the website each have a folder, the docs stay at the root]]).
  The editor moved into `openframe-application/`, beside `openframe-website/`,
  so neither project's tools reach into the other. `docs/` stays at the
  root for both, and its app paths are read as inside the app folder. CI
  runs the app's gates there and skips website-only changes.

### Lessons paid for in this round

- **Claude Code re-encodes a large image result to a 256-color PNG.** A
  tool image over 3.75 MB is shrunk to fit, and the palette bands skies.
  That was the "posterized" contact sheets: the frames were right. Sheets
  are JPEG at quality 0.98 now (0.92 blocked smooth gradients).
- **Full-range VP9 from screencast footage fails in Edge on Windows**
  (`PIPELINE_ERROR_DECODE`); convert it to limited-range BT.709.
- **Astro's HTML compression glues a word to a link** that starts on the
  next source line, so it is off. Inlining all CSS raised mobile
  blocking time from 0 to about 300 ms, so stylesheets stay external.
- **Merge the generated docs by regenerating them.** Lanes based on
  older commits all touched `MCP tools.md`, so it was regenerated after
  each merge rather than resolved.
- **A lane's drive can be right and still need updating.** Once the core
  fix returned the playhead after a preview, the UX lane's
  animation-presets drive expected the old place. A merge reruns every
  touched lane's drives, not just the newest one's.
- **The full drive run earns its hour.** Run after every merge, it found
  two real bugs no lane's own drives reached:
  - since 2026-10-13, a web tab closed between a save's two writes left a
    project Home could not list; Home now lists it from the project file;
  - rename's double-click on a media name took over list rows, whose
    double-click the user guide says adds the file.
- **Write edit scripts to files, and read them as UTF-8.** A Git Bash
  heredoc piped to Python collapsed doubled backslashes and was decoded
  as cp1252, which put mojibake in a doc.

## 2026-10-19 — Main, GitHub and the live site

- The second improvements branch merged into main and, with the owner's
  go-ahead, was pushed, the first push of this round. Pages was enabled
  (source: GitHub Actions), the push deployed the site to
  https://galexander77.github.io/openframe/, and the repository's About
  box links to it.
- **CI became manual**
  ([[ADR-082 CI runs only when the owner starts it]]). Runners cost the
  owner money, so CI runs only when they start it; agents run the gates
  locally. The website deploy is the one automatic workflow.

## 2026-10-19 — The third improvements branch: a voiced film made in the app (Claude Code)

The owner asked for:
- more improvements to the app;
- every feature an advanced, voiced video needs;
- the promo remade through the MCP tools, with "the voice over must
  sound very natural";
- all of it on a new branch, using as many agents as useful.

Four lanes ran in parallel worktrees: voice and music (Claude), text and
layouts, and mixer and media (Codex). They merged into `improvements-3`
one at a time.

- **Voice:**
  - Voiceovers are read at full precision with a natural finish by default
    ([[ADR-084 Voiceover is read at full precision and finished like a recording]]):
    phrase-level pauses, room tone instead of digital silence, a low cut
    and presence, one loudness, the voice compressor and a little room.
  - Lines are directed per voice, speed, time and pause, with pause marks
    and a pronounce map
    ([[ADR-083 Voiceover lines are directed in the script and keep it]]).
  - `review_voiceover` listens back with Whisper; `retake_voiceover`
    replaces one line.
  - Measured on a test script: 2.63 words a second, no digital silence,
    no clicks.
- **Music:**
  - `generate_music` composes an original, seeded score in a worker, in
    five styles, mastered to -14 LUFS
    ([[ADR-085 Music is composed and synthesized in the app, seeded and offline]]).
  - It fits an edit's sections by whole bars and a nudged tempo
    ([[ADR-086 A score fits an edit by whole bars and a nudged tempo]]).
  - `plan_music` answers the cue sheet instantly.
- **Text and layouts:**
  - styled ranges inside one title (`style_text_range`)
    ([[ADR-087 Inline title ranges share the raster layout]]);
  - split-screen, grid and picture-in-picture layouts (`apply_layout`);
  - group transforms, and draggable motion-path points
    ([[ADR-088 Layout and group geometry use canvas pixels]]).
- **Mixer and media:**
  - a track mixer with meters and a master fader;
  - animated GIF, WebP and APNG
    ([[ADR-089 Mixer taps and timed images share the render engines]]);
  - timeline display options and track colors;
  - Collect files and Open project file
    ([[ADR-090 Collected projects use relative media in a new folder]]).
- **Fixed along the way:**
  - `duck_under_speech`'s voice target over-ducked a voiceover with gaps
    (as far as 38 LU under every line). It is measured only while someone
    speaks now.
  - A layout no longer takes a main-track clip off its track, which had
    rippled the timeline.
- **Launch film 3** ([[Launch film 3 through MCP 2026-10-19]]):
  - **Footage:** an agent recorded 18 clips of the improved app, headless.
  - **The edit:** the lead edited a 68 s voiced master and a 9:16 cut
    through MCP alone. The score came from `generate_music`, the voice
    from `add_voiceover`, checked with `review_voiceover`, retaken and
    ducked to 12 LU.
  - **Checks:** both cuts pass `check_project`, including the 9:16 app UI
    zones, and both measure -14.2 LUFS.
  - **No outside assets:** no sprites and no outside music.

- **Acting on the film's limits** (two lanes, then the website):
  - **UI and commands (Codex):**
    - runs survive text edits;
    - `clip_ids` everywhere;
    - overwrite reports and retake speed notes;
    - markers pinned with the ruler;
    - number fields that take typing;
    - the timeline refits when the assistant docks.
  - **MCP:**
    - tall versions stack side-by-side designs and burn captions
      ([[ADR-091 Tall versions stack what stood side by side]]);
    - layouts can fit the whole picture;
    - new titles wrap to the safe area;
    - the voice review's fixes are concrete, and a scripted voice's
      captions use its script
      ([[ADR-092 A voice's known script decides its words, a second hearing decides who misheard]]);
    - the score takes a brightness;
    - the stdio bridge tells clients when tools change.
  - **The website** shows film 3 with its narration as captions, chapters
    at the real cuts, and the story of how it was made in the app.

### Lessons paid for in this round

- **A merge can carry bytes a text tool can't see.** A Codex lane wrote a
  Windows-1252 apostrophe into the docs. A blanket byte replace then broke
  every `→` (E2 86 92), until git restored the conflicted files. Replace
  only the bytes that fail to decode.
- **Run a lane's drives on a fresh server after a merge.** Several
  failures were a cached dependency graph or a fixture that lived in
  another worktree, not code.
- **A connected MCP client keeps the tool list it saw at connect.** New
  tools needed a direct call to the app's HTTP endpoint.
- **Re-laying out a designed film for 9:16 is still hand work.** The
  checker's app-zone findings made it quick: each names the box to move.

## 2026-10-19 — Every window size, and the agent's mark (Claude Code)

The owner asked for:
- the third film as the site's main video (it already was);
- every part of the UI walked with Playwright and its styling fixed
  across window sizes, with any bugs or gaps found on the way fixed too;
- the AI robot icon on the notifications of AI actions, so the user knows
  it is their AI agent making the changes;
- then all of it merged into main.

- **The agent's mark**
  ([[ADR-093 An AI agent's changes are announced at the top, under the Bot]]):
  - every MCP tool call, from the desktop bridge or the docked assistant,
    is the agent's;
  - an edit raises one notice at the top of the window, marked "AI agent"
    with the Bot icon, which retitles as the edits come;
  - the user's own toasts stay at the bottom.
- **Four sweep lanes** (Claude), one area each: the shell and dialogs, the
  library, the inspector, and the player and timeline.
  - **Sizes:** nine window sizes, from 1100 x 680 to 2560 x 1440 plus two
    browser-tab sizes, with every splitter at its limits and the
    assistant docked.
  - **Drives:** each lane left one (`sizes-*.js`), more than a thousand
    states together.
  - **Findings:** [[UI at every window size 2026-10-19]].
  - **What changed:**
    - the player keeps a 456 px floor (the splitters stop, the assistant
      floats below 1066 px, the transport wraps);
    - library tabs drop to icons when their labels would not fit
      ([[ADR-094 Library tabs keep their labels only while they fit]]);
    - the inspector reflows below 340 px;
    - the track headers stay above the playhead;
    - the in/out range shows on the ruler;
    - the mixer sizes to its strips;
    - Home has a list view and a right-click menu;
    - tooltips work inside dialogs and appear only where text is cut;
    - popovers open on the side that has room.
- **Follow-ups from the lanes' reports:**
  - the zoom keys use the timeline's own limits;
  - the source preview is centered in short windows;
  - long names show their start when renamed;
  - the export dialog's range control has its own class;
  - the keyframe hint reads its gesture from the keymap.

### Lessons paid for in this round

- **A size matrix finds what three sizes miss.** The 2026 x 1084, 1600
  and 1280 audit of 2026-10-16 never reached:
  - a splitter at its cap in the smallest window;
  - the docked assistant in a browser tab;
  - the 2560 px screens where fixed sizes leave half the room empty.
- **Global class names collide quietly.** Two `.segmented` rules each
  looked right alone.
- **Give each lane a list of files it owns.** Four lanes touching CSS
  merged with one docs conflict; what crossed a boundary came back as a
  note in the report, and the lead fixed it after the merges.

## 2026-10-19 — Codex's film test, and every limit it found (Claude Code)

The owner had Codex make a "studio production level" film through the
MCP tools alone, as a test: a 72-second documentary, "Earth, from above",
in 16:9 and 9:16, narrated, scored, graded and titled, with a report of
every limit met. It delivered both at -14 LUFS and listed twelve
problems, plus the status of the fifteen limits found on 2026-10-18 (seven
of them now fixed in use). The owner then asked for all of it fixed, with
as many agents as needed.

- **Four lanes** (Claude), each in its own worktree:
  - **The surface**
    ([[ADR-095 Media is known by its file, agents choose where files go, the guide is read once]]):
    a display name without an extension no longer drops an import; export
    and collect take a `folder`; Codex's client repeated the 3.5 KB server
    instructions in all 156 tool descriptions (188,924 tokens), so the
    instructions now point to `help`; clip details show typography and
    speed-curve points; a wrong argument gets "did you mean".
  - **Voice and music**
    ([[ADR-096 A voice's pace, a song's grid and a mix's balance are measured where they apply]]):
    pace in words a second, each line read again until it lands (Codex
    had retaken ten of eleven lines by hand); emphasis measured and found
    beyond Kokoro; a trimmed song keeps the file's bars and drops; balance
    answers name their window, and every line can be held over the music.
  - **Checks and versions**
    ([[ADR-097 Checks and versions judge by the picture]]): contrast is
    measured behind every title on the rendered frame (Codex's subtitles
    over the sky: 1.26:1); text under 4.5% of the short side (5% for
    social) is flagged; export_versions frames each shot on its subject
    ([[Versions keep the subject 2026-10-19]]) and can save versions as
    projects to fine-tune.
  - **Sound and previews**
    ([[ADR-098 Sound is mixed by role, beds are synthesized, an agent can listen]]):
    tracks carry a role, sound effects get an SFX track; eight ambience
    beds (wind, stream, waterfall, surf, rain, rocket, city, room tone)
    are synthesized locally; preview_audio lets an agent hear the mix or a
    stem; previews draw text at the canvas's size, as export does. The
    stale first motion tile did not reproduce and has a drive.

- **Checked in the desktop app**, built from the merged branch and driven
  through the stdio bridge Codex used: each of its problems was replayed
  (an import named "launch", a trimmed song's drop and bars, lines paced
  on their own, ambience and effects on tracks of their own, a duck that
  holds every line, contrast measured behind each title, the 9:16 check
  keeping the rocket and the Eiffel Tower, an export and a collection into
  a named folder, a second export numbered) and all held. Three things it
  found were fixed: a collection's folder was named `OpenFrame-<time in
  nanoseconds>` (now the project's name); preview_motion with no project
  open answered "Cannot read properties of undefined" (now that none is
  open); the surf bed opened on a lull of up to 9 s on half its seeds and
  fell 20 dB between sets, so under a voice the sea went quiet (now the
  first wave comes within 1.5 s and the roar between sits 6 dB higher).
- **Every drive** ran against the merged web build, three at a time on one
  dev server. The two that stub desktop calls (`media-relink`,
  `desktop-session-jobs`) ran in an isolated desktop instance;
  `longgop-cut` and `music-structure` need their media copied into the
  worktree's `scratch/` first.

### Lessons paid for in this round

- **A real production is the best test.** One film found twelve problems
  that unit tests and drives had passed, because each tool worked alone
  and failed only in sequence (a trimmed song, a renamed import, a check
  that skipped every shadowed title).
- **An MCP client may repeat the server's instructions per tool.** Keep
  the instructions a pointer and put the guide behind a tool.
- **Measure over the window the claim is about.** Pace over the clip's
  length, balance over the whole program and the music's grid over the
  clip's excerpt each gave a number that was true and misleading.
- **Moving a Rust target folder breaks it.** Build scripts record absolute
  paths (Tauri's permission files); `cargo clean -p` the packages whose
  `output` names the old path.
- **A synthesized sound is judged over time, not by its average.** The
  surf bed passed its spectrum, movement and repetition tests and still
  opened on nine seconds of trough; its level second by second showed it.
- **Editing source under a running dev server reloads every page on it**:
  the app an agent is driving and every drive on that server. Edit between
  test runs, or try a change in a copy outside the app's module graph.

## 2026-10-20 — The fifth improvements branch: Claude Code films through its own MCP (Claude Code)

The owner asked for more improvements, tested with Claude Code over MCP,
then for bugs, missing features and edge cases to be found and fixed,
round after round, with as many agents as needed and every decision
taken without asking. The rounds ran on branch `improvements-5`, each
lane in its own worktree, merged and gated before the next.

- **Round 1, features never rendered and looked at** (three lanes):
  - **Graphics** ([[ADR-099 Feathers blur the shape, title runs share a baseline, pictures take a border]]):
    a feather as wide as its shape pinched to a bow tie (now a true
    blur); a range's gradient spanned the whole title; a scaled word sat
    16 px low; a color on a size key was stored as 16,711,680; a group
    move keyed paths it did not change. New: `set_border`.
  - **Sound** ([[ADR-100 A compound clip's sound is a bus, and a bed keeps its balance in every take]]):
    the city bed went digitally silent for 23 s; wind lulled for 7 s;
    every compressor restarted at each 10 s export window (a 6 ms hole
    and a 7 dB jump in every voiceover); a compound's EQ was saved and
    never heard. New: a compound clip mixed as a bus, `sound_cut_off`.
  - **Structure** ([[ADR-101 A song's markers follow its clip, its grid can be given, and designed layouts refit as designed]]):
    86 beat markers drifted off the beat after one move; unique copies
    shared a nested compound; versions broke title cards and split
    screens. New: `set_music_grid`, per-version `overrides`,
    `set_clip_enabled`.
- **The first Claude Code film.** This session's own `openframe` server
  had failed to connect (the app was closed at startup), so a fresh
  headless `claude -p`, run from outside the repository with only the
  OpenFrame tools, made "Northbound", a 38 s travel ad in four shapes, and
  reported 22 problems. Four lanes fixed them:
  [[ADR-102 An edit moves only what its answer names, and the main track keeps the gaps it was given]]
  (an audio-only AI tool packed the main track and moved every later cut
  7 frames, unreported),
  [[ADR-103 Checks see inside compounds, and versions refit cards, scrims and titles as the check judges them]],
  [[ADR-104 Voice and sound an agent can trust without ears]] (pace as
  asked, ducks that follow retakes, `cut_music`, `set_crossfade`, clicks
  measured at joins) and
  [[ADR-105 Answers hold what was asked, tracked titles center on their letters, pictures take a color]].
- **Round 3, hunters** on everything just merged:
  [[ADR-106 What sits on a shot or marks a song follows it through every edit]]
  (11 bugs: captions left behind by inserts; a cut from a clip's first
  frame dropped its id and 88 markers),
  [[ADR-107 A split plays on, a cut keeps its downbeat, and a duck follows its music]]
  (8: every split ticked, and the click check sent agents to a fix that
  refused splits),
  [[ADR-108 set_param sets what a clip has, borders stay outside see-through pictures, versions keep a frame's pixels]]
  (7: a `set_param` on a missing mask left a project no answer or undo
  could read) and
  [[ADR-109 What an agent can set, a person can see and change]] (8 UI
  bugs, and a crossfade a person can make).
- **The second Claude Code film**, "Field notes from orbit", a 46.5 s
  vertical short with two voices, word captions and a 16:9 cut, reported
  24 problems. With the hunters' leftovers they made seven lanes:
  - [[ADR-110 Outlines take their color, solids their alpha, borders blur with their picture, and a shot's pieces carry their titles]];
  - [[ADR-111 A person checks the project, Space presses what the keyboard reached, and a transition on sound crossfades]]:
    the Check tab, the agent's check in a person's words;
  - [[ADR-112 An MP3 plays without its encoder delay, as ffmpeg plays it]]:
    every MP3 had played 23 ms late;
  - [[ADR-113 A freeze fills the pause it was given, a run of lines follows its pictures, and a cut rolls in one call]];
  - [[ADR-114 A duck opens where it is asked and keeps the hand's keys, long words set the pace, a filtered voice keeps its loudness]];
  - [[ADR-115 A voiceover captions itself a few words at a time, and answers give what they share once]]:
    the tester's caption restyle went from 12,436 to 3,779 characters;
  - [[ADR-116 New titles land on top, masks say where they end, wider versions keep the master's framing]].
- **Checked:** every merge passed tsc and the full unit suite (1,516 tests
  at the end); a full drive sweep after each round; each film's exports
  looked at frame by frame.

### Lessons paid for in this round

- **A blind tester is one command away.** `claude -p` from a folder
  outside the repository, allowed only the app's MCP tools and its own
  folder, is a real user's Claude: it found 46 problems in two films that
  every unit test and drive had passed.
- **One app, one tester.** The tools act on the app's one open project,
  so testers run one at a time; fix lanes run beside them on web builds.
- **A global rounding change surfaces in drives, not unit tests.** Ties
  to the earlier frame broke two drives that computed frames with
  `Math.round`, and one module that kept its own rounding put song
  markers a frame from the cuts made on them.
- **A refusal is a contract change.** Refusing `set_param` on a missing
  part also refused the only way to set a sound's EQ; the full sweep
  caught it, the lane's own drives did not.
- **Merge rewritten descriptions word by word.** When two lanes rewrite
  one tool description, merge it against the common base token by token
  (`git merge-file` on one word per line) rather than picking a side.

## 2026-10-21 — The sixth improvements branch: explainers, how-tos and their versions (Claude Code)

The owner asked to keep going: find bugs, missing features and edge cases,
fix them and iterate. Branch `improvements-6` took the lanes left open at
the end of the fifth branch, then two more blind Claude Code films.

- **Leftovers from the fifth branch:**
  - [[ADR-117 A whole file relinks to itself, effects keep their size at every render size, and a split's halves share one compressor]]:
    a clip rounded a frame past its file was refused its own file on
    relink; the RGB split, VHS lines and the pixelate transition were
    sized in render pixels (the viewer showed them 2.7x larger than the
    export); glow, denoise and sketch got radius parameters versions can
    scale.
  - [[ADR-118 A version's captions take its frame, pictures keep clear of them, and fades and push-ins are judged]]:
    a 9:16 short's captions read twice too large on its 16:9 cut.
  - [[ADR-119 A person corrects a song's grid and cuts its bars, markers say what they follow, and the check hears its joins]]:
    the Beat grid section, Cut bars, and `click_at_join` in the check.
- **The third Claude Code film**, a 70 s product explainer cut from the
  app's own screen recordings, found 16 problems; guiding the eye was all
  hand work (16 keyframes per callout move, positions computed by hand).
  [[ADR-120 Callouts and overlays pinned to footage, and frame_region moves]]
  added `add_callout` and anchors;
  [[ADR-121 Captions stay on top, ad elements keep rows of their own, and answers count what moved together]]
  and [[ADR-122 Versions crop around what the editor framed, and callouts stay on what they point at]]
  fixed the rest, including a 1:1 version that had cropped out every
  target the explainer zoomed to.
- **The fourth Claude Code film**, a 58.5 s vertical how-to from the same
  recordings, found 16 more: its 16:9 version floated the fitted shots in
  black with four rings off the frame, and `focus`, `pushes` and
  `overrides` silently did nothing there.
  [[ADR-123 Fitted shots are footage a version reframes, and framing knobs act or say why]],
  [[ADR-124 Answers and hints that tell the truth, captions restyled together, lines as tall as their letters]]
  and [[ADR-125 Elements keep their rows and their room, joins into silence move, callouts click on each part and stay in frame, exports replace when asked]]
  fixed them.
- **Checked:** tsc and the full unit suite after every merge (1,637 tests
  at the end); a full drive sweep reached 185 of 197 drives, all passing,
  before Claude Code stopped it for low memory; each lane ran the drives
  its change touched; both films' exports looked at frame by frame.

### Lessons paid for in this round

- **Screen recordings are a genre of their own.** Natural footage is
  framed on its subject; a screen recording is framed on what the editor
  zoomed to and what the callouts point at. Versions now crop by the
  editor's intent first and saliency last.
- **A knob that does nothing must say so.** Three version options were
  silent no-ops on fitted shots; every one now acts or answers why not.
- **Memory is a shared budget.** With most of the machine's memory already in use,
  three agents plus a two-shard sweep ran the PC out of memory; agents
  now wait under 5 GB free, and the full test suite never runs beside an
  open browser.
- **Two lanes can name the same new file.** Both film-4 lanes added
  `film4Fixes.test.ts`; the merge kept both under different names.

## 2026-10-21 — The sixth branch swept on a second machine, and merged (Claude Code)

The work moved to a new computer with none of the first one's notes. The
handoff's next step was the full drive sweep of `improvements-6`, then a
merge into `main`.

- **Gates:** tsc, the 1,637 unit tests, Rust fmt, clippy and its 40 tests
  passed as they had on the first machine.
- **Drives:** 196 ran (the three desktop-only ones and `music-structure`,
  which needs the private track, skipped), three at a time; 184 passed.
  Of the twelve that failed, six were broken mid-step by Vite reloading
  every page when it first bundled `kokoro-js`, and passed alone. Four
  were real-time playback and downscale checks on the laptop's
  integrated GPU, which pass on its discrete one; the runner now asks
  for the high-performance GPU. `preview-text-weight` measured the
  scaler: its reference used `createImageBitmap`'s high-quality resize,
  which here took 5% of a thin title's ink that the previews and the
  exported file kept; with one downscale for all three they agree within
  0.7% on both GPUs.
- **Fixtures:** this machine's ffmpeg (gyan.dev 8.1) crashes in `drawtext`
  when it has to look a font up; `make-fixtures.mjs` names a font file
  on Windows.
- **Merged** into `main` through a pull request, at the owner's
  direction, with a merge commit.

### Lessons paid for in this round

- **A new machine reruns everything once.** Its first `npm install` has
  no optimized dependencies yet, its GPU and fonts differ, and its tools
  are other builds: the drives that measure timing or pixels are the
  ones that move. Rerun failures alone before reading them as bugs.
- **When the editor page is gone, the MCP server waits forever.** A blank
  desktop page left `list_projects` hanging and Claude Code's connection
  timing out at 30 s; the server should answer that the editor is not
  responding.

## 2026-10-22 — The seventh improvements branch: what other editors have, built by Codex lanes (Claude Code)

The owner asked for as many improvements as possible: features the major
editors have and OpenFrame lacked, everything tested, professional test
edits with voiceovers made through the MCP tools, Codex used for the work
to spare Claude usage, and finished work merged into `main` through pull
requests. Branch `improvements-7` took the work.

**How the round ran.** Claude Code wrote specs, reviewed, ran the drives
and merged; Codex (`codex exec`, from those specs, in its own worktree)
wrote the code and the unit tests. Codex's sandbox could not launch the
browser or vitest's default pool, so every drive was run here; it fixed
its own drive bugs from the results it was given. A read-only Codex audit
first checked thirty features of CapCut, Premiere, Resolve, Final Cut and
VEGAS against the code (five already existed) and ranked the rest.

- **Features** (each a lane, ADR-127 to ADR-137):
  - a timeline clip index and `find_clips`; default transitions on the
    selected cuts; monitor mute and mute/solo keys (ADR-127);
  - fade curve shapes, pitch apart from speed, eight voice-changer presets
    (ADR-128);
  - match color between shots; before/after and reference compare in the
    viewer (ADR-129);
  - crop softness, a rotate dial, masks on adjustment layers, pen masks
    (ADR-133);
  - playback proxies on demand, used by preview only (ADR-131);
  - edit points and Extend Edit, three- and four-point edits with fit to
    fill, range markers and real MP4 chapters (ADR-132);
  - track inserts and a gate, de-esser, limiter and parametric EQ (ADR-134);
  - timeline interchange: OTIO import, FCPXML both ways, CMX 3600 EDL
    (ADR-137).
- **A stream-clipping workflow** (the owner's new direction, for a
  clipping channel run with the streamers' permission):
  `find_highlights` ranks the moments of a multi-hour VOD from the
  streamer's excitement over a rolling baseline, speech, sparse scenes,
  an optional chat replay and viewer-clip times, refined by Whisper on the
  candidates only (ADR-140); `apply_stream_layout` (facecam over
  gameplay), `create_clips` (a project per moment with pop captions, a
  hook and the streamer's credit) and `export_projects` (a batch) turn
  them into shorts (ADR-141). On a 45-minute public-domain NASA landing
  broadcast standing in for a VOD, the touchdown celebration came first;
  the first full analysis took about ten minutes, longer than an MCP call
  waits (see the lessons). The app gained no downloader: a clip channel
  starts from VOD files it has permission to use.
- **The MCP server answers at once when the editor page is not listening**
  (ADR-126): a blank page after a dependency re-bundle had left every
  request hanging for five minutes.
- **Films through MCP.** Two by Claude Code (a 23 s travel ad in three
  shapes, a 34 s documentary short around a NASA interview) and three by
  Codex as a blind tester (a vertical travel tutorial, a beat-synced
  montage, an interview-led documentary), from openly licensed footage and
  music Codex gathered (listed with licenses beside it, never committed).
  What they found became lanes: `auto_captions` for agents, filler removal
  on the shared transcript, snake_case answers everywhere, end-card
  wordmarks and fitted headlines, version title spacing, playable audio
  previews on the desktop, beat montages that reach their end, and more
  (ADR-130, ADR-135, ADR-139).
- **What the full sweep found** after the merges: three layout faults
  (cut voice-preset chips, the transport's total timecode pushed out at
  1366x768, the trim preview in a short panel) and drives grown stale
  with the product (a thirteenth and then fourteenth library tab, new
  undo labels, a pop-in preview, a linear true peak read as dB). A
  low-memory stop ended the first full sweep at 198 of 220.
- **The final sweep** (233 drives, one at a time, on the finished branch)
  passed 220. The thirteen failures were rerun alone and each bisected
  across the round's merges: a sentence's pause one frame short (voice
  lines placed on raw lengths, now on the frame clock), and drives gone
  stale with intended changes (a sample on a color bar's border, a dial
  measured before the panel settled, a second Cancel in the job toasts,
  answers that became jobs, Home holding no project, ADR-139's ducking
  and focus rules, a staged slider, a recorded take timed by the wall
  clock). All thirteen pass on the merge, with 1,937 tests.
- **What the clipping blind test found** (a Codex tester working a
  45-minute VOD like a clip channel's day, stopped by low memory before it
  exported): every slow tool timed out the same way, captions on a 40 s
  clip heard the whole 45-minute file, the hook covered the streamer's
  face, the credit sat in the apps' button area, a speech WAV came in as
  music, and the app's WebView2 grew to 14.6 GB. Long tools now answer
  `running` with a job id inside 45 s (`job_status`, `cancel_job`) and
  captions hear only the clip's window (ADR-142); clip templates pass
  their own checks and imports judge speech from the audio (ADR-143);
  caches have byte budgets and owners and a closed project gives its
  memory back: one highlight run on the VOD still peaks at about 5.5 GB,
  but switching projects returns the app to 2.0 GB, where only a page
  reload did before (ADR-144). Scene sampling now spans the file coarse to
  fine: sampled from the start, a slow run covered only its first 16
  minutes and favored early moments.
- **Leftovers from earlier rounds** (ADR-136): a split compound clip's
  compressor stays continuous, wide glows use the blur pyramid, versions
  follow callouts inside compound clips and lift burned captions over
  rings, tall end cards use their column, silent-join hints work without a
  beat grid.

### Lessons paid for in this round

- **Codex is a good implementer and a blind tester, and cheap for the lead.**
  A detailed spec (files, data model, command, UI, tests, drives) came back
  as working code with mutation-checked tests nearly every time. Its blind
  films found 30-odd real problems the drives had passed.
- **Codex's sandbox cannot launch a browser or vitest's process pool**
  (`spawn EPERM`): it runs vitest with `--pool threads` and leaves drives to
  the lead. Its MCP calls need `--approve-for-me` (approvals "never" refuses
  any tool not marked read-only).
- **Keep the app under test off the integration branch.** A merge into the
  checkout the desktop app runs from reloaded the page under a tester; the
  app now runs from its own branch, fast-forwarded between tests, and merges
  happen in an integration worktree. (The reload was also the first real
  test of ADR-126: the tester was told what happened instead of waiting.)
- **Merged test files lose a closing brace.** When two lanes append tests at
  the end of one file, git keeps the shared `});` outside the conflict;
  keeping both sides leaves the first test open. The union helper closes it.
- **Two lanes, one component.** Proxies and interchange each added submenus
  to the menu, one drilling down, one flying out; the merge kept one design.
  Give lanes the shared components they may not change.
- **A drive's number is a claim about units.** The mixer reports true
  peak linear; read as dBTP it looked like normalization clipping by
  0.9 dB, and the fix lane first set out to change correct code.
- **A long analysis must not ride one MCP call.** The HTTP server waits
  300 s; a first highlight pass over 45 minutes took about ten. Long
  tools answer "running" and report through a status tool, as exports do.
- **Every desktop-only path needs the desktop.** Auto captions passed in the
  browser (the clip was already heard) and failed at once in the app; the
  English-only model refuses a language.
- **The app's WebView2 grew to about 6 GB** over a session of ten projects
  with exports, voices, Whisper, music and proxies, and with parallel drives
  and Codex lanes the machine ran out of memory: Claude Code stopped the
  sweep. Size parallel work to what is left after the app, and look into
  the app's memory over a long session.
- **Releasing memory changes what reads see.** The first memory fix
  zeroed the compositor's size on project close; the next save read the
  viewer for the Home card, got no pixels and failed, so `open_project`
  refused to switch. Before, that read returned the previous project's
  frame: a wrong thumbnail nobody noticed.
- **A budget that stops early must stop evenly.** A time-boxed pass that
  walks a file from its start biases every score toward the start.

## 2026-10-23 — The shot log: a second transcript of the picture, written by a local model (Claude Code)

The owner asked for a way to hand footage to an AI and have it know what
happens in it, "a second transcript" beside the speech one, so it can
choose what to clip in and out and how to join the pieces; first as a
separate private repository, then, mid-turn, as part of OpenFrame, running
on the user's computer with nothing for them to install or start.

**What it is.** The desktop app measures a file in one ffmpeg decode
(every frame's change for exact cuts; motion, pan, brightness, color and
sound level) and describes each moment with Qwen3-VL-4B (Apache-2.0),
which it downloads once (2.98 GB with llama.cpp's Vulkan build, verified
by SHA-256) and runs itself beside the editor, on the discrete GPU, with a
private key, stopped when idle (ADR-145). The shot log reads as a
screenplay (time, shot size, camera, the action, on-screen text, sound,
speech already heard), searches, and suggests In and Out points with
reasons and how to join two pieces. Five MCP tools: analyze_footage,
get_shot_log, find_shots, suggest_edit_points, describe_moment; and a Shot
log library tab.

**How it was built.** Before writing a spec, Claude Code ran the model on
this laptop: 3 to 5 s a moment on the RTX 5070, accurate (it read the
landing's telemetry screen word for word). Two Codex lanes then built the
Rust side (X1) and the TypeScript side (X2) in parallel to one written
contract; they merged without a conflict and the command names matched.
Claude Code fixed an In/Out pair that could cross, a drive fixture longer
than its 10 s video, and a missing software retry when a hardware decoder
fails, and added brief reading and pages after the first real log.

**Measured in the desktop app.** The first call downloaded the describer
in about 110 s; a 5-minute stream read in about 170 s; the 45-minute NASA
broadcast in 38 minutes (236 shots, 443 moments), matching what is known
of it (a cut at 30:34.17 to the room cheering, "WE LANDED!" read at 30:39,
clapping at 27:14 as the parachute is called).

### Lessons paid for in this round

- **Try the model before writing the spec.** Ten minutes on the real
  machine found what the spec then had to say: the integrated GPU is
  listed first, and without a maxLength on every string the model loops
  on its description until the token limit.
- **Two lanes, one written contract.** Command names, argument spelling
  and JSON shapes fixed before either lane started let Rust and
  TypeScript be built at once and merge cleanly.
- **A full log is too long to read.** 443 moments are about 190,000
  characters; an agent needs a skim (brief, alike moments folded) and
  pages, then the full text of the window it chose.
- **Hugging Face's downloader needs symlinks Windows refuses** without a
  privilege; download the files directly.

## 2026-10-24 — The shot log checked end to end and made robust (Claude Code)

The owner asked for the shot log to be checked, its bugs and edge cases
fixed, the feature improved and everything tested again. Claude Code probed
the desktop app first with files whose answers were known (exact cuts, a
picture starting a second after its sound, variable frame rate, a 0.6 s
clip, a rotated phone video, no audio, trimmed, sped-up and reversed clips,
cancel and resume) and found six bugs; two Codex lanes (Rust, TypeScript)
fixed them and built the improvements (ADR-145's dated sections, ADR-146).

**Fixed.** Cuts on variable-frame-rate video landed up to 24 ms off (the
average rate was sampled); no-audio files read "quiet" and got sound-based
edit advice; the brief view marked a CUT outside its window; ranges past
the end were refused; a question about three frames was answered as three
pictures; objects went into on-screen text; the download bar ran backwards;
the Shot log tab crashed on a project with no video; and llama-server held
10.7 GB of system RAM (an 8 GiB prompt cache on by default), which ran the
machine out of memory and stopped a test run.

**Improved.** Two descriptions at once (the 45-minute log in 28 minutes, from
38); downloads resume, disk space is checked, a describer the GPU drops is
restarted; find_highlights reads the log's picture evidence; search knows
editing synonyms; one call can hear the speech too; the panel has
thumbnails beside each moment, folded repeats, and In and Out set in the
source monitor.

**Checked in the desktop app.** The describer peaked at 2.7 GB of RAM; on
the NASA broadcast the touchdown (30:34) ranks first, the first image
(33:00) fourth and the parachute's applause (27:15) fifth, where before the
parachute missed the top six. The final sweep passed 230 of 233; the other
three pass alone or after a runner fix.

### Lessons paid for in this round

- **Probe with answers you know.** Generated files with cuts at known times
  found the frame-rate and offset behavior in minutes.
- **Read a dependency's defaults.** llama.cpp's server caches 8 GiB of
  prompts unless told not to; nothing in our requests could reuse them.
- **A heuristic needs the real data.** On the landing log the first picture
  weights ranked clocks, head counts and "(intense focus)" above the
  touchdown; the saved log, read offline, showed which words to trust.
- **Drives must not depend on load order.** Resource timing keeps 250
  entries; the app outgrew it.

## 2026-11-19 — Every branch accounted for, and the story tools (Claude Code)

The owner asked for every branch to be brought into one, for whatever was
still open to be understood, and then for the MCP tools to be improved so
an AI makes better videos, adding what the big editors have and OpenFrame
lacked.

**Branches.** `main` already held everything. `improvements-6` to
`improvements-9` are merged (pull requests 1 to 4), and GitHub lists no open
pull request or issue. The three remote branches not merged, `bg-removal`,
`compound-clips` and `timeline-ux`, are the WIP backups parked on
2026-10-14: each feature was finished and landed on `main` on 2026-10-16
in other commits (ADR-032 and 033, ADR-037, ADR-046 and 047), and every
file they add exists on `main` in a longer, finished form. Nothing was
merged from them and they were left where they are.

**What the survey found.** The 197 tools were read against Premiere,
Resolve, Final Cut, VEGAS and CapCut. Seven gaps were small enough to close
at once, on branch `improvements-10`
([[ADR-147 Story tools reuse the title, the roll and the detached sound]]):

- `jl_cut`: a J or L cut in one call. The shot log advised them, but the
  edit was two calls with placeholder ids.
- `add_counter` and `set_counter`: a title whose number counts (a
  statistic, a countdown, a stopwatch).
- `add_credits`: a credits roll at one steady speed.
- `highlight_words`: chosen words styled in every caption at once.
- `add_progress_bar`: a line that fills over the video.
- `export_frame`: a frame written as a PNG or JPEG, for a cover or a
  thumbnail.
- A `documentary` playbook and prompt for an interview with cutaways, the
  genre the playbooks did not cover. `suggest_edit_points` now names
  `jl_cut` in its J and L cut advice.

**The playbook run end to end.** `scripts/drive/documentary-flow.js` then ran
the documentary playbook over MCP on two synthesized interviews (flite
speech over a plain picture, with a pause before and after the talk, added
to `make-fixtures.mjs`). It found what the tool-by-tool drive could not:

- a J or L cut's join was a `click_at_join` warning from `check_project`
  (the join now gets a 30 ms crossfade);
- Whisper's "12,000" came as "12" and ",000", so a caption began with a
  comma, and "year," (stamped 20 ms long) fell out of its caption;
- a ripple trim of a picture whose sound is detached left the next shot's
  sound where it was, half a second out of sync, with nothing said
  (`trim_clip` now takes the detached sound along, and any agent edit that
  leaves a detached sound out of sync says so and names `sync_to_clip`).

After the fixes the flow ends with every spoken word in the captions,
"ok: nothing found" from the check and -14 LUFS passing the online spec.

**Checked.** tsc; the production build; 2,026 unit tests (in the first full
run two pitch-shift tests timed out at 5 s under load; they pass alone in
2 s and in every later full run, and do not touch this change);
`story-tools.js` and `documentary-flow.js` over MCP in the web build, a
contact sheet of each looked at by eye, and twenty-four existing drives
around text, captions, shapes, linked audio and the check. One of them,
`script-captions.js`, first read `add_voiceover`'s answer as undefined: on a
fresh browser profile the voice model downloads first and the answer is a
job (trap 29 of [[Driving the app]]); its `call` now follows the job.
`ad-spot.js` could not run: its downloaded fixture answered 429. Rust
was not changed, so its gates were not run. `export_frame` wrote no file:
it needs the desktop app, which was not started in this round.

### Lessons paid for in this round

- **A template must pass the app's own check.** The roll's first default
  size, 48, is one under the readable floor on 16:9 (49); the drive's
  `check_project` call caught it, as ADR-143 had already taught for clip
  templates. Run the check on what a new tool makes before choosing its
  defaults.
- **Prove sound with a fixture that says where it is.** `flash-beep-30.mp4`
  beeps half a second into every second, so six onset times in the exported
  WAV showed whose sound plays on each side of a J or L cut; clip times in
  the project could not.
- **Compare a new picture path with the old one, pixel for pixel.** The
  counter's held number against a plain title of the same words: zero
  pixels differ, so everything a title does applies.
- **Run the playbook, not only its tools.** Each tool passed its own
  drive; the five problems above only showed when the steps ran in order
  on something like real footage. A playbook is a program: give it a
  drive.
- **A hint is a promise.** `jl_cut` said to trim first and call again;
  doing exactly that hit the sync bug. Follow a new hint's recipe in a
  drive before shipping the hint.
- **Fixtures need handles.** Speech that starts on a file's first frame and
  ends on its last cannot be J or L cut; real takes have a pause at both
  ends, and so do the interview fixtures now.
- **A parked branch is not open work.** The remote backups looked unmerged
  to git and were long finished; the handoff said so, and a file-by-file
  look at `main` confirmed it before anything was touched.
- **`gh` and `git push` may have no credentials in a session.** The public
  API (`api.github.com/repos/<owner>/<repo>/pulls`) and `git ls-remote
  origin 'refs/pull/*'` answer what is open without them; pushing waits for
  the owner.

## 2026-11-19, later — What was still missing: punch-ins, multicam, a slideshow (Claude Code)

The owner looked at the story tools and asked for everything still
missing to be added, merged and pushed: the project is for an AI to make
its own decisions in. Branch `improvements-11`
([[ADR-148 Punch-ins keep what they applied, angles switch by held opacity, a slideshow is ordinary clips]]).

- **`punch_in_cuts`**: the jump cuts `remove_silences` leaves, hidden by
  drawing every other piece a little larger about the speaker, keyed
  framing included, and taken back exactly on a second call.
- **`switch_angles`** and a second camera in `sync_audio`: multicam with
  nothing split, the switch an opacity key that holds.
- **`add_slideshow`**: pictures end to end, each with a steady move and a
  transition.
- **`preview_frames` without times**: the middle of every shot, one call.
- The social_short playbook frames the take before cutting it up and
  punches in after; `scripts/drive/social-short-flow.js` runs it, as
  `documentary-flow.js` runs the documentary one.

**The desktop app could not be opened.** This session ran in Windows
session 0 with the screen locked: `npm run tauri dev` built and died with
"WebView2: Invalid window handle". So `export_frame` has still written no
real file, and the blind test below ran against the web build.

**A blind test on real footage.** A fresh model was given only the MCP
tools (the web build, served frozen so edits here could not reload it), a
77 s public-domain NASA interview and two Earth-from-orbit reels, and a
brief: a 45 to 60 s documentary short. It made a 53 s film in 80 calls and
27 minutes. No call errored and `check_project` passed, yet the film was
not deliverable, and its report listed fifteen problems. Fixed here
(ADR-148, "What a blind test found"):

- captions that dropped the last word before a pause, a word stamped with
  no length, and split "long-term" and "heat-trapping";
- whole-line captions that broke mid-phrase and ran sentences together;
- cutaways placed blind, half of them across a cut or on a reel's title
  card: `preview_media` with `shots: true` is a shot list of a file;
- a second `split_scenes` handed the first call's job; `job_status` that
  could not wait;
- lines reordered with five overwrites: `move_clip` with `mode: "insert"`;
- a transcript of 230 loose words: sentences, with the pause after each;
- captions over a lower third, music ducked from its first frame, a
  loudness report that could not see a talk on the main track, 81 scene
  markers with no way to clear them, and a few smaller ones.

The same cuts on the same file were rerun before and after: the captions
that read "but they are related to one" and "It also refers to -term
changes" now read "but they are related / to one another." and "It also
refers to long-term / changes over many decades".

**Checked.** tsc; the production build; 2,052 unit tests; four playbook and
tool drives over MCP in the web build (`cut-tools.js`,
`social-short-flow.js`, `documentary-flow.js`, `story-tools.js`); and a
sweep of every web drive, whose result is in the handoff. Rust is
unchanged.

### Lessons paid for in this round

- **A blind test finds what drives cannot, and a scripted playbook finds
  what a blind test cannot.** The drives proved each tool; the playbook
  drives proved the order of steps; the blind tester found that the
  captions lose words on real speech and that cutaways cannot be chosen
  from frames six seconds apart. Run all three.
- **Reproduce a tester's finding on its own footage before fixing it.**
  Two of its caption complaints were three different causes, and one (a
  caption "starting late") was not a bug: the audio showed the speech
  starting where the caption did. The tester never listened.
- **No error is not a pass.** Every call succeeded, and the check passed a
  film whose mix failed its spec. The tester's own verdict was "not
  deliverable".
- **A model does not listen unless the playbook makes it.** The tester
  used no `preview_audio`. The playbook's last step now names it.
- **A recognizer's word ends are not word ends.** Whisper stamps a word's
  end where the next begins. Trust starts; cap a word's length by its
  letters.
- **A long tool keyed by its name answers the wrong question.** The job
  registry found "the running job of this tool" and returned it for other
  arguments.
- **Freeze what a tester runs on.** The tester's app was a built copy
  served from `dist`, so source edits could not reload its page; then a
  `npm run build` rewrote `dist` under it. Copy the build somewhere of its
  own.
- **Session 0 has no desktop.** A GUI app cannot be launched from a
  non-interactive Windows session: check before planning a desktop run.

## 2026-11-20 — A second blind test, on the fixed build (Claude Code)

A second fresh model made the same NASA documentary short on the fixed
build (web, 80 calls). Every caption carried every word; it read the reels
as shot lists, cut by sentences, reordered with one call and measured its
sound. Its verdict: "a presentable cut, not a finished one". Sixteen
findings; [[ADR-148 Punch-ins keep what they applied, angles switch by held opacity, a slideshow is ordinary clips]]
lists them and what was done. A sweep of all 238 web drives ran beside it
(the result is in [[Next agent handoff]]).

Fixed: a finished job's picture is a content block, not base64 in the
status's text; `preview_media` calls run side by side; a long shot gets
several tiles; `generate_music` keeps a section's `seconds`; a caption too
fast to read grows into the quiet after it; the documentary playbook looks
at the interview before cutting it and measures loudness as exported.

**Lessons**

- **A fix for one tester is a finding for the next.** Refusing a second
  call of a busy tool stopped the job mix-up and then blocked every look
  for seven minutes. Test the fix on the whole flow, not on the finding.
- **A scene detector finds cuts, not shots.** Dissolves, wipes and a title
  that comes and goes are inside its "shots". Say so where the list is
  read, and show a long shot more than once.
- **Say what a result is made of.** A picture inside JSON is a megabyte of
  text to a model; a picture as an image block is a picture.
- **A playbook step is a claim: run it.** "measure_loudness kind film with
  spec online" failed on the playbook's own film. The export normalizes;
  the raw mix does not meet a spec, and the step must measure what ships.
- **An interview file is often already an edit.** It has its own
  cutaways, wipes and cards: look before cutting by transcript.
- **A model cut off by a usage limit can resume.** The servers were left
  running and the tester picked up its project where it stopped.

## 2026-11-21 — A short tool list, and a blind test with a small model (Claude Code)

The owner asked what still stood between an agent, "both smart and dumb",
and a full video made through the MCP tools. Nobody had measured what a
client pays to connect: 207 tools, 363 KB, about 91,000 tokens before the
model's first word. [[ADR-149 A short tool list for small models, and descriptions with a budget]]:
a client that asks (`/mcp?tools=core`, `--mcp-stdio --core-tools`) is
offered 56 tools and `call_tool` for the rest, about 20,000 tokens; both
lists give a description by its opening sentences and a title's style
once, which takes the full list to 76,000 with nothing removed.

A Haiku-class model on the short list then made the NASA documentary
short: 66.7 s, 55 tool calls, 20 minutes, two tool errors, a project check
with no errors. A contact sheet of its film showed a lower third outside
its box and an end card whose lines ran together, both passed by the
check; its captions had read "you" and "Thanks" over music. The ADR lists
what was found and done. A second run on the fixed build: 62 s, 56 calls,
13 minutes, no tool error, a check with nothing found, and none of those
defects in its film.

**Lessons**

- **Measure the door before the rooms.** Two blind tests judged the tools
  through a script that called them by name, so neither saw the list a
  real client loads. Count the tokens of `tools/list` when tools are added.
- **A check's fix is an instruction, and a small model follows it
  exactly.** "set_text style.size 49 or more" on one line of a template
  took the template apart in two steps. A fix must leave the thing whole:
  name the group, not the part.
- **A design tuned for its sample words is not a tool for an agent.**
  Templates lay out for "Alex Rivera, Creative director". An agent's
  words are never the sample. Give agents the element that measures its
  words (`add_ad_element`), and say in the other's first sentence what it
  is for.
- **A recognizer writes on music.** Whisper answers "you", "Thanks." and
  "Music" over a score. Skipping silent windows is not enough: drop the
  lone sign-off where a source is recognized.
- **Say the next call, not the next tool.** "call job_status with job_id"
  got the first tool's arguments. The literal call with the real id is
  copied as it stands.
- **Read the tester's film, not only its report.** It reported nineteen
  stumbles and missed its two worst defects, and it said it had replaced a
  shot that was still there.
- **A small model works well from a short list.** It read `help`, followed
  the playbook's order, batched its edits and looked at its frames. What
  it lacked was judgment about what it saw, which is the check's job.
- **This machine blocks a build script.** `cargo clippy` stopped at
  "An Application Control policy has blocked this file" on a dependency's
  build script; `cargo fmt --check` and `cargo test` ran. Lint the Rust on
  a machine without that policy.

## 2026-11-30 — An app's promo made over MCP, and what it found (Claude Code)

The owner asked whether the MCP tools could fully make promotion videos
for his applications, such as RacePulse, then for whatever fixes that
took, decided without asking and pushed to `main`. He will give the music.

The `ad` playbook had not been run since October, so the promo was made
twice ([[ADR-150 A font file is media, one frame is shown large and ruled, and the check knows what a callout points at]]).

- **First, in the web build, with the tools as they were.** A 22 s cut
  came together in about fifty calls, and seven things were wrong with the
  tools: the brand's font files could not be imported; one frame of a
  recording was too small to read a widget in; a caption sat on the pedal
  trace the ring pointed at and the check passed it; the check named the
  tool's own tilted offer badge; captions were a third font; the 9:16 end
  card's button was drawn across its url and subline; two counters side by
  side crossed on 9:16 and 1:1.
- **Then the fixes**, each with a test that fails on the code before:
  `import_media` takes font files; `preview_media` shows one frame large
  and rules it in tenths (`grid`); `check_project` has `text_over_callout`
  and `font_missing`, and judges titles turned alike in their own frame;
  captions take the brand's body font; a version wraps a held line to its
  group's room and pushes the parts under it down; titles side by side are
  stacked where they would cross.
- **Then again, in the desktop app.** Real paths, the app's own MCP
  server, real exports: 22.5 s, six voice lines, a ring gliding over four
  widgets as each is named, counters, a badge, an end card, a song ducked
  under the voice. The check found nothing on its first run. Delivered:
  16:9, 9:16 with blurred bands (the whole screen shows) and 1:1, each at
  -14.3 LUFS by the app and by ffmpeg, and a cover from `export_frame`.

**Checked:** tsc; 2,083 unit tests; the desktop debug build run with its
window minimized and driven only through MCP; and eighteen web drives, one
at a time, all passing: `app-promo-flow` (new), `ad-elements`,
`ad-versions`, `ad-spot` (its fixture downloaded this time),
`callouts`, `caption-looks`, `export-versions`, `versions-stack`,
`versions-leftovers`, `versions-subject`, `fonts`, `check-measured`,
`check-text-box`, `mcp-guide`, `preview-width`, `mcp-io-surface`,
`mcp-film-fixes` and `auto-captions`.

**Not run:** the Rust gate (no Rust changed) and the full drive sweep.
`script-captions`, `social-short-flow` and `documentary-flow` were next
when the session stopped its dev server and the drive run for low memory.
Two small changes came after the last drive and were checked by tsc and
the unit suite only: the built-in fonts are left out of `font_missing`,
and a font dropped on the media panel shows a toast.

### Lessons paid for in this round

- **A screen is not a face.** An app's parts are small, and its promo is
  about them: the frame has to be large enough to read and ruled so a
  region can be read off it. Guessing a region from a 320 pixel tile put a
  ring 3% of the frame off its widget.
- **An overlay lives where captions do.** A product drawn at the frame's
  edges and bottom meets the captions' default place. The check now
  compares the two; the playbook says to move the captions.
- **The tool's own output is the first thing the check must pass.** Twice
  the check named something the tools had just made (the tilted badge, the
  9:16 end card). A design check that cries at the house style teaches an
  agent to ignore it.
- **Run the playbook, not its tools.** As with the documentary: every one
  of these was found by making the film in order, none by a tool's own
  drive.
- **`document.fonts.check` is true for a font nobody has.** Nothing needs
  loading, so it answers true. Measure the letters beside two generic
  faces instead.
- **Memory stops a long run here.** With about 5 GB free, a dev server and
  a batch of drives left running while the session wrote docs were both
  stopped by Claude Code for low memory, and eight headless Edge processes
  were left behind (found by `playwright_chromiumdev_profile` in their
  command line, and closed). Run the drives in the foreground, a few at a
  time.
- **The desktop app runs from this session.** The debug build
  (`src-tauri/target/debug/openframe.exe`) loads the dev server on :1420;
  started with `-WindowStyle Minimized` it stays off the screen, its MCP
  server comes up on 47280 when the owner left it on, and a script posts
  with the token in the app's config folder. Close it by its window, not
  by force, when done.

## 2026-12-12 - Reviewing a product demo in several shapes

Codex reviewed the agent workflow from choosing footage through delivery.
The ad playbook already covered branding, screen framing, captions, music
and multiple shapes. The missing feedback was where a crop makes details
soft and where the final layout obscures the very control being shown.

- A caption cleared a ring at the midpoint but covered the second target
  at 3.2 s in portrait. Inspecting the contact sheet confirmed the issue.
  The position from `text_overlaps` cleared the target on recheck.
  The same report now gives the time to request from the master even
  when a shorter cut moves the closing card.
- The zoom control alone cannot tell how far a shot enlarges the source.
  The Ad check and `frame_region` now account for the original dimensions,
  and `export_versions` uses the actual delivery plan. The agent sees a
  tip and can choose a wider crop or a tighter shot from a sharper source.
- [[ADR-151 Promo checks report source enlargement and version-specific fixes]]
  records the sampling limits. [[Web capability log]] lists the eight
  headless drives. Native desktop delivery remains unverified in this pass.

## 2026-12-22 - An audit, short-form editing and a smaller tool list

The owner asked for every fault to be found and fixed, for the depth of
Premiere and VEGAS behind CapCut's simplicity, and for an MCP server that
lets an agent build a finished short in today's styles. Six branches ran
side by side in their own worktrees and landed one by one on
`modern-editing`.

**A finished short in one call** ([[ADR-158 A finished short in one call]],
[[Short-form edit styles]]). `make_short`, `build_video` and
`apply_edit_style`, and a Styles tab for a person.

- **Punch-ins were placed as if pixels were fractions.** The pictures
  looked almost right. The arithmetic now lives in `lib/heads.ts` with a
  test.
- **The hook sat across the speaker's face** and no check said so. It was
  seen by opening the contact sheet, so open it.
- **Analysis is three times faster.** Frames are read from the decoder's own
  planes when it gives them (14.7 to 3.0 ms a frame at 1080p) and find the
  same cuts.

**Work the editor lost or misplaced** ([[ADR-155 A head trim carries the shot's own words and sound, and the last edit is kept as the app closes]]).
Captions slid off their words after a head trim, the last edit was gone
after a reload, and missing media played black in silence.

- **A closing page can count only on synchronous storage**, so OPFS alone
  cannot save the last edit.
- **A Tauri window with a JavaScript close listener needs
  `core:window:allow-destroy`** to close at all.
- **Comparing clip starts cannot see a magnetic head trim**: the start does
  not move.
- **A drive that fails only under load found a real bug.** A longer wait
  looked like the cure. The cause was the player's clock overwriting a seek
  made while it played, and a preview forgetting where to return to after
  an edit.

**Commands keep the document whole** ([[ADR-152 One check guards locked tracks, and set_param writes only what reopens]]).
Random commands, with the document checked after each
(`commands.fuzz.test.ts`), found twenty that edited locked tracks and a
`set_param` that wrote projects which did not reopen.

- **A rule every command must remember gets forgotten.** Check the result
  in one place.
- **Fresh seeds kept finding bugs** after earlier ranges passed.
- **Compare a failing drive with HEAD** before blaming the change or the
  machine: one `speed` failure was a real lost frame, the rest were not
  ours.

**Captions of 2026's shorts** ([[ADR-153 The app brings its caption fonts, and the spoken word pops, sits on a pill or lights up]]).
Seven font families ship with the app, and seven looks use them.

- **A title on a canvas does not make the browser load its font.** Load the
  faces before the first draw.
- **Whisper leaves gaps of one to four frames between words**, which blink
  when captions are one word each.
- **Two neighboring words that pop at once nearly touch**: one gives up
  exactly the room the other takes.

**Cards, chats, lists, name cards, before and after** ([[ADR-154 Short-form elements are laid out in units of the short side, and step time is planned, not drawn]]).

- **Lay an element out in units of the short side** and a version moves it
  instead of refitting it. Its outline's margin has to be inside the safe
  area too.
- **A wipe's line drawn as the picture's border cannot drift** from the
  mask.
- **Step time belongs in the plan**, so preview and export agree.
- **Plain value noise shows its grid** in a film burn. Turned octaves hide
  it.

**About ninety tools** ([[ADR-157 About ninety tools, every old name still callable]]).
A client is offered 99 tools and about 52,300 tokens, down from 207 and
76,700.

- **Follow your own playbook.** The `social_short` title failed
  `check_project`, and only making the short showed it.
- **An edit must name what it made.** `remove_silences` left pieces whose
  ids the next step needed.
- **A list is not the answers.** `job_status` without an id returned every
  finished job's result, pictures as base64 included.
- **Read the tool list as the client gets it.** Shortening it had dropped
  the fields of 28 parameters, such as the steps of a `batch`, and every
  test passed.

**One row of named tabs** ([[ADR-156 The library is one row of names, and defaults follow the canvas]]).

- **A button pinned inside a scrolling card overlaps the fields** passing
  under it. Pin it outside the scroller.
- **A test that clicks the fifth tab breaks when a tab is added.** Click it
  by name.
- **Two lanes changed one helper for different reasons.** Captions were
  given a size cap on wide canvases, and titles, which used the same
  helper, shrank with them. A unit test caught it in the merge.

**Two readers who had not written it.** A fresh agent made a 31 s short from
the server's own help in 12 and a half minutes and gave it 6.5 out of 10. A
reviewer read the merged branch and reproduced twelve bugs that 2,300 passing
tests had missed.

- **Whisper's word times are worst where cuts fall.** "Not" was stamped
  0.6 s early, in the pause before it. Measured pauses fix what a better
  guess cannot.
- **Joining short sounds to the silence around them cut "fossil" out of
  "fossil fuels".** Only a sound beside a real pause is a click.
- **A long edit needs an owner.** One undo step over a minute of work took in
  whatever the person did meanwhile, and an undo halfway left captions over
  an empty track under the words "ready to review".
- **Check before opening, not after.** A second `make_short` ended the first
  and was then refused, leaving an empty project.
- **An id list goes stale when a clip is split.** The half with the new id
  belonged to no style and was never taken away.
- **A test of the geometry passed while the title sat on the nose**: real
  heads on a close-up are measured only down to the eyes.
- **Fixtures that failed to download look like bugs.** Fourteen drives failed
  for want of one file. Trying the download again fixed them, and one of
  them then found numbers cut off in a narrow inspector that nobody had seen.
- **Run a failing drive on the base commit before explaining it.** Seven
  failed there too; two that did not were a font that now really loads and
  a tab that had moved.
- **Compare playback one build at a time.** `longgop-cut` dropped 27 frames
  beside another drive and none alone, on the old build and the new one.
- **A drive must follow the job it started.** A song or a voiceover takes
  longer than a call waits when the machine is busy, and "running" was read
  as the finished answer.
- **Say what an agent may not do while a job runs, in the refusal itself**:
  which job, how to wait, how to stop it.

**On this machine.** An Application Control policy blocks new executables
at times: `cargo clippy` ran only on a later try, and `main.rs`'s own tests
never did. The session had no desktop, so the app itself was not started. Vite keeps a second copy of a module after a hot update: restart
it before trusting a drive that imports `/src` modules.

## 2026-12-24

**A finished vertical video, cut to music, made only through the MCP server**
([[ADR-159 The app says what it measured, and says where to go next]]). One
minute, 73 shots from wide 4K files, titles, a title behind its subject, sound
under music. Laying the 73 shots on the beat took one call and a tenth of a
second. What went wrong went into this round, each with a test that fails
without its fix.

- **A rounding error is passed on by whoever is not told.** One cut in a song
  kept the beat to a tenth of a millisecond. The second cut undid it for every
  piece after, because only the first piece knew about the part of a frame.
- **A name is a claim.** "Drop" on every loud part was no use to somebody
  looking for the drop.
- **Similar is not the same as repeating.** A level that hardly changes
  resembles itself at any delay. A beat stops resembling itself, then does
  again.
- **Measure what can be seen.** The contrast of a title behind its subject was
  mostly the subject's.
- **A test can pass for the wrong reason.** The first test of the song's beat
  passed without the fix, since its own arithmetic wrapped a negative number.
  Take the fix out and watch the test fail before believing it.
- **A long call answers as a finished job, with its answer inside.** Read
  `result`, or a report looks like it is missing.

**Exports had black tiles in one frame in seventy, and nothing said so**
([[ADR-161 The encoder is given pixels, not a GPU canvas]]). The encoder was
given the canvas on the GPU and could read it half drawn. It gets the pixels
now. A 1080p export takes no longer, a 4K one about a fifth longer.

- **A valid file can hold a broken picture.** It decoded without an error, had
  the right length, size and loudness, and passed the check. Looking at the
  frames is the only thing that found it.
- **The first look blamed the contact sheet, and was wrong.** One frame
  decoded clean at full size, but it was not one of the broken ones. Specks on
  a sheet are the file's until the same frame, at full size, says otherwise.
- **Export twice and compare.** Whatever differs between two exports of one
  project is a fault, whatever is in the picture.
- **A flat color finds in 8 s what a real edit hides.** Any dark pixel is damage.

**Shot lists of 4K files in seconds** ([[ADR-160 Scene scores come from FFmpeg
on the desktop]]). Every frame was read back through the webview, slower than
playing the file. FFmpeg decodes and shrinks them now, on the GPU where it
can, and Rust scores them: a minute of 4K60 went from 108 to 10 s (VP9), 138
to 11 s (AV1) and 103 to 17 s (H.264). Real files through the tool itself, in
a development build: 349 to 49 s, 138 to 28 s, 33 to 9 s.

- **`-hwaccel auto` decoded AV1 no faster than software.** Name the decoders
  and try them in order.
- **Synthetic files all agreed; a dark, grainy one lost a cut.** Averaging
  samples took out the grain that the lowest score for a cut was set with.
- **Not everything slow wants Rust.** Reducing noise in four minutes of stereo
  froze the window for 9 to 12 s. It takes as long in a worker, and the
  longest freeze is under 0.1 s, in the browser build too.
- **`Math.hypot` is slow.** A plain square root took finding the beats in four
  minutes of sound from 0.9 to 0.55 s.

**Fast cutting: the action lands on the beat, and exports stop waiting**
([[ADR-162 An action edit lands the moment of contact on the beat]],
[[ADR-169 The GPU draws ahead, and hands the encoder video-range pictures]]).
A second one-minute video, 79 shots at 60 fps, most of them under a second.
`cut_to_beats` takes the moment something lands, a layout cell follows its
subject, and `check_project` finds the frames of a neighboring shot at a
clip's end. The same export went from 77 to 64 s and is in video range.

- **Every export so far was full range.** The tag said so, and players that
  ignore it crushed the blacks. Nobody had looked at a gray in the file.
- **`scale` and `format` in FFmpeg convert the range by themselves.** Two of
  our own measurements were wrong that way. Read a file's levels with
  `extractplanes=y`.
- **Most of an export was `readPixels` waiting for the GPU**: 41 of 74 s. A
  pixel buffer and a fence let the next frame be decoded and drawn meanwhile.
  Masters gained little (20.0 to 18.3 s for four seconds of ProRes on a busy
  machine): `getBufferSubData` goes through the GPU process and takes 6 to 19
  ms for 8 MB, where a plain copy takes 0.5, and FFmpeg's side as long again.
- **A timer sleeps a second in a hidden window.** Wait with a
  `MessageChannel`.
- **A rule needs to know what was meant.** The first version of
  `stray_frames` reported 20 shots of which three were wrong, and following
  it blindly on two others made the picture jump. A file's own cut that sits
  on a beat is one more cut of the edit.
- **A layer over "everything" has to find out what everything is.** A new
  grade landed on the first free track, under the layout's cells.
- **What a check knows should outlive the window.** A file's shots took up to
  43 s to list and were forgotten on restart, so the check fell silent. They
  are kept now.

**Titles in columns and along an arc** ([[ADR-166 Vertical and curved titles
are one straight layout, placed letter by letter]]). The layout stays straight
and each letter is placed from it, so outlines, boxes, highlights and motion
were not written again. `text_overlaps_text` compares ink now, not line boxes.

- **Edge's canvas ignores `writing-mode`**, but draws a font's vertical forms
  when the canvas is in the page with `font-feature-settings: "vert"`.
- **`restore()` brings back the font as it was looked up before**, and setting
  the same font again does nothing. Set another first.
- **A punctuation mark drawn alone loses its script**, with it its vertical
  form and sometimes its font. Draw it after a neighbor kept off the canvas.

**A luma key, four blend modes, several masks on a clip, and masks that
follow** ([[ADR-167 A luma key of its own, and the first of several masks stays
where it was]]).

- **A formula test passed and the picture was wrong.** Dividing the black out
  of a key works only while a pixel is no more opaque than it is bright. The
  first default left a ring of 76 on a background of 200; an exported frame
  showed it.
- **An inspector offered keyframes that nothing drew** (the chroma key's).

**Exports for other editors** ([[ADR-168 Masters are encoded by FFmpeg, and
exports wait in one queue]]): ProRes 422 HQ and 4444, DNxHR HQX,
transparent WebM and ProRes, and a queue.

- **`invoke` is six to nine times slower than a local socket** for frames.
- **`prores_aw` is three times as fast as `prores_ks`**, and closer to the
  source.
- **Clear pixels need the nearest color**, or compression darkens the edges.
- **Playwright attached to the desktop app copies every socket frame**, which
  halves a master's speed: do not measure with it attached.

**The viewer drops only what the screen cannot show** ([[ADR-173 Nothing in the
background competes with playback]]). A 60 fps edit of 27 files dropped 14 to 30%
of its frames for minutes after it was opened. Thumbnails are made while nothing
plays and are kept, and retimed sound is made in a worker: 15 to 19 of 228
frames now, of which a 57 Hz screen cannot show 12.

- **A test that always fails is telling you something.** Two playback drives had
  failed on every version, and "the machine is busy" explained it. On a quiet
  machine they still failed. What they measured was real.
- **A cache smaller than what is on screen never settles.** Each strip made
  dropped another, which the timeline asked for again: 160,000 frames decoded
  for 31 files, 8 strips to show for it. Share the budget instead.
- **0.9 ms of our own work a frame, and still late.** The page's profile looked
  innocent. A trace of the browser's GPU process named the culprit at once.
- **Measure at the moment people press play.** Settled, everything was smooth.
- **And measure an idle window beside it.** On a bad evening Windows itself held
  the window back for 0.4 s at a time, with the app doing nothing.

**Optical flow slow motion** ([[ADR-163 Optical flow is measured on the GPU,
between the frames that differ]]): slowed clips repeated frames or mixed two. The
compositor measures the motion and draws the picture between, in the viewer and
in the export alike. Nearer the real frames than mixing on all 11 clips tried.

- **The Direct3D compiler unrolls loops of a known length**: 8 s to compile, 0.5
  with the length in a uniform.
- **Footage often holds each picture for several frames**, film copied to another
  rate too. Sort the new ones from the held first, or the motion stutters.
- **Where neither frame finds the other's picture, mixing beats choosing.**
- **A frame number is not time multiplied by the rate.** In a file cut without
  encoding it again, the frames sit between the whole numbers, and a hit came 50
  ms late in slow motion. Matching every output frame against the source found
  it; the synthesized files all start on a frame.

**Auto reframe finds each shot's subject** ([[ADR-164 Auto reframe finds the
subject by itself]]), for a whole timeline and for a layout's cells.

- **Compare with the dumbest answer.** The first version beat the old tool and
  lost to a plain center crop on a fast-cut edit framed by hand, 57% to 76%. It
  ties now (74%), and says which clips to check.

**Imports know a song from speech, and bars come from the whole song**
([[ADR-165 A sound is known by its gaps, its beat and its held notes, and bars
come from the whole song]]). Songs called music on import: 66 of 76, 7 before.

- **A one-tone tune is a poor stand-in for music.** Rules that passed on
  synthesized sounds failed on recordings.
- **Try the simple answer against the clever one.** The beat tracker found a new
  tempo where people had only played loosely. One steady tempo is tried against
  it now: bars right in 84 of 156 recordings by hand, 76 before. A solo drummer
  is still beyond it.

**Stabilize steadies roll and zoom** ([[ADR-170 Stabilization steadies shift,
roll and zoom inside the clip's frame]]). It removed only shifts, so most
handheld shake stayed: 20 px of roll at the corners became 0.2. The picture moves
inside the clip, whose crop, masks and place stay still. Older clips draw as they
did.

- **Judge a tracker by something other than itself.** A drone shot whose near and
  far ground slide apart got shakier, and only a plain comparison of frames
  showed it.
- **Export over black and over white**: any uncovered edge differs, whatever the
  picture.

**Audio visualizers** ([[ADR-171 An audio visualizer is a shape that reads its
sound from the project]]): bars, a line, a ring or dots that move with the sound.

- **The browser renders a mix more slowly with the square of its length.** Two
  seconds at a time, four at once: a minute in 0.7 s, not 4.
- **A fixed range of levels turns loud songs into a wall of bars.**

**Earlier versions, folders, other editors' keys, a grade as a LUT**
([[ADR-172 Earlier versions restore in place, and a grade leaves as a LUT of its
color]]). The one backup was overwritten at every autosave.

- **A promise is a yes to Playwright's `waitForFunction`.** An async test in it
  returns at once: a drive reloaded before the file it had just checked for was
  stored, and failed for it.
- **An import must finish all that can be canceled before its first edit.**

**What a review found before any of this went out**: a queued export lost its
LUT whenever the editor let go of the cache; closing the app during a master
left its two part files; a lost GPU context gave a transparent export black
frames; four blend modes went past white; in the browser, a picked file that
could not be kept, or was still being copied, was lost without a word.

## 2026-12-25 - The limits the last round left

The owner's goal for the app is the best editor it can be. A goal like that has
no end, so the round took the limits the last one had written down and set a
finish line: six points, each done and measured, or not done.

**The export queue outlives the app, and a render can be transparent**
([[ADR-177 Queued exports outlive the app, and wait to be asked]]). Closing the
window lost every waiting export.

**A tracked mask grows and turns with its subject**
([[ADR-174 A tracked mask grows and turns with its subject]]). It only moved, so
a subject that came closer outgrew it. On a clip that moves, doubles in size and
turns, the mask's edge was up to 215 px off and is 2.7 now.

- **A quarter of a frame shows.** The render plan looks frames up a little late,
  so as to land inside them, and every tracked path ran that far ahead: 2 px at
  7.5 px a frame.
- **Check the ruler too.** An exported mask looked 1% too small until the test
  picture itself was measured: it was the picture that did not follow its
  formula.

**ProRes and DNxHR export in about two thirds of the time**
([[ADR-175 The GPU packs a master's frames as FFmpeg encodes them]]). FFmpeg was
never the limit: moving the frames to it was. The GPU now lays them out as
FFmpeg encodes them.

- **A socket closed on unread data loses its last words.** Every failed export
  said "FFmpeg stopped", never why. It says a full disk is full now.

**Optical flow stops tearing fast things**
([[ADR-176 Optical flow knows what passes in front, and blends whole regions it cannot follow]]).
An arm that jumps 200 px between frames was torn to shreds; it is whole now.
Lines too thin to follow fade from one place to the next instead of breaking
into dashes.

- **A score can reward the wrong picture.** Torn pieces that lie in the right
  place measure better than a clean blend. Count the tears, and look.
- **Test at the sizes people use.** A bench at 1080p missed a failure at 640 px
  that the drive caught.

**A collected project brings its fonts**, so it looks the same on a computer
that lacks them.

**A long file's thumbnails show within seconds** ([[ADR-173 Nothing in the
background competes with playback]]): ten minutes of 4K filled its strip in 2.5
s, not 41. Every place gets the nearest key frame first, and the exact picture
after.

- **A shortcut that is almost right shows at a cut.** Taking any key frame
  within half a step gained nothing and showed the wrong shot.

**Firefox, tried for the first time.** The drives take `--browser firefox`.
Files exported there had a malformed header and every picture one frame late,
opening a project froze the page for up to 19 s, and upright letters in a
vertical title had their marks in the wrong corner.

- **A player that forgives hides a broken file.** FFmpeg played the bad header
  without a word. Reading the bytes found it, and comparing each frame's number
  found the other.
- **Look for the fix upstream before writing one.** Both export faults were
  repaired in a patch release two versions on.

**Every drive, in the real desktop app.** Until now a handful had been. Most of
what failed there was the drives': many wait for a browser's file picker or
download, or look for the project in a browser's storage ([[Driving the app]]).
Two drives that missed real time there and never in the browser led to the find
of the round.

**The desktop app ran on the slow graphics chip**
([[ADR-178 The desktop app asks Windows for the fast GPU]]). Exports are 1.5 times
as fast on the other, and a background is removed 1.8 times as fast. A driver
that stopped left the viewer black until a restart; it comes back by itself now.

- **One drive's leftovers are the next one's failure.** The desktop app keeps
  its settings; `run.mjs` puts them aside for the drive and back after it.

- **Ask the running app what it runs on.** The code asked for the fast chip and
  the browser drives got it, so everybody believed it.
- **Writing down a claim is when to check it.** "The compositor recovers from a
  lost context" was a sentence in the ADR until it was tried.

**The dev server kept a core or two busy** reading the test app's browser cache,
which it watched for changes. A request took 320 ms, not 3, so drives timed out,
and for hours that looked like a loaded machine.

- **An edit that matched nothing says nothing.** The first fix was never written,
  and a quiet minute looked like proof of it. Read the diff, and measure the
  cause (the files watched), not only the effect.

**A guide is code, so run it.** The `epic_edit` playbook had been read many
times and never followed. Five of its steps failed as written.

**A locked track holds against every control**
([[ADR-152 One check guards locked tracks, and set_param writes only what
reopens]]), and a compound clip takes a clip and its matte together or neither.

**What three reviews found before any of this went out.** A queued export that
failed was deleted from the disk with the project it held. Tracking a mask over
one clip deleted its keys over the next. An FFmpeg stuck on a drive that hangs
held every later export. Tools that measure for a while and then edit said they
were done when a lock had refused the edit.

- **Break the real thing.** The drive for a lost GPU used the browser's own
  extension for it, passed, and showed one canvas. Ending the GPU process showed
  no titles, no ruler, no timeline pictures and a black source monitor, and that
  a second loss within two minutes is never given back.
- **A tool that edits last must say what became of the edit.** A refusal that
  only the screen shows is a success to whoever called.

## 2026-12-25, later - What was left untried

The last round had written down what nobody had tried. This one tried it: six
points, chosen by whoever did the work, as before.

**Tracking ends at a cut** ([[ADR-179 Tracking ends where the shot does]]) instead
of drifting onto the next shot, and says where to go on.

- **Follow your own advice once.** The message said to track again from the cut.
  That was refused, every time, until a reviewer read it.
- **Choose a threshold on real pictures.** The rule passed its tests and missed a
  cut under a white flash in 27 of 45 real shots. It misses 3 now.

**The Windows app can save battery**
([[ADR-180 Saving battery is a choice made before the window opens]]).

- **Try the fix as well as the fault.** Changing the choice crashed the next
  `--render` beside an open window. The obvious repair, trying again with the other
  arguments, failed the same way.

**A blocked camera can be asked for again**
([[ADR-181 A blocked camera can be asked for again]]). One press on Block had ended
recording in the desktop app for good, without a word. Screen recordings at 4K are
as sharp as at 1080p now.

**Old versions of FFmpeg work** ([[ADR-175 The GPU packs a master's frames as FFmpeg
encodes them]]): from 4.4, which Ubuntu 22.04 has. Proxies, playback copies and
shot detection had failed there. Master files were read byte by byte against their
published formats, and nothing had to change.

**WebKit on Windows cannot stand in for Safari.** It has no WebCodecs, so nothing
opens there. Home says so now in any browser that lacks them, before somebody
imports a file to find out.

## 2026-12-25 and 26 - Phone footage, faces, voices, languages

Six points chosen by whoever did the work, as before: what footage from a phone
needs, and what was still guessed.

**HDR footage has its colors** ([[ADR-182 HDR footage is converted as it leaves the
decoder]]). A phone's HLG looked gray, full red was brown, and a thumbnail did not
match the viewer. Frames are converted once, where they leave the decoder.

- **The browser converts, but not always.** The same file gave three different
  pictures by decoder and by reader, so "the browser does that" was true and useless.

**A picture can be repaired** ([[ADR-185 A picture is repaired from its own frames,
inside its own frame]]): grain, a bent lens, pumping light, and one color by itself. Noise
goes by averaging five frames along their motion: 25.4 dB as filmed, 36.0 with the
old effect, up to 39.8 now.

- **Holding five of a decoder's own frames stops it.** The viewer hung without an
  error. Neighbors are kept as copies.
- **What is measured once must be cut with its clip.** Every piece of a split kept
  the whole clip's gains: an hour cut 300 times saved 224 MB, and saves 1.6 now.

**Reduce noise keeps the voice** ([[ADR-184 Reduce noise keeps the voice, whatever is
behind it]]). It only knew steady hiss and hum. A 9 MB model on this computer takes
out traffic, crowds, wind and music: a voice 5 dB above the noise ends 14 dB above it,
where the old way reached 7.5. It can also take the voice out and keep the scene.

- **Cleaning is for people, not for Whisper.** At full strength more words are
  misheard than before.
- **One rule for two channels can erase a voice.** Listening to the difference of the
  sides when it was louder removed a centered voice under wide noise. The sum and the
  difference are both cleaned now.
- **Film dialogue is in the third channel,** and only two were read.

**Pinned titles grow with their subject, and a dissolve ends the tracking**
([[ADR-186 A pinned title can grow with its subject, and a dissolve ends the shot]]).

**Captions hear which language is spoken** ([[ADR-188 Captions hear which language is
spoken, and can translate it]]), and can write English instead. "Detect automatically"
had never detected anything: the library writes English when nobody names a language.
Edit by transcript and everything built on it knew only English.

- **An option nobody has tried in another language does not exist.** It had been in the
  menu for ten weeks.
- **Ask the model, not a list.** Over music it writes a stock phrase, another in every
  language. Its own score for "nobody speaks" ends most of that, and a list the rest.
- **Nobody had read the Chinese.** Captions in Chinese, Japanese and Thai had a space
  between every few letters. The scores ignored spaces, so they looked fine.
- **A model that writes can write for ever.** The library leaves out a rule the
  original has, and one stretch in the wrong language never ended. A script left its
  clips behind by mistake, or it would not have been found.
- **End the loop, not the speech.** The first cure ended a stretch that said one word
  eight times, and lost what was said after ten times "no". Now only the ninth is
  refused, and the model goes on.

**Footage is searched by what is said in it** ([[ADR-189 Footage is searched by what
is said in it, and heard once]]). The Media search shows the sentences that say a word
and the shots that show it, and opens the file there. A recording is heard once, for
every project it is in.

- **A file's name is not the file.** Kept by path, nothing was found again on the web,
  and moving footage would have lost it. Name and length are shared by a recorder's
  files, and silence by two speakers' tracks. It is known by name and content together.
- **Two reviews found eleven faults each, the second half of them in the first one's
  repairs.** The worst: two clips heard in another language replaced the hour already
  heard, and Edit by transcript showed one transcript while it deleted by another.
- **Join sound in a pause.** Going on at the second where listening stopped lost a word
  at every other place.

**The October survey was out of date**: 48 of the 95 rows it called missing had
shipped. Read against the code, it gave the round its small things: side handles,
corner buttons, and other shapes from the export dialog ([[ADR-187 The export dialog
makes the other shapes too]]).

**All the drives, again.** One export in about 120 was 0.8 dB over the ceiling its
note said was held. The mix was rendered once to measure and once to export, and the
two now and then differ. Why is not known; they are the same rendering now.

- **A drag forgot whatever finished while it was open.** Every step is made from the
  drag's start, so faces hidden, captions or an agent's edit that landed in between were
  gone with the next pointer move or key press, after the app had said they were done. An
  edit goes under the open drag now ([[ADR-005 One store, snapshot undo]]).
- **The first press of play waited for the sound device**, 0.7 s on the desktop, and a
  drive that failed now and then was the only sign. The device is opened with the project.
- **Give a dialog's focus back before it leaves the page.** None of the twelve did.
- **Read what recorders really write.** Sound that starts a moment before the picture
  made a clip impossible to export backward, a size that changes midway broke optical
  flow, and uneven frame times broke noise reduction. `odd-files.js` has them now.
- **Worktrees that share `node_modules` share Vite's cache**, and a second server broke
  the first one's voices. Each checkout has its own cache now.
- **What the battery setting saves is measured** ([[ADR-180 Saving battery is a choice made
  before the window opens]]): on one laptop 2.4 W with the editor open, and at most 8 to 9 of
  about 30 W while it plays. The first try measured itself: asking the NVIDIA chip for its
  power wakes it, and two pages left behind by killed drives had kept two cores busy for hours.
- **What an agent leaves out is not what a person last chose.** Eight tools took it
  from the cards in the AI tools tab, so the same call did different things on different
  days, and one took a voice out.

**Faces are found, not guessed** ([[ADR-183 Faces are found, not guessed]]). A 230 KB
detector ships with the app. It leads the framing (80% of the marked moments right in
fast edits, where the guess had 69), keeps titles off faces, and makes **Hide faces**, for
videos, photos and GIFs.

- **Put a cover where the picture comes from.** The first Hide faces laid layers over the
  clip. A review of exported files found seven edits after which a face was bare, and the
  Check silent. The covers belong to the media file now and are painted before anything
  else sees the frame. Footage nobody looked at is covered whole.
- **Blocks alone protect nothing.** A face that moves under a grid can be solved from
  enough frames. What counts is how little of it reaches a cell.
- **Judge the exported file, not the project**, and do not stop an attack while it is
  still getting further. Three reviews found nine or ten ways each.
- **The nearest face is not the same face.** Covers were linked from one look to the next:
  a face that went fast slipped out between two looks, and two people who passed each other
  changed covers. They end where there is doubt now, and what lies between is covered.
- **A path is not a file either.** Overwritten by another film, a file kept the first one's
  covers. It is known by its content, and covered whole until somebody looks again.
- **A new pass over a file's frames needs its own exported case.** Noise reduction and
  optical flow bared every face: their covers were painted onto one pixel, without an
  error.
- **A check that fails once has found something.** One drive passed on some runs and failed
  on one: a save took its picture after waiting for the disk, and kept a bare face under the
  name of a covered project.
