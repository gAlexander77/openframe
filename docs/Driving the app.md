# Driving the app

How to steer the **running desktop app** from a script (real webview, real
Tauri IPC, real Rust, real files) and read back what actually happened.
Ported from TermHQ's page of the same name and rewritten for this app.
Reach for it whenever "does the built thing work" matters more than "does
the unit pass".

**Owner direction, 2026-10-15:** do not control this computer's desktop,
mouse or keyboard while the owner is working. Use headless Playwright MCP.
The owner may provide a separate computer for native checks later. The
desktop setup below is a reference for an explicitly authorized session,
not permission to interrupt the current one.

**Owner update, 2026-10-16:** the owner authorized using/restarting the current
test instance and required final verification through Playwright MCP attached
to its real WebView. That instance now exposes CDP on `127.0.0.1:9222`; native
desktop input is still outside the test boundary. Attach the MCP server with
`--cdp-endpoint http://127.0.0.1:9222`, verify
`window.videoEditor.platform() === "desktop"`, and disconnect without calling
MCP's `browser_close` on the app page. Use native file paths for fixtures.
The dated [[Development pass 2026-10-16]] lists the checks and limitations.

The app is in `openframe-application/`: run every app command there, and
read `src/`, `scripts/`, `src-tauri/` and `fixtures/` paths in these docs
as inside it. The website is `openframe-website/`; `docs/` at the root
serves both ([[ADR-081 The app and the website each have a folder, the docs stay at the root]]).

**Which harness:**

- **The web build** (`npm run dev`, :1420): engine and UI logic with no IPC.
  Run a drive headless with `node scripts/drive/run.mjs scripts/drive/<name>.js
  [--size 1600x950] [--base http://localhost:1430]` (once: `npm i --prefix
  scratch playwright-core`; `--base` aims it at a worktree's own server,
  `--browser firefox` runs it there instead of in Edge); it
  prints PASS/FAIL, the failed checks, and writes the full result to
  `scratch/`. The Playwright MCP tool's `browser_run_code_unsafe` runs the
  same files. The runner opens the app before calling the drive, so drives
  written for an attached desktop page (they start with a reload) run too
  when their fixtures are URLs: pick the source by `platform()`, as
  `trim-preview.js` does. The runner's Edge has a fake microphone
  (`--use-fake-device-for-media-stream`, a beep a second, granted without
  a prompt) for `voiceover.js`. Drives that stub desktop platform calls
  (`media-relink`, `desktop-session-jobs`) stay desktop-only: run those, or
  any other, in the open desktop app with `--cdp http://127.0.0.1:9222`. Give
  that app its own folders first (`appDirectoriesOverride`, below): drives
  leave projects behind.
  **What cannot pass there** (every drive was run in it on 2026-12-25): one that
  waits for a browser's file picker or download, or reads the project from a
  browser's storage (`project-backups`, `project-file`, `project-lifecycle`,
  `project-races`, `compound-clips`, `folder-import`, `interchange`,
  `marker-export` and the `export-` drives that save by download), one that
  checks the browser build's own words (`proxies-ui`, `mcp-io-surface`) or
  plays the desktop app itself (`window-header`), and
  one that hands Rust a file by its web address (`mp3-timing`,
  `find-highlights`, `memory-long-media`): the desktop app only ever gets
  paths, and by its path the same MP3 is exact. An export with no save dialog
  goes to the user's `Videos\OpenFrame`, whatever folders the app was given:
  delete what a run leaves there, and nothing else.
  **A freeze is not always the app's.** On the laptop used here a blank page
  stops for up to 460 ms now and then, mostly when it starts moving after a
  rest, on either graphics chip. Count frames over several plays and take the
  best, as `speed` does: what is really too slow is slow every time. A trace
  (`browser.startTracing`, categories `gpu,viz,toplevel`) names the cause: here
  `DXGISwapChainImageBacking::Present`, Windows holding a finished picture for
  0.3 to 0.5 s as a play begins, in half the runs of headless Edge on the fast
  chip, and in none of ten starts of the desktop app on it.
  **A long ProRes or DNxHR export drops Playwright's connection**: the debug port
  mirrors every frame sent to FFmpeg until the browser cuts it off. The export
  goes on and the file is right; start it, let go, and connect again.
  **A drive that is killed can leave its page behind**, spinning on one core for
  days: look for `msedge.exe` with `--use-fake-ui-for-media-stream` whose parent
  is gone. Two of them made every timing of an evening too slow.
