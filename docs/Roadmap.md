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
  MCP tools have since run in the desktop app (2026-10-17); still to check
  there: the microphone permission (voiceover), the camera and screen
  capture permissions (Record), the EyeDropper API (color fields' pipette),
  WebGPU background removal and installed fonts (Local Font Access in
  WebView2).
- **A packaged release** when the owner asks: installer, signing, release
  notes ([[Release preparation]]). The rename is done and the source is
  public ([[Renaming]]); CI runs the gates when the owner starts it
  ([[ADR-082 CI runs only when the owner starts it]]).
- **Desktop-first delivery, browser validation second**: the owner reaffirmed
  desktop priority on 2026-10-14. Retain ADR-003 and the existing shared core;
  log browser import/persistence/export/codec/model capability checks with
  revision and platform evidence before promising web parity.
- **Still open from the survey** ([[Feature gaps 2026-10-16]]): a subject
  detector for auto reframe (a box picks it today), proxies on demand,
  translated captions (waits on a non-English speech fixture). Borders
  and shadows on pictures shipped (ADR-070, ADR-099).
- **Proxies on the web** via mediabunny `Conversion` (short-GOP 720p).
- **Desktop check of the 2026-12-22 round**: close the window right after
  an edit and reopen (the new `core:window:allow-destroy`), export a short
  with the bundled fonts, and `--render` one.
- **Left from the 2026-12-22 round**: captions and hooks that steer around
  a face on a close-up (the head is guessed, not detected); an end card in
  `make_short`; shorter `check_project` answers; inspector controls that run no
  command skip the lock check; a social card's box does not grow with
  edited words, except a comment's and a message's; J and L cut sound is
  not retimed under a speed curve or a reverse; making a compound of a clip
  whose background was removed, without its matte, loses the matte.
- **Left from the 2026-12-24 round**: the guess at import whether a sound is
  music or speech reads loudness only and leaves most songs unset;
  `text_overlaps_text` judges line boxes, which are taller than the letters,
  so two tight lines are better as one title; the downbeat `analyze_music`
  finds in a sparse intro is a guess until `first_downbeat` says otherwise.
- **A drive for the `epic_edit` playbook**, as the documentary, the short
  and the ad (`app-promo-flow.js`, ADR-150) have: a playbook run in order
  finds what its tools alone hide.
- **From the app promo of 2026-11-30** (ADR-150): a version's fix for
  crossed titles should name `overrides`, not `set_param`; an export's
  path is joined with a backslash after a folder given with forward
  slashes; font files are not collected with a project; an engine or
  onboard bed among the ambience sounds.
- **Next from the 2026-11-19 survey of the MCP tools**: a dissolve between
  angles and a switch by who is speaking, a luma key, curved text, an
  audio spectrum graphic.

## Later

- Learned noise reduction (DeepFilterNet); true-peak (oversampled)
  limiting for broadcast deliverables; a recognizer that keeps "uh" for
  filler removal.
- Rotation and zoom in stabilization (translation only today).
- Opt-in generative providers (Seedance, Veo, Runway...) behind one
  plugin contract; never required.
- Multicam, FCP7 XML interchange.
- HDR via WebGPU.
