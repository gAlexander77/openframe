# Next agent handoff - OpenFrame

**Updated:** 2026-12-25. This is the current owner direction for the next
Claude Code or Codex pickup. Read it before resuming previous tasks.

## State at 2026-12-25, evening

- **What changed** is in [[History]] under this date and in ADR-182 to ADR-189:
  HDR footage in its right colors, picture repair, a learned noise reduction,
  titles that grow with their subject, faces found on this computer, captions in
  the language spoken or in English, and footage searched by what is said in it.
- **Two new models are downloaded when first used**, from Hugging Face: the voice
  model (9 MB) and speech in any language (77 or 249 MB). Everything works
  offline after that. A drive that uses one needs the internet once. The face
  finder (230 KB) is part of the app.
- **What was heard in a file is kept in the app's storage**, by the file's
  content (`state/heardFiles.ts`). A test that wants to hear must clear
  `ve.heard` first, as `footage-search.js` does.
- **An agent's unset options are the documented defaults**, never what a person
  last chose in a card. Pass the card's choices from the card.
- **HDR is converted in one place** (ADR-182). Anything new that reads frames
  must take them from there, or phone footage looks gray in it.

## State at 2026-12-25

- **The owner asked** for the app to go on becoming the best editor it can be.
  The round took the limits written down after the last one and set a finish
  line of six points ([[History]], this date): tracked masks that grow and turn,
  a queue that outlives the app, transparent headless renders, faster ProRes and
  DNxHR, optical flow that stops tearing, and the desktop checks nobody had run.
- **Firefox is a browser we now test** (`run.mjs --browser firefox`). Safari is
  not: Playwright's WebKit for Windows has no WebCodecs, so nothing opens or
  exports there. It shows the layout and the notice on Home, and no more.
- **A second round the same day** took six more points ([[History]]): tracking
  that ends at a cut, a battery setting, a blocked camera that can be asked for
  again, FFmpeg 4.4 and later, and master files read against their formats.
  FFmpeg is only started through `ffmpeg::spelled`: older versions know
  `-fps_mode` as `-vsync`, and version 9 knows only the first.
- **H.264 files exported in Firefox before this are faulty** (a bad header, and
  each picture one frame late). Export them again. Files from the desktop app,
  Edge and Chrome were right.
- **mediabunny stays at 1.61.6 on purpose.** Later versions change how decode
  times are written ([[Web media engine]], 4.6).
- **Which drives cannot pass in the desktop app** is in [[Driving the app]].

## State at 2026-12-24, second round

- **The owner asked** for another video made with the app, and for the app to
  become the best editor it can be on the way. As before, what a video contains
  never goes in this repository.
- **What changed** is in [[History]] under this date and in ADR-162 to ADR-173:
  cutting on the action, optical flow, auto reframe and layouts that find their
  subject, songs told from speech, vertical and curved titles, luma key and
  several masks, ProRes and DNxHR with a queue, faster exports in video range,
  Stabilize with roll and zoom, audio visualizers, earlier versions, folder
  import, other editors' keys, a grade as a LUT, and a viewer that no longer
  drops frames while thumbnails are made.
- **Exports made before this are full range** (ADR-169): right in players that
  read the tag, too contrasty in those that ignore it.
- **Two things draw differently in old projects, on purpose:** a Chinese or
  Japanese title wider than its box now wraps between letters (ADR-166), and
  keyframes on a chroma key, once ignored, now play (ADR-167).
- **Before trusting a playback number,** let a new project's thumbnails finish
  or open it a second time, and judge the second play (ADR-173).
- **All 265 drives were run** in a browser. `desktop-session-jobs` and
  `media-relink` need the desktop app (`run.mjs --cdp`). Start a new Vite for a
  full run: one that
  has reloaded edited files hands a drive a second copy of them (`monitor-mute`
  and `film5-layout` fail on it), and one left running for half a day kept a
  processor core busy (it watched `scratch/`; fixed on 2026-12-25). The `sizes-` sweeps, `generate-music` and
  `voice-review-fixes` take over four minutes each.
- **Known limits, and what was not tried,** are in [[Roadmap]], "Left from the
  2026-12-24 round" and the entry after it.

## State at 2026-12-24