- **This page**: the desktop app over WebView2's debug port. Anything that
  crosses IPC: the `media:` protocol, projects, exports, FFmpeg proxies,
  OS drops.
- Neither proves an **OS-level** action (a real Explorer drag, a keystroke
  the OS delivers). Those stay hand checks.

WebView2 is Chromium, so it speaks the DevTools protocol; macOS WKWebView
and Linux WebKitGTK do not, and have no equivalent of this page yet.

## Setup, once per session

1. Generate the test media: `node scripts/make-fixtures.mjs` (into
   `fixtures/media/`, gitignored).
2. Launch the dev app with the WebView2 debug port open:

   ```
   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 npm run tauri dev
   ```

   The variable is WebView2's own and is *appended* to the app's browser
   arguments; it opens the standard DevTools protocol for this app only.

   **From an elevated shell the variable does not arrive** (seen 2026-12-24:
   the app ran, nothing listened on 9222). Put the argument in a config file
   in the gitignored `scratch/` instead, and pass it with `--config`. It
   replaces the window's whole entry, so copy that from `tauri.conf.json`
   and add:

   ```json
   "additionalBrowserArgs": "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --force_high_performance_gpu --remote-debugging-port=9222"
   ```

   The first two are what the webview gets by default; the setting replaces
   them, so they are repeated. Keep the entry's `"create": false` as well: the app
   makes the window itself, on the graphics chip Preferences asks for.

   **Cameras, microphones and screens** without touching the real ones: add
   `--use-fake-device-for-media-stream`, and `--use-fake-ui-for-media-stream` to
   have every request allowed. Without the second WebView2 asks, in a window of its
   own that DevTools does not see: send it mouse messages (`PostMessage`), found by
   its process and its empty title. To record a real window without the picker,
   `--auto-select-window-capture-source-by-title=OpenFrame`.

   **Beside another instance** (a worktree, a second agent), give the run its
   own Vite port, debug port and app folders with a config file in the
   worktree's gitignored `scratch/`:

   ```json
   {
     "build": { "devUrl": "http://localhost:1430", "beforeDevCommand": "npx vite --port 1430 --strictPort" },
     "app": { "appDirectoriesOverride": "<worktree>/scratch/appdata" }
   }
   ```

   ```
   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9230 npx tauri dev --config scratch/dev.conf.json
   ```

   `appDirectoriesOverride` moves app data, cache *and* the WebView2 profile
   (it lives in local data) into `scratch/appdata`, so a drive never touches
   the owner's projects, and two instances never share one WebView2 profile
   (browser arguments that differ need different profiles).
3. In `scratch/`: `npm init -y && npm i playwright-core`. It attaches to
   existing browsers and downloads none of its own.
   **Do not attach Playwright to measure or test a master export** (ProRes,
   DNxHR). It listens to the network, so every raw frame sent to FFmpeg over
   the local socket is copied to it as well: exports ran at half speed and the
   answer never came (2026-12-24). A few lines of DevTools protocol with
   `Runtime.evaluate` alone do not have that cost. To time whole exports, run
   a release build with `--render`: it is the real app with no window and no
   debug port, and its last line gives the seconds. Keep the build from before
   your change and run the two in turn, since the machine is seldom quiet.
   A page reload during an export waits at a "leave?" dialog: accept it
   (`Page.handleJavaScriptDialog`) or nothing more is answered.
4. Sanity check: `curl http://127.0.0.1:9222/json/list` lists one page,
   `http://localhost:1420/` in dev (`http://tauri.localhost/` in a build).

## The script skeleton

```js
const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.connectOverCDP("http://127.0.0.1:9222");
  const app = b.contexts().flatMap((c) => c.pages())
    .find((p) => /localhost:14\d\d|tauri\.localhost/.test(p.url()));
  // ... drive ...
  await b.close(); // detaches; the app keeps running
})().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
```

