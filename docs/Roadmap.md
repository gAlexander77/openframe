# Roadmap

In rough priority order. The research notes' P0/P1 lists are the source;
items move to [[Features]] when they ship. [[Feature gaps 2026-10-16]]
holds the full comparison with CapCut, Premiere, Resolve, VEGAS and Final
Cut, and marks what has shipped from its build order.

## In flight (parallel worktrees)

None.

## Next

- **Desktop check of the 2026-10-16 features**: most of the CapCut parity
  pass was verified in the web build only. Text to speech, export and the
  MCP tools have since run in the desktop app (2026-10-17), and the pipette,
  background removal and installed fonts too (2026-12-25, the fonts with the
  permission given over the debug port). Still to check there, as WebView2 asks
  a person first: the microphone (voiceover), the camera and the screen
  (Record).
- **A packaged release** when the owner asks: installer, signing, release
  notes ([[Release preparation]]). The rename is done and the source is
  public ([[Renaming]]); CI runs the gates when the owner starts it
  ([[ADR-082 CI runs only when the owner starts it]]).
- **Desktop-first delivery, browser validation second**: the owner reaffirmed
  desktop priority on 2026-10-14. Retain ADR-003 and the existing shared core;
  log browser import/persistence/export/codec/model capability checks with
  revision and platform evidence before promising web parity.
- **Proxies on the web** via mediabunny `Conversion` (short-GOP 720p).
- **Desktop check of the 2026-12-22 round**: close the window right after
  an edit and reopen (the new `core:window:allow-destroy`), export a short
  with the bundled fonts, and `--render` one.
- **Left from the 2026-12-22 round**: captions and hooks that steer around
  a face on a close-up (the head is guessed, not detected); an end card in
  `make_short`; shorter `check_project` answers; a social card's box does not
  grow with edited words, except a comment's and a message's; J and L cut
  sound is not retimed under a speed curve or a reverse.
- **Left from the 2026-12-24 round**, each with its measure in its ADR:
  - ProRes and DNxHR take up to two and a half times as long as H.264: most of
    it is moving the frames to FFmpeg, and WebView2's shared buffers are the next
    thing to try (ADR-175);
  - optical flow blends, so ghosts, what it cannot follow: thin lines that jump,
    and a limb faster than about a tenth of the picture a frame (ADR-176);
  - auto reframe ties with a center crop on fast-cut edits: a face model is the
    next thing to try (ADR-164);
  - bars of a solo drummer, and the downbeat of a sparse intro, are guesses
    until `first_downbeat` says otherwise (ADR-165);
  - a tracked mask does not follow a subject seen from another side (ADR-174); a
    long dissolve between two shots that move a lot is missed about one time in
    four (ADR-186);
  - Stabilize corrects no rolling shutter or lens (ADR-170).
- **Not yet tried**: anything in Safari (Playwright's WebKit for Windows has no
  WebCodecs, so it takes a Mac); ProRes, DNxHR and alpha files opened in
  Premiere, Resolve and Final Cut (their headers were read instead, see
  [[ADR-175 The GPU packs a master's frames as FFmpeg encodes them]]); a real
  camera and microphone in the desktop app (ADR-181); the key presets beside the real
  editors; anything of this round on a Mac.
- **From the app promo of 2026-11-30** (ADR-150): an engine or onboard bed
  among the ambience sounds.
- **Next from the 2026-11-19 survey of the MCP tools**: a dissolve between
  angles and a switch by who is speaking.

## Later

- True-peak (oversampled) limiting for broadcast deliverables; a recognizer
  that keeps "uh" for filler removal; a song split into voice and music.
- Speech recognition in Rust instead of the webview, if a measurement says an
  hour of footage is heard much faster there: searching speech (ADR-189) makes
  whole recordings worth hearing.
- Captions translated to other languages than English (it takes a translation
  model), and both languages on screen at once (ADR-188).
- Footage found by meaning, not by the same word (ADR-189).
- Opt-in generative providers (Seedance, Veo, Runway...) behind one
  plugin contract; never required.
- Multicam, FCP7 XML interchange.
- HDR exports, via WebGPU (HDR footage comes in converted, ADR-182).