- **The owner asked** for a modern vertical video made with the app itself,
  every problem met on the way fixed, slow paths moved to Rust where Rust is
  clearly faster, and the result pushed to `main`. What a video contains
  never goes in this repository: commits, docs, code and tests name the
  editing problem only.
- **What changed** is in [[History]] under this date,
  [[ADR-159 The app says what it measured, and says where to go next]],
  [[ADR-160 Scene scores come from FFmpeg on the desktop]] and
  [[ADR-161 The encoder is given pixels, not a GPU canvas]].
- **Videos exported before this may hold broken frames** (ADR-161): black
  tiles for one frame, about one in seventy on the owner's machine. Export
  anything that matters again. After a change to the export, run
  `scripts/drive/export-intact.js` in the app.
- **Run in the desktop app this time**, dev build, over MCP: import, cutting
  to a beat, titles, a matte, the checks and the export.

## State at 2026-12-22

- **The owner asked** for an audit of the whole app, short-form editing in
  current styles, and an MCP server an agent can make a finished video
  with, delivered as **a pull request the owner reviews**. The branch is
  `modern-editing`. Do not merge it for them and do not start CI
  ([[ADR-082 CI runs only when the owner starts it]]).
- **What it holds** is in [[History]] under this date and in ADR-152 to
  ADR-158, one commit an area.
- **Start here as an agent:** `make_short` from a recording, `build_video`
  from a plan, `apply_edit_style` on a timeline ([[Agent playbook]]). A
  client is offered 99 tools; every older name still runs through
  `call_tool`, and `?tools=full` lists them all.
- **Adding a tool or a merged one:** `src/lib/mergedTools.ts` and
  `TOOL_GROUPS` in `src/lib/mcpGuide.ts`; regenerate the generated docs
  with `UPDATE_MCP_DOCS=1`.
- **Not verified:** anything in the desktop app (it did not start from this
  session). First, close the window right after an edit and reopen it: the
  save on close and a new window permission are only tested in the web
  build. This machine's policy blocked `main.rs`'s own tests.
- **Drives that fail here on `f35e5ac` too:** `clip-template` (no subject
  found without a GPU), `frame-blend`, `web-capabilities` (HEVC),
  `media-relink`, `window-header` and `desktop-session-jobs` (they need the
  desktop app), `music-structure` (a private track). `viewer-compare` and
  `longgop-cut` fail on both when another drive plays video at the same
  time, and so does the playback step of `bg-removal` on the new code (not
  tried on the old): run them alone. The `sizes-`
  sweeps take four to seven minutes each.
- **Known limits** are in [[Roadmap]], "Left from the 2026-12-22 round".

## Promo review follow-up - 2026-12-12

[[ADR-151 Promo checks report source enlargement and version-specific fixes]]
addresses two issues from the November promo. `frame_region`, the Ad check
and the version review flag enlargement over 2x. The version review also
catches covered callout targets and suggests version-specific placements
for simple collisions. See [[Automation]] for a recheck using `master_at`
and [[Web capability log]] for the headless evidence. A native desktop
pass on actual product recordings is still useful.

## Current state - 2026-11-30

- **The owner's use for this: promos for his own applications** (RacePulse
  first), made by an agent over MCP. He gives the footage and the music;
  the generated score is a nice to have. He asked (2026-11-30) for every
  decision to be taken without asking and for the work to go straight to
  `main` and be pushed: "it's just between me and you".
- **An app's promo was made end to end** ([[ADR-150 A font file is media, one frame is shown large and ruled, and the check knows what a callout points at]],
  [[History]] 2026-11-30): once in the web build to find what was wrong,
  once in the desktop app after the fixes, exported in 16:9, 9:16 and 1:1.
  The project is "RacePulse promo" in the owner's app; the files are in
  `openframe-application/scratch/promo-out/` on his computer (git-ignored).
- **What changed for agents:** `import_media` takes font files;
  `preview_media` shows one frame large and, with `grid: true`, ruled in
  tenths; `check_project` names a caption over the part a callout points
  at (`text_over_callout`) and a font that does not draw (`font_missing`);
  captions take the brand's body font; versions keep an end card apart on
  a tall frame and stack titles that sat side by side. The short list is
  58 tools (`set_brand`, `add_callout`).
- **The `ad` playbook has a drive now**: `app-promo-flow.js` (it needs
  `brand-font.ttf`, which `make-fixtures.mjs` copies from an installed
  face). `epic_edit` still has none.