The drives in `scripts/drive/` are files holding `async (page, ...args) =>
result`. A runner in `scratch/` reads one, evaluates it, and calls it with
the page plus command-line arguments; `framecode.js` takes the absolute
fixtures folder as its second argument on the desktop and must return
`bad: []`.

**What to drive with:**

- **`window.videoEditor`** (`src/automation.ts`): `import([{ name, src }])`
  with an absolute path, `exec(command, args)`, `describe()`, `project()`,
  `seek(frame)`, `rendered()`, `pixels()`, `platform()`.
- **The platform module itself.** In dev, resolve its exact URL from Resource
  Timing before importing in `page.evaluate`. Vite can append a timestamp to
  dependencies, even after a reload; importing an unversioned path may create
  a second module/store instance. Reload before a drive and import the URL
  ending in `/src/platform/index.ts` (with an optional query) from
  `performance.getEntriesByType("resource")`, so
  `saveProject`, `listProjects`, `createExportTarget` and `adoptFiles` can
  be called directly.
- **mediabunny in the page.** A bare `import("mediabunny")` cannot resolve.
  Read its pre-bundled URL from a module that imports it
  (`fetch("/src/platform/desktop.ts")`, match
  `/scratch/.vite/deps/mediabunny.js?v=…`) and import that.
- **Raw commands**: `window.__TAURI_INTERNALS__.invoke(cmd, args)`.
- **Verify below the UI**: the files in `scratch/appdata/projects`,
  `ffprobe` on an export or a proxy, a full `ffmpeg -i out.mp4 -f null -`
  decode. The UI agreeing with itself proves nothing.

## Native dialogs

The open and save dialogs are native windows: Playwright cannot see them,
and the `invoke` that opened one waits until it closes.
`scripts/drive/answer-dialog.ps1 <pid> <file>` answers one through UI
Automation: it finds the `#32770` window owned by the app's process, sets
the file name box (AutomationId `1001` in Save, `1148` in Open, exposed as
a *Pane* of class `Edit`) with `WM_SETTEXT` and clicks button `1` with
`BM_CLICK`. Never `SendKeys`: if focus moves, the keys land in someone
else's window.

Start the page side first (the `evaluate` that awaits the dialog), then run
the answerer alongside it. Find the pid by the exe's **path**, never by
name: the main checkout may be running its own `openframe.exe`.

## OS drops

A real Explorer drag needs the real mouse. Instead, raise the event Tauri
emits for one, which tests everything after the OS:

```js
window.__TAURI_INTERNALS__.invoke("plugin:event|emit_to", {
  target: { kind: "Webview", label: "main" },
  event: "tauri://drag-drop",
  payload: { paths: ["C:\\media\\clip.mp4"], position: { x: 400, y: 400 } },
});
```

## The traps, each one paid for

