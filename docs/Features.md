# Features

Everything the app does today, with the intent behind each. Kept
mechanically true to the code; "planned" items live in [[Roadmap]].

## Projects

- **Home screen** with a Create project card and canvas presets named for
  where the video goes (16:9 YouTube, 9:16 TikTok/Reels/Shorts, 1:1, 4:5,
  21:9), and searchable project cards with thumbnails. **Delete** moves a
  project to **Recently deleted** at once, with **Undo** on the toast;
  there it waits 30 days (Restore, or Delete forever, which asks twice)
  and is then deleted for good. Agents never see it there
  ([[ADR-078 Deleted projects wait in Recently deleted, marked in their summary]]).
  **Rename** (in place, without opening) and **Duplicate** ("Name copy",
  sharing the same media files) sit on each card, as in CapCut, and in
  its right-click menu (Open, Rename…, Duplicate, Delete). A **list view**
  beside the search (CapCut's toggle) shows a row per project with its
  canvas, length and last edit; the choice is remembered per viewer.
- **Canvas size in pixels** (project Details > Size, CapCut's custom
  ratio): any width and height from 16 to 8192, rounded to even numbers
  as encoders need; `set_project` also takes the frame rate.
- **Autosave** 800 ms after every change, never overlapping; "Saved 10:42"
  in the title bar; Ctrl+S saves now. No save dialog, as in CapCut. An
  edit made just before a reload or a close is kept too: the page leaves a
  copy that the next start saves into the project, and the desktop window
  waits up to four seconds for its save
  ([[ADR-155 A head trim carries the shot's own words and sound, and the last edit is kept as the app closes]]).
- **Earlier versions** (File menu, and a project's menu on Home): one is
  kept about every 5 minutes of editing: all of the last two hours, then one
  an hour for two days, then one a day for 30 days, within 50 MB a project.
  Each shows its picture, date, length and what differs in clips and
  seconds. **Restore** keeps the present state as a version first and is one
  undo step; if the project's own file is damaged, the version opens as a
  copy. Agents: `list_backups`, `restore_backup`
  ([[ADR-172 Earlier versions restore in place, and a grade leaves as a LUT of its color]]).
- **Safe project switching:** edits made during a slow save are persisted
  before leaving; overlapping navigation requests are ignored. Save errors
  keep the project open. Home shows a loading status and supports keyboard
  opening/deletion without triggering both actions.
- **The first clip sets the canvas** size and frame rate on an empty
  timeline, so phone footage makes a vertical project — unless a canvas
  was chosen (a Home preset or the Details ratio), which it then keeps.
- **No empty drafts:** a new project is saved once something is done in
  it; pressing Create and leaving at once keeps nothing on Home (undoing
  every edit counts as nothing done)
  ([[ADR-073 Templates land as a block and the web keeps what it imports]]).
- **Open JSON format** ([[Project format]]).
- **Save a copy:** named independent edit versions, optionally opened after
  saving; source media stays shared. Failed writes keep the original open.

## Media

- **Shot log** (desktop): a second transcript of what the picture and sound
  do in a source file. FFmpeg measures cuts, motion, brightness, color and
  silence; a local vision model describes actions, framing and visible text.
  Library > Shot log selects a video, analyzes or refreshes it, searches
  descriptions with editing synonyms and opens a moment with its In/Out
  marked in the source monitor. Alike moments of a shot fold into one
  expandable row; visible moments load small thumbnails on demand. First use downloads
  about 2.9 GB once; the app starts the describer itself. Cancel keeps partial
  descriptions, and Analyze continues them across the whole file, coarse to
  fine, with two descriptions in flight and progress counting finished moments.
  **Include speech** also hears the video into the transcript (on by default
  below 20 minutes). A single bar tracks the overall first-use download.
  Files without an audio track read "no audio" and never supply silence
  cuts or J/L-cut advice. Saved logs live beside playback caches, outside project undo, with
  an 8 MiB idle cache; visible logs are borrowed until the panel closes.
  Agents read, search and ask for cut/join advice
  without starting speech recognition. Find highlights uses an existing log
  as supporting picture evidence: reactions, changed text/people and motion
  spikes, with reasons labeled "picture"; sound keeps the larger weight
  ([[ADR-146 The shot log supports highlight ranking and paired analysis]]). The browser build does not list the
  tab: shot logs need the desktop app ([[ADR-145 The shot log is a second transcript written locally]]).
- Import from the picker, by dropping files anywhere in the window, or on
  the timeline (which also places them).
- **Import a folder** (File > Import folder, the folder button beside
  Import, or drop one on the window): the media inside comes into the
  library with its subfolders as media folders, in one undo step. Files the
  project has already are not taken twice; one message counts what was
  skipped. Over 200 files it asks first; one import takes up to 2,000. The
  web build uses the browser's folder picker. Agents: `import_media` with
  `folder`
  ([[ADR-172 Earlier versions restore in place, and a grade leaves as a LUT of its color]]).
- **Web build: imports by address are kept** in the browser's storage, as
  picked files are, so a project keeps playing when the address goes
  away; a toast shows the copy. Over 1 GB a file stays linked to its
  address, and a toast says so.
- Formats the platform decodes: MP4/MOV/MKV/WebM with H.264, HEVC (where
  the OS has it), VP8/9, AV1; MP3, WAV, AAC/M4A, FLAC, Ogg/Opus; PNG, JPEG,
  WebP, GIF, AVIF. On desktop, what the webview cannot decode (ProRes,
  DNxHR, MPEG-2...) gets an FFmpeg proxy when FFmpeg is installed; the web
  build refuses it with the codec named.
- **Gapless MP3:** an MP3's encoder delay and padding (its LAME tag) are
  left out of its playback, export, waveform, analysis and length, so it
  lines up with other material sample for sample, as ffmpeg plays it; an
  AAC file's priming was already left out by its edit list
  ([[ADR-112 An MP3 plays without its encoder delay, as ffmpeg plays it]]).
- **Playback proxies on demand** (desktop): right-click video cards for
  **Create proxy > Half, Quarter or 720p**, or select several cards with
  their checkboxes and create a batch. Smaller H.264 copies with short GOPs
  make heavy footage easier to scrub and reverse. Each batch has progress,
  Cancel and one undo step. Manage media shows proxy state and makes copies
  for all 4K, HEVC and ProRes footage; an import hint offers the same help.
  The player's **Proxy playback** button and View menu switch instantly;
  the preference is remembered and starts on. Cards badge ready, making,
  stale and missing copies. A changed original or missing cache falls back
  safely. Export, saved stills, agent review, analysis and scopes always use
  the original or its full-resolution decode fallback; opening scopes also
  switches the viewer to that source. `create_proxies` and `delete_proxies`
  expose the desktop workflow to agents, who rarely need it. Creation uses
  an installed FFmpeg with libx264; the browser clearly refuses generation
  and deletion ([[ADR-131 Playback proxies are purpose scoped and disposable cache]]).
- Background filmstrips and waveforms, two files at a time: kept between
  sessions, filled from key frames first so a long file shows within seconds,
  and pictures decoded only while nothing plays
  ([[ADR-173 Nothing in the background competes with playback]]).
- **Hover scrub** on video cards, as in CapCut: moving across a card shows
  the frame under the pointer, with a line, from the timeline's
  thumbnails (nothing extra decodes).
- Phone footage rotation honored.
- **HDR footage** (HLG, as iPhones and most phones record, and PQ) comes in with
  the colors it has on an ordinary screen: skin and midtones as recorded, bright
  skies and lamps rolled off below white instead of clipped. The viewer, the
  thumbnails, proxies and the export agree. Exports are standard range
  ([[ADR-182 HDR footage is converted as it leaves the decoder]]).
- **Media organization:** combined name/type/used/unused filtering; import
  order, natural name and source-duration sorts; grid or compact metadata
  list. Usage counts select all referencing clips and seek the earliest.
  Counts follow edits/Undo, including references on inactive tracks.

- **Record** from the camera or the screen (CapCut's Record; Media >
  Record, beside Import): a live pill with the elapsed time, Stop or
  Discard; the take (MP4 where the webview can record it, else WebM) is
  imported and placed at the playhead it started from. Checked in the
  web build with the browser's fake camera; the desktop app's camera and
  screen permissions are not checked yet.
- **Remove media** (Premiere's Clear and Remove Unused): right-click a
  media card for Add to timeline, Preview, Favorite and Remove from
  project; a file the timeline uses offers to take its clips with it.
  Manage media removes every unused file at once (`remove_media`). The
  files on disk are never touched; one undo step each.
- **Media recovery:** Manage media checks editing-source availability; Locate
  and Relink repair every clip reference while preserving edits, with Undo.
  Opening a project runs the same check: a file that is not there marks its
  media card and its timeline clips **Missing**, one notice offers
  **Locate**, Check reports it as an error, and a failed export names it.
  Replacements require compatible streams and full source duration; a
  clip of a whole file relinks to that file (ADR-117).
- **Rename media** (right-click a media card > Rename, or in the grid
  view double-click its name; `rename_media`): the project's name for the
  file, which stays as it is on disk; clips without a name of their own
  follow it. In the grid a double-click on the name renames and the rest
  of the card adds the file to the timeline; in the list view, a row's
  double-click always adds.
- **Folders and favorites:** saved virtual folders, undoable folder rename/delete
  and assignment, plus intersecting folder/favorite filters.
- **Source preview:** independent video/audio transport, scrubbing and frame
  stepping, In/Out range insertion, and still image preview. **Add range**
  places the range as the timeline would (CapCut); **Insert** (,) splits at
  the playhead and pushes what follows, **Overwrite** (.) covers what is
  there (Premiere's), on the main track or the first audio track.
  Three-point edits honor timeline In/Out: source In reads forward, source
  Out backtimes. Four marks with different lengths ask for **Fit to fill**
  (constant speed) or **Trim source to fit**. Insufficient media refuses the
  edit; successful Insert/Overwrite clears the timeline marks. Agents use
  `edit_from_source`; its answer includes the made clip and speed.

## Timeline

- **Timeline index:** the library's More > Timeline index lists the open timeline's
  clips, including a compound's contents while editing it. Search clip or
  media names, any line of a title or caption, or a kind; filter by kind
  and sort by start, name or track. Each row shows its track, timecode,
  duration and color label; deactivated clips are dimmed. Click or use
  arrows and Enter to select, seek and reveal a clip; double-click a
  compound to open it. Agents use `find_clips`, which also searches nested
  timelines and names each hit's containing compound clip.
- **Default transitions at several cuts:** select the clips before cuts
  and choose Apply default video transition or Apply default audio
  crossfade in the Timeline menu or Keyboard shortcuts. With no selection,
  the nearest eligible main-track cut is used. Preferences sets the video
  type and length and the audio crossfade length (initially Dissolve and
  0.5 s for each); right-click a transition card to Set as default, marked
  by its Default badge. One undo removes the whole application. Gaps,
  locked tracks, adjustment layers and existing transitions are skipped; lengths fit each
  join. Agents use `apply_default_transitions`, with optional type,
  duration and replace overrides and an applied/skipped cut report.
- **Locked tracks stay as they are for every command.** An edit that would
  change a locked track's clips is refused as a whole and names the track;
  the app says so in a notice. The inspector's own controls, which run no
  command, do not check yet. Moving a shot still carries what is pinned
  to it, and a new frame rate rescales everything
  ([[ADR-152 One check guards locked tracks, and set_param writes only what reopens]]).
- **Mute and solo track keys:** act on the tracks of selected clips,
  together in one undo step. A mixed selection turns them all on; when
  all are on, it turns them off. The Timeline menu exposes both actions.

- CapCut's toggles: main track **magnet** (gapless, reorders on drag, including a drop at the very front),
  **snapping** with a cyan guide, **linkage** (titles, overlays and sound
  effects follow the shot under most of them through ripples and
  reorders; music beds covering two or more complete shots stay put, even when one shot is longer), **preview axis**
  (hover to preview). Trimming the start of a shot on the magnetic track
  moves what belongs to it by the frames trimmed, so captions stay on their
  words; a caption or extracted sound over the removed part is trimmed with
  it, while a title keeps its length and its place in the shot
  ([[ADR-155 A head trim carries the shot's own words and sound, and the last edit is kept as the app closes]]).
- **Undo history**: right-click the toolbar's Undo or Redo for the last 20
  steps by name, nearest first; choosing one goes back (or forward) to it
  (VEGAS's undo list, Premiere's History panel). Agent edits use readable
  labels too, such as "Add clip", "Change opacity", "Change border width"
  and "Deactivate clip" ([[ADR-109 What an agent can set, a person can see and change]]).
- Select and blade tools; split, split all, delete left/right (Q/W),
  delete, ripple delete; freeze frame; mirror; rotate 90°; extract audio;
  deactivate clip (one switch for the whole selection: a mixed one goes
  off, an all-off one comes back on); markers; in/out range (a cyan band on the ruler,
  which stays in view as the tracks scroll).
- **Linked picture and sound** (Premiere's linked clips, for J and L
  cuts): Extract audio keeps the video and its sound linked as a group,
  so they select, move and delete together; Alt-click takes one side
  alone, each edge trims on its own, and red frame counts (+15 / −15)
  show on both when one is moved out of sync. With the magnet and linkage
  on, trimming the picture's start takes its sound's start along; the
  sound's own edges still trim alone. Ungroup unlinks them.
  For agents, `jl_cut` makes the split edit in one call: both shots'
  sound is extracted onto one audio track and the cut between the two
  sounds rolls off the picture's cut, later for an L cut and earlier for
  a J cut, measured from the picture's cut so a second call moves the
  same cut, the join crossfaded 30 ms so it does not tick. An agent's
  `trim_clip` on a picture whose sound is extracted moves the sound's
  same edge with it, and any agent edit that leaves an extracted sound
  out of sync with its picture says so and names the call that lines
  them up ([[ADR-147 Story tools reuse the title, the roll and the detached sound]]).
  A picture's speed, curve or direction changes its extracted sound the
  same way, a J or L cut's keeping its lead at a constant speed.
- **Punch-ins on jump cuts** (`punch_in_cuts`): where two pieces of one
  take meet with something cut out between them, every other piece is
  drawn a little larger (default 1.15) about where a framed face sits, so
  the cut reads as a change of shot size. Calling again never compounds;
  `off` removes them. For a person: the Punch-in cuts card in AI tools, and
  a button in Remove silences' notice (ADR-156)
  ([[ADR-148 Punch-ins keep what they applied, angles switch by held opacity, a slideshow is ordinary clips]]).
- **Multicam** (`switch_angles`): camera angles stacked on tracks and in
  sync (`sync_audio` now lines up a second camera by its sound) are cut
  between with opacity keys that hold, so nothing is split, sync cannot
  slip and a second call replaces the program; `sound_from` keeps one
  sound. Hard cuts only (ADR-148). For a person: Sync audio takes two
  selected videos, and the Angle switch card in AI tools has a button for
  each camera at the playhead (ADR-156).
- **Slideshow** (`add_slideshow`): pictures or clips end to end, each
  filling the frame with a slow steady move and a transition at every
  cut, as ordinary clips (ADR-148). For a person: check two or more
  pictures in Media, right-click, Make a slideshow.
- **J cut / L cut into next clip** in the clip menu, for two videos with
  sound of their own: `split_edit` at half a second, one undo step.
- **For agents, after a blind test** (ADR-148): `move_clip` with
  `mode: "insert"` reorders (the gap closes, room is made where the clip
  lands); `preview_media` with `shots: true` reads a video file as a shot
  list, a tile per shot with its source seconds and several for a long
  one (hard cuts only: a dissolve stays inside a shot); `get_transcript`
  answers sentences with the pause after each; `job_status` waits when
  asked and hands a finished job's picture over as a picture;
  `preview_media` calls run side by side; `delete_markers` clears by label
  or all.
- **Selected edit points:** click a clip edge with Select to draw a bracket;
  add other edges with Shift, or choose both touching sides with Alt or a
  double-click for a roll. Extend Edit moves them to the playhead, and the
  existing frame nudges trim selected edges. Media and neighbor limits are
  reported; gaps remain. Keyboard selection finds the nearest/next/previous
  edge on selected clips' tracks. Agents use `extend_edit` and `trim_edits`.
- **Marker ranges and chapters:** set Duration in Markers to draw a ruler
  band, then drag its end to resize it. Chapter marks explicitly choose
  which notes become real MP4 chapters when **Chapters from markers** is
  enabled at export (`export_video chapters: true`). A range follows its
  start when attached to a song; ordinary notes stay out of the chapter list.
- **Marker management** in the library and View menu: search notes or
  timecodes, filter by color, jump between notes, edit exact positions and
  labels, and undo deletion. **Delete shown** removes what the search and
  color filter show (a run of beat markers, say) in one undo step. A
  marker that follows a clip (a song's beats) names its clip and can be
  detached; search finds it by the clip's name
  ([[ADR-119 A person corrects a song's grid and cuts its bars, markers say what they follow, and the check hears its joins]]).
  Double-click a ruler flag to edit it. Markers
  beyond the last clip remain reachable without extending export duration.
- **Export marker text:** preview and save the displayed notes as exact
  timecodes or YouTube-style chapter timestamps. Search/color filters choose
  the exported set; chapter timing checks surface issues before saving.
- Drag to move (across tracks, above the top track for a new one),
  Alt-drag to duplicate, edge drags to trim (ripple on the magnetic main
  track), marquee select, Ctrl+wheel zoom at the cursor, ruler scrub,
  page-flip follow during playback, right-click menu.
- **The clip menu** (right-click a clip; CapCut's and Premiere's): Cut,
  Copy, Paste, Duplicate, Delete, **Ripple delete**; Split, **Speed…**
  (opens the inspector's Speed tab), **Reverse** (a check: every selected
  clip that can play backward turns, by `set_reverse`'s own rule), Freeze
  frame, Extract audio, Replace clip; **Copy effects** and **Paste
  effects** (the inspector's effect clipboard, onto every selected clip
  that takes effects); Rename, Group, **Ungroup** (always listed, off
  unless a selected clip is grouped), Activate, compound clips; keyframes,
  range and Label. Every row runs the action or command the rest of the
  app uses. A menu taller than the window scrolls inside it.
- **Library drags land where the preview shows**, by CapCut's rules: video
  and images dropped above the tracks become a picture-in-picture overlay
  on a new track at the drop time; on the magnetic main track they insert
  at the nearest cut, never splitting a shot, and the later shots (with
  what linkage carries) slide aside to open the gap, with a bar at the
  cut. A busy row opens a new track, shown where it goes in; effects and
  filters outline the clip they attach to (on empty timeline, a layer
  there, whatever is selected); a transition marks its cut. The preview is
  a dry run of the drop itself
  ([[ADR-046 A drop preview is a dry run of the drop]]).
- **Group clips** (Ctrl+G; Ctrl+Shift+G ungroups; Edit menu and
  right-click; `group_clips`, `ungroup_clips`): grouped clips select,
  move, copy and delete together across tracks, each keeping its own
  settings; Alt+click picks one alone, as in Premiere. Pasted copies form
  their own group.
- **Rename clips** (right-click > Rename, or double-click the name on a
  clip's strip; `rename_clip`; Premiere's Rename): the name shows on the
  timeline instead of the file's name, a title's words or an effect
  layer's effects; an empty name gives the default back. Titles keep
  CapCut's double-click for their words, so they rename from the menu.
  One undo step each.
- **Clip labels** (right-click > Label; `set_clip_label`; Premiere's
  Label, Resolve's Clip Color): eight muted colors paint the selected
  clips' body and name strip, so an edit can be sorted by eye. Splits and
  copies keep the label.
- **Compound clips** (Alt+G, as in CapCut; Alt+Shift+G breaks one apart;
  Timeline menu and right-click; `create_compound_clip`,
  `break_compound_clip`, `edit_compound`): the selected clips, on any
  tracks, become one green clip that plays them as a nested timeline. Its
  own speed, transform, opacity, blend, color, effects, mask, animations,
  transitions and volume act on the whole, the way Premiere's nests do;
  its filmstrip and waveform show what is inside. Double-click it to edit
  inside, with a breadcrumb above the timeline to go back out; every
  compound clip that plays it changes. Break apart puts the clips back
  where they were. One undo history covers every level, saving and export
  take the whole project wherever you are, and OTIO carries it as a nested
  stack ([[ADR-037 Compound clips are nested timelines composited to a texture]]).
  `duplicate_clips` with `unique: true` copies a compound clip with a
  timeline of its own, so a styled precomp (a floating window) is a
  template whose copies take other footage (`edit_compound` `replace_clip`).
- **Replace clip** (right-click, as in CapCut; `replace_clip`): pick a
  file and it takes the clip's place, keeping its start, length (shorter
  only if the new source runs out), transform, effects, animations, lens
  correction, noise reduction and sound settings (Stabilize and Deflicker
  were measured on the old shot, and go); video and pictures swap freely, sound for sound.
- **Keyboard reach** on the timeline: Tab lands on the selected clip (or
  the first), arrows move between clips and tracks with a focus ring, and
  every edit key acts on it; screen readers hear its name and span.
- **Lift and Extract** (Premiere's ; and ', Timeline menu; `lift_range`):
  take the in/out range out of every unlocked track, cutting clips at its
  edges; Lift leaves the gap (the magnetic main track closes its own),
  Extract closes it. The marks clear after.
- **Close gap**: right-click an empty stretch of a track for Close gap
  (ripple the clips after it left) or Close all gaps on this track
  (Premiere's ripple delete of a gap, Resolve's Delete gaps; `close_gaps`).
- **Nudge clips** by a frame with Alt+Left/Right, five with Shift
  (Premiere's keys; `nudge_clips`), all or nothing: never past the start or
  over another clip.
- **Keyframed pan**: the Audio tab's Pan row (and the keyframe panel)
  animates pan like volume; a track's pan and a compound clip's add to it.
- **Channels** (Audio tab; `set_channel_fill`; Premiere's Fill Left and
  Fill Right): play one channel on both sides, for a lav recorded on one
  side; a mono file is upmixed first, so either choice keeps it whole.
  Paste Attributes copies it with the sound.
- **Equalizer** (Audio tab): low shelf (120 Hz), mid bell (1 kHz) and
  high shelf (8 kHz), -12 to +12 dB, on audio clips, a video's own
  sound and a compound clip (over the mix of everything in it); the same
  biquads in preview and export; copied by Paste Attributes with the
  rest of the sound.
- **Compressor** (Audio tab; CapCut's Enhance voice, Premiere's Dynamics):
  Off, Enhance voice, Gentle or Strong, then threshold, ratio and makeup;
  after the EQ, before volume, the same node in preview and export, and
  Normalize loudness measures through it. Evens out speech so export
  loudness reaches its target without heavy limiting
  ([[ADR-053 One compressor everywhere, measured as it plays]]). On a
  compound clip it compresses the mix of everything inside as one bus,
  after its EQ and before its volume and fades; export's windows start a
  second early so a compressor never starts cold
  ([[ADR-100 A compound clip's sound is a bus, and a bed keeps its balance in every take]]).
- **Sound crossfades under transitions**: a video transition between two
  clips with sound overlaps their audio across the cut by half the
  transition each way (as far as both have handles) at constant power,
  Premiere's default audio transition, in preview and export alike.
- **Audio crossfades and music cuts** (agents: `set_crossfade`,
  `cut_music`): an audio clip crossfades into the next on its track at
  equal power over the seconds before the cut; `cut_music` takes bars out
  of a song on its grid and joins the pieces so the beat runs on. A split
  of one sound plays on with no click guard at the cut, its halves through
  one EQ and compressor (ADR-117). Identical halves of a compound clip
  with EQ or compression also keep one bus, so its detector does not restart
  at the split in preview or export (ADR-136).
  Without a grid or Bar markers, a join fading into silence can suggest
  `roll_edit` to a nearby stretch silent in both files, within half a second
  and within the clips' source handles.
  `preview_audio` measures every join, click and dropout
  ([[ADR-104 Voice and sound an agent can trust without ears]],
  [[ADR-107 A split plays on, a cut keeps its downbeat, and a duck follows its music]]).
  A person makes a crossfade with the audio clip menu's **Crossfade into next clip** (the
  audio crossfade default length, as far as the join allows, or why none
  fits), sees it drawn at the cut like a transition, and sets its length
  in the Audio tab's **Crossfade** row
  ([[ADR-109 What an agent can set, a person can see and change]]);
  a transition dropped on the join of two audio clips makes the same
  crossfade
  ([[ADR-111 A person checks the project, Space presses what the keyboard reached, and a transition on sound crossfades]]).
  A song's clip menu has **Cut bars**: the In to Out range on the song's
  nearest bar lines, through `cut_music`, named with its count
  ([[ADR-119 A person corrects a song's grid and cuts its bars, markers say what they follow, and the check hears its joins]]).
- **Track header**: Solo on audio tracks (while any track is soloed, only
  soloed tracks sound); right-click for Rename (or double-click), Solo,
  Track volume and pan (a dB fader and a pan slider added to each clip's
  pan, one undo step per drag), Small/Normal/Large height and Delete
  track. Agents: `update_track` (solo, height, pan) and `delete_track`.
- Audio clips: draggable volume line (Shift for fine) and fade knobs; a
  selected video's own sound has them too, on its waveform strip (the
  whole range there takes 60 px of travel, the strip being 14 px tall).
- **Record voiceover** (the microphone in the timeline toolbar, as in
  CapCut): pick the input, optionally mute the project, then a 3-second
  countdown and the timeline plays from the playhead while recording.
  Stop keeps the take as `Voiceover N.wav` on an audio track, starting on
  the playhead's frame; Discard or Escape keeps nothing. The samples run on
  the playback clock, so the voice lands where it was heard, corrected for
  output latency, with the pre-roll dropped.
- Pro trim tools: ripple (T), roll (R), slip (Y) and slide (U), with
  readouts of what moves while dragging.
- **Rate stretch tool** (Shift+R, Premiere's Rate Stretch): drag a clip's
  edge and its speed changes so the same source fills the new length
  (0.1x to 100x); the end ripples later clips, the start stops at the clip
  before. Clips with a speed curve or a freeze keep their length.

- **Two-up trim preview:** actual clip-edge frames for trim/ripple/roll/slip/slide,
  clamped source times, one-step Undo and gesture cancellation. In a short
  player the frames and spacing shrink so its header and footnote fit,
  including the Large timeline layout at the minimum desktop window.

## Workspace

- **Proportional panels**: library, player, inspector and timeline sizes
  are kept as shares of the window, so a bigger screen grows them all
  (CapCut's behavior). Drag the splitters (double-click resets one); View
  has Default, Large preview and Large timeline layouts and Reset layout.
- **About** (Help > About, on Home and in the editor): name, version and
  platform; the GPL-3.0-only license with a link to its text; links to the
  source code, the user guide and [[Third-party licenses]]; and the
  open-source packages the app uses directly, with versions and licenses,
  read from `package.json`, the installed packages, `Cargo.toml` and
  `Cargo.lock` when the app is built (`src/lib/about.ts`), so the list
  cannot drift. The desktop app opens these pages by name through Rust
  (`about_open`), never a URL from the webview; the web build opens a tab.
- **Preferences** (the gear in the title bar, Edit > Preferences, Ctrl+,;
  Home too; Premiere's Timeline preferences): the lengths new pictures
  (5 s), titles and effect layers (3 s) and transitions (0.5 s) start at,
  and audio scrubbing. Per viewer, kept with the keymap and layout, never
  in a project. In the Windows app also **Save battery**: the slower of two
  graphics chips, from the next start
  ([[ADR-180 Saving battery is a choice made before the window opens]]).

## Viewer

- **Transport at narrow widths:** both timecodes keep a row of their own
  when the playback and view controls need the space; those controls wrap
  again in a narrow player, keeping the play button and every view control
  reachable when a side panel is widened.

- **Mute playback:** the speaker in the transport and the mixer's master
  strip share a session-only preview switch, also in Keyboard shortcuts.
  It silences timeline playback, scrubbing, source previews and library
  auditions before the master peak and loudness meters. Export and saved
  track mute/solo settings are independent
  ([[ADR-127 Timeline conveniences share search and edit paths, monitor mute belongs to preview]]).

- WebGL2 compositor: transforms, crop, 17 blend modes (CapCut's 11 plus
  Add, Difference, Exclusion, and Premiere's Hue, Saturation, Color and
  Luminosity to the W3C formulas), chroma key, luma key, masks, color
  adjustments,
  29 effects (**Blur** up to a 300-pixel radius at 1080p, amount 500, for
  big soft glows: past the old maximum of 100 it runs on a downsampled
  pyramid, and up to 100 it draws exactly as before,
  [[ADR-069 Large blurs run on a downsampled pyramid]]; CapCut's Reduce image noise, Motion blur, Sketch
  and Halftone, Premiere 26.3's **Magnify**: a round lens with its
  center, size, zoom and feather, keyframable to follow a pointer in a
  screen recording, and **Zoom** and **Letterbox** for epic edits; every
  pixel size is pixels at 1080p, so the viewer and the export draw an
  effect alike, and Glow, Reduce image noise and Sketch take a radius or
  line width, [[ADR-117 A whole file relinks to itself, effects keep their size at every render size, and a split's halves share one compressor]]),
  Glow radii above 18 use a thresholded pyramid blur, so small highlights
  spread smoothly instead of repeating on a tap grid; radii through 18
  keep their original pixels (ADR-136).
  31 transitions, 17 looks, adjustment layers. The **Strobe flash**
  starts at 2 flashes a second: more than 3 can trigger seizures (WCAG
  2.3.1), so keep it there; the check counts cuts through white (Flash,
  Flash cut, Dip to white, Film burn) with the flashes.

- **Picture repair** (Video > Basic, video clips;
  [[ADR-185 A picture is repaired from its own frames, inside its own frame]]).
  All of it is the same in the viewer and the export, and none of it costs
  anything until it is switched on:
  - **Noise reduction**: grain and high-ISO noise. Each frame is averaged
    with the two before and after it, moved along the motion between them,
    so what moves stays sharp. Works in split, reversed, retimed and nested
    clips; keyframable (`set_noise_reduction`). The Reduce image noise
    effect stays for pictures and titles, inside one frame.
  - **Lens correction**: one amount straightens the bent lines of action
    cameras and wide phones (below zero, the opposite), and **Fill the
    frame** hides the empty edges. It works inside the clip's frame, so crop, masks
    and handles stand still, and tracking and pins follow it; keyframable
    (`set_lens`).
  - **Deflicker** (also an AI tools card): evens out light that pumps, from
    mains light or a time lapse, however strongly. The clip is measured
    once, with 5 seconds past its ends for transitions and trims; fades,
    lamps, cuts and single flashes stay as filmed, and the message says how
    much flicker there was and is left (`deflicker_clip`).
  **Step time** plays a clip, or everything under an adjustment clip, at
  2 to 24 pictures a second, the stop-motion look, cuts staying on time;
  **Camcorder** and **Dust** age a picture
  ([[ADR-154 Short-form elements are laid out in units of the short side, and step time is planned, not drawn]]).
- **Masks** (Video > Mask, CapCut's shapes): linear, mirror, circle,
  rectangle with round corners, heart, star and a freeform Pen path, with
  feather and invert;
  every number takes keyframes, and a rotated mask turns rigidly on any
  picture shape ([[ADR-049 Masks turn rigidly and grow shapes without new fields]]).
  While the Mask tab is open the viewer draws the mask's outline on the
  picture, rotated and mirrored with it: drag inside to move it, the edge
  handles to size it, the knob to turn it (45° catches; Ctrl turns
  freely), the arrow to feather it and a rectangle's corner dot to round
  it. Each drag is one undo step and keys animated numbers. `set_mask`
  with `at` keys the values it is given there, from what the mask held at
  the clip's start ([[ADR-120 Callouts and overlays pinned to footage, and frame_region moves]]).
- **Several masks on one clip** (Premiere's and Resolve's): the Mask tab
  lists them, + adds one, and the sliders and the viewer's handles are
  about the one picked. Each has its own shape, feather, invert, opacity
  and keyframes, and **Combine** joins it to the ones before it: Add,
  Subtract or Intersect. A first mask set to Subtract cuts a hole in the
  whole picture. The same on adjustment layers, compound clips, titles and
  shapes. `set_mask` takes `mask` (2 for the second; one past the last adds
  it), `mode` and `opacity`, and its numbers key as `mask.2.x`
  ([[ADR-167 A luma key of its own, and the first of several masks stays where it was]]).
- **Pen masks:** in Video > Mask choose Pen, click anchors on the viewer,
  drag while adding an anchor to pull out paired bezier handles, and click
  the first anchor to close. Drag anchors or handles to refine a path;
  Alt-click an anchor switches between smooth and corner, and Delete removes
  the selected anchor. Each gesture is one undo step. Position, width,
  height, rotation, feather and invert work on the whole path; the numeric
  transform takes keyframes, while individual points stay static. `set_mask`
  accepts `shape: "path"`, `points` and `closed`. Paths fill with nonzero
  winding, including where they cross themselves.
- **Masks on adjustment layers:** the adjustment's Mask tab uses the same
  shapes and viewer handles, in fractions of the canvas. Its color grade
  and effects blend with the original picture through the mask, so one
  adjustment can blur a face, darken a sky or brighten a subject without
  affecting the rest. Feather blends the boundary, invert selects the
  outside, and transform keyframes can follow a subject. `set_mask` accepts
  adjustment clip IDs ([[ADR-133 Crop softness, continuous rotation and regional masks]]).
- **Rotation dial:** Transform > Rotate turns continuously under the pointer,
  keeping complete turns (370 degrees stays 370). Shift snaps to 15 degrees;
  focused arrows step one degree, or ten with Shift. The adjacent number
  accepts typing, the diamond keeps rotation keyframes, and double-click
  resets. A drag is one undo step.
- On-canvas handles: move, scale (corners), stretch one way (sides), rotate. A
  side separates Scale Y from Scale and catches where they are equal. A moved
  picture snaps its edges
  and center to the canvas's and to other visible pictures', and to the
  safe margins and thirds while those viewer guides show, with a guide at
  the line; Ctrl moves freely, Shift keeps one axis.
- **Corners**, beside Align: one picture goes to a corner of the canvas as a
  small picture over a large one, 4% of the shorter side from both edges. One
  larger than half the canvas shrinks to a third (40% on an upright canvas).
  `align_clips` takes `top-left` to `bottom-right`.
- **Viewer selection** uses the picture's on-canvas box, top track first,
  skipping hidden and locked tracks. Empty canvas or stage space deselects;
  rotation and crop use the same geometry as the transform handles.
- **Several pictures at once** (a multi-selection or a group): the viewer
  draws one box around the selected pictures showing under the playhead,
  each outlined inside it. Drag inside to move them all, with the same
  edge and center snapping; drag a corner to scale them together about
  the box's center, positions and sizes alike. Each drag is one undo step.
  Clicking a grouped picture on the viewer selects its group, as on the
  timeline (Alt picks it alone).
- **Crop on the canvas** (CapCut's Crop): the crop button in the timeline
  toolbar or the Crop section of the inspector shows the whole picture with
  the crop drawn over it, dimmed outside. Drag the eight handles, or the
  crop itself; ratios under the viewer (Free, Original, 16:9, 9:16, 1:1,
  4:3, 3:4, 4:5, 21:9) crop the largest centered area of that shape and
  keep it while dragging. Reset, Cancel (or Escape) and Done (or Enter);
  Done is one undo step. Works on rotated and mirrored pictures
  ([[ADR-048 Crop is cut from the source and edited on a copy]]).
  **Softness** in the Crop section and under the viewer fades inward from
  the cropped edges, in pixels at a 1080-tall render. It stays with the
  picture through scale, rotation and flips, and scales with delivery size;
  zero preserves the hard edge. `set_crop` accepts `feather`, including
  alongside a ratio.
- **Fit / Fill / Blur** at the top of the Video tab, Stretch under Advanced
  (Resolve's and Premiere's framing; `frame_clips`): fit shows the whole
  picture, fill covers the canvas and crops the overflow, blur fits it over
  a blurred copy of itself, stretch covers the canvas exactly; each centers.
- **Motion path** (Premiere's): a selected picture whose position is
  keyframed shows the dashed line its center travels, with a dot at each
  position key, so a tracked or reframed path reads at a glance.
- **Flip** buttons under Transform (horizontal and vertical; `set_flip`),
  and **arrow keys** on the viewer after clicking it nudge the selected
  pictures 1 px (Shift: 10 px); a held key is one undo step, and the
  arrows step frames everywhere else.
- **Align** (CapCut's Transform row): left, center, right, top, middle,
  bottom against the canvas; with several clips selected, against their
  combined bounds, plus distribute for three or more
  ([[ADR-045 Align measures the resting box, one clip to the canvas]]).
  **Inside title safe** makes one clip stop at the title-safe line (the
  viewer's Title 90% guide) instead of the canvas edge.
- Frame-exact: the framecode drive proves the right source frame at 1x,
  2x and 0.5x across GOPs and backward seeks; the speed drive proves it
  for every frame of a ramp, a reversed ramp and a reversed clip.
- Playback on the audio clock with output-latency compensation; J/K/L
  shuttle; **Go to start** and **Go to end** buttons around the frame
  steps in the transport (CapCut's and Premiere's, the keymap's Home and
  End actions, so their tooltips name the keys as rebound); **Loop** (the transport's repeat button, Mod+L) goes round the
  in/out range when it holds the playhead, else the whole timeline; **Play
  in to out** (Mod+Shift+Space, Premiere's key) plays the range once;
  click the current timecode to **type where to go** (Premiere's Playhead
  Position): a timecode, digits read right to left (1000 is ten seconds),
  or +/- an offset (+15 is fifteen frames on);
  preview resolution Full/½/¼ (auto ½ above 1080p while playing).
- **Audio scrubbing** (CapCut's, Premiere's "Play audio while
  scrubbing"): dragging the playhead on the ruler while paused plays
  90 ms snippets of the mix where it lands, one after another, through
  playback's own scheduler, so every effect and fade is heard; never while
  playing. Preferences > Playback turns it off
  ([[ADR-079 Audio scrubbing plays snippets through the playback scheduler]]).
- Stereo peak meter, and a **loudness line** under it (Premiere's
  Loudness Meter in one row): momentary, short-term and integrated LUFS
  of what plays (EBU R128, an AudioWorklet K-weighting the master bus),
  integrated since play started; it stays after a stop. On the drive it
  agrees with an offline BS.1770 measurement within 0.3 LU.
- **Viewer zoom** (Premiere's Program monitor zoom): Fit or 25 to 400 %
  of the project's own pixels from the transport, Ctrl+wheel to zoom at
  the pointer, the wheel (Shift: sideways) or a middle-button drag to pan;
  the handles, guides and crop and mask tools follow.
- **Ratio menu** in the transport bar, as in CapCut: change the canvas
  shape (16:9, 9:16, 1:1, 4:5, 4:3, 3:4, 21:9) without leaving the clip
  being edited; the short side is kept, and Undo restores the size.
- **Composition guides** in the Player header and View menu: safe margins
  (93% action / 90% title, SMPTE ST 2046-1), rule of thirds, or both, and **TikTok, Reels,
  Shorts**: the parts of a 9:16 frame the apps' buttons, captions and
  header cover are shaded (the largest of each side in their ad specs:
  14% top, 35% bottom, 11% left, 19% right), and dragged pictures snap to
  the clear area's edges. Follow the canvas in portrait and full screen;
  preview only, excluded from exported pictures. The action box is
  labeled at its top and the title box at its bottom, so the labels never
  meet on a small picture.
- **Canvas** fill behind letterboxed clips: blur or color (CapCut's
  Canvas).
- **Compare** (Player header): before/after bypasses the selected clips'
  look on the left, keeping geometry, masks and chroma key. Capture
  reference holds the viewer's live frame while seeking or playing another
  shot. The menu chooses vertical or horizontal; drag the divider, or
  double-click its handle to center it. Session only, never saved or
  exported. Agents use `before` and optional `before_clip_ids` in
  `preview_frame` or `preview_frames` for the ungraded view.
- **Scopes** (Player header or View menu): luma waveform, RGB parade,
  vectorscope with 75% targets and the skin-tone line, and histogram, of
  the graded output; live while paused, 8 updates a second while playing
  ([[ADR-022 Scopes bin a GPU-downscaled readback on the CPU]]).

## Graphics and compositing

- **Shape layers** (After Effects' shape layers, ADR-057): rectangle,
  rounded rectangle (1 is a pill), ellipse and line, with a solid or
  two-color gradient fill, an outline, and a draw-on amount (Trim Paths)
  that runs round the outline from its top center or along a line from its
  left end. Width, height, corners, outline thickness, draw and gradient
  angle all keyframe; drawn by the GPU at any size, so edges stay crisp at
  4K and under any scale or rotation. The Shape section of the Video tab
  edits them; the timeline names the clip after its shape. The pieces of
  lower thirds, callouts, CTA buttons and end cards (`add_shape`,
  `set_shape`). `add_progress_bar` is one of them made in a call: a line
  along the bottom or top edge that fills over the video (ADR-147).
- **Audio visualizers** (After Effects' Audio Spectrum, CapCut's audio
  waves, ADR-171): a graphic that moves with the sound under it. Four
  looks: thin bars mirrored about a middle line, a smooth line over a soft
  fill, a ring for an album cover or a portrait, and dots like a level
  meter. Each shows the spectrum or the waveform of the music and voices,
  or of one track or one file. Number of bars, thickness, fall, corners,
  color or gradient; and since it is a shape layer, its position, size,
  rotation, opacity, blend, shadow, animations and keyframes too. The same
  frame is the same picture in the viewer, scrubbed backward, in a still
  and in the export. A ring fits around a picture in one step: the picture
  is cut to a circle and the ring pinned to it. Library > Stickers > Audio
  visualizers, or `add_audio_visualizer`. Told to listen to one clip, it
  follows that clip's file, however it is cut later.
- **Callouts** (ADR-120): a ring, box or rounded box that draws on around
  a part of a screen recording or shot, the rest of the frame dimmed
  through a hole the same shape, both pinned to that clip's picture, so
  they stay on the part through its zooms and pans and glide on to other
  parts; an optional click as the ring draws on. Two grouped shape
  layers (the dim under the ring) that edit like any shape. Library >
  Adjustment > Callout adds one on the video under the playhead; drag the
  ring onto its part and the hole goes with it (`add_callout`).
- **Pinned to footage** (ADR-120): a title, shape or sticker pinned to a
  point of a clip's picture follows that clip's position, scale and keys,
  frame_region's zooms included, through every later edit; moved by hand
  it is pinned where it lands. Animation > Tracking shows what a layer is
  pinned to, with Pin to footage and Unpin (`anchor` on `add_text` and
  `add_shape`, `set_anchor`).
- **Soft light** (ADR-069): a shape's **radial gradient** (from the
  center to its rim, an ellipse fitting the box, with a center and
  radius that keyframe) and **feather** (the shape blurred: the edge fades
  over that many pixels with a Gaussian's falloff, and a long ellipse
  feathered wider than it is tall stays one smooth glow, ADR-099) make
  soft background glows without
  image files; with the Blur effect at 300 to 500 they are as soft as
  any launch film's. Kind (Linear, Radial), Fade out, Radius, Center and
  Feather in the Shape section.
- **Drop shadow on pictures** (After Effects' Drop Shadow, ADR-070): any
  video, image, title, shape or compound clip casts a soft shadow (color,
  blur up to 600 px, offset, opacity, all but the color keyframable). It
  is cast by the finished picture, after its mask, crop, effects and
  track matte, so a rounded window casts a rounded shadow and a compound
  clip (footage, a border and a bar) casts one shadow for the whole
  floating window. Shadow section of the Video tab (`set_shadow`).
- **Border on pictures** (After Effects' Stroke layer style, outside,
  ADR-099): any video, image, title, shape or compound clip gets a border
  around its finished picture (color, width up to 200 px at 1080p,
  opacity; width and opacity keyframe). It follows the picture's edge
  after its mask, so a rounded picture-in-picture gets a rounded frame
  and a circle mask a ring; it keeps its width however the clip is
  scaled, fades with the clip, and the drop shadow is cast by the picture
  and its border together. Border section of the Video tab
  (`set_border`); a title shows its drop shadow, border and colorize in
  its Text tab while it has them.
- **Perspective tilt** (CSS rotateX and rotateY, ADR-070): Tilt X and
  Tilt Y in the Transform section turn a picture in depth, seen from a
  camera 2000 pixels (at 1080p) in front of the canvas center, the
  picture drawn perspective-correct; both keyframe, so a window swings
  into place, and its shadow follows it (`set_tilt`).
- **Track mattes** (After Effects', ADR-056): a clip shows only where
  another clip's picture is opaque (Alpha) or bright (Luma), or the
  reverse: video inside text, logo and wipe reveals. The matte is the clip
  on the track directly above (keeps working after cuts) or a named clip;
  it is not drawn itself, and its own animation animates the reveal.
  Preview and export match to the level (`set_track_matte`; Compositing
  section of the Video tab).
- **Motion blur from movement** (ADR-058): a clip that moves (keyframes,
  in/out animations, wiggle) is averaged over a 180-degree shutter (or any
  angle to 720), with more samples the faster it travels; slides, pushes,
  zooms and spins between clips blur too. Full quality paused and in
  export, lighter while playing; still frames cost nothing
  (`set_motion_blur`).
- **Mirror edges** (Motion Tile's, ADR-059): a picture moved, shrunk,
  spun or shaken off the canvas fills it with mirrored (seamless) or
  repeated copies instead of black (`set_edge_mode`).
- **Wiggle** (After Effects' wiggle(), ADR-062): seeded smooth noise on
  position, rotation or scale for camera shake, nervous titles and floating
  logos, in pixels, degrees and percent; its strength keyframes to ramp a
  shake in or out, and the same seed repeats the same path (`set_wiggle`).
- **Spring, Elastic and Bounce** eases for keyframes, overshooting and
  settling exactly on the next value (ADR-062).

## Inspector

- Adding a transition or clicking its timeline marker opens its **Transition**
  settings immediately. Choosing another tab returns to that clip's controls.

- CapCut's tab matrix per clip type: Video (Basic, Remove BG, Mask),
  Audio, Speed, Animation (In/Out/Combo or Loop), Adjust (filter and color),
  **Effects** (applied stack with its count), Text, Captions, Transition; project Details when nothing is
  selected.
- Applied effects have their own inspector tab, with enable/disable and
  removal controls, top-to-bottom reordering, reset including effect keys,
  Enable/Disable all, and undoable Remove all. Text/captions are supported.
  Tabs wrap at narrow widths so none are hidden offscreen.
- **The tab stays** from one clip to the next of the same kind, and adding
  an effect opens Effects at the new one (ADR-156).
- **Advanced** (closed until used) holds Stretch, Tilt X/Y and the anchor.
- **Copy/Paste effects** between visual clips (including text/captions and
  adjustment layers), or onto a multi-selection in one undo step. Appends
  independent effect instances and animation; preserves existing effects
  and other clip settings. A session clipboard keeps normal clip/keyframe
  copying separate ([[ADR-038 Copied effects preserve animation and get new identities]]).
- **Anchor point** (Premiere's): Anchor X/Y under Advanced, as shares of
  the picture's size from its center. The anchor sits at the position, and
  scale and rotation (inspector, handles, keyframes) turn about it; the
  viewer marks it with a crosshair. Align still lines up the picture.
- **Uniform scale** switch under Transform, as in CapCut: off splits Scale
  into Scale X and Scale Y (keys copied, so nothing jumps); on joins them.
  Corner handles keep a stretched picture's proportions.
- Every color field has a **pipette** where the platform has the
  EyeDropper API (WebView2, Chromium): pick a color from anywhere on the
  screen, the viewer included (a text color from the footage, a chroma
  key's green before keying).
- Every numeric row: slider, typed value with units, reset, keyframe
  cluster (‹ ◇ ›); keyframed properties auto-key at the playhead.
- **One drag, one undo step**, on every slider (held arrow keys too) and
  on the color picker's square
  ([[ADR-072 One drag is one undo step and a typed value is kept]]).
- **Typed values are kept** however focus leaves the field (Enter, Tab,
  clicking another clip); Escape reverts. An empty or non-numeric entry
  changes nothing, a decimal comma reads as a point ("1,5" is 1.5), and a
  unit after the number is ignored.
- **Sections remember** being open or closed, per section, across clips
  and reloads (in this browser, like the layout). A switch that opens
  rows (Low-pass, Reverb, Echo) scrolls them into view.
- **Several clips at once** (Premiere 25's Properties panel): with more
  than one clip selected, Scale, Rotate and Opacity for the pictures and
  Volume for the clips with sound set all of them, one undo step; a value
  they disagree on shows "Mixed" until it is set.
- On a keyframe, an easing button beside the cluster opens the presets;
  the Transform header's ◇ keys (or unkeys) all four of its properties at
  once, as CapCut's section diamonds do.

- **Reusable effect presets:** local named stacks with animation, rename/delete,
  cross-project reuse and undoable application to unlocked visual clips.
- **Paste Attributes:** choose transform (with crop, opacity, drop shadow and
  border), lens correction and noise reduction, color, audio (with EQ and compressor) and/or effects, with
  animation retiming and optional effect replacement. Clip timing stays intact.

## Keyframes

- **Keyframe animation panel** (CapCut's Show keyframe animation: toolbar,
  clip right-click menu, or its shortcut), docked under the tracks on the
  same time axis ([[ADR-023 The keyframe panel docks under the timeline
  tracks]]): one lane per animated parameter, and a value graph of the
  focused one in inspector units. Drag keys in time and value (Shift locks
  an axis, the axis holds still mid-drag), drag bezier handles on a
  selected key's segments, Shift+click to add, box-select, click to seek;
  one-click keys for a clip with none.
- **Easing presets** wherever keys are selected, with curve previews:
  Linear, Hold, Ease in, Ease out, Ease in-out, Smooth, Fast in, Overshoot
  (passes once, no bounce), Anticipate, Spring, Elastic, Bounce. Smooth to
  Anticipate and hand-drawn curves are stored as CSS beziers; Spring,
  Elastic and Bounce are named curves no bezier can draw (ADR-062).
- **Diamonds on the selected clip**: click to select (Shift/Ctrl adds),
  drag to retime with snapping to the playhead and the other keys,
  right-click for easing, double-click to seek; the tooltip names what is
  keyed at that frame.
- Delete, Copy, Paste and Escape act on selected keyframes before clips
  ([[ADR-024 Keyframes are selected by path and frame, and keys come
  first]]); paste lands at the playhead with spacing kept. A moved key
  replaces one it lands on, and keys stay inside their clip.

## Color

- CapCut's Adjust sub-tabs with Resolve and Lumetri math underneath
  ([[ADR-020 The grade lives in adjust, in Lumetri's order]]):
  - **Basic**: filter looks and the temperature, tint, saturation,
    vibrance, hue, exposure, contrast, highlights, shadows, whites, blacks,
    sharpen, grain, fade and vignette sliders, and **Colorize**: the
    picture's brightness in one color (white becomes it, black stays),
    with a keyframable amount, so a white glow or logo can be made amber,
    which warming cannot do (`set_colorize`,
    [[ADR-105 Answers hold what was asked, tracked titles center on their letters, pictures take a color]]).
  - **HSL**: eight color ranges, hue, saturation and lightness each; only
    that color changes, grays never.
  - **Curves**: luma, red, green and blue; click to add a point, drag to
    shape, drag off the graph to remove; arrow keys nudge. Monotone cubic,
    so a curve never overshoots its points. **Hue vs sat, Hue vs hue** and
    **Hue vs luma** (Premiere's and Resolve's) change one color's
    saturation, hue or lightness and leave the others and grays; the ends
    of the wheel meet.
  - **Color wheel**: lift, gamma, gain and offset pucks (a vectorscope's
    geometry, so the wheel and the scope agree) with luminance rings.
  - **LUT**: import a 1D or 3D .cube (or drop one on the window), pick it,
    set its intensity ([[ADR-021 LUTs are files by reference, sampled as
    3D textures]]). **Export color as .cube** writes the clip's or
    adjustment layer's color as a 33 point LUT for other projects and
    editors: the look, sliders, its LUT, curves, wheels, HSL and colorize.
    Vignette, grain, sharpen, masks and effects cannot be in a LUT, and the
    message names the ones the clip has (`export_lut`,
    [[ADR-172 Earlier versions restore in place, and a grade leaves as a LUT of its color]]).
- **Match color** (Adjust > Match color; also in a multi-selection): pick a
  reference clip on the timeline, set Strength and Match saturation, then
  Match. Strength stages the next match without changing the clip or undo
  history. Five frames across each shot match its rendered reference look
  with editable RGB curves and Basic saturation, all targets in one Undo
  step (`match_color`). Replaces the targets' other look settings, keeps
  the master curve, the curves over the hue and placement, and protects black, white and detail.
  Cancel stops sampling; switching projects discards the result
  ([[ADR-129 Color matching samples isolated stills and comparison stays in the viewer]]).
- **Auto adjust** (Adjust > Basic, CapCut's): corrects exposure, levels
  and white balance from the clip's own frame at the playhead, measured
  with its adjustments off. Exposure only moves a median outside
  0.35-0.65 and never brightens the brightest 0.2% past white, so a frame
  dark by design (a dark-theme app, a night scene) is left as shot; white
  balance reads the midtone neutral pixels and leaves a frame of saturated
  color alone; every value stays within moderate limits. One undo step;
  `auto_adjust` for agents.
- The grade runs on clips and adjustment layers alike, every number is
  keyframeable, and preview and export render it with the same shader.
- Agents: `set_hsl`, `set_curve`, `set_color_wheel`, `apply_lut`, and
  `window.videoEditor.importLuts`.

## Speed

- **Standard**: one rate, 0.1x to 100x, with quick picks; the clip keeps
  its source and later clips move with the new length. Or type the
  **Duration** (CapCut's) and the speed follows, the same source filling it.
  A video's extracted sound takes the same speed.
- **Slow motion** (Speed > Playback; `set_frame_blending`; CapCut's Smooth
  slow-mo, Premiere's Time Interpolation): what a slowed clip, or one whose
  source rate is unlike the project's, shows between its frames. The same in
  preview and export.
  - **Blending** mixes the two neighbors
    ([[ADR-051 Frame blending draws the layer twice from two cursors]]).
  - **Optical flow** moves the pixels along the motion between them, so fast
    motion stays single and sharp. Footage that holds each picture
    for a few frames moves from one to the next, a cut inside the clip stays a cut, and reversed
    clips and speed curves work. An arm or a leg that jumps by a tenth of the
    width stays whole. Where the motion cannot be followed (a thin line whipping
    past, a hand that turns as it flies by), that region blends instead of tearing
    ([[ADR-163 Optical flow is measured on the GPU, between the frames that differ]],
    [[ADR-176 Optical flow knows what passes in front, and blends whole regions it cannot follow]]).
- **Curve** (CapCut's curve speed): None, Custom, Montage, Hero time,
  Bullet time, Jump cut, Flash in, Flash out, and a graph editor. The graph
  has a log speed axis from 0.1x to 10x, draggable points, add at the
  playhead, delete, reset, a playhead line and the live duration. The line
  drawn is exactly what plays, and trims and splits keep the ramp
  ([[ADR-027 Speed curves are exponential and anchored to clip frames]]).
- **Reverse**: frame-exact, on any GOP length, with sound reversed too.
  Reversed 1080p plays without dropped frames ([[ADR-028 Reverse and
  retimed sound are made in the engine]]).
- **Change pitch**: off by default, as in CapCut. Voices keep their pitch
  at any speed and through ramps; on, pitch follows the speed like tape.
  Sound stays within a frame of the picture in preview and export.

## Text and captions

New titles reuse a free overlay row above everything showing during their
range, even across empty private rows of an earlier lower third. Private
element rows stay private, and captions stay on top.

- Text presets (title, lower third, outline, neon, caption, quote, label)
  with font, size, color, bold/italic/underline, alignment, spacing,
  stroke, shadow, background box, in/out/loop animations. **A new title
  wraps inside the safe area** where it stands (`titleWrap`): a centered
  one within 90% of the width (the old default, so 16:9 is unchanged), on
  9:16 within the column the apps' buttons leave (0.62 centered, 0.7 on the
  column's own center), one off center within twice the room on its nearer
  side, so a long line wraps instead of running off. A width asked for is
  kept; titles already made keep theirs, so older projects draw the same;
  `export_versions` gives the titles it lays out again the new frame's
  width. A word wider than that still runs past it (`check_project` says
  so). **Case** (CapCut's
  Aa / AA / aa): shown as typed, UPPER, lower or Title, the typed words
  kept, on the canvas and in the inline editor alike.
- **Vertical titles** (Text tab > Direction, `style.vertical`): columns
  from top to bottom and right to left, for Japanese, Chinese and Korean
  titles and tall videos. **Vertical** lays Latin words and numbers on their
  side, **Upright** stands every letter. Brackets, the long vowel mark,
  small kana and 、。 take the font's own forms for columns. Everything a
  title has works on them, typing on the canvas included; a column wraps at
  a share of the frame's height, and Japanese and Chinese wrap between
  letters, in straight titles too
  ([[ADR-166 Vertical and curved titles are one straight layout, placed letter by letter]]).
- **Curved titles** (Text tab > Bend, `style.bend`): one number from -360 to
  360 degrees, above zero an arch, below zero a smile, 360 a full circle.
  Letters turn along the curve with their kerning, and the box, pill, marker
  and underline follow it. Double-click opens the inspector's Text box
  with the words selected instead of typing on the canvas.
- **Font weight** (100 thin to 900 black): the Text tab's Weight list
  shows the weights the chosen font really has (each face it draws), so
  a heavy display line pairs with a light one; Bold is weight 700, and a
  weight wins over it (`style.weight`, ADR-071).
- **Animated size, spacing and color** (ADR-071): a title's size, letter
  spacing and color keyframe (the diamonds beside Size, Spacing and
  Color), so a tracking expand, a grow or a color change plays; a
  left-aligned title keeps its left edge as it grows, a right-aligned one
  its right (`animate_text_style`, or `add_keyframe` on `style.size` and
  `style.letterSpacing`).
- **Enter splits a caption** at the caret while editing it on the canvas
  (CapCut's): the second half starts where its first word is spoken (or
  as far in as the characters go, untimed), each half keeps its words'
  timings, typing goes on in the second, and it is one undo step.
- **Caption looks** (CapCut's caption templates, Resolve 20's subtitle
  styles): the Captions tab offers Classic, Bold yellow, Boxed, Word pop
  (capitals with the spoken word highlighted), Neon and Minimal, and the
  looks of current shorts
  ([[ADR-153 The app brings its caption fonts, and the spoken word pops, sits on a pill or lights up]]):
  **Bold punch** (Anton capitals, a thick outline, the spoken word popping
  yellow), **Pill** (Montserrat, a blue pill gliding from word to word),
  **Serif accent** (Inter, words lighting up as they are said, keywords in a
  larger italic serif), **Quiet** (small, one word at a time), **Stack**
  (heavy capitals about a word a line), **Clean** (TikTok Sans, black on a
  white box) and **Marker** (handwriting on paper). Each is
  previewed on its card; one click restyles and places every caption,
  words and timings kept (`set_caption_look`; `look` on `auto_captions`,
  `add_captions` and `create_clips`, `caption_look` on `add_voiceover`).
  Quiet and Stack bring a word count (one, three) when none is asked for.
  A look made for a phone is drawn no larger than Word pop on a wide or
  square canvas. On a tall canvas a look,
  and `add_captions`' default style, is sized by the short side: a caption
  has the same pixels on 1080x1920 as on 1920x1080, instead of growing
  with the height to a dozen letters a line (a size asked for is kept).
  The same command moves, sizes and narrows every caption at once (`y`,
  `x`, `size`, `maxWidth`, and any other style field), over a look or on
  its own (ADR-124).
- **Saved styles** (CapCut's Save as preset for text, Premiere's Text
  Styles): Text tab > Saved styles keeps a title's whole look under a
  name, in this viewer's storage so it is there in every project; a chip
  with a sample gives it to the selected title in one click, words kept.
- **Preview a new title**: a title, template or sticker added at
  the playhead plays its In animation once, silently, then returns to the
  original playhead. Reduced motion skips the preview. Pausing the preview
  cancels it without a later jump back
  ([[ADR-047 A new title shows by playing its In animation]]).
- **Fonts**: seven families come with the app and draw the same on every
  computer, offline: Inter, TikTok Sans, Montserrat, Anton, Bebas Neue,
  Instrument Serif (with its italic) and Permanent Marker, in Latin and
  Latin Extended. The app draws nothing before they are loaded. Beside them
  the common system fonts, **Import font…** (TTF, OTF, WOFF; kept
  per viewer and loaded at startup, so preview, export and headless
  renders draw it) and **Installed fonts** (the computer's families through
  Local Font Access, asked once). A project whose font is missing here
  says so in the picker and falls back to the system font.
- **Word art**: 16 looks (neon, retro, comic, hollow, gold, fire, frost,
  candy, die-cut, chromatic, typewriter, highlight...) from fill, stroke,
  shadow and box combinations. Click with text selected (or drop on a
  text clip) to restyle it, keeping its words, size and layout.
- **Templates**: 12 animated title designs — name and title, name tag,
  subscribe callout, chapter title, quote card, countdown, location tag,
  big opener, news banner, social handle, end card, link in bio — built
  from text and box layers with staggered in/out/loop animations, each
  layer its own clip ([[ADR-025 Stickers and templates are ordinary
  clips]]). Agents: `add_text_template` (with replacement words) and
  `apply_word_art`.
- New text lands above everything showing at that time, and never on a
  footage row (a B-roll row stays B-roll). A multi-layer template lands
  as one block of Text rows directly above the footage: overlapping
  layers stacked in order, layers that follow one another on one row; a
  later template reuses the same rows; its layers are grouped, so they
  select and move together (Alt+click picks one).
- **Animation presets preview on pick**, as in CapCut: choosing an In
  plays the clip from its start to where the In settles, an Out to the
  clip's last frame, a loop one cycle, once and silently. Each tile shows
  the motion: the layer settled and a dashed ghost where it starts (In),
  ends (Out) or swings to (loops), titles' per-letter, word and line
  presets as units part-way; the tile plays on hover.
- **Type on the canvas**, as in CapCut: double-click a title or caption in
  the viewer or on the timeline (or press Enter with it selected) and a
  caret appears in the rendered text with everything selected; the frame redraws as you type,
  in the real style. Escape or a click outside finishes, and the whole
  session is one undo step. Enter breaks a title's line; in a caption it
  finishes and Ctrl+Enter breaks the line. Shortcuts stay off while typing
  ([[ADR-030 The canvas text editor is a transparent textarea over the
  engine's text]], [[ADR-031 Typing into a text clip is one live session]]).
- The inspector's Text box is live too, and mirrors typing on the canvas.
- **Spoken-word highlight** (a caption's Text tab > Spoken word, CapCut's
  caption highlight): the word being said draws in its own color. Auto
  captions keep each word's start time (`wordTimes`), trims and splits
  carry them, and an edited caption whose word count changed simply
  stops highlighting. `add_captions` takes `words`; `set_text` takes
  `highlight`. **Shown as** (`highlightStyle`) says what else the word does:
  *Pop* grows it to 112% within 4 frames (at 30 fps) while its neighbors
  stay put, *Pill* glides a rounded box of the color behind it, setting off
  2 frames early (`pill` has its padding, radius and the word's color, black
  or white by itself), *Dim* shows the words still to come at 40%. Preview,
  scrubbing, stills, export and compound clips draw the same frame.
- **One word in another font** (Text tab > Style range > Font and Italic;
  `font` in `style_text_range` and `highlight_words`): the word keeps the
  line's baseline.
- **Text to speech on this machine** (Text tab > Text to speech, as in
  CapCut): thirteen English voices from Kokoro-82M (Apache-2.0), Slow/
  Normal/Fast and Best or Draft quality; the voice lands on an audio track
  at the title's start, one undo step with its speech file. The first
  voice downloads the model once: 325 MB at Best (full precision, on
  WebGPU or the CPU), 92 MB at Draft (8-bit)
  ([[ADR-050 Text to speech runs Kokoro on the user's machine]],
  [[ADR-084 Voiceover is read at full precision and finished like a recording]]).
- **Natural voice** (every voice the app makes; [[Natural voiceover 2026-10-19]]):
  read whole, a sentence at a time, at a narrator's speed (0.95); pauses
  at commas and sentence ends lengthened to a reader's (0.28 s, 0.55 s);
  a line the voice rushed read again slower; a low cut and a little
  presence; every line at one loudness; quiet room tone under the pauses
  instead of digital silence; faded edges; the voice compressor and a
  touch of room on the clip. `finish: clean` or `raw` for less.
- **Voiceover from a script, directed** (agents: `add_voiceover`): every
  line read and laid one after another at its real length on a new
  Voiceover track, with a caption per line timed to its voice, as one
  undo step with its speech files (undo leaves nothing in the library).
  Each line can have its own voice (several speakers in one call; blends
  such as `af_heart:70,af_bella:30`), speed, time (`at`, on a beat or a
  cut) and pause after; the gap after a line otherwise follows its ending
  (a comma runs on, a sentence rests, a paragraph rests longer). Gaps start
  at the placed audio clip's end: at 30 fps a sentence gets 12 frames and
  a comma gets three, even when the speech ends between frames. Pauses
  inside a line are written in it (`[pause 0.4]`, `[beat]`,
  `<break time="0.4s"/>`) and lengthen the voice's own pause there, so
  the sentence keeps its intonation; captions never show them.
  `pronounce` respells names and acronyms for the voice while captions
  keep the words ([[ADR-083 Voiceover lines are directed in the script and keep it]]).
  Each line lands on a pace: a narrator's 2.3-2.8 words a second (or an
  ad's, a social video's, or as asked), its speed chosen by reading and
  measuring it, never by stretching the audio; its pause marks are out of
  the pace, a band asked is held over a slow or fast pace, and a slow
  line reads no faster than the voice's own speed
  ([[ADR-104 Voice and sound an agent can trust without ears]]). A word cannot be marked
  for emphasis: the voice model has no such control, measured
  ([[ADR-096 A voice's pace, a song's grid and a mix's balance are measured where they apply]]).
- **Listen back** (agents: `review_voiceover`): Whisper hears each line
  and it is compared with the script word by word; each line's pace
  (words and syllables a second over its speech and over its clip, judged
  against the pace it was read to), silences, longest pause, loudness, true
  peak, pitch range and margin over the music (that line alone) are
  measured, with a verdict, the tool calls that fix what fails, and advice
  that does not fail it. A line that differs from its
  script is heard again by a larger Whisper (small) before the voice is
  blamed: what only the first one misheard needs no retake, and each
  difference says whether the recognizer or the voice is likely wrong. A
  misread word gets a respelling as it sounds ("does" "duz", "home"
  "hohm"), or a slower read and the advice to reword when it was respelled
  already; never a placeholder. A line marked `pace: slow` (an end-card
  tagline) is not flagged as slow ([[ADR-092 A voice's known script decides its words, a second hearing decides who misheard]]).
- **Retake one line** (agents: `retake_voiceover`): new words, a voice, a
  speed or a pronunciation, read and put in the line's place; its caption
  follows, the old take leaves the library, and `ripple` moves the lines
  after it; one undo step.
  Sign-offs of up to three words are not judged against a words-per-second
  band. A longer slow line's advice never asks for the slow pace it has.
- **Voices to cast** (`list_catalog` section `voices`): each voice's
  accent, gender, its author's grade, character (measured pitch, melody
  and pace) and what it suits, the most natural first.
- **Auto captions on this machine** (Whisper, [[ADR-007 Auto captions run
  Whisper on the user's machine]]): no upload, no limit; readable line
  breaks, or **one word at a time** (CapCut's short-form style); caption
  list editing; apply style to all; SRT/VTT import and export. A voice
  read from a script (a voiceover line, text to speech) is captioned in its
  script's words, timed by what Whisper heard, so a synthetic voice's "All
  of it, home" is no longer "Olivet Helmed"; the transcript of a whole take
  says its script too ([[ADR-092 A voice's known script decides its words, a second hearing decides who misheard]]).
  **Detect automatically** hears which language is spoken, and **Translate to
  English** writes English captions whatever is spoken: a first draft, good
  from European languages and often wrong from Japanese, Korean, Chinese,
  Hindi and Arabic ([[ADR-188 Captions hear which language is spoken, and can translate it]]).
  Agents use **auto_captions** after cutting an interview or vlog: whole
  readable lines, or `words_per_caption` 1-3 with each word's highlight
  time kept (one word at a time stays up through gaps under 0.3 s, so it
  does not blink), `look`, `style` and `y` applied in the same undo step.
  `start`/`end` limit the timeline stretch and `track_ids` the speech;
  music and effects roles are excluded by default. It shares the source
  transcript, so words after a cut shift with their clip and a voiceover
  keeps its script's spelling, such as "20% off." The compact answer gives
  the count, track, first and last caption, seconds covered and words heard;
  `detail: "full"` lists every caption. Clip hearing uses only its played
  source window plus three seconds of sentence context on each side,
  bounded by the file. Transcript, captions and filler removal merge and
  reuse heard windows; a 30-second cut no longer hears an entire VOD.
  Answers report `audio_seconds` actually heard (zero for cached words),
  `elapsed_seconds` for hearing and the Whisper `model`; English stays
  base.en by default. Existing captions are replaced
  unless `replace: false` ([[ADR-130 Film tools share speech and preserve readable layouts]]).
- **Find and replace** in captions (Captions tab; CapCut's;
  `replace_caption_text`): fix a misheard name everywhere, whole words
  and case as chosen, with a live match count; titles are left alone.
- **Edit by transcript** (Captions tab; Premiere's Text-Based Editing):
  the selected clip's track as text, clip by clip; select words and press
  Delete to cut them with the pause around them, gaps closed, one undo
  step; click a word to go there; the word under the playhead lights up.
  Pieces of a cut clip read on without hearing it again. Agents:
  `get_transcript` then `cut_ranges`. The words are kept on this computer by
  file, not in the project; clips with a speed curve or reversed are left out.
- **Search the footage** (the Media search): type a word, and under the files
  with that name are the sentences that say it, in every file heard so far,
  and the shot log moments that show it. A click opens the Source monitor
  there, In and Out set. **Listen to N files** hears the rest, once for each
  file whatever project it is in. Agents: `get_transcript` with `query`
  ([[ADR-189 Footage is searched by what is said in it, and heard once]]).
- **Counting titles** (`add_counter`, `set_counter`; Final Cut's Counting
  generator, After Effects' Numbers): a title whose `{n}` runs from one
  number to another and then holds: a statistic counting up, a price, a
  countdown or a stopwatch (`format` number, plain or time). It is an
  ordinary title in every other way. Text > Templates has a Counter; its
  start, end and seconds are in the Text tab ([[ADR-147 Story tools reuse the title, the roll and the detached sound]]).
- **Credits roll** (`add_credits`; Premiere's roll, Resolve's scroll): lines
  travel up the frame at one steady speed, each crossing in `line_seconds`
  (default 6) or the whole roll in `duration`. It is made of grouped
  titles of up to eight lines, each on screen only while it crosses.
  Check does not judge a roll by its time on screen. Text > Templates has
  Credits, and a Progress bar (`add_progress_bar`).
- **Caption keywords** (`highlight_words`; CapCut's keyword highlight):
  chosen words take a color, font, weight, italics or size in every caption
  at once, whole words in any case; what is left out comes from the caption
  look (Serif accent's keywords are Instrument Serif italic at 135%);
  `clear` takes it off. For a person: Highlight
  words, under the looks in the Captions tab.
- **A look before the captions**: the Captions tab opens on its looks; the
  one picked is what Generate captions makes.
- **Titles sized to the frame**: a new title on a tall canvas starts in the
  upper third, fitted to the width, and a sticker lands clear of titles
  (`src/lib/titleSpot.ts`).

## Generated music

An original, royalty-free score made on this computer, for agents first
and in the Audio tab's **Generate music** card
([[ADR-085 Music is composed and synthesized in the app, seeded and offline]],
[[ADR-086 A score fits an edit by whole bars and a nudged tempo]],
[[Music generation 2026-10-19]]). Nothing is downloaded or sampled; the
same arguments and seed give the same music.

- **Five styles**: product launch (four on the floor, a pumping supersaw
  pad, sub and offbeat bass, a 16th arp, a bright hook), cinematic (string
  ostinato, legato strings, horns and choir, taiko and toms, braams and
  hits, a long hall), upbeat corporate (piano eighths, a plucked guitar
  strum, glockenspiel, claps and shaker, an eighth-note bass), lo-fi chill
  (a swung boom-bap, Rhodes sevenths and ninths, a round bass on the
  kick, vinyl and tape wow) and ambient (evolving pads, glass bells, a
  tonic drone, a soft pulse).
- **Composed, not looped**: each style's chord progressions in any key
  and mode, voice-led bar to bar; a four-bar hook in key that repeats in
  every drop and is teased in the intro and breakdown; drums with
  velocity, swing and fills into each change; risers, reverse cymbals,
  impacts and a beat of silence into drops; sidechain pumping; breakdowns
  that thin out; a final hit that rings out (or a hard stop).
- **Mixed and mastered**: stereo width with a mono low end, convolution
  reverb sends, a ping-pong delay on the lead, each stem's loudness set
  to the style's balance, then a glue compressor and a true-peak limiter
  to -14 LUFS (or any target) under -1 dBTP. **Brightness** (agents:
  `brightness`, -1..1) tilts the master about 1 kHz (at 1 the highs 6 dB up
  from 3 kHz and the lows 3 dB down under 300 Hz), darker under a busy
  voice or brighter for a launch, the loudness and true peak held; the
  launch style leans bright by default (0.4), as its measurements against
  the hand-made track it imitates asked.
- **Fits the edit**: a length, or sections with bars, seconds or fixed
  times (a drop at 8.0 s, an outro ending at 56 s); the tempo moves a
  little so they land on bar lines, and the answer says how each fit.
- **A cue sheet**: tempo, key, chords, every bar and beat, the sections,
  drops, the final hit, cut points, and Bar, section and Drop markers on
  request, so `cut_to_beats` and `add_beat_hits` work on it at once.
  Analyzing a supplied grid preserves every planned beat through a quiet
  ending, and replacing markers reports additions, never a negative count.
- **Stems**: drums, bass, harmony and lead as files of their own (they add
  up to the mix), on four grouped tracks if asked.
- **One section again**: a section's own seed regenerates its drums,
  fills and touches and leaves the rest note for note.

## Epic edits

Music-synced montages (hype, velocity and AMV edits, CapCut's beat-synced
templates done by hand) for agents first: each is a command or MCP tool,
so a model makes a whole edit in a dozen calls (`scripts/drive/epic-edit.js`
makes a 13 s one). Times are timeline seconds.

- **Read the music** (`analyze_music`; Final Cut's beat grid is the
  model): tempo, every beat, downbeats (bars of four), phrases (four
  bars), sections named intro, verse, build, drop, breakdown or outro with
  their energy, each beat's loudness, strong hits on or off the beat, and
  the drop, as data in timeline seconds, and as Beat, Bar, Phrase,
  section and Drop markers when asked ([[AI tools]]). The markers follow
  the music clip: trimmed, moved, split or sped up, they stay on the
  song's beats, and reading again replaces them; the tempo answered is the
  one heard. Bars are found from the whole song (kick, backbeat, chords,
  parts) and hold back through an intro with no drums. When the tempo
  changes or drifts, `tempo_changes` says to what and where, and the beats
  follow it ([[ADR-165 A sound is known by its gaps, its beat and its held notes, and bars come from the whole song]]).
- **Give the song's grid** (`set_music_grid`): when the reading is wrong
  (bars between the kicks, a drop missed), its tempo, a bar's first beat
  and its parts, kept with the file; every later reading, `mark_beats` and
  `check_project` use it, and its markers are placed at once
  ([[ADR-101 A song's markers follow its clip, its grid can be given, and designed layouts refit as designed]]).
  A person gives and corrects it in the Audio tab's **Beat grid**:
  **Detect** keeps the reading as one fitted tempo and downbeat, drawn on
  the clip as beat dots and bar lines; the tempo typed or tapped, the
  downbeat nudged 10 ms or set at the playhead, parts added on the bar
  nearest the playhead, each through `set_music_grid`
  ([[ADR-119 A person corrects a song's grid and cuts its bars, markers say what they follow, and the check hears its joins]]).
- **Cut to the beat** (`cut_to_beats`): an explicit `end` is a final
  boundary too, so a shot can cover the score's ring-out past its last
  sounding beat. A list of shots laid end to end on
  the main track, every cut on a beat, bar or phrase (or the agent's own
  times): N beats a shot, a pattern such as 4, 4, 2, 2, 1, 1 that speeds
  up, or a shot's own count. One long clip gives many shots (each reads on
  from where the last stopped); a source window past the file's end slides
  back, and a file too short for its slot ends on an earlier beat.
  A shot can give the moment that must land instead (`hit`: a foot
  touching down, a ball struck) and starts as much earlier as that needs;
  the shot list of `preview_media` names each shot's impacts
  ([[ADR-162 An action edit lands the moment of contact on the beat]]).
  For a person: **Cut clips to beat** on the Beat markers card, from the
  clips selected on the timeline (which keep their looks) or the files
  checked in Media, with **On the beat: Cuts and action** to land each
  video's impact too; **Add beat hits** beside it replaces its own hits.
- **A sliver of another shot** (`check_project`, `stray_frames`): a clip
  that starts or ends a few frames past a cut in its own file flashes the
  neighboring shot; the finding gives the slip that removes it. It knows the
  cuts of files whose shots were listed once, in this session or before.
- **Hits on the beat** (`add_beat_hits`): flash (blown out to white),
  zoom punch, camera shake, RGB split, glow or zoom blur, several as one
  hit, on beats, bars, the main track's cuts or given times. Each is a
  short adjustment layer on a Hits track (above the footage, below bars
  and titles) whose effects peak on the beat and ease out, keyframed, so
  preview and export match and the user can retime or delete any of them.
  Flashes keep to three a second (WCAG 2.3.1): a beat that would break it
  keeps its other effects.
- **Cinematic bars** (`add_cinematic_bars`): letterbox to 2.39, 2.35, 2 or
  1.85:1 on any canvas (pillarbox when the canvas is wider), sliding in
  and out if asked; an adjustment layer with the Letterbox effect on a
  Bars track, under the titles. New titles and media never land on a
  track of adjustment layers.
- **Speed ramp on the beat** (`set_speed_ramp`, velocity edits): a shot's
  slow moment (or fast one) lands exactly on a beat while the shot keeps
  its place and length, so the cuts stay on the beat; the ramp reads more
  of the media instead. A speed curve preset can be aligned the same way.
- **Fit the music** (`fit_music`): slide a song so its drop lands where
  the cut wants it (its markers move along), then end it with the
  picture, on the last beat or bar, or at a time, faded out; optionally
  cut the picture there too.
- **Moves and sound**: Whip pan left, right, up and down, Zoom punch and Spin blur
  transitions (motion-blurred, so the cut hides in the move), and
  `add_sound_effect`'s `end_at`, so a riser or reverse cymbal peaks on the
  drop.

## Long-session memory

Working through a long VOD releases decoded sound after analysis and keeps
only reusable features and transcript words. Whole-source transcription
hears at most 62 seconds at a time. Filmstrips, waveforms (both also kept
on disk for the next session), text rasters,
library previews, images and animation loops have byte budgets and evict
older entries; borrowed images stay alive until their renderer finishes.
Whisper, Kokoro and background-removal workers unload after two idle minutes
and before changing model size. Closing or switching projects releases
workers, queued thumbnail work, media inputs, GPU targets, cached readings
and undo history. Saved projects and source files stay on disk.

Developers can call `window.videoEditor.memory()` to see retained bytes,
counts, cache budgets and explicit estimates for models, input caches and
GPU resources. See [[ADR-144 Session resources have byte budgets and explicit owners]].

## AI tools (all on this machine)

- **Long jobs an agent can follow** (`job_status`, `cancel_job`): analysis,
  speech, music, tracking, background removal, clip batches, measurements,
  imports, previews and exports answer when done or within 45 seconds.
  A running answer gives a job ID, progress and stage; retries return that
  job instead of starting another. `wait: 0` returns immediately. Poll the
  ID for the finished tool's complete answer, or omit it to list running
  and recent jobs. Text results remain up to 30 minutes within a 32 MiB
  budget and 128 recent jobs; delivered image/audio payloads are released.
  Closing or switching projects cancels unfinished work and releases answers. Elapsed
  time and `quiet_seconds` since the last progress callback help an agent
  judge a slow stage. A progress toast names the stage and offers Cancel.
  `export_status` continues to follow the latest export alongside jobs
  ([[ADR-142 Long tools return retained session jobs and hear source windows]]).

- **Find highlights**: choose a long stream VOD in the AI tools card, add
  an optional chat replay, set Count and the minimum/maximum Length, then
  Run. Ranked moments show a score, numeric reasons and optional quotes;
  select one to seek, Play to hear it, or Add markers for following
  Highlight N ranges in one undo step. `find_highlights` gives agents the
  same source-second windows, with viewer-clip times, keywords, signal
  weights and candidate-only Whisper refinement. Every refined result has a
  short title: a complete quote up to 60 characters, preferring exclamations
  or keywords, otherwise a phrase cut at a word boundary. Audio streams at 16 kHz
  into compact features: a three-minute median discounts sustained loud
  gameplay; chat spikes, emotes and clip requests add evidence. Scene
  sampling is one small frame per second, or every four seconds past
  20 minutes, automatic only up to two hours. A 75-second scene budget
  keeps expensive codec seeking bounded. Sampling runs coarse to fine
  (about 32 frames across the whole file, then the midpoints), so a reading
  the budget cuts short still spans the file evenly; `scene_sampling`
  reports the interval, samples, coverage, the even spacing it reached
  (`even_interval_seconds`), completion and elapsed time. Audio and chat
  cover the whole source either way.
  Vocal excitement is a heuristic; review candidates before making clips
  ([[ADR-140 Highlight discovery streams features and refines candidates]]).
- **Readable automatic captions:** whole-line generation chooses phrase and
  punctuation boundaries together, with up to two lines, at least 0.83 s
  and at most 20 characters a second when the speech window permits. Short
  orphan cues join their neighbors. Recognized words become monotonic and
  non-overlapping before transcripts or captions use them; overlapping
  duplicate boundary words are merged. The explicit one-to-three-word
  caption modes keep their existing timing. `auto_captions` reports any
  reading-time limits it could not meet; its existing Accurate model option
  can help with recognizer errors, which still need editorial review.

- **Remove silences** (every piece left is selected), **Split scenes**, **Beat markers**, **Normalize
  loudness** (EBU R128, to −14/−16/−23/−24 LUFS, the true peak under
  its ceiling, −2 dBTP for ATSC's −24; `spec` names one; a mono clip
  is measured as it plays through the mix's equal-power center pan, -3 dB
  each side) and **Auto
  ducking** (music dips under speech as editable volume keyframes) and
  **Stabilize** (Video > Basic, as in CapCut, or the AI tools card: three
  levels, measured on this computer: shift, roll and zoom shake go, a meant
  pan, tilt or push-in stays, and the picture is steadied inside the clip,
  whose own edges, crop and masks stand still; [[ADR-170 Stabilization
  steadies shift, roll and zoom inside the clip's frame]]) and
  **Reduce noise** (traffic, crowds, clatter, wind, music and hiss out from
  behind a voice, or the voice out of them, by a network on this computer, 9 MB
  on first use; or only hiss and hum, for music and other sounds; Light, Medium
  or Strong; the clip plays a cleaned copy, a video's sound extracted first;
  [[ADR-184 Reduce noise keeps the voice, whatever is behind it]]) in the
  library's AI tools tab, one undo step each ([[AI tools]]).
- **Auto reframe** (CapCut's and Premiere's; AI tools card,
  `auto_reframe`): the selected clips, or the whole main track, into 9:16,
  1:1 or 4:5 in one step. It finds each shot's subject on this computer, no
  box to draw, and goes by the faces in it where there are any ([[ADR-183 Faces
  are found, not guessed]]): a still one gets a still frame, a moving one a few smooth
  position keyframes, each shot inside a clip its own framing. Bars burned
  into a file are left out, a clip framed by hand is left alone, and the
  shots it is unsure of are listed ([[ADR-164 Auto reframe finds the subject
  by itself]]). For one clip, **Subject** beside Fit, Fill and Blur in the
  inspector; to choose the subject, Tracking > Keep subject centered.
- **Tracking** (CapCut's, in the layer's Animation tab; `track_motion`):
  pin a title, sticker or picture to a moving subject in the video under
  it. A box placed on the viewer is followed from the playhead on this
  computer and the layer gets position keyframes, a handful, editable
  like any others ([[ADR-054 Tracking writes position keyframes]]).
  With **Grow with it** and **Turn with it** beside the box (`size`, `turn`) the
  layer changes size and angle with its subject too, as a label on something that
  comes closer does.
  **Track mask** (Premiere's; in the Mask tab, `pin_to_footage` with
  `follow: {mask}`) moves a mask instead, on what it covers: a blur on an
  adjustment layer stays on a face, a cutout stays on its subject. The mask
  is the box, so there is none to place. It grows, shrinks and turns with
  the subject, and gets no size or rotation keys when the subject does not
  ([[ADR-174 A tracked mask grows and turns with its subject]]).
  A cut inside the clip ends either one, and so does a dissolve or a fade, halfway;
  the message (`cut_at`, `next_at` for agents) says where and where the next shot
  starts ([[ADR-179 Tracking ends where the shot does]], [[ADR-186 A pinned title
  can grow with its subject, and a dissolve ends the shot]]).
- **Hide faces** (AI tools card, `hide_faces`): finds the faces in a video, a photo or a GIF on this
  computer and covers them, strongly, with a blur or blocks. The covers belong to the
  file, not to a clip: every clip, copy, split, compound clip, version and project made
  from it shows and exports them, under any zoom, crop, effect, speed or transition, and so
  do a second import of the file, its thumbnails and its shot log's pictures.
  Footage it has not looked at (a clip let out further, or a file replaced by another) is
  covered whole until it is run again, and the Check says so. A cover on what is no face can
  be taken off; people who pass each other get new covers there, so that it bares one of
  them and not the other. Exports still in the queue from before
  are marked, as they show the faces. It can miss a
  face, so it says how many it hid and where it found none, and so do the export window
  and every export's answer. The file on disk is not changed: interchange files and
  Collect files warn that they give the faces away ([[ADR-183 Faces are found, not
  guessed]]).
- **Sync audio by waveform** (CapCut's Sync video and audio, Resolve's
  Auto Sync Audio > Based on Waveform; `sync_audio`): select a separately
  recorded sound (a lav, a recorder) and its video, right-click, and
  "Sync audio by waveform" (or "Sync audio and mute camera sound")
  matches the two sounds' onsets on this computer and moves the audio
  clip into sync, exact to the sample, one undo step. Sound from before
  the camera rolled is trimmed off the head; unrelated sounds are
  refused. Also an AI tools card; `sync_to_clip` places a clip by a known
  offset ([[AI tools]]).
- **Remove filler words** (CapCut's and Premiere's; AI tools card,
  `remove_filler_words`): Whisper base or small on this computer
  transcribes the clip and its "um", "hmm" and "ah" are cut with the
  hesitation around each, the gaps closed. Whisper does not transcribe
  "uh" or "er", so those stay ([[Filler words]]). It uses the same cached
  whole-source hearing as `get_transcript`, selecting the words inside
  each clip rather than re-hearing a short window with less context. Its
  `heard` count distinguishes no fillers from no recognized speech; an
  explicit model change still hears the source with that model.
- **Remove background** (CapCut's Video > Remove BG > Auto removal, also an
  AI tools card): a segmentation model on this computer cuts the person or
  main subject out of every frame, once, with progress and cancel; the
  clip then plays and exports over the tracks below in real time. Off
  keeps the matte, so On again is instant. ormbg on WebGPU, MediaPipe
  Selfie on WASM, both Apache-2.0, downloaded on first use
  ([[ADR-032 Remove BG runs ormbg on WebGPU, MediaPipe on WASM]],
  [[ADR-033 Mattes are made once and stored as grayscale video]]).
  Chroma key sits under it on the same sub-tab, and its numbers take
  keyframes.
- **Luma key** (Premiere's and Resolve's; under Chroma key,
  `remove_background` with `luma`): removes the dark part of a picture, for
  smoke, sparks, ink and light leaks filmed on black, or the bright part,
  for a drawing on white paper. Threshold and softness take keyframes. A new
  key is fully soft and divides the black (or white) out of what is half
  gone, so a glow leaves no gray ring; lower Softness for something solid
  ([[ADR-167 A luma key of its own, and the first of several masks stays where it was]]).
- **AI assistant** (called Copilot until 2026-10-17, renamed because Microsoft and GitHub use the name): ask for an edit in words; a model on this computer (Ollama
  or LM Studio) applies it with the editing commands, undoable as a whole.
  It docks as a resizable full-height column the editor makes room for,
  like Premiere's side panels, instead of covering the inspector and the
  timeline's zoom; the library steps aside in a window too narrow for four
  columns ([[ADR-064 The AI assistant docks as a column the editor makes room for]]).
  The composer grows to five lines, sends on Enter, and shows the steps
  as they run with a Stop; failed requests can be tried again, and a
  stopped or failed turn's edits stay undoable as one. Offline, it says
  whether the server is not answering or has no model that can call tools.
- **Connect agents** (desktop, the AI assistant's second tab): after Allow
  AI agents, **Add to Codex** and **Add to Claude Code** run that CLI's own
  `mcp add` for the stdio bridge, reporting added, already added (never
  replaced), not found (with its install guide) or the CLI's error; the
  ready-made `codex mcp add` and `claude mcp add` lines and a Codex
  `config.toml` entry are there to copy
  ([[ADR-065 One-click agent setup runs the agent's own CLI]],
  [[Automation]]).

## Sound design and delivery

- **Imported audio roles:** audio files without a known origin are analyzed
  over their first minute. Gaps between syllables with no steady beat are
  dialog; a beat and held notes are music, sung or not. Speech over quiet
  music is dialog. Ambience, single effects and anything ambiguous
  or unreadable stay unset, including their track, so they do not
  silently join the music stem. The import toast and `import_media` answer
  explain the result; `update_track role` overrides it. Generated speech,
  music and effects keep their explicit roles. See
  [[ADR-143 Clip templates repair their checks and imports classify audio conservatively]]
  and [[ADR-165 A sound is known by its gaps, its beat and its held notes, and bars come from the whole song]].
- **Fade curves** (Audio tab, beside Fade in, Fade out and Crossfade;
  `set_fades`, `set_crossfade`): Linear, Equal power, Logarithmic (fast
  rise), Exponential (slow rise) and S curve (smooth at both ends).
  Timeline fade ramps follow the shape. Older clips stay linear and
  older crossfades stay at equal power.
- **Independent pitch** (Audio tab, **Pitch**; `set_pitch`): -12 to +12
  semitones without changing the clip's length, at constant speed, through
  speed curves and backward. Double-click the slider to reset. The Speed
  tab's Change pitch still controls tape-style pitch with speed; this adds
  a separate shift. Pitch is static, not keyframeable.
- **Voice changer** (Audio tab; `apply_voice_preset`, `list_catalog`
  section `voice_presets`): Chipmunk, Deep, Robot, Radio, Telephone,
  Megaphone, Cave and Monster. A chip applies the preset and auditions the
  clip's first three seconds; hover a shortened label to read its full name.
  Each expands into ordinary settings: pitch,
  EQ, filters, compressor, saturation, ring modulation, mono, echo and
  reverb. The preset label records the starting point; the settings remain
  editable. None clears those settings and their keys, keeping timing,
  volume, pan, fades and tape stop. The same mixer builds preview, export
  and loudness measurement; Normalize loudness measures the processed clip
  too ([[ADR-128 Sound shaping uses the shared mixer and retimer]]).

When ducking finds dialog below -23 LUFS in its speech window, or needs a
dip over 20 dB, its note gives the voice loudness and dip, names the dialog
clips, and suggests normalizing them to -16 LUFS before ducking again.
A quiet recording need not leave the music nearly silent.

- **Effects** (Audio tab, under Compressor; `set_audio_filter`,
  `set_reverb`, `set_echo`, `set_tape_stop`): the trailer and epic-edit
  moves on any video or audio clip, built into the clip's one Web Audio
  chain, so preview and export sound the same
  ([[ADR-060 Sound design rings past the clip and is measured as exported]]).
  - **Low-pass and high-pass**, 24 dB per octave, resonance 0 to 24 dB.
    The cutoff keys like any slider (a log slider, typed in Hz) and moves
    between keys on a log scale, the same octaves each second; the
    agent's `sweep` writes the two keys of the "muffled build, open on
    the drop" in one call.
  - **Reverb**: Room, Hall or Cathedral, then mix, decay (RT60) and size.
    A convolution reverb whose impulse response is made here from those
    numbers (seeded noise, unit energy, highs dying first), mixed at
    equal power so the clip stays as loud.
  - **Echo**: delay time, feedback (repeats), mix.
  - **Tape stop**: the sound slows to a stop over the clip's last
    seconds, its pitch falling with it (speed falls linearly, a
    turntable coasting; the level follows the speed under half speed).
    Only the sound: a video's picture plays on. A split keeps it on the
    part with the end.
  - Echo and reverb come after the clip's volume, so their tails ring on
    past the clip's end and its fade (Premiere cuts clip-effect tails at
    the edit); export windows start early by the longest tail, so a
    reverb rings across them too. The keyframe panel lists the cutoffs
    and the two mixes; Paste Attributes copies the effects with the
    sound.
- **Loudness report** (`measure_loudness`): the mix measured as export
  renders it, effects and tails included: integrated loudness
  (BS.1770), loudness range (EBU Tech 3342), the loudest 3 s and 400 ms,
  true peak (4x oversampled, BS.1770-4 Annex 2) and sample peak, with
  pass or fail and the reasons against online (-14 LUFS, -1 dBTP), EBU
  R128 (-23, -1 dBTP) or ATSC A/85 (-24 LKFS, -2 dBTP). It flags a mix
  that passes full scale, and measures as export with a target would
  deliver it, so an agent checks before it exports
  ([[ADR-061 Delivery holds the true peak and says whether it passes]]).
  Flat-range advice counts the pauses the music's saved duck holds down,
  with `min_gap` and `open_at` to open them; without music it suggests
  keeping quiet passages quiet.
- **Broadcast targets**: export Loudness and Normalize loudness offer
  -24 LKFS (ATSC A/85, US TV) beside -14, -16 and -23; the limiter holds
  the **true peak**, not the sample peak, under -1 dBTP (-2 for ATSC),
  and the export's answer says what the mix reached.

- **Playable mix previews** (`preview_audio`): a short MP3 from registered
  LAME, with AAC in M4A then 16-bit 24 kHz mono WAV as fallbacks; `format`
  asks for `mp3`, `m4a` or `wav` and the answer names what was returned.
  Measurements still describe the full-resolution mix. Complete generated
  risers and impacts meeting at their requested moment are sound events,
  so the checker does not suggest moving the hit as if repairing a splice.
  Voiceover answers give each placed clip's frame-aligned start and end,
  keeping the speech length in `seconds`.

## Ads and deliverables

- **Portrait interview checks:** a frame goes by the faces found
  ([[ADR-183 Faces are found, not guessed]]). Without one it goes by what stands
  out and is labeled low confidence, as a bright monitor can outweigh a speaker. Inspect the
  preview and give `export_versions.focus` on the intended person, or use
  `fit: "fit"`/`"blur"` to preserve the full picture. Explicit focus owns
  the subject choice; diagnostics do not suggest restoring an excluded
  saliency candidate. Independent identifiers move clear of the framed
  subject and captions when room allows; unresolved or authored placements
  are reported. Captions that wrap past two lines are regrouped at their
  word times (estimated within the cue when no word times exist). Version
  checks reject more than eight moments instead of dropping the last ones.

- **Kinetic typography** (After Effects' text animators, CapCut's
  per-character text animations): a title's in, out or loop animation can
  play by each letter, word or line, with a stagger (0 all together, 1 one
  after another) and an order (first to last, last to first, from the
  center, random, the same on every render). Presets: Typewriter (letters
  typed behind a caret; as an out it deletes from the end), Letter rise,
  Letter fade, Word pop, Word rise, Word slide, Line rise, and two sweeps,
  Highlight (a marker box drawn behind the words) and Underline, in the
  title's accent color; a finished sweep stays drawn. Any other animation
  moves per unit too (Rise by word, Float by letter is a wave). The
  rasterizer draws each unit, so the viewer and the export agree; the
  Animation tab lists the presets for titles only and adds Moves by,
  Stagger and Order (`set_animation` `unit`, `stagger`, `order`).
- **Ad looks for titles**: a glow (neon, three strengths), a gradient fill
  (two colors at an angle) and a second outline (sticker style), in the
  Text tab and in every text style an agent sends.
- **Brand kit** (kept in the project; Details > Brand, `set_brand`):
  primary, secondary, accent, background and text colors, a heading and a
  body font (two families at most), logo pictures by variant (main, light
  for dark backgrounds, dark for light ones, icon), the brand's name,
  website and tagline. Titles take a role from it (`add_text` `role`:
  headline about 9% of the frame high with a shadow, subhead, body, label,
  a pill button, a badge), and `apply_brand` restyles existing titles and
  solids. Labels on a fill pick white or near-black by WCAG contrast.
- **Ad elements** (`add_ad_element`), each one call, built from ordinary
  clips in the brand's colors, grouped, inside the 90% title-safe area
  (on 9:16 clear of the apps' buttons and captions): an **end card**
  (logo, or the brand name as a wordmark when there is no logo unless
  `logo: "none"` is asked, headline typed in by word, a pulsing
  call-to-action button, the website), a **lower third** (name in a box over the title in the primary
  color), an **offer badge** (tilted, pulsing, with a small tag), a
  **call-to-action button**, and a **logo reveal** (the logo pops in, with
  an optional glow flare and white flash, and the tagline). Explicit
  headline lines shrink to fit the column before wrapping, stopping at
  the readable floor; the logo and room rules still apply. On 9:16,
  the headline and button start from the safe column's width, making use
  of the frame before the logo and room fitter give space (ADR-136).
- **Short-form elements** (the Text tab's **Social** cards, or one call
  each), what modern shorts are built from, made of ordinary clips in one
  group, on 9:16, 1:1 and 16:9 alike: a **social card**
  (`add_social_card`: a comment being answered, a post, a notification, a
  message, a search that types itself), a **text conversation**
  (`add_chat`: bubbles pushing each other up, typing dots, a sound for
  each message), a **ranked list** (`add_ranked_list`: numbers standing,
  up to ten items coming in on the second each is said, up or counting
  down), a **freeze-frame name** (`add_name_card`: the shot holds and
  turns gray, the person cut out of it with a white outline when the clip
  has a matte, shutter and hit) and a **before and after**
  (`add_before_after`: a wipe behind a line that stops halfway, both sides
  named). Generic designs: no app's logo or colors. Everything sits clear
  of the apps' buttons and of the captions showing then, and an exported
  version keeps each element whole
  ([[ADR-154 Short-form elements are laid out in units of the short side, and step time is planned, not drawn]]).
  A sticker's white outline round a cut-out or keyed subject is the
  **Border** (`set_border`), as before.
- **Text behind the subject** (`text_behind_subject`): a title sits behind
  the person or product in a video or a photo. The background is removed
  on this computer (a video's Remove background matte; a photo cut out once
  into a new picture with transparency) for a copy on a track above the
  title, silent and grouped with the original; one undo step. The copy
  takes the grade of an adjustment layer it sits above, and a version
  whose shape lets the subject hide the title shows the title in front
  ([[ADR-103 Checks see inside compounds, and versions refit cards, scrims and titles as the check judges them]]).
- **Deliverables** (`export_versions`): a campaign's versions in one call
  (a group, such as an ad element, moves and scales as one unit, anchored
  where it sat; [[ADR-063 Versions fit a group as one unit]]),
  each its own file: 16:9, 9:16, 1:1 and 4:5, 30/15/6 s cut-downs (the
  opening and the end card kept, the middle cut, the music fading at the
  new end) and a textless master (titles and captions off). Footage that
  fills the frame keeps filling it, or fits over a blurred copy of itself.
  Nearby titles stacked vertically keep their order and the master's gap
  when a headline wraps taller; remaining title collisions appear in
  `text_overlaps`, using `check_project`'s `text_overlaps_text` finding
  (letters that really touch, not the empty rest of their lines: ADR-166).
  Titles, logos and badges keep their size against the short side and
  move inside the new frame's safe area. Hand-animated films adapt too:
  layers are placed where they rest and their keyed motion is laid out
  again around it, a window compound sliding in from off the edge still
  does on 9:16, and a one-word wordmark too wide to wrap shrinks to the
  safe width ([[ADR-067 Versions lay keyframed motion out again around its rest]]).
  A tall version of a wide film stacks what stood side by side: a window
  above the headline beside it, a split screen's halves one above the
  other (cut again wider), each as wide as the safe column, a label or a
  glow on a window moving with it; a square version moves each such pair
  as one group. Captions are burned in on tall versions by default (even
  from a hidden caption track), sized by the short side and kept clear of
  the stacks; `captions` says `burn`, `none` or `as_project`
  ([[ADR-091 Tall versions stack what stood side by side]]). Rings and
  spotlights inside compound scenes follow their pictures just as on the
  root timeline. On tall versions, burned captions move above a ring they
  cross when there is safe room; the check sheet names the move in `done`.
  A ring drawn around the caption stays with it (ADR-136).
  A title card built as a compound refits as one picture, a split screen
  whose halves filled the frame fills the new one, text never ends under
  the frame's readable size, and `overrides` move, resize or hide a clip
  in one version by hand, kept in a saved version project (ADR-101).
  The versions are built from the master as separate documents, so the
  project in the editor never changes; `check` answers one contact sheet
  of them all first: `check_at` picks fractions of each version, while
  `check_times` picks seconds of the master (use one). Cut-downs omit
  removed moments and move retained end-card moments with the card.
  A hidden-only override also works on an adjustment layer. Diffuse or
  repeating texture without a distinct subject uses center framing and
  says so; `focus` still chooses a region. Adapted title fades are measured
  as the project check measures them; an uneven fade becomes a cut, with
  the change named in `options`. Seven 480p versions of
  a 5 s ad took 4.4 s headless. A shot fitted with bands (a widescreen
  screen recording in a 9:16 master) is footage a version reframes, at
  its pixels against the short side and covering the new frame; `focus`
  points with `at` make a path; every answer says what became of
  `focus`, `pushes` and `overrides` (`options`), an override on a shot
  carries its rings, and footage left floating small is named
  (`coverage`) ([[ADR-123 Fitted shots are footage a version reframes, and framing knobs act or say why]]).
- **A whole ad through MCP alone**: `scripts/drive/ad-spot.js` makes a
  15 s spot with 27 tool calls (brand, push-in, kinetic headline, title
  behind the roaster, lower third, offer, end card, faded music), checks
  it on a contact sheet and exports 16:9, a 6 s 9:16 cut-down and 1:1.

## Export

- **Chapter verification:** chapter-enabled MP4 export results list the
  actual chapter titles and seconds written, including UTF-8 title limits.
  `preview_media file` reads the exported Nero chapter table independently
  by range without downloading the media payload. Other containers and
  QuickTime chapter tracks are explicitly outside this inspection.
- **Canvas fill through transitions:** a blurred or solid fill moves and
  dissolves with its picture.
- **Canvas and cutaways:** solid canvas fill covers the complete canvas
  behind cropped or transformed media. `add_media_clip` retains whole-source
  fitting by default and reports transparent bands; `fit: "fill"` covers
  the frame for a cutaway, and `fit: "blur"` puts a covering blurred copy
  behind a fitted picture. These choices preserve deliberate overlays.
- **Honest audio checks:** the project checker listens to short fades under
  50 ms rather than treating any nonzero fade as an adequate ending.
  `duck_under_speech` reports the measured per-line minimum and ceiling as
  unmet when they are outside the requested band, even if no more dip can
  be removed. `preview_audio` names speech, effects and ambience by their
  track roles; speech pauses are not diagnosed as music ring-outs.

- CapCut's export dialog: MP4/MOV/WebM/MKV, H.264/HEVC/VP9/AV1 by what
  the device can encode, 480p to 4K, quality levels or a bitrate, frame
  rate, in/out range, audio-only (AAC in M4A, MP3, WAV) and still frames.
- **Masters** (desktop, needs FFmpeg; MOV with 24-bit PCM sound): ProRes
  422 HQ, ProRes 4444 and DNxHR HQX, as presets and codecs in the dialog and
  as `export_video` formats `prores`, `prores4444` and `dnxhr`. Drawn at 8
  bits and stored at 10, which keeps the picture exact and adds no
  detail ([[ADR-168 Masters are encoded by FFmpeg, and exports wait in one queue]]).
  Frames go to FFmpeg already packed by the GPU, and a master that fails
  says why ([[ADR-175 The GPU packs a master's frames as FFmpeg encodes them]]).
- **Transparent background** (Video > Background, `transparent` for agents):
  titles, lower thirds and stickers to lay over video in another editor, as
  ProRes 4444 (desktop) or VP9 in WebM. Straight alpha, checked over white,
  black and a color against what the app draws there.
- **Export queue** (**Add to queue** in the dialog, `queue: true` for agents,
  and Home's **Export selected**): exports run one after another while the
  person edits, opens another project or waits on Home. The title bar shows
  how far it is; a click lists every export with its progress, Cancel, and
  its error if it failed. Each is of the project as it was when it was added,
  and one that fails stops none of the others. On the desktop one that failed
  can be exported again once the reason is gone, and those not made when the app
  closes are in the list next time, to export or remove
  ([[ADR-177 Queued exports outlive the app, and wait to be asked]]).
- **Several shapes at once** (desktop, **Also in** in the dialog): 16:9, 9:16,
  1:1 and 4:5 beside the project's own, each reframed on its subjects as
  `export_versions` does it, in the folder picked for the first file
  ([[ADR-187 The export dialog makes the other shapes too]]).
- **Video-range color in every format**: BT.709 at video levels, and tagged
  so, as other editors deliver
  ([[ADR-169 The GPU draws ahead, and hands the encoder video-range pictures]]).
- **MP3** (audio only, and the Audio only (MP3) preset): 256 kbps, 48 kHz
  stereo, encoded by LAME in WebAssembly (`@mediabunny/mp3-encoder`), loaded
  by the first MP3 export, on the desktop and the web alike;
  `export_video` format `mp3` (or `m4a`, `wav`) for agents.
- **Captions on export** (the dialog's Captions row, shown when the
  project has captions; `export_video` `captions`; Premiere's burn-in or
  sidecar): **Burn into the picture** (the default), **SRT file beside
  it** with the picture left clean, both, or leave them out. The SRT is
  timed to the exported range (an In-to-Out export starts at 0). The
  desktop app saves `<name>.srt` beside the export; the web build
  downloads it. Agents get its path as `captions_file`
  ([[ADR-080 MP3 by LAME in WebAssembly, captions leave an export four ways]]).
- **Save frame** as PNG or JPEG from the player (the camera button's menu),
  the File menu and the Export dialog; Mod+Shift+E (Premiere's Export Frame
  key) writes the PNG: the frame under the playhead at the project's size. Agents write any
  frame as a PNG or JPEG with `export_frame` (a cover or thumbnail), to
  the Videos folder or a folder they name, in the desktop app (ADR-147).
- Frame-exact and sample-synced (the export drive reads the framecode
  back); a canceled export never leaves a partial file.
- **Loudness** (Audio > Loudness; Premiere's Loudness Normalization): bring
  the mix to -14, -16, -23 or -24 LUFS. A first pass measures the whole mix
  (BS.1770) and its true peaks, then it is rendered through the gain that
  meets the target, with a limiter holding the raised true peaks under
  -1 dBTP, -2 for ATSC's -24 (up to 6 dB of limiting; the whole mix is
  known, so it looks ahead for free).
  The result notes what it measured, what it reached and how much the
  limiter held: reaching the target shows as success (green, a check);
  a mix held short of it is a warning, with how far under it landed. Gain alone stopped the RacePulse promo at -17 LUFS of -14;
  with the limiter it measures -14.3 in ffmpeg, peaks at -0.9 dBTP.
- **Defaults that follow the canvas**: a 9:16 project opens on TikTok, Reels
  and Shorts, and Check on Social short; a person's own choice is kept, for
  9:16 and for the other shapes apart (ADR-156).
- **Presets** at the top of the dialog: YouTube 1080p and 4K, TikTok,
  Reels and Shorts, Small file (720p), High quality master (HEVC), ProRes
  422 HQ and DNxHR HQX masters, Transparent background (ProRes 4444 or
  WebM), Animated GIF and Audio only (WAV); changed settings read Custom and can
  be saved under a name (per viewer) and deleted. TikTok, Reels and Shorts
  is made for 9:16: it is never named for a canvas of another shape, and
  picked there it says what will export (16:9 stays 1920×1080) and offers
  **Make the canvas 9:16**, which only that click does, as one undo step.
  A codec the device cannot encode at that size gives way to one it can,
  and the dialog names both. In to Out, with no marks, is shown disabled
  with the reason under it.
- **Animated GIF** (Format: GIF, or the Animated GIF preset): the same
  frames the video export draws, 256 colors per frame (gifenc), 10 to 25
  fps with delays that add up to the real duration, silent, up to 720p
  and 60 seconds (it is built in memory). The GIF drive reads every frame
  back against the framecode fixture.
- **Timelines between editors** (File > Import timeline / Export timeline):
  import OpenTimelineIO and FCPXML as a new saved project; export
  OpenTimelineIO, FCPXML 1.10 or CMX 3600 EDL. OTIO and FCPXML carry cuts,
  gaps, connected overlays, audio tracks, dissolves, markers and nested
  compound clips. OTIO exports speed effects and generator metadata;
  FCPXML writes Basic Titles as visible editable titles, clip/track volume,
  frame-sampled volume keys (including ducking), linear fades, range markers
  and chapter markers. Color clips and shapes remain gap placeholders with
  OpenFrame metadata. Export warnings name unsupported processing, grading,
  framing, title styling and animation; OTIO metadata is not a promise that
  another editor will reproduce the finished look or sound (ADR-139).
  EDL carries the main picture track and a separate list for each audio
  track, with reel names, source/record timecodes and dissolve durations;
  NTSC rates use drop-frame labels. Imports report unsupported effects,
  retiming and schemas, keeping unresolved media available to relink.
  Desktop resolves relative media beside the timeline file; the web picker
  resolves HTTP(S) URLs only. Exports reference media without copying it.
  Agents use `import_timeline` and `export_timeline` in Projects
  ([[ADR-034 Timelines leave as OpenTimelineIO]],
  [[ADR-137 Timeline interchange shares one import boundary]]).
## Library

- **Sound effects** in the Audio tab (CapCut's is a cloud library;
  Resolve ships a local one): Whoosh, Swish, Pop, Click, Ding, Success,
  Riser and Boom, and for epic edits Impact, Sub drop, Braam, Reverse
  cymbal, Glitch, Camera shutter and Swoosh up, and for shorts Message
  sent, Message received, Keyboard, Cash register, Record scratch, Error
  buzz, Paper, Clock tick and Heartbeat, synthesized on this
  computer from sines, saws and seeded noise, so they are the same
  everywhere and nobody's license applies.
  The card's play button auditions one; double-click, + or a drag adds it
  on an audio track, the WAV made once per project and reused
  (`add_sound_effect` for agents).
- **Solid color** in the Adjustment tab (CapCut's color background): a
  white layer on a new top track at the playhead, its color set in the
  inspector; drag it to place it.
- **One row of named tabs**, as in CapCut: Media, Audio, Text, Captions, AI
  tools, Effects, Transitions, Stickers, Filters, Adjustment, with category
  sub-navigation. What does not fit waits in **More**, with Check, Markers,
  Timeline index and Layouts (Shot log too in the desktop app)
  ([[ADR-156 The library is one row of names, and defaults follow the canvas]]).
- **Media** shows its filters past a dozen files or once a folder exists,
  and a card's checkbox on hover, focus or while something is checked.
- **Check** (also File > Check project, and the Export dialog's Check
  row): the agent's `check_project`, run for a person on request, with
  the same measuring (each title's contrast on the rendered picture, the
  sound's last seconds), progress and Cancel. What is made (General
  video, Ad, Social short, Cut to music) picks the rules. Findings are
  grouped under Text, Picture and timing, and Sound with counts, each in plain words
  with the control that fixes it; clicking one moves the playhead to it,
  selects its clip and opens the inspector tab with the fix. An edit
  marks the check out of date; Export shows the last check's counts and
  leads to it, without blocking the export
  ([[ADR-111 A person checks the project, Space presses what the keyboard reached, and a transition on sound crossfades]]).
  It hears where audio clips meet (each join on its own track, up to 24):
  a tick, dropout or click, or a sound cut off, with the clip menu's
  crossfade as the fix
  ([[ADR-119 A person corrects a song's grid and cuts its bars, markers say what they follow, and the check hears its joins]]).
- **Previews drawn by the engine**: filter, effect, transition and text
  cards show the real shaders and text rasterizer on a generated sample
  shot, or on the selected clip's own frame; effects, transitions and
  titles play a loop on hover (a still under reduced motion). Rendered
  lazily for visible cards, one at a time, cached
  ([[ADR-026 Library previews are drawn by the engine]]).

## Stickers

- **A local sticker library**: about 140 stickers in ten categories with
  search — emoji drawn from the system's color emoji font, and original
  graphics drawn in code (curved and scribble arrows, marker circles,
  underlines, highlighter, bubbles, comic bursts, subscribe/like/follow
  style badges, stars, hearts, checks). Nothing is downloaded.
- Click + or drag onto the timeline: the sticker lands above everything
  at that time at about a third of the frame, with a pop-in and a gentle
  loop (the tab's motion menu; per viewer). It is an ordinary image clip,
  so transform, blend, masks and animations all apply
  ([[ADR-025 Stickers and templates are ordinary clips]]).
- Rendered once to a PNG asset per project; adding the same sticker again
  reuses it, and stickers stay out of the Media tab.
- Agents: `add_sticker` by id, label or the emoji itself, with position,
  scale, duration and motion; `window.videoEditor.stickers()` lists them.
- **Audio visualizers** are here as well, where CapCut has its own, and a
  search for "audio wave", "spectrum" or "waveform" finds them. Their cards
  move on hover. See Graphics and compositing.

## Keyboard

- CapCut's in-app shortcut list, Premiere's where CapCut has none
  (`src/lib/keymap.ts`); a searchable shortcuts panel; tooltips show each
  button's chord, read from the keymap.
- Space presses a button, switch, checkbox, tab or menu item reached
  with the keyboard, as on the web; from the page, the timeline, the
  viewer, a slider, or a button a click left focused, it plays (ADR-111).
- **Custom shortcuts**, as in Premiere's Keyboard Shortcuts: Change on any
  row and press the new keys; a chord another action uses is named and
  moves only on Replace. Remove, undo one change or undo them all; changes
  are per viewer and survive restarts.
- **Keys of other editors:** OpenFrame, CapCut, Premiere Pro, Final Cut Pro,
  DaVinci Resolve or VEGAS Pro, from each vendor's own list
  ([[Keymaps of other editors]]). The panel counts and can show only the
  shortcuts that differ, with OpenFrame's own beside each. Your own changes
  stay on top, and menus and tooltips follow.

## Automation

Three doors, one engine ([[Automation]]):

- **Headless render**: `openframe --render project.json --out file`,
  JSON-line progress, exit codes; `--transparent` leaves the background out.
- **MCP for agents** (opt-in, token-locked, local only): every editing
  command plus `preview_frame` and `preview_frames` (a contact sheet,
  JPEG so it stays under what MCP clients pass a model; as PNG, clients
  re-encoded big sheets with 256 colors and skies banded) so
  an agent can look at its work, `list_projects`, `open_project` and
  `new_project` to move between projects as the home screen does, and
  `export_video` / `export_status` to make the file; HTTP or
  `--mcp-stdio`. A model learns the tools from the `help` tool, four MCP
  prompts (make an ad, an epic edit, an interview or documentary piece, a
  short) with design rules, guide
  resources and a full `list_catalog`; [[MCP tools]] is the generated
  reference. Edits answer with only what they changed; `batch` runs
  many as one undo step. Its quiet answer lists added clips in step order,
  with `added_by_step` naming the steps that added them. AI answers use
  snake_case keys and numbers rounded to three decimals; normalization
  also answers `gain_db` to a tenth of a decibel. `frame_region` zooms a
  shot onto a rectangle of its picture, still or moving ([[ADR-052 Agents read what changed and export without a dialog]]),
  through any number of moves in one call (`moves`, ADR-120), each
  region centered on any canvas point at any zoom with `place_at`
  (ADR-123).
  Every answer names the tool set it came from, so the stdio bridge tells
  a connected client (`notifications/tools/list_changed`) when a newer
  build brings other tools; over HTTP the client reconnects ([[Automation]]).
  A client is offered **99 tools** and `call_tool` for every other, about
  52,000 tokens where the list of 207 cost 76,700. One tool does what
  several did (`edit_track`, `set_picture`, `set_color`, `set_sound`,
  `set_keyframes`, `edit_markers`, `set_clip`, `pin_to_footage`,
  `clean_up_clip`, and wider `trim_clip`, `set_speed`, `preview_frames`,
  `open_project`, `export_video`, `job_status`), and every older name used
  on this page still runs, directly, in `batch` and in `edit_compound`
  ([[ADR-157 About ninety tools, every old name still callable]]; the table
  is at the end of [[MCP tools]]). A small model, or a client that caps the
  number of tools, asks for the **short list** (`/mcp?tools=core`,
  `--mcp-stdio --core-tools`): 55 tools that take a video from footage to
  an export, and `call_tool`; `/mcp?tools=full` or `--full-tools` offers
  every name. A list gives a description by its opening sentences; `help`
  with a tool's name has all of it
  ([[ADR-149 A short tool list for small models, and descriptions with a budget]]).
  From making an app's promo over MCP
  ([[ADR-150 A font file is media, one frame is shown large and ruled, and the check knows what a callout points at]]):
  `import_media` takes a font file (TTF, OTF, WOFF, WOFF2) and answers the
  family to name; `preview_media` shows one frame 960 wide (to 1280) and,
  with `grid: true`, ruled in tenths to read a part's region off;
  `check_project` names a caption or title drawn across the part a callout
  points at (`text_over_callout`, with the move that clears it;
  `add_callout` says it at once) and a font this computer cannot draw
  (`font_missing`); captions are set in the brand kit's body font; a
  version keeps an end card's parts apart on a tall frame and stacks two
  titles that sat side by side.
  `frame_region` and the Ad check flag enlargement above 2x. The version
  review checks the intended output resolution and catches text covering
  moving callout targets. It gives the master time to inspect and suggests
  placements for the affected version ([[ADR-151 Promo checks report source enlargement and version-specific fixes]]).
  From a blind test with a small model (ADR-149): `add_media_clip`
  takes `volume` (0 for a silent cutaway) and says when a cutaway's own
  sound plays; `add_ad_element end_card` takes a `subline` and leaves its
  button out with `cta: ""`, for a film's closing card; a lone "you",
  "Thanks" or "Music" the recognizer writes over music is not transcribed
  or captioned; a caption said too fast to slow is a tip with a fix that
  can be done; `check_project` moves or grows a template as one
  (`transform_group`) and accepts kind `documentary`; a running job's
  answer spells out the `job_status` call that follows it.
- `window.videoEditor` in the page: commands, actions, import, render,
  pixels, animated values (`paramAt`) and the AI tools — what the drives
  use.
- Keyframe commands: `add_keyframe`, `move_keyframe`, `set_keyframe_ease`
  and `remove_keyframes`, with one ease vocabulary (twelve presets or a
  bezier). `add_keyframe` refuses a path that does not animate on the
  clip, naming the ones that do, and `describe_project` shows every key as
  `[at, value, ease]`, so edits to keys show in answers
  ([[ADR-066 Keyframes are refused where nothing moves and shown in answers]]).
- Answers stay small as a project grows: compounds are answered only when
  they change, summed up; `open_project` and `new_project` answer a
  summary; `add_sound_effect` places a list of sounds in one call and one
  undo step.
- `check_project` measures what it judges: each title's WCAG contrast
  with the rendered picture behind it, a music clip's last second, and the
  shots on the busiest picture track
  ([[ADR-068 check_project measures the picture and the sound it judges]]);
  an audio clip cut off before the end while it still sounds, with no
  fade, is a warning (`sound_cut_off`, ADR-100); so is a hole, a click
  or a sound cut off where two audio clips meet, each join played on its
  own track (`click_at_join`, `sound_cut_at_join`, ADR-119). A used file
  that cannot be found is an error (`media_missing`), and black after the
  last picture while the sound goes on is a warning (`black_at_end`).
- Workflow commands: `relink_media`, `remove_media`, `edit_media_folder`, `organize_media`,
  `apply_effect_preset`, `paste_attributes`.
- Layout commands: `align_clips` (with a `margin`, so titles of any width
  share one left edge inside the safe area), `distribute_clips`, `set_crop`
  (edges as source fractions, or the largest centered crop of a ratio) and
  `set_mask` (any shape and number, several on one clip, or none).

- Preview prepares long-GOP video before cuts and transition handles, with
  adaptive lead time and a bounded admission estimate (ADR-074). Clips
  larger than the preparation budget still decode on demand.

- Music analysis reports every detected drop as well as the biggest, and
  supports short two-bar sections and breakdowns.
- Loudness reports can include isolated audio tracks and Voiceover-to-music
  balance. Ducking can target a measured LU difference, returning the
  achieved result and editable keys rather than only taking a fixed depth.

### Icon consistency

The toolbar uses drawn icons for every trim tool and timeline Fit. Reset is
counterclockwise; Rotate is clockwise. The assistant uses Bot, automatic tools
use WandSparkles, and effects use Sparkles. Track icons reflect their contents,
including pictures, captions, stickers, shapes and adjustment layers. Empty
results include an icon, title and next-step hint. See [[Icons]] for the mapping.

### Compact layouts and keyboard controls

Library tabs keep to one labeled row at every width: the main ones that fit,
in order, then More, whose menu names the rest; an open tab is always in the
row (`src/lib/libraryLayout.ts`). Below 300 px the catalog categories
move above the cards as wrapping chips, so cards keep two columns. The media
browser's folder filter sits with the others and Favorites only is a heart
toggle beside the views; AI tool cards tile two across in a wide library.
Details ratios and canvas dimensions fit the narrow inspector; text style, case
and audio channel choices wrap between whole buttons. Segmented radio controls
support arrow keys, Home and End with one tab stop. Fit, Fill and Stretch share
an inset button group.

Home thumbnails draw hover and keyboard focus rings over their images, project
names have styled tooltips, and preset cards align their image and text rows.
Track headers show their names with ellipsis and a tooltip when space is short.
Marker editing preserves a multi-row list. Shortcut search keeps the dialog size
stable. The keyframe dock reserves room to scroll the timeline's tracks.

Narrow viewers keep current and total frame-exact timecodes on a compact row.
Toasts appear at the bottom, clear of Guides. Toolbar Split and trims reflect
whether an unlocked clip can be edited at the playhead. Add marker remains
available on empty timelines and at existing markers because both are valid
operations. Mirror and Rotate use the shared edit boundary. Title-bar project
renaming accepts at most 120 characters, matching Home.

## Inline title styling

In the text inspector, expand **Style range**, choose a word, and set its color or weight. Clear word style restores that word to the title style. Agents can use `style_text_range` with character offsets or a literal match, including all occurrences, to apply color, gradient, weight, italic, underline, or size scale. Ranges use UTF-16 offsets with an exclusive end. Typing shifts and trims ranges; inserted characters inside a range inherit it. Run colors override animated base color. Preview, alignment, text checks and version exports use the same run-aware raster layout.

## Layout presets

Select two to four overlapping pictures and open **Layouts** in the inspector. A picture on the main track stays there (in picture in picture it must be the full-frame one), so the timeline never ripples; the others stack above it on Layout tracks. Tiles offer side-by-side, stacked, grid, triptych (three pictures), and picture-in-picture arrangements. **Fill** (the default) crops each picture to its cell; **Subject** crops too, but finds the person or action in each picture and keeps it in its cell, following it as it moves (`follow_subjects`; a subject that keeps to its place gets a still cell); **Fit** shows the whole picture centered in it, for screen recordings (`fit: "contain"`, with `background` filling the cell behind it as an editable shape). The Layout tracks go directly above the highest of the chosen clips' tracks, so labels already above them stay on top. `apply_layout` also accepts gap and margin (fractions of the shorter canvas side), rounded mask radius, editable border shapes, and a slide or scale entrance. Clips are placed in input order, with the first PIP picture full frame. Layout replaces position, scale, rotation, crop, mask and their keys, plus clip animations, canvas fill, edge repetition and wiggle. Other effects remain. The whole layout is one undo step. Borders are separate shapes grouped with their pictures; remove an old border before applying another bordered layout.

## Edit styles and one-step shorts

A named short-form look over a whole edit ([[ADR-158 A finished short in one call]]).
The Styles tab in the library does it by hand; `make_short`,
`apply_edit_style` and `build_video` do it for an agent. The numbers and
where they come from: [[Short-form edit styles]].

- **Seven styles**: Bold punch, Moving pill, Serif accent, Quiet word, Split
  stack, Paper and marker, Clean. Each sets the caption look and how many
  words show, the shortest pause cut, punch-ins at the cuts and on key
  words, a slow push, a grade, a music bed and how far it sits under the
  voice, the title's type, a progress bar and sound effects.
- **Apply to timeline** (`apply_edit_style`): the talking video already
  there gets the style in one undo step. Another style takes the last one's
  clips, pushes and punch-ins away first.
- **Make a short** (`make_short`): a recording, or a stretch of one, in a new
  vertical project. Framed on the speaker shot by shot, pauses and fillers
  cut, stopped at a sentence's end within the length asked for, then the
  style. `parts` takes several passages, in the order to play them. What was
  already heard in the recording is not heard again.
- **While one is being made** the editor shows its progress and waits, with
  Cancel. Canceled or failed, the timeline is as it was. A locked track it
  would change is named before it starts.
- **Build a video** (`build_video`, agents only): shots in order from a plan,
  each with its picture, spoken line, region, move, title, callout,
  transition and sound. The lines' voices set the shots' lengths and the
  music is made to fit. The whole plan is checked first, and `dry_run` only
  checks it.
- **Cues on words**: a cutaway, title or sound names the phrase it belongs to
  and arrives a tenth of a second before it is said, wherever the cuts moved
  it. A phrase nobody says is reported.
- **Key words**: the ones given, else numbers and strong words, colored in
  the captions and punched in on (1.3 times in Bold punch) until the phrase
  ends. `punch_in_cuts` takes the same `moments` by itself.
- **Words stay whole**: transcripts are laid over the pauses in the sound, and
  the check names a cut that goes through a word (`cut_in_word`) with the
  trim that keeps it.
- **Limits**: the speaker is the largest sharp face
  ([[ADR-183 Faces are found, not guessed]]), so of two people it can be the one
  who listens; with no face found, a busy background can be framed instead. The
  answer's `framing` says when a frame cuts its subject.
## Stream clips

- **Stream clips:** Library > Layouts > **Stream: facecam over gameplay**
  lets a person place the facecam box on the source in the viewer, then
  turns one VOD clip into grouped facecam and gameplay bands. A wide or
  square canvas changes to 1080 x 1920. `apply_stream_layout` also accepts
  gameplay and facecam source regions, band split, order, fit, gap and an
  editable border. Sound plays once. Moving, trimming or splitting either
  band carries the group; split halves get separate groups. Without a
  facecam, gameplay fills the frame around its region.
- **Make many clip projects:** `create_clips` takes source-second moments
  and a shared stream, full 16:9 or vertical-fill template. Defaults add
  two-word pop captions, an opening brand headline and -14 LUFS dialog;
  supplied streamer credit adds a small opening line and a Follow end
  card held at least two seconds, longer when its words need it. Hooks
  sit below the facecam or clear of the detected full-frame subject;
  without a subject, they use a boxed upper third. Credits, captions and
  card parts keep inside the apps' clear column. Solid text boxes protect
  contrast; rapid caption chunks join rather than flash. Creation runs
  the measured social-short check before saving and returns remaining
  findings, including an omitted hook when no clear room exists. Each saved
  project shares the VOD and playback proxy.
  Only each moment's source window is transcribed. The original project
  stays open with its undo history. Media's context menu offers **Make
  clips from markers** for range markers labeled Highlight N, with a
  source facecam box, layout, captions, hook and credit controls.
- **Export selected projects:** Home cards have export selection boxes.
  **Export selected** asks for a folder, loudness and an optional extra
  shape. `export_projects` accepts saved project IDs, or defaults to all
  projects made by `create_clips` this session. It renders sequentially,
  returns paths, lengths, measured loudness and quick social-short check
  findings, and reports long jobs through `export_status`. Other shapes
  use the versions path. The editor stays unchanged; the browser uses one
  save dialog per file and refuses desktop folders.
  See [[ADR-141 Stream clips use grouped bands and detached project documents]]
  and [[ADR-143 Clip templates repair their checks and imports classify audio conservatively]].

## Group transforms

A multi-selection has one viewer box: drag it to move, use a corner to scale the arrangement, or the rotation handle to rotate it about its combined center. Each gesture is one undo step. `transform_group` accepts a `group_id` or explicit `clip_ids`, canvas-fraction x/y offsets, a scale multiplier and a rotation offset in degrees. Add `at` in timeline seconds to key every visual member using its own clip-relative time. Existing keys are preserved; audio members remain unchanged. Without `at`, geometry is evaluated at the latest member start and existing keyed paths receive keys there. Times outside a member clamp to that member’s span.

## Motion path points

Select a picture with position keyframes to see its motion path. Drag a dot to move that key position; the gesture is one undo step. A focused dot can also move one canvas pixel with an arrow key. The `move_motion_point` command takes a clip id, an existing key time in timeline seconds, and x/y positions in canvas fractions from center. Both axes receive a key at that time, with existing easing preserved.

## Mixer, animated images, and timeline display

- **Audio track mixer:** open Mixer from the timeline toolbar or View menu.
  Every audio track and visual track carrying audio has a dB fader, pan,
  mute, solo, and live post-fader peak/RMS readings. Master has a fader,
  stereo readings and the player's short-term LUFS. Dragging a fader or
  pan makes one undo step; double-click resets it. Master gain is included
  in preview, offline loudness measurement and export. Commands:
  `update_track`, `set_project` (`master_volume`).
- **Track inserts and clip dynamics:** the mixer's Effects area puts a
  parametric EQ (up to eight bands), compressor, gate/expander, de-esser,
  limiter, reverb or echo on an audio track, in order. Every clip feeds
  one chain before the track fader and pan, so dialog cleanup keeps its
  detector state across cuts. Nested tracks process before their compound
  clip's bus. Switch inserts off, drag to reorder, open their controls or
  reset them; each gesture is one undo step. The Audio inspector's
  **Dynamics** section gives a single clip the same gate, de-esser,
  lookahead limiter and parametric EQ after its existing sound settings.
  **Dialog cleanup**, **Podcast voice**, **Music bed** and **Broadcast
  limiter** expand into editable settings in either place. The old
  three-band EQ stays, with the parametric bands after it. Preview,
  export, loudness measurement, normalization, ducking and voice review
  use the same graph. Commands: `add_audio_insert`, `update_audio_insert`,
  `move_audio_insert`, `remove_audio_insert`, `set_dynamics`
  ([[ADR-134 Track inserts and dynamics share one audio graph]]).
- **Animated GIF, WebP and APNG:** when ImageDecoder supports the format,
  import reads real frame durations and retains alpha. The initial clip
  lasts one loop; extending it repeats the loop. Timeline thumbnails,
  library hover scrub, player and export share these frames. Platforms
  without ImageDecoder use their still-image decoder. A decoded loop over
  256 MiB is refused with a readable error (ADR-089).
- **Timeline display:** the toolbar's display menu remembers waveforms,
  video thumbnails, clip names, and small/medium/large track height per
  browser profile. Track header color swatches use the clip-label palette;
  a clip's own label wins. `update_track.color` sets or clears a track tint.

## Portable project files

**File > Collect files** on desktop creates a new folder inside the chosen
folder, with `project.json` and a `media` folder. Originals, proxies, LUTs,
cutout files and the imported fonts its titles use are copied once per
distinct path; the JSON uses relative paths. Fonts only installed on the
computer are named in a notice instead, to install on the other one. Existing files are not overwritten. Progress reports completed files;
missing or nonlocal sources fail the collection. On the web, this downloads
JSON only and explains that media stays in the browser.

**File > Open project file** imports JSON through normalization with a fresh
project id, preserving existing saved projects. Desktop resolves relative
media beside the JSON, and imports the fonts that came along where they are
missing. Missing media uses Manage media's existing relink
workflow. On the web, browser media keys work in the same profile; files
from another computer need relinking. Commands: `collect_project` (desktop
only), `open_project_file` (optional absolute desktop path, otherwise picker).
`--render` reads a collected project too, LUTs and fonts included. See ADR-090.
`scripts/drive/collect-fonts.js` checks the round trip in the desktop app.