- **The desktop app was run** (the debug build, minimized, through its MCP
  server): import by path, fonts, voiceover, the check, `export_video`,
  `export_frame` (its first real file) and `export_versions` all worked.
  How: [[History]], the last lesson of 2026-11-30.
- **Not fixed** (the ADR lists them): the tools do not record footage, and
  RacePulse's clips are 720p and 540p, soft past twice their size; no
  engine sound among the ambience beds; `generate_music` still places a
  score whose fit it reports as failed; a version's fix for crossed titles
  names `set_param` where it should name `overrides`; font files are not
  collected with a project.
- **Run before trusting them:** `script-captions`, `social-short-flow` and
  `documentary-flow` did not run on 2026-11-30 (the session's memory
  stopped the drive run after eighteen others had passed); run them in the
  foreground, with nothing else open.
- **Next for promos:** a 1440p capture of the overlays from the owner; a
  blind test of the `ad` playbook by a fresh model on that footage and his
  music; the `epic_edit` drive.
- Everything in the 2026-11-21 state below still holds, except that the
  short list is 58 tools.

## State at 2026-11-21

- **2026-11-21: a short tool list** ([[ADR-149 A short tool list for small models, and descriptions with a budget]]).
  The full list cost about 91,000 tokens to load. A client that connects
  with `/mcp?tools=core` (HTTP) or `--mcp-stdio --core-tools` is offered
  56 tools and `call_tool` for the rest, about 20,000 tokens; the full
  list is 76,000 now (descriptions by their opening sentences, the rest in
  `help`). `CORE_TOOLS` in `src/lib/mcpGuide.ts` is the list: keep it near
  fifty. A tool's first sentence is what most models read, so write it to
  stand alone.
- **A third blind test, with a small model** (Haiku, the short list, the
  same NASA footage): a finished 66.7 s documentary in 55 tool calls and
  20 minutes, two tool errors. What its film showed and what was fixed is
  in the ADR: names and end cards go to `add_ad_element` (it fits its
  words; `end_card` takes `subline` and `cta: ""`), `add_media_clip` takes
  `volume` and says when a cutaway's sound plays, a lone "you" or "Thanks"
  over music is not a caption, a fast caption with no room is a tip, and
  `check_project`'s fix for a part of a template is `transform_group`.
  A second run on the fixed build made 62 s in 56 calls and 13 minutes
  with no tool error and none of those defects; the four tools the checks
  name in their fixes joined the short list after it.
- **Not fixed from it:** an agent cannot read a speaker's name off the
  screen in the browser build (the second run wrote "The scientist");
  `add_text_template` still lays out for its own
  sample words (agents are steered to `add_ad_element` instead); the same
  shot used twice and a lower third left up after the picture leaves the
  speaker are not checked; a reel's own title card inside a cutaway is not
  seen.
- **Not run on 2026-11-21:** `cargo clippy` (this machine's Application
  Control policy blocked a dependency's build script; `cargo fmt --check`
  and `cargo test` passed), and the desktop app's side of the short list
  (the query the Rust server reads and the event the webview gets): only
  its Rust unit test and the web bridge ran. The **Connect agents** panel
  does not offer the short list yet.
- **The sweep of the web drives on 2026-11-21 (238):** 207 passed at once
  and 11 more alone. Three of those were voiceover drives that failed
  whenever a speech model's download outlasted a long tool's 45 s wait (a
  drive that does not follow jobs reads a running job as its answer): run
  them again before reading a failure. The other 20 are the ones listed
  under 2026-11-20 below (13 need `person-pan.mp4`; `clip-template`,
  `speed`, `web-capabilities`, `shotlog.js`, `film5-layout.test.js`), and
  `playback` and `frame-blend`, whose real-time checks fail on `b1403e3`
  too in a session with no GPU or audio device.
- **Look at a tester's film yourself** (`preview_frames` on its project):
  the third tester's two worst defects were in neither its report nor the
  project check.