1. **A Git Bash heredoc collapses `\\` to `\`.** A drive written with
   `cat <<'EOF'` turned `` `${dir}\\${n}` `` into an escaped `` \${n} ``, and
   every import failed on a path ending in `${n}`. Write drive files with an
   editor.
2. **A lost CDP connection does not stop `page.evaluate`.** An export kept
   running in the page after its driver died and wrote a complete file once
   the dialog was answered. Check for leftovers before trusting a rerun.
3. **mediabunny's `Output.cancel()` closes the target's stream; it does not
   abort it**, so the platform sees a finish and commits a truncated file.
   Abort the target first (the export engine does; ADR-012).
4. **Explorer windows are titled `<folder> - File Explorer`** on Windows 11.
   `reveal()` opens one; close only the one you opened, by that name.
5. **A Rust edit rebuilds and relaunches the app** under `tauri dev`: the
   media ids and export jobs in Rust start over, and the page reloads.
6. **Stopping `tauri dev` does not stop its children.** The app exe and Vite
   outlive the shell that started them. Find holders with
   `Get-NetTCPConnection -LocalPort <port> -State Listen` and the exe by
   path, and stop only your own.
7. **Playwright screenshots hide the caret** (`caret: "hide"` is the
   default). Pass `caret: "initial"` to judge where a text caret sits.
8. **To check DOM text against the engine's text**, paint the DOM glyphs a
   color the frame lacks (red), hide the canvas, screenshot, and compare
   the ink line by line with `pixels()` (`scripts/drive/inline-text.js`).
   Single edges scatter a pixel or so; compare averages, at a large size.
9. **Never ship a debug port**: any local process could drive the app. The
   variable belongs in a dev shell, not in config.
10. **Swap a watched source file in one write.** `git show rev:file > file`
    truncates first and writes later; Vite transformed the empty file and
    kept serving it, so the app failed to load ("does not provide an
    export named …") until the next change. Use `git checkout`, an
    editor, or a script that writes the whole file at once.
11. **Every save under `src/` reaches the owner's running app.** A desktop
    dev build loads from the same Vite on :1420, so hot updates (and full
    reloads, for non-component modules) land in their window too. Keep
    edits off `src/` while they test, or give your run its own port.
12. **Unlink a worktree's junctions before removing it.** Agent worktrees
    junction `fixtures/media` and `scratch/node_modules` to the main
    checkout. Remove them with `cmd /c rmdir <junction>` (which deletes the
    link, not the target) before `git worktree remove --force`, so no
    recursive delete can walk into the main checkout's files.
13. **Vite can miss a file replaced by rename.** Writing a temp file and
    renaming it over the original (to dodge trap 10) left Vite serving the
    old `player.css`: a new rule never reached the page until the file was
    rewritten in place. Write each file once, in place, and never twice in
    quick succession (a second write can be read half-done).
13. **Never remove React's DOM nodes from a drive.** Clearing toasts with
    `el.remove()` made React throw `removeChild` and stop rendering. Filter
    old toasts by their text instead.
14. **After a hot update, `import("/src/x.ts")` in a drive is a new module
    instance** (the app's importers carry `?t=`), so patching its exports
    does not reach the app. Simulate failures at the network instead, with
    `page.context().route(...)`. The context also routes a worker's
    fetches (`scripts/drive/bg-removal.js` blocks Hugging Face that way).
    To use a stateful module (the store, actions), import it by the URL the
    app loaded: the `mod()` helper in `scripts/drive/speed.js` reads it
    from `performance.getEntriesByType("resource")`.
15. **A bare specifier does not resolve in `page.evaluate`.** Read the
    optimized-dependency URL (`/scratch/.vite/deps/…`) out of a
    module the app already serves and import that.
16. **Stopping a background `npx vite` can leave Vite running.** The task
    stop ended the npx wrapper; its `node vite.js` child kept port 1480,
    and the next start failed with the port taken while the old server,
    full of hot updates, still answered. Find the listener
    (`Get-NetTCPConnection -LocalPort <port>`), check its command line is
    yours, and stop that process.
17. **Escape on the editor clears the selection.** A drive that presses
    Escape after every step to close menus loses the clip, and every
    inspector tab it then asks for times out (30 s each by default).
    Press it only after opening a menu or dialog, and set a short default
    timeout in long drives (`page.setDefaultTimeout(5000)`).
18. **Menus and dialogs pop in over 180 ms.** A screenshot taken right
    after opening one shows it nearly transparent; wait 300 ms first.
19. **Editing `src/` while a long drive runs reloads its page.** Vite
    hot-updates the app under the drive and its results are noise; run
    long drives between edits, not during them.
20. **A bounding box is not on screen.** `boundingBox()` answers for an
    element scrolled out of its panel, and `mouse.down` there lands on
    whatever shows at that point (the timeline, deselecting the clip, so
    the inspector row the drive wanted disappears). Call
    `scrollIntoViewIfNeeded()` before measuring a slider to drag.
21. **`fill()` on a range input has no press.** It sends `input` and
    `change` with no pointer or key events, so a control that edits only
    inside a gesture ignored it. Sliders now treat a change with no press
    as one edit (ADR-072); a drive can count undo steps after a real drag
    with `page.mouse`, and must wait a moment after `mouse.up()`: the
    gesture closes just after the release's own `change` event.
22. **A big PNG reaches the model as 256 colors.** An MCP image over the
    client's budget (about 3.75 MB) is shrunk by the client; Claude Code
    re-encodes a PNG with a 256-color palette, which bands skies, and a
    JPEG as a JPEG. The images a tool answers are not always what the
    model sees: check their size (ADR-073).
23. **A laptop with two GPUs gives headless Edge the integrated one.**
    There `speed`, `frame-blend` and `bg-removal` dropped frames and
    `contact-sheet-banding` read a different downscale; on the discrete
    GPU all four pass. `run.mjs` passes `--force_high_performance_gpu`.
    Check which one a browser got with `WEBGL_debug_renderer_info`.
24. **A dependency Vite optimizes late reloads every page on its server,
    the desktop app's included.** After a fresh `npm install`, the first
    drive to load a lazily imported package (`kokoro-js`) made Vite
    bundle it and reload everything: drives running beside it died
    mid-step, and the desktop page came back blank, `window.videoEditor`
    undefined, with the app's MCP server waiting on it forever. Reload
    the app's page (or restart it) after such a reload, and rerun what
    failed alongside it.
25. **Playwright cannot attach to a page that left a shared worker
    behind.** Vite's client starts one (a `blob:` URL) to ping a server
    it lost; afterwards `connectOverCDP` fails an assertion on the
    `shared_worker` target, and the Playwright MCP over CDP closes.
    Raw CDP (`/json/list`, `Runtime.evaluate`) still works; restarting
    the app clears it.
26. **`createImageBitmap`'s `resizeQuality: "high"` differs by machine.**
    Compare pictures brought down the same way (`drawImage` to the same
    size), or the measurement measures the scaler.
27. **A sample point on a border reads a blend.** Color bars change at
    x 0.5; a viewer one pixel narrower (the transport wrapping a row
    sooner) sampled 76% magenta there while the export read pure magenta.
    Sample inside a region, never on its edge.
28. **Measure a control after the panel settles.** The inspector moves a
    fraction of a pixel for about 0.1 s after a selection; a dial dragged
    on a 12 px radius from the first measurement turned 64 to 87 degrees
    instead of 90. Wait until two bounding boxes agree.
29. **A long tool answers a job past 45 s** (ADR-142): a drive's `call`
    helper follows `job_id` through `job_status`, or a slower run (a model
    reloaded after the memory lane unloads it) reads `undefined`.
30. **Home holds no project** (ADR-144): read `project().id` before
    leaving the editor, and give captions real sound, or no model loads
    for a drive to hold.
31. **Resource timing keeps 250 entries.** Drives import the app's own
    module by the URL its resource entry names (sharing the app's
    instance); once the app loaded more modules than that, `audio.ts`
    fell past the buffer and `sound-design` imported `undefined`.
    `run.mjs` raises the buffer to 5,000 before every page load.

## MCP against the web build

`node scripts/mcp-web.mjs --base http://localhost:1420` opens the web
build in a headless browser and serves its MCP at
`http://127.0.0.1:47281/mcp`. Each POST is one JSON-RPC request, the
same methods as the desktop server ([[Automation]], [[MCP tools]]), with
no token since it listens only on this machine.
- **No desktop app needed:** an MCP client, curl or a test model can make
  a whole video this way.
- **Images:** `--images <folder>` also saves each image a tool returns
  and names its path in the answer, for clients that cannot show images.
- **Media:** `import_media` takes the dev server's URLs here
  (`http://localhost:1420/fixtures/media/...`), not paths.

## Styling sweep

`scripts/drive/style-sweep.js` opens every library tab, every inspector
tab of a video, picture, audio and text clip, a multi-selection, every
title-bar menu, the clip, track and media-card menus, the dialogs and the
AI assistant's two views (Ollama stubbed, so no installed model's name is
captured), at 1600 x 950, 1280 x 720 and the desktop window's 1100 x 680
minimum (135 states, about a minute). In each it checks: page scroll;
text cut off by its own box or a non-scrolling parent with no ellipsis;
text spilling out of a control; controls cut off by a non-scrolling
parent; controls overlapping each other (popups and modal `<dialog>`s
excepted); controls with no accessible name; and text contrast under WCAG
AA. Elements a scroller hides count as unseen, not cut. Screenshots land
in `scratch/style/`, for a look by eye at what the checks cannot judge.

`scripts/drive/sizes-timeline.js` runs the same checks on the player and
the timeline at nine window sizes, from a 900 x 600 browser tab to
2560 x 1440, over a project with every clip kind and long names: zoom at
both ends, every timeline menu and popover, the mixer, the viewer guides,
each splitter at its limit (a 320 px player, a short and a tall
timeline), the docked assistant, crop, the compound path, the source
monitor, the trim preview and full screen (about 30 states a size, five
minutes in all; `SIZES=1100x680` in the environment runs one). It adds
what a sweep of one panel can measure: popups inside the window, toolbar
buttons at full size, the transport inside the player, track header parts
inside their header, the playhead and markers hidden under the header
column when scrolled (read from screen pixels), and the in/out band on
the ruler.