- **One branch holds everything: `main`.** The owner asked (2026-11-19) for
  every branch to be brought into one, then for whatever was still missing
  to be added, merged and pushed. `main` is now the only branch, here and
  on the remote: on 2026-11-20 the owner had every finished branch
  deleted. `improvements-6` to `-11` were merged. Three were not: the WIP
  backups from 2026-10-14 whose features were finished on `main` two days
  later, `bg-removal` (`c531030`), `compound-clips` (`fe824b7`) and
  `timeline-ux` (`9dcbccf`). Every file they touched exists on `main`.
- **Nothing is open on GitHub**: no pull request, no issue.
- **Pushed on 2026-11-20**, as the owner asked: `origin/main` holds
  everything. The stored `gh` token had expired and the session had no
  desktop, so the owner approved a device login:
  `gh auth login -h github.com -p https -w` prints a code to enter at
  github.com/login/device. Git's own credential helper needs a desktop, so
  push with `gh`'s:
  `git -c credential.helper= -c "credential.helper=!gh auth git-credential" push origin main`.
  A push that changes `docs/` runs the website deploy on its own.
- **The owner's direction (2026-11-19):** the project is for an AI to make
  every editing decision itself and produce the best video it can. Judge
  work by what an agent with only the MCP tools ends up making.
- **These two rounds** ([[History]], 2026-11-19): 207 tools.
  - [[ADR-147 Story tools reuse the title, the roll and the detached sound]]:
    `jl_cut`, `add_counter`, `set_counter`, `add_credits`,
    `highlight_words`, `add_progress_bar`, `export_frame`, a `documentary`
    playbook and prompt.
  - [[ADR-148 Punch-ins keep what they applied, angles switch by held opacity, a slideshow is ordinary clips]]:
    `punch_in_cuts`, `switch_angles` (and a second camera in
    `sync_audio`), `add_slideshow`, `preview_frames` without times.
- **Playbooks have drives now**: `documentary-flow.js` and
  `social-short-flow.js` run their playbook's steps in order over MCP and
  end on a clean `check_project`. Running them found more than the
  tool-by-tool drives did (numbers split across caption words, words under
  a frame dropped from captions, a ripple trim that left detached sound out
  of sync). Give the `ad` and `epic_edit` playbooks the same.
- **Agents and sync**: `trim_clip` on a picture takes its detached sound
  along, and any agent edit that leaves a detached sound out of sync says
  so and names `sync_to_clip`. The timeline's own drag trim is unchanged.
- **Two blind tests ran on real footage** (a fresh model, only the MCP
  tools, a NASA interview and two b-roll reels; [[History]], 2026-11-19
  and 2026-11-20). The first called its film "not deliverable"; the
  second, on the fixed build, "a presentable cut, not a finished one".
  ADR-148 lists both sets of findings and what was done. Fixed between
  them: captions that lost or split words and broke lines badly, a shot
  list for a reel (`preview_media` with `shots: true`), a ripple move
  (`move_clip` with `mode: "insert"`), sentences in `get_transcript`, a
  `job_status` that waits. Fixed after the second: a finished job's
  picture is a picture (not base64 in text), `preview_media` calls run
  side by side, long shots get several tiles, `generate_music` keeps a
  section's `seconds`, a fast caption grows into the quiet after it, and
  the documentary playbook looks at the interview and measures loudness
  as exported.
- **Not fixed from them:**
  - the shot list finds hard cuts only: a dissolve or a wipe stays inside
    a "shot", and so does a title or a logo that comes and goes;
  - burned-in text is not detected (only the desktop shot log reads it),
    so a caption can cover a reel's own label and nothing says so;
  - `generate_music` places a score whose fit it reports as failed, and
    its ring ending is cut short;
  - a whole talk on one clip is one "line" to `duck_under_speech`, so a
    final hit near its end counts as inside it;
  - `check_project` passes a film whose loudness fails the spec (it does
    not measure loudness) and says nothing of stray markers;
  - the browser build has no master limiter: its mix meets a spec only
    "as exported" (`measure_loudness` with `loudness`);
  - nothing says whether a clip's sound already carries music.
  (The descriptions of several hundred words are now cut to their opening
  sentences in the tool list, 2026-11-21.)
- **To run a blind test again**: build, copy `dist` somewhere of its own,
  serve it with the fixtures (a 40-line static server does it), point
  `scripts/mcp-web.mjs --base` at it, and give the tester a small client
  that calls the bridge and saves images to files. For a small model, post
  to `/mcp?tools=core`, have the client print the tool list first and
  refuse a tool that is not on it (as a real client would), and log every
  call: the log is the evidence, the tester's report is its opinion. The tester must be told
  to listen (`preview_audio`): the first never did, the second read its
  numbers. A tester cut off by a usage limit resumes where it stopped if
  the servers are left running.