`scripts/drive/sizes-shell.js` sweeps the app shell the same way at nine
window sizes, from the desktop's 1100 x 680 minimum to 2560 x 1440 plus
1024 x 640 and 900 x 600 for the web build: Home (empty, grid, list,
search, Recently deleted, rename, the card menu), the title bar and each
menu, the editor's splitters at their limits, every dialog (Export with
its done view, Preferences, Keyboard shortcuts while editing a chord,
About, Save a copy, Manage media, marker export), tooltips at the window's
edges and inside a modal dialog, and the AI assistant docked and floating;
then the desktop title bar with its window buttons (IPC mocked). Beyond
the style sweep's checks it fails on panels overlapping or leaving the
window, title-bar parts overlapping, popups leaving the window, a tooltip
under a modal dialog, and a player under 456 px in a desktop-sized window.
About six minutes; screenshots land in `scratch/sizes-shell/`.

## Header interaction check — 2026-10-15

The owner expects the whole header to behave like a desktop caption: drag
to move, double-click to maximize, double-click again to restore. The old
bare `data-tauri-drag-region` attributes matched only direct targets, so
the logo, save-status text and right-side spaces were dead areas. One
`data-tauri-drag-region="deep"` on the header covers all noninteractive
descendants. Remove the nested bare attributes: they would stop ancestor
matching. Tauri 2.12.3's installed `src/window/scripts/drag.js` supplies the
native gesture handling and excludes buttons/inputs. The menubar explicitly
opts out so dropdown padding and separators cannot drag the window.

`scripts/drive/window-header.js` checks the real rendered Home/editor header
with the installed Tauri Windows drag script and official JS API mocks.
Its second argument is `{ drag, mocks }`: `drag` is that script with its
`__TEMPLATE_os_name__` replaced by `'windows'`; `mocks` is
`node_modules/@tauri-apps/api/mocks.js` with its final export statement
removed. Inject both before page initialization in a single init script.
The local `scratch/run-headless-mcp.mjs` supplied these inputs through a
dedicated Playwright MCP stdio session using `--headless --browser msedge
--isolated`; it did not attach to the owner's browser or desktop app.

All 15 checks passed: Home/editor drag targets, one maximize/restore command
per double-click, project renaming, dropdown separators, Shortcuts, and the
maximize button without duplicate dragging. This verifies frontend event
routing with simulated IPC. Native window movement, Windows snap behavior,
and other operating systems remain unverified; no desktop interaction was
attempted after the owner's instruction to stop.

The adjacent maximize control previously always displayed a square and the
label "Maximize", even when its next action would restore the window. It
now reads `isMaximized` after subscribing to window resize events and shows
the overlapping-window icon and "Restore" while maximized. Listening to the
window covers caption double-clicks and OS-driven changes as well as button
clicks; late listener registration is cleaned up on unmount. This uses
existing core permissions. The expanded drive passed all 20 checks,
including initial maximization, external resize events and icon/label changes.

A further headless reproduction showed that clicking Restore took focus from
Home's search: subsequent typing disappeared, and Space could activate the
focused window button again. Mouse presses on window controls now prevent
that default focus transfer, matching the desktop-caption behavior reviewed
in TermHQ. Keyboard navigation and activation still work. The drive passed
all 26 checks after the fix, including continued search typing, preservation
and cancellation of an unfinished project rename, and focus retained after
the simulated minimize action. TypeScript and all 346 frontend tests passed.