- **The sweep of every web drive (238), 2026-11-20:** 206 passed at once
  and 12 more alone (they had run beside a blind tester's jobs). Of the
  other 20, none is this work's doing:
  - 14 need a fixture this machine lacks: the downloaded `person-pan.mp4`
    (the download answered 429) or a private one (`launch.mp4`,
    `roaster.mp4`);
  - `clip-template`, `monitor-mute`, `speed` and `web-capabilities` (HEVC)
    fail the same way on `d64df36`, the code before these rounds: this
    session had no GPU or audio device (Windows session 0);
  - `shotlog.js` is desktop-only, and `film5-layout.test.js` is a test
    file that sits among the drives.
  Rerun those 18 on a machine with a desktop before reading them.
- **The desktop app was not run.** The sessions ran in Windows session 0
  with the screen locked; `npm run tauri dev` dies with "WebView2: Invalid
  window handle" there. `export_frame` has written no real file yet: run
  it once on the desktop.
- **`ad-spot.js` did not run**: it needs the downloaded `person-pan.mp4`,
  and the download answered 429. Rerun it once the fixture is there.
- **Next:**
  - buttons for the new tools; today only the in-app assistant and outside
    agents reach them;
  - a dissolve between angles in `switch_angles` (hard cuts only), and a
    switch by who is speaking;
  - a counting title that is split or head-trimmed restarts its count
    (ADR-147 says what a fix needs).
- **Still missing against the big editors**: optical-flow slow motion, a
  luma key, curved text, an audio spectrum graphic.
- **Test media**: `node scripts/make-fixtures.mjs` and
  `npm i --prefix scratch playwright-core` are needed once per checkout
  (both git-ignored); `person-pan.mp4` is downloaded and can fail with a
  429, which only the drives that use it notice.
- Everything in the 2026-10-22 state below still holds.

## State at 2026-10-22

- `main` holds all seven improvements rounds (to ADR-144), the shot log
  (ADR-145, 2026-10-23) and its end-to-end hardening (ADR-146,
  `improvements-9`, 2026-10-24; History, "The shot log checked end to end").
- **The owner's standing direction (2026-10-21):** keep finding and fixing
  bugs, add what major editors have that OpenFrame lacks, test the MCP
  tools with real, voiced edits, and merge finished work into `main`
  through pull requests (the owner is the only person on the repository).
  Hand detailed work to Codex (`codex exec`) to spare Claude usage.
- **New on 2026-10-22: a stream-clipping channel.** The owner wants to clip
  streamers' VODs into shorts, with the streamers' permission, credited.
  `find_highlights`, `apply_stream_layout`, `create_clips` and
  `export_projects` do it (ADR-140 to ADR-143). The app has no downloader
  on purpose: the owner brings the VOD file.
- **How lanes ran in round 7:** Claude Code writes a spec, `codex exec`
  builds it in its own worktree, and Claude Code runs the drives, reviews
  and merges. Codex's sandbox cannot launch a browser or vitest's default
  pool: give it `npx vitest run --configLoader native --pool threads
  --maxWorkers 2` and run every drive yourself. A Codex blind tester needs
  `--approve-for-me` (approvals "never" refuses every MCP tool not marked
  read-only; it cannot be combined with `-s`) and a longer tool timeout,
  `-c mcp_servers.openframe.tool_timeout_sec=900`.
- **Memory is the limit on this machine.** One highlight run on a
  45-minute VOD peaks the app's WebView2 at about 5.5 GB (back to 2 GB on a
  project switch, ADR-144). Run one drive at a time while the desktop app
  is up; Claude Code stops background jobs when memory runs low.
- **Sweeps:** skip the desktop-only `media-relink` and
  `desktop-session-jobs`, and `window-header`, which needs its own runner;
  `music-structure` needs the private promo track. Rerun failures alone
  before reading them as bugs ([[Driving the app]], traps 23 to 26).
- **The shot log next:** create_clips reading the log (place hooks clear of
  on-screen text it read); a log measured by an older measurer is reused
  until refreshed (a measurer version in the log would re-measure it);
  a web-build describer is not planned.
- **Then:** rerun the clipping blind test through to exported files (the
  first one was stopped by low memory before it exported); bring the
  highlight peak memory down (the analysis of one long file);
  variable-line canvas editing and per-letter border fades (ADR-136);
  the compositor's shader warm-up polls programs a draw or unmount already
  deleted (harmless `GL_INVALID_VALUE: glGetProgramiv` warnings).
- **Blind MCP tests** found most of rounds 5 to 7: run `claude -p` (or
  `codex exec`) from a folder outside the repo, so only the user-scope
  OpenFrame MCP server is registered. Allow only the OpenFrame tools plus
  Read, Write, Edit and Glob, with no shell or web. Give it a brief and its
  media, and fix what its report and calls show. Run one tester per app,
  because the tools act on the app's one open project.

## Decisions and scope

- The chosen product name is **OpenFrame**, spelled as one word with capital
  O and F. Use `openframe` for the intended package/binary/repository slug.
- Repository: [gAlexander77/openframe](https://github.com/gAlexander77/openframe),
  renamed from `video-editor` on 2026-10-17 at the owner's instruction,
  together with the app, binary and packages (docs/Renaming.md).
- The owner selected GPL-3.0. The root LICENSE and README apply
  **GPL-3.0-only** to original code and documentation.
- **Desktop first** remains the priority. The owner explicitly clarified
  this after discussing the web development process. ADR-003 still applies.
- The owner made the repository public on 2026-10-17. Do not deploy a
  hosted app, change GitHub settings, or create a release without a separate
  owner instruction.
- This handoff was a documentation/licensing pass. App code, configuration,
  manifests, locks, automation names, saved data, and existing agent work were
  left untouched. The owner subsequently authorized local commits of this
  documentation pass. Pushing and publication remain unrequested.

## Preserve the paused work

The owner reported that Claude Code had exhausted its usage allowance and
asked that its work not be interrupted. Do not infer that paused worktrees
are abandoned. Inspect current status, history, and worktree changes before
editing. At inspection, main was `1af6774` and the worktrees included
`bg-removal`, `compound-clips`, `inline-text`, and `timeline-ux`; this is a
dated observation, not a claim about their current progress.

Do not stop agent sessions, dev servers, browser sessions, or desktop apps
to make room for unrelated work. Do not reset, merge, commit, delete, or clean
another worktree without coordinating its ownership and current state.
Keep your own worktree and all scratch under
`<worktrees>\<repo>\<purpose>` (the folder is in `CLAUDE.local.md`) and remove it when its work lands.

## Codex pickup (added 2026-10-14 by Claude Code)

Codex starts from `CODEX_GUIDE.md` at the repository root: rules, the
headless drive runner, an ordered list of small tasks, and the parked
branches it must not touch (`bg-removal`, `compound-clips`, `timeline-ux`,
all committed as WIP and pushed as backup; the `inline-text` worktree is
merged and removed).

## Pickup order

1. Read `AGENTS.md`, `CLAUDE.md`, [[Index]], and the current worktree status.
   Preserve the documentation handoff and any pending changes. Coordinate
   with the resumed agent before overlapping
   edits or starting the implementation rename.
2. Follow [[Renaming]] to rename the entire project in a controlled change.
   Start with the identity inventory; preserve old projects and automation.
   Changing the app-data identifier needs migration and recovery evidence.
3. Follow [[Release preparation]] to complete licensing metadata, dependency
   and asset notices, reproducible source builds, and distribution documents.
   The GPL file is in place; this does not mean an installer is ready to ship.
4. Continue desktop development and desktop verification. Log the secondary
   web-app capability findings described below before making parity claims.

## Browser development: log the uncertainty

The owner was unsure whether a change to the web development process would
work and then confirmed **desktop should be first**. No browser-first switch,
server backend, new hosting target, or promise of complete web parity was
approved.

Use the existing web build as a secondary target and a useful shared-UI
development surface. A browser-only test does not validate desktop behavior.
After the relevant desktop workflow works, record whether its web counterpart
works, needs a browser-specific fallback, or remains desktop-only. In a dated
entry, record the tested revision, browser/OS, media/codec, result, and limits.

Initial checks to log: OPFS import and reload persistence, save/export picker
and download fallback, decode and encode availability, memory behavior with
large files, captions/model loading, and the desktop-only FFmpeg and local
MCP paths. Cover only platforms actually tested; leave the rest unverified.
Keep platform differences inside the established seam and update [[Features]]
and [[User guide]] with supported behavior. This is a validation plan, not a
report of tests run during this documentation pass.

## Existing issue observed during inspection

The tracked `.gitignore` at `1af6774` contains `<<<<<<< HEAD`, `=======`,
and `>>>>>>> ux-audit` merge-marker lines around the scratch/audit ignores.
Git reported a clean working tree before this pass. The markers were left
untouched to respect the documentation-only scope. Have the owning agent
resolve them, retaining both intended ignore rules, before release work.

**Resolved 2026-10-14** by the owning agent (Claude Code): both rules kept
(`scratch/` and `scripts/ui-review/shots/**/*.png`). The cause was a merge
helper that assumed LF endings; see [[History]].

## Documentation entry points

The root README explains the AI experiment and current repository status.
[[AI development]] explains the purpose of the documentation and how agents
use it. [[User guide]] helps users get started; `CONTRIBUTING.md` explains
how people and agents can help. [[History]] records this handoff separately
from the earlier implementation and its historical test results.

## State at 2026-10-16, evening (Claude Code)

- **No parked work.** `timeline-ux`, `compound-clips` and `bg-removal`
  are finished and merged; their worktrees and local branches are gone
  (the remote backup branches remain). No agent worktree is open.
- **What landed** is listed in [[History]] ("CapCut parity pass") and
  marked in the build order of [[Feature gaps 2026-10-16]]; [[Roadmap]]
  holds what is next, starting with a desktop check of these features.
- **Verification:** type-check, unit tests and every web drive pass on
  main; the desktop app was not driven.
- **For the owner:** `origin/main` was pushed from this clone at 18:50 to
  `1e0dbe9`, not by an agent; nothing since is pushed. The background
  model's training-data terms are flagged in [[Release preparation]].
- **Traps added today** (see [[Driving the app]]): unlink worktree
  junctions before removing a worktree (12), and Vite can miss a file
  replaced by rename, so write files in place, once (13).

## Late evening, 2026-10-16 (Claude Code)

- **Sixteen more features landed on main**, listed in [[History]] ("Late
  evening"); the [[UX audit 2026-10-14]] has no open items and
  [[Feature gaps 2026-10-16]] is current (a note at its top lists what is
  still open at P0/P1).
- **Since then:** transcript editing (Captions tab, `get_transcript`),
  frame blending (ADR-051), caption find and replace, an undo history
  list (right-click Undo or Redo), text case, loudness-normalized export,
  channel fill and keyframed pan landed too. A full run of all 72 web
  drives against a freshly started server passed, apart from the two
  desktop-only drives (`desktop-session-jobs`, `media-relink`, which
  import from `F:/` paths); `project-jobs.js` still imports store-backed
  modules plainly (trap 14) but passes on a fresh server.
- **Next candidates**, in rough value order: border and shadow on
  pictures (layer shader, not an effect), auto reframe and motion
  tracking (both need a tracker in a worker), optical flow (ADR-051's
  `next` is where it hooks in), one-side trims of a linked pair for J/L
  cuts.
- **Translated captions are blocked on a fixture**, not on code: Whisper's
  translate task exists, but Kokoro speaks English only, so nothing local
  can produce non-English speech to check it against.
- **Still for the owner:** push (main is well ahead of `origin/main`), and
  a desktop check of the microphone, speech models, fonts and the new
  LUFS worklet (the desktop CSP allows same-origin worklets, as the
  voiceover's already proves, but it was not driven).

## 2026-10-17 (Claude Code)

- **Renamed and public.** The app, binary, packages and repository are
  OpenFrame (`gAlexander77/openframe`), public at the owner's request; the
  identifier and saved-data keys keep the old name ([[Renaming]]).
  Machine-specific paths live in the git-ignored `CLAUDE.local.md`; never
  commit personal data, paths or tokens (the owner's standing rule).
- **The agent surface grew from two videos made over MCP** (RacePulse and
  OpenFrame promos, [[History]]): change summaries, `batch`,
  `frame_region`, `export_video`, `preview_frames`, `add_voiceover`, text
  boxes, `align_clips` margins, a limiter in export loudness, mono measured
  as it plays, and a compressor with Enhance voice (ADR-052, ADR-053).
- **CI** (`.github/workflows/ci.yml`) runs the gates only when the owner
  starts it (ADR-082): type check and unit tests on Linux, Rust fmt, clippy
  and tests on Windows. Never start it; run the gates locally.
- **Next**: [[Roadmap]] holds the order.

## 2026-10-17, late (Claude Code): the `improvements` branch

- **Where it is.** Branch `improvements`, in its own worktree, committed
  locally and **not pushed or merged**: the owner asked for the work on a
  branch and decides when it reaches `main`. A detached `verify` worktree
  holds a snapshot for full drive runs on its own Vite port; remove both
  worktrees (junctions first, trap 12) once the branch lands.
- **What it adds** ([[Everyday gaps 2026-10-17]] has the research and the
  status of each gap):
  - Tracking and Auto reframe ([[ADR-054 Tracking writes position keyframes]]).
  - Sync audio by waveform.
  - Linked picture and sound with out-of-sync counts.
  - Media removal and editing several clips at once.
  - Typing a time to jump, and saving a frame from the player.
  - The rest:
    - camera and screen recording;
    - sound effects;
    - caption looks and Enter-to-split;
    - saved text styles;
    - Magnify;
    - a TikTok, Reels and Shorts guide;
    - a motion path;
    - a pipette on color fields;
    - Home card rename and duplicate;
    - fades on a video's own sound;
    - a few agent-only commands now in the UI.
- **How it was checked.**
  - Every commit passed tsc and the unit tests.
  - Every feature has its own headless drive.
  - Full runs of all web drives on snapshots passed.
  - `scripts/drive/style-sweep.js` checks 129 states (every tab, menu
    and dialog at 1600 x 950, 1280 x 720 and 1100 x 680) for layout
    faults, names and contrast; it is clean.
- **Not checked on the desktop:**
  - the camera and screen permissions in WebView2 (Record);
  - the EyeDropper API in WebView2.

  Both are listed under the [[Roadmap]]'s desktop check.

## 2026-10-18 (Claude Code): tools an AI model can make a professional video with

- **Where it is.** Still on branch `improvements`, committed locally and
  **not pushed or merged**. The four toolkit branches (epic, ads, fx,
  audio) and the polish branch are merged into it, and their worktrees
  are removed.
- **What it adds** (History's 2026-10-18 entry has each piece and why):
  - **The MCP guide** ([[ADR-055 The MCP guide is generated from the tools]]):
    - a `help` tool, three prompts, `guide://` and `catalog://`
      resources, and tool titles and hints;
    - [[MCP tools]] and [[Agent playbook]] are generated, and tests fail
      when they are stale, when a tool is not filed in a group, when an
      example breaks its schema, or when any parameter lacks a
      description.
  - **Toolkits:**
    - epic edits: music structure, cut to beats, hits, ramps, bars, fit
      music, new transitions and sounds;
    - ads: kinetic titles, brand kit, ad elements, text behind the
      subject, versions per shape;
    - graphics: shapes, track mattes, motion blur, edge modes, overshoot
      eases, wiggle;
    - sound: filters, reverb, echo, tape stop, broadcast loudness,
      `measure_loudness`.
  - **Review tools:**
    - `preview_media` and `preview_motion`;
    - `check_project`, the design rules measured, with each finding
      naming the tool that fixes it;
    - `save_project_copy`, `move_track` and `slip_clip`.
  - **`scripts/mcp-web.mjs`** serves the web build's MCP over HTTP from
    a headless browser, so a model can be tested against the tools as a
    client sees them ([[Driving the app]]).
- **How it was checked.**
  - Each merge passed tsc, the unit tests (810) and its drives.
  - A full run of all web drives on the merged branch passed (116; the
    other three are desktop-only by design).
  - Two blind tests, each a fresh agent given only the MCP connection,
    made an ad and an epic edit. Every finding they reported is fixed,
    with a test or a drive.
- **Next, if the owner wants more:**
  - a third blind test with real footage;
  - per-version overrides in `export_versions`;
  - undo should also drop a voiceover's speech files;
  - beat markers should follow the music that `fit_music` trims.
