# MCP tools

<!-- Generated from src/lib/mcpGuide.ts and the tool definitions by
     `UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts` in openframe-application/;
     npm test fails when this file is out of date. Do not edit by hand. -->

The 100 tools the editor offers an AI model over MCP, in the order a video gets made, then the 38 specialist ones `call_tool` runs and the 96 older names that still work ([[ADR-157 About ninety tools, every old name still callable]]). How to connect is in [[Automation]]; the playbooks are in [[Agent playbook]]. Every edit is undoable; times are seconds; ids come from describe_project.

## What the server tells a model first

The server's instructions, kept short because some clients copy them into every tool's description ([[ADR-095 Media is known by its file, agents choose where files go, the guide is read once]]):

```text
You are editing a video in the user's editor, OpenFrame; every edit shows live and is undoable. Call help first: the steps that make a video; topic ad, epic_edit, documentary, voiceover or social_short is a playbook, a tool's name its parameters (call_tool runs one that is not in your list). make_short and build_video finish a short in one call. Times are seconds; positions are fractions of the canvas from its center (x right, y down); rectangles (box, region) are a top-left corner and a size, fractions of the picture. Work in a new_project: the user's own projects stay untouched.
```

## The guide (help's overview)

```text
You are editing a video in the user's video editor (OpenFrame); every edit shows live and is undoable (undo).
Conventions: times are seconds. Positions are fractions of the canvas from its center (x right, y down; 0.35 is near the bottom), but rectangles (box, region) are a top-left corner and a size, fractions of the picture; scale 1 fits a picture inside the canvas. Ids come from describe_project and stay stable.
Answers: an edit answers only what it changed. Four or more clips give what they share once (added_clips_common, changed_clips_common, or per track in *_clips_common_by_track), and quiet: true on an edit or a batch answers the ids alone. describe_project has the whole timeline, or only the clips, tracks, stretch or fields asked for.
Tracks: the bottom video track is the main one. A gap on it stays until a call closes it (ripple: true, close_gaps); a black pause is safest as a black color clip in it. A title, a picture-in-picture or a sound effect over a main-track shot moves with that shot when an edit moves it (a ripple trim, an insert, a closed gap, a speed change); one across several shots moves when they all move by the same amount; a music track stays, the song being the grid the picture is cut to. Every clip an edit moved is in its answer.
Long tools answer their result, or a job_id after 45 s: job_status {job_id, wait: 45} holds for the answer, cancel true stops the job.
To make a video:
In one call: make_short turns a recording of someone talking into a finished vertical short; build_video makes a video from a plan of shots and lines; apply_edit_style restyles the talk on the timeline. Each answers what it made and what the check found, and everything stays an ordinary clip to fix. Step by step:
1. new_project {name, width, height}, so the user's projects stay untouched. open_project with nothing given lists the saved ones.
2. import_media the footage, music, logo and pictures by absolute path (the browser build: by URL). preview_media shows what is inside each video; shots true lists every shot of a reel.
3. The voice: add_voiceover speaks a script and captions it, timed to the real speech (help topic voiceover); review_voiceover checks it, retake_voiceover fixes a line. Recorded talk: get_transcript, cut_ranges, remove_silences, then auto_captions.
4. Lay a shot under each line with add_media_clip. frame_region zooms onto the part that matters; add_callout rings what the voice names on a screen recording; jl_cut lets one shot's sound run under the next.
5. Titles: add_text with a role (headline, subhead, label, cta) and an outline or a box over footage, then set_animation in and out. add_ad_element lower_third for a speaker's name, end_card for the close. set_brand first when there is a brand.
6. The look: add_adjustment_clip over the whole length with set_color on it; set_transition between shots.
7. Sound: music on an audio track (add_media_clip or generate_music), duck_under_speech under the voice, set_fades at the end; add_sound_effect on reveals, add_ambience for a place's own sound.
8. Check: preview_frames (with no times, the middle of every shot; with start, frames in a row), preview_audio, measure_loudness, and check_project, whose findings name the tool that fixes each. Fix, check again.
9. export_video {loudness: -14} writes the file to the user's Videos folder, or folder, and answers its path; frame_at writes a cover picture. export_versions makes other shapes and lengths.
Many small edits at once: batch, one call and one undo step.
Playbooks, step by step: help with topic ad, epic_edit (cut to music), documentary (an interview with cutaways), social_short, voiceover, stream_clips or shot_log. help with topic design has the design rules; list_catalog every effect, transition, animation, look, sound, voice and font by name.
```

## The three lists

A client is offered the 100 tools and `call_tool`. One that connects with `?tools=core` (HTTP) or `--core-tools` (stdio) is offered 55 of them and `call_tool`, for a small model or a client that caps the number of tools ([[ADR-149 A short tool list for small models, and descriptions with a budget]]); `?tools=full` or `--full-tools` offers every name there is. Every list gives descriptions by their opening sentences, the rest left to `help` with the tool's name; this page has them whole. The short list, in the order a video gets made:

`help`, `make_short`, `build_video`, `describe_project`, `list_catalog`, `new_project`, `import_media`, `preview_media`, `add_media_clip`, `add_color_clip`, `add_adjustment_clip`, `split`, `trim_clip`, `move_clip`, `delete_clips`, `cut_ranges`, `close_gaps`, `remove_silences`, `jl_cut`, `batch`, `undo`, `add_voiceover`, `get_transcript`, `auto_captions`, `add_text`, `set_text`, `set_animation`, `add_ad_element`, `set_caption_look`, `transform_group`, `align_clips`, `set_brand`, `frame_region`, `auto_reframe`, `add_callout`, `set_param`, `set_keyframes`, `set_speed`, `set_transition`, `set_color`, `add_effect`, `generate_music`, `analyze_music`, `cut_to_beats`, `duck_under_speech`, `set_fades`, `set_crossfade`, `add_sound_effect`, `normalize_loudness`, `preview_frames`, `preview_audio`, `check_project`, `measure_loudness`, `export_video`, `job_status`

## Contents

- **Start here**: `help`, `describe_project`, `list_catalog`
- **One call**: `make_short`, `build_video`, `apply_edit_style`
- **Projects and media**: `new_project`, `open_project`, `set_project`, `import_media`, `preview_media`, `get_transcript`, `analyze_footage`, `get_shot_log`
- **Long recordings**: `find_highlights`, `create_clips`
- **Timeline**: `add_media_clip`, `add_slideshow`, `add_color_clip`, `add_adjustment_clip`, `edit_track`, `split`, `trim_clip`, `move_clip`, `duplicate_clips`, `delete_clips`, `cut_ranges`, `close_gaps`, `remove_silences`, `jl_cut`, `punch_in_cuts`, `switch_angles`, `set_clip`, `transform_group`, `edit_compound`, `batch`, `undo`
- **Voice**: `add_voiceover`, `review_voiceover`, `retake_voiceover`
- **Music and beats**: `generate_music`, `analyze_music`, `cut_music`, `fit_music`, `cut_to_beats`, `add_beat_hits`, `edit_markers`
- **Picture and motion**: `frame_region`, `set_param`, `set_keyframes`, `set_animation`, `set_speed`, `set_picture`, `set_mask`, `apply_layout`, `align_clips`, `auto_reframe`, `remove_background`, `hide_faces`, `pin_to_footage`, `clean_up_clip`
- **Titles and graphics**: `set_brand`, `add_text`, `set_text`, `add_ad_element`, `add_text_template`, `auto_captions`, `set_caption_look`, `add_callout`, `add_shape`, `add_sticker`, `add_progress_bar`, `add_audio_visualizer`, `add_credits`, `text_behind_subject`
- **Short-form elements**: `add_social_card`, `add_chat`, `add_ranked_list`, `add_name_card`, `add_before_after`
- **Look**: `set_color`, `match_color`, `add_effect`, `set_transition`, `add_cinematic_bars`
- **Sound**: `add_sound_effect`, `add_ambience`, `set_sound`, `set_fades`, `set_crossfade`, `normalize_loudness`, `duck_under_speech`, `sync_audio`
- **Check and deliver**: `preview_frames`, `preview_audio`, `check_project`, `measure_loudness`, `export_video`, `export_versions`, `job_status`
- **Specialist tools**: `suggest_edit_points`, `add_highlight_markers`, `apply_stream_layout`, `save_project_copy`, `list_backups`, `restore_backup`, `collect_project`, `export_timeline`, `export_lut`, `create_proxies`, `delete_proxies`, `remove_media`, `relink_media`, `rename_media`, `edit_media_folder`, `organize_media`, `replace_clip`, `split_scenes`, `mark_beats`, `extend_edit`, `trim_edits`, `nudge_clips`, `edit_from_source`, `seek`, `move_motion_point`, `detach_audio`, `style_text_range`, `animate_text_style`, `edit_effects`, `copy_effects`, `apply_effect_preset`, `paste_attributes`, `add_audio_insert`, `update_audio_insert`, `move_audio_insert`, `remove_audio_insert`, `set_dynamics`, `text_to_speech`
- **Older names**: the table at the end

## Start here

The guide, the timeline, and the names the tools accept.

### help

The guide to these tools. topic: overview (the tools by step; start here), ad, epic_edit, documentary, voiceover, social_short, stream_clips or shot_log (step-by-step playbooks), design (the rules of thumb every playbook follows, given once here), catalog, params (set_param paths), or any tool's name for its parameters and an example call.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `topic` | string |  | overview (default), design, shot_log, stream_clips, ad, epic_edit, documentary, voiceover, social_short, catalog, params, or a tool's name |

Example:

```json
{"name":"help","arguments":{"topic":"ad"}}
```

### describe_project

Read the timeline: tracks, clips, media and markers with their ids and seconds. Call it first, and after edits you need the whole picture of. Ask for less on a long project: clips false gives the tracks alone; clip_ids, track_ids or start and end narrow it; fields keeps only the clip fields named (["text"] for captions as words and times). query (or kind) finds clips by their words, name or media instead, inside compound clips too, as short rows. Example: {"clip_ids": ["c_12"]}.

Read the timeline: canvas, fps, duration, assets, tracks and clips with ids and times in seconds (a media clip's in/out and speed, keyframes, effects and look), markers and compound clips' nested timelines. Call this first and after edits. A long project's timeline runs to thousands of tokens, so ask for less: clip_ids (one clip's in-point and keyframes), track_ids or a stretch (start, end) narrow the clips (a stretch lists every track, those with nothing in it empty), and the media and markers listed follow them; clips false answers the tracks alone (ids, names, kinds, which is main, how many clips each holds) for a few hundred bytes; fields keeps only the clip fields named (fields ["text"]: captions as words and times); shown says how much of each list is in the answer. Example: {"clip_ids": ["c_12"]}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] |  | Only these clips, each under its track (or its compound) |
| `track_ids` | string[] |  | Only these tracks, each listed empty or not |
| `start` | number |  | Only clips still playing after this timeline second (0..) |
| `end` | number |  | Only clips starting before this timeline second; the same as start: what plays at that moment (0..) |
| `assets` | boolean |  | false: no media list; true: all of it (default: all, or the clips' own when narrowed) |
| `markers` | boolean |  | false: no markers; true: all (default: all, or those in the stretch or on the clips shown) |
| `compounds` | boolean |  | false: no nested timelines (default: all, or those the clips shown play) |
| `clips` | boolean |  | false: the tracks alone, each with its clip count instead of its clips (the cheap way to learn track ids); media, markers and nested timelines then only when asked true |
| `brand` | boolean |  | The brand kit (set_brand): given with the whole timeline, left out of a narrowed answer unless true; false leaves it out of the whole one |
| `fields` | string[] |  | Each clip's id, type, start and end, and only these of its fields, e.g. ["text"] for captions as words and times, ["transform", "keyframes"] for where things sit |
| `query` | string |  | Case-insensitive text in the clip name, media name, title/caption text or kind |
| `kind` | "video" \| "audio" \| "text" \| "caption" \| "image" \| "color" \| "adjustment" \| "compound" |  | Only this kind; text means titles, caption means captions |
| `limit` | integer |  | With query or kind: most rows (default 50) (1..1000) |

Example:

```json
{"name":"describe_project","arguments":{"query":"Sale","kind":"text"}}
```

### list_catalog

Every name the edit tools accept. With no section: an index of all sections (effects, transitions, animations, filters, text_templates, caption_looks, highlight_styles, speed_presets, sound_effects, voice_presets, ambience, voices, blend_modes, mask_shapes, fonts, canvas_ratios, export_presets, sticker_motions, stickers, param_paths). With a section: its details, such as each effect's parameters with ranges and defaults, or each voice's accent, gender, grade, character and what to cast it for. section stickers with a query searches the sticker library.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `section` | string |  | A section name from the index |
| `query` | string |  | Search words, for section stickers |

Example:

```json
{"name":"list_catalog","arguments":{"section":"effects"}}
```

## One call

A finished edit in one call; then fix single things with the tools below.

### make_short

A recording of someone talking, or a stretch of one, made into a finished vertical short in one call, in a new project: framed on the speaker, pauses and ums cut, punch-ins, captions, hook, cutaways on spoken phrases, color, sound effects, music under the voice, levels, then checked. Read get_transcript first and pass start and end for the best 20 to 60 s (or parts, passages from anywhere in it, in the order they should play), a hook, highlight_words and cues. Every part is an ordinary clip afterwards, so fix single things with the other tools; undo takes the whole pass back. Answers what was cut and added, the check's findings and six frames.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | The recording: a video in the open project |
| `file` | string |  | Or a file to import: an absolute path or a URL |
| `start` | number |  | Source seconds it starts at; default 0 (0..) |
| `end` | number |  | Source seconds it ends at; default the recording's end, within max_length (0..) |
| `parts` | { start, end }[] |  | Instead of start and end: passages in the order they play, the strongest line first |
| `parts[].start` | number | yes | Source seconds (0..) |
| `parts[].end` | number | yes | Source seconds (0..) |
| `style` | "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "marker" \| "clean" |  | The look, default boldPunch: boldPunch (business, motivation), pill (tutorials, tech), serifAccent (stories, essays), quiet (calm, premium), stack (over a second video), marker (history), clean (any speaker) |
| `hook` | string |  | The opening title, on for 3 s clear of the face: a promise or a question in 3 to 8 words |
| `highlight_words` | string[] |  | The words that carry the point: colored in the captions, and punched in on where the look does. Default: numbers and strong words, picked here |
| `cues` | { phrase, at, asset_id, in, text, sound, duration }[] |  | Things that arrive on spoken words: cutaways, titles, sounds. One every 3 to 6 s keeps a talking head alive |
| `cues[].phrase` | string |  | Words someone says: it arrives just before them |
| `cues[].at` | number |  | Or timeline seconds, in the finished cut (0..) |
| `cues[].asset_id` | string |  | A cutaway: a video or picture shown full frame, silent |
| `cues[].in` | number |  | Source seconds the cutaway starts at (0..) |
| `cues[].text` | string |  | A title shown then |
| `cues[].sound` | "whoosh" \| "swish" \| "pop" \| "click" \| "ding" \| "success" \| "rise" \| "impact" \| "subDrop" \| "braam" \| "reverseCymbal" \| "glitch" \| "shutter" \| "swooshUp" \| "boom" \| "messageSent" \| "messageReceived" \| "keyboard" \| "cashRegister" \| "recordScratch" \| "errorBuzz" \| "paper" \| "clockTick" \| "heartbeat" \| "none" |  | A sound effect with it; none for silence. Default the look's |
| `cues[].duration` | number |  | Seconds it stays; default to the phrase's end, 2 to 4 (0.2..) |
| `music` | boolean \| { asset_id, style } |  | false for none; {asset_id} for your own; {style} for one made here. Default: the music already there, else the look's own quiet bed |
| `music.asset_id` | string |  | Your own song |
| `music.style` | "launch" \| "cinematic" \| "corporate" \| "lofi" \| "ambient" |  | A bed made here in this style |
| `second_asset_id` | string |  | The stack look's second video, under the speaker |
| `captions` | boolean |  | false: no captions (default true) |
| `sounds` | boolean |  | false: no sound effects (default true) |
| `punch` | boolean |  | false: no punch-ins (default true) |
| `loudness` | number |  | The voice's loudness, LUFS; default -14 (-30..-8) |
| `ratio` | "9:16" \| "1:1" \| "4:5" \| "16:9" \| "original" |  | The canvas; default 9:16 |
| `max_length` | number |  | Seconds at most, stopping at a sentence's end; default 60 (3..180) |
| `keep_pauses` | boolean |  | true: leave pauses and fillers in |
| `name` | string |  | The project's name; default the hook |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"make_short","arguments":{"asset_id":"a_1","start":42.5,"end":88,"style":"boldPunch","hook":"The ocean is running a fever","highlight_words":["two degrees","coral"],"cues":[{"phrase":"the reef","asset_id":"a_2","in":4}],"music":{"style":"ambient"}}}
```

### build_video

A whole video from a plan, in one call, in a new project: shots in order, each with its picture, spoken line, title, move and sound. Lines are read by a voice made here and set the shots' lengths; music is made to fit; captions, color, levels and the check come with the look. The plan is checked whole first, and every bad shot is named before anything is made. dry_run only checks it. Look at the footage first (preview_media) to choose in and region. Answers each shot's clip id and times, the check's findings and six frames; fix single shots with the other tools.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `shots` | { asset_id, file, color, in, duration, beats, line, voice, region, to_region, fit, title, callout, transition, sound, volume }[] | yes | The shots in order. 2 to 4 s each keeps a short video moving |
| `shots[].asset_id` | string |  | A video or picture in the project (import_media) |
| `shots[].file` | string |  | Or a file to import: an absolute path or a URL |
| `shots[].color` | string |  | Or a plain CSS color, for a title card |
| `shots[].in` | number |  | Source seconds the shot starts at (0..) |
| `shots[].duration` | number |  | Seconds; longer when its line needs it. Default the line's length, or 3 (0.1..) |
| `shots[].beats` | integer |  | Or beats of the music, so the cut lands on one (1..) |
| `shots[].line` | string |  | What the voice says over it: one sentence |
| `shots[].voice` | string |  | This line's voice, when not the plan's |
| `shots[].region` | { x, y, w, h } |  | The part of the picture shown (fractions of the source). Default: framed on its subject |
| `shots[].region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `shots[].region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `shots[].region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `shots[].region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `shots[].to_region` | { x, y, w, h } |  | Where it moves to by the shot's end: a slow push or pan |
| `shots[].to_region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `shots[].to_region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `shots[].to_region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `shots[].to_region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `shots[].fit` | "fill" \| "fit" \| "blur" |  | fill (default) covers the frame, fit shows all of it, blur fits it over a blurred copy |
| `shots[].title` | string |  | Words on screen, 2 to 6 |
| `shots[].callout` | { x, y, w, h } |  | A part to ring and point at (fractions of the source) |
| `shots[].callout.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `shots[].callout.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `shots[].callout.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `shots[].callout.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `shots[].transition` | "dissolve" \| "dipBlack" \| "dipWhite" \| "wipeLeft" \| "wipeRight" \| "wipeUp" \| "wipeDown" \| "circleOpen" \| "clockWipe" \| "slideLeft" \| "slideRight" \| "pushLeft" \| "pushUp" \| "zoomIn" \| "zoomOut" \| "spin" \| "blur" \| "pixelate" \| "glitch" \| "flash" \| "whipLeft" \| "whipRight" \| "zoomPunch" \| "spinBlur" \| "whipUp" \| "whipDown" \| "flip3d" \| "lumaFade" \| "filmBurn" \| "paperTear" \| "flashCut" \| "none" |  | How the shot is entered; default a straight cut, which most should be |
| `shots[].sound` | "whoosh" \| "swish" \| "pop" \| "click" \| "ding" \| "success" \| "rise" \| "impact" \| "subDrop" \| "braam" \| "reverseCymbal" \| "glitch" \| "shutter" \| "swooshUp" \| "boom" \| "messageSent" \| "messageReceived" \| "keyboard" \| "cashRegister" \| "recordScratch" \| "errorBuzz" \| "paper" \| "clockTick" \| "heartbeat" |  | A sound effect as it starts |
| `shots[].volume` | number |  | Its own sound's level; default 0 under a voice or music, else 1 (0..4) |
| `name` | string |  | The project's name |
| `ratio` | "9:16" \| "16:9" \| "1:1" \| "4:5" |  | The canvas; default 9:16 |
| `fps` | number |  | Frames a second; default 30 (12..60) |
| `style` | "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "marker" \| "clean" |  | The look, default boldPunch: boldPunch (business, motivation), pill (tutorials, tech), serifAccent (stories, essays), quiet (calm, premium), stack (over a second video), marker (history), clean (any speaker) |
| `voice` | string |  | Who reads the lines (list_catalog section voices) |
| `music` | boolean \| { asset_id, style, bpm, drop_at_shot } |  | false for none. Default: made here in the look's style, to the video's length |
| `music.asset_id` | string |  | Your own song |
| `music.style` | "launch" \| "cinematic" \| "corporate" \| "lofi" \| "ambient" |  | Made here in this style |
| `music.bpm` | number |  | Tempo, for shots timed in beats (40..220) |
| `music.drop_at_shot` | integer |  | Index of the shot the music opens up on (1..) |
| `hook` | string |  | The opening title over the first shots, 3 to 8 words |
| `highlight_words` | string[] |  | The words that carry the point: colored in the captions, and punched in on where the look does. Default: numbers and strong words, picked here |
| `end_card` | { headline, subline, cta, url, duration } |  | A closing card after the last shot |
| `end_card.headline` | string |  | The last words |
| `end_card.subline` | string |  | A line under them |
| `end_card.cta` | string |  | Button words |
| `end_card.url` | string |  | Website |
| `end_card.duration` | number |  | Seconds; default 3 (1..) |
| `captions` | boolean |  | false: no captions (default true) |
| `sounds` | boolean |  | false: no sound effects (default true) |
| `loudness` | number |  | The voice's loudness, LUFS; default -14 (-30..-8) |
| `dry_run` | boolean |  | true: only check the plan |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"build_video","arguments":{"name":"Tide pools","style":"pill","voice":"af_heart","shots":[{"asset_id":"a_1","in":3,"line":"Twice a day, this rock becomes a city."},{"asset_id":"a_2","line":"Every pool has its own weather.","to_region":{"x":0.3,"y":0.3,"w":0.4,"h":0.4},"region":{"x":0,"y":0,"w":1,"h":1}},{"asset_id":"a_3","duration":2.5,"title":"Look closer","sound":"pop"}],"end_card":{"headline":"Go at low tide"}}}
```

### apply_edit_style

Put a named short-form look on the talking video already on the timeline, in one undo step: punch-ins on cuts and key words, cutaways and titles on spoken phrases, captions, hook, color, sound effects, music under the voice, levels, then the check. Bold punch also draws a thin progress bar along the bottom. Applying another look takes the last one away first, so looks can be tried in turn. Cut the pauses first (remove_silences). make_short does all of it from a recording. Answers what was added, the check's findings and six frames.

The looks: boldPunch: Big capitals one to three words at a time, punch-ins on the key words, no pauses. Business, motivation, podcast clips. pill: Sentence-case captions with a colored pill moving to the word being said, cutaways and cards. Tutorials, tech, explainers. serifAccent: Quiet captions with the key word in an italic serif, a slow push on every shot, film grade. Stories, essays, interviews. quiet: One small word at a time, no zooms, soft matte picture. Calm, reflective, premium brands. stack: The speaker over a second video (gameplay, a process, a demo), huge captions on the seam, fast cuts. Needs second_asset_id. marker: Handwritten captions on paper strips, vintage color, shutter clicks on cutaways. History, true stories, commentary. clean: Readable captions, tight pauses, gentle punch-ins at the cuts, no effects. A safe default for any speaker.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `style` | "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "marker" \| "clean" |  | The look, default boldPunch: boldPunch (business, motivation), pill (tutorials, tech), serifAccent (stories, essays), quiet (calm, premium), stack (over a second video), marker (history), clean (any speaker) |
| `hook` | string |  | The opening title, on for 3 s clear of the face: a promise or a question in 3 to 8 words |
| `highlight_words` | string[] |  | The words that carry the point: colored in the captions, and punched in on where the look does. Default: numbers and strong words, picked here |
| `cues` | { phrase, at, asset_id, in, text, sound, duration }[] |  | Things that arrive on spoken words: cutaways, titles, sounds. One every 3 to 6 s keeps a talking head alive |
| `cues[].phrase` | string |  | Words someone says: it arrives just before them |
| `cues[].at` | number |  | Or timeline seconds, in the finished cut (0..) |
| `cues[].asset_id` | string |  | A cutaway: a video or picture shown full frame, silent |
| `cues[].in` | number |  | Source seconds the cutaway starts at (0..) |
| `cues[].text` | string |  | A title shown then |
| `cues[].sound` | "whoosh" \| "swish" \| "pop" \| "click" \| "ding" \| "success" \| "rise" \| "impact" \| "subDrop" \| "braam" \| "reverseCymbal" \| "glitch" \| "shutter" \| "swooshUp" \| "boom" \| "messageSent" \| "messageReceived" \| "keyboard" \| "cashRegister" \| "recordScratch" \| "errorBuzz" \| "paper" \| "clockTick" \| "heartbeat" \| "none" |  | A sound effect with it; none for silence. Default the look's |
| `cues[].duration` | number |  | Seconds it stays; default to the phrase's end, 2 to 4 (0.2..) |
| `music` | boolean \| { asset_id, style } |  | false for none; {asset_id} for your own; {style} for one made here. Default: the music already there, else the look's own quiet bed |
| `music.asset_id` | string |  | Your own song |
| `music.style` | "launch" \| "cinematic" \| "corporate" \| "lofi" \| "ambient" |  | A bed made here in this style |
| `second_asset_id` | string |  | The stack look's second video, under the speaker |
| `captions` | boolean |  | false: no captions (default true) |
| `sounds` | boolean |  | false: no sound effects (default true) |
| `punch` | boolean |  | false: no punch-ins (default true) |
| `loudness` | number |  | The voice's loudness, LUFS; default -14 (-30..-8) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"apply_edit_style","arguments":{"style":"serifAccent","hook":"What the ice remembers","highlight_words":["800,000 years"]}}
```

## Projects and media

Work in a new project so the user's own stay untouched; bring files in and look at them.

### new_project

Start a new, empty project and open it; the open one is saved first. Work in one to leave the user's projects untouched. width and height give the shape: 1920x1080 (default) for YouTube and TV, 1080x1920 for shorts, 1080x1080 or 1080x1350 for feeds. Answers its tracks' ids, the main track's among them.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string |  | Project name; default: the date and time |
| `width` | integer |  | Canvas width in pixels (16..8192) |
| `height` | integer |  | Canvas height in pixels (16..8192) |
| `fps` | "23.976" \| "24" \| "25" \| "29.97" \| "30" \| "50" \| "59.94" \| "60" |  | Frame rate; clips keep their times |
| `background` | string |  | CSS hex color behind all layers |

Example:

```json
{"name":"new_project","arguments":{"name":"Spring sale short","width":1080,"height":1920}}
```

### open_project

Open a saved project by id or name, or a project or timeline file; with neither, list the saved projects. The open project is saved first. file takes a project .json, or an .otio, .fcpxml or .xml timeline from another editor. Answers a summary; describe_project has the timeline.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `project` | string |  | Project id or name |
| `file` | string |  | Path of a .json project, or an .otio, .fcpxml or .xml timeline |

Example:

```json
{"name":"open_project","arguments":{"project":"Spring sale short"}}
```

### set_project

Change project settings: name, canvas size (pixels), frame rate, background color, master volume.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string |  | Project name |
| `width` | integer |  | Canvas width in pixels (16..8192) |
| `height` | integer |  | Canvas height in pixels (16..8192) |
| `background` | string |  | CSS hex color behind all layers |
| `master_volume` | number |  | Master linear gain; 1 is unity (0..4) |
| `fps` | "23.976" \| "24" \| "25" \| "29.97" \| "30" \| "50" \| "59.94" \| "60" |  | Frame rate; clips keep their times |

Example:

```json
{"name":"set_project","arguments":{"fps":"30","background":"#0d1117"}}
```

### import_media

Bring files into the project: video, sound, pictures, a .cube LUT, a font. files is a list of {src, name}: src an absolute path on the desktop, a URL in the browser. folder instead takes a whole folder with the folders inside it (desktop). Answers one entry a file, in order, with the asset id the other tools take (a font answers the family to write in style.font); a file that failed says why.

Import media files into the project by absolute path (desktop) or URL. What a file is comes from the file (its path's or address's extension, else its contents), never from name, which is only the label the library shows. Answers one entry per file, in the order given: the new asset (id, name, kind, duration, width, height) for add_media_clip; audio also answers role (dialog, music, or null) and audio_role, what was heard in its first minute and why, leaving uncertain audio unset, a .cube LUT as {lut_id, name, kind: lut} for set_color lut, a font file (TTF, OTF, WOFF, WOFF2) as {font, kind: font}: the family to write in style.font and set_brand, which is the name given (default the file's name), kept on this computer for every project, or {src, name, error} saying why that file failed; when every file fails, the call is an error naming each reason. folder (desktop) instead of files imports everything in a folder and the folders inside it as one undo step, each of those folders a media folder: it answers the new assets by media folder, how many files the project had already (they are not imported twice), those that failed, and those skipped as nothing the app opens.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `files` | { src, name }[] |  | Files to import |
| `files[].src` | string | yes | Absolute path or URL |
| `files[].name` | string |  | The name the library shows (default the file's name); any text, it does not decide the format |
| `folder` | string |  | Desktop, instead of files: absolute path of a folder to import whole, up to 2,000 files |
| `large` | boolean |  | With folder: true imports a folder of more than 200 files, which is refused with its count otherwise |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"import_media","arguments":{"files":[{"src":"C:/Footage/product.mp4","name":"Product hero"},{"src":"C:/Music/track.mp3"}]}}
```

### preview_media

Look inside imported media before using it: a sheet of frames with their source seconds. times picks the moments, count spreads frames over the file (default 12), and shots true lists every shot between the file's own cuts. One time with grid true rules the frame in tenths, to read a region off for frame_region or add_callout. file looks at a file on disk, such as an export.

Look inside imported media before using it: a video's own frames at source seconds (times), or `count` frames spread over the whole file (default 12), as one contact sheet; a still picture whole, labeled with its size. Use it to choose the in-points and moments worth using (a hero shot, a reaction, the action) and to see what a photo shows before framing it. shots: true answers a shot list of a video instead: every shot between its own hard cuts, numbered, with its source seconds, a tile each and several for a shot longer than about 8 s, so a cutaway is taken from inside one shot (a clip that runs across a cut shows two); read a b-roll reel this way before placing any of it, and an interview that is already edited. Each shot names its impacts, the moments something lands or bursts, for cut_to_beats to put on a beat. It also reports black bars burned into the file, with the region inside them for frame_region. A dissolve or a wipe is not a cut it finds, and a title or a logo can come and go inside a shot: look closer at the stretch you will use (times, a second apart). file instead of asset_id looks inside a file without importing it: an exported video (the path export_video or export_versions answered) to see what was delivered, frame by frame as the file has it, not the timeline; the answer adds the file's length, size and chapters (titles and seconds from Nero MP4/MOV chapter tables, as OpenFrame writes; other chapter formats are not inspected).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | A video or picture asset id from describe_project or import_media |
| `file` | string |  | Instead of asset_id: a video or picture file to look inside without importing it, e.g. an exported file's path (desktop: an absolute path; the browser build: a URL) |
| `times` | number[] |  | Source seconds, up to 24 |
| `count` | integer |  | Frames spread over the file when times is not given; default 12 (2..24) |
| `shots` | boolean |  | true: a shot list instead. A tile for every shot of the video (its own hard cuts, found on this computer; a long shot has a tile every 5 s or so, up to 6), labeled with its number and source seconds, and the shots as text. The first call reads the whole file, in seconds on a desktop with FFmpeg and about as long as the video plays without (other preview_media calls answer meanwhile); later ones are instant |
| `from` | number |  | With shots: only the shots after this source second (0..) |
| `to` | number |  | With shots: only the shots before this source second (0..) |
| `columns` | integer |  | Tiles a row, at most 8; default 4 (1..8) |
| `tile_width` | integer |  | Default 320 (240 with shots); 960 for a single frame or a still. Over 640 is for one or two frames: a screen recording's small type and controls need it (120..1280) |
| `grid` | boolean |  | true: lines every tenth of the picture, numbered 0.1 to 0.9 along its top and left, to read a part's region off (frame_region, add_callout and set_picture crop take those fractions). For an asset's frames or a still; not with shots or file |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"preview_media","arguments":{"asset_id":"a_123","shots":true}}
```

### get_transcript

Hear the speech of a clip (clip_id), or of a recording not placed yet (asset_id, with start and end for a part of it): its sentences with source seconds and the pause after each, and every word. Choose the lines to keep, then cut_ranges from one sentence's end to the next kept one's start. words false answers the sentences alone, much shorter.

Hear a video or audio clip's speech on this machine (Whisper) and return what is said with source-second times: sentences (each with its text, where it starts and ends in the file, and pause_after, the breath before the next one: the place to cut), and every word. Choose the lines to keep by sentence, then cut with cut_ranges from one sentence's end to the next kept one's start (Premiere's text-based editing); words false answers the sentences alone, a few hundred bytes a minute instead of several thousand. Hears only the clip's source window plus 3 s context per edge, merging cached windows. Reports audio_seconds actually heard (0 when cached), hearing elapsed_seconds, language and model (default base.en, English). Times are pulled onto the sound, so they are good to about 0.1 s in clean speech, less under music; check_project names a cut that goes through a word. With query it searches instead: the sentences that say it, in every file heard so far (in this project or another), best first, each with its file and source seconds (add_media_clip's in, and end minus start its duration); found counts them all; not_heard lists the files it could not look in, to hear first with asset_id.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `query` | string |  | Search what is said instead of reading it: words in any order (a word is also found by its beginning); "quoted" words must stand together. Never starts hearing, and searches the language chosen in Captions or the one a file was last heard in |
| `limit` | integer |  | With query: most sentences (default 30) (1..100) |
| `clip_id` | string |  | Video or audio clip id |
| `asset_id` | string |  | Instead of a clip: a file in the project, read before any of it is placed (to choose make_short's start and end) |
| `start` | number |  | With asset_id: source seconds to read from; default 0 (0..) |
| `end` | number |  | With asset_id: source seconds to read to; default the file's end (0..) |
| `language` | string |  | Language spoken, such as es or spanish; auto hears which it is. Default: as the file was last heard, else the app's choice (English until someone changes it) |
| `words` | boolean |  | false: the sentences alone (default true: every word too) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"get_transcript","arguments":{"asset_id":"a_talk","words":false}}
```

### analyze_footage

Measure shots, motion, brightness, color and silence, then write a time-coded visual shot log with a local vision model. Everything runs on this computer; the first description downloads about 2.9 GB once. Returns counts, completeness, model, elapsed_seconds and first_use_download_bytes. A retained session job supports progress, cancellation and resume. One analysis per asset; describe false skips vision inference. speech true also hears speech into the per-asset transcript; default false. Two descriptions run concurrently. Everything runs on this computer. Shot logs need the desktop app; this browser build has no local describer.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | Imported video asset ID; give exactly one asset_id or clip_id |
| `clip_id` | string |  | Video clip ID; get_shot_log defaults to its source window. Times are source seconds |
| `speech` | boolean |  | Also hear the full video into its per-asset speech transcript (default false), in bounded windows; get_shot_log interleaves the words |
| `interval` | number |  | Maximum moment length in source seconds (default 8); refresh to change an existing log's spacing (4..30) |
| `describe` | boolean |  | Describe frames with the local model (default true); false skips vision inference |
| `refresh` | boolean |  | Discard the saved reading and measure again (default false); otherwise resume undescribed moments |
| `wait` | number |  | Seconds to wait for a long job (default 45); 0 returns immediately. Follow it with job_status (0..45) |

Example:

```json
{"name":"analyze_footage","arguments":{"asset_id":"a_vod","interval":8,"wait":0}}
```

### get_shot_log

Read what analyze_footage saw: the log of one video, a search over every analyzed video, or one moment looked at closely. asset_id (or clip_id) with from and to reads the time-coded picture, on-screen text, cuts, sound and words heard; detail brief skims a long one. query searches actions and on-screen text. time, with an optional question, looks at that source second again. Desktop app only.

Read the second transcript: time-coded picture action, on-screen text, cuts, sound and already-heard speech, or JSON measures and descriptions. Partial logs state their coverage. Long answers come in pages of about 10,000 tokens (150 moments as JSON) and say the from to continue with; skim a long VOD brief, then read a chosen window in full. Run analyze_footage first; no model inference or hearing is started by reading. Everything runs on this computer. Shot logs need the desktop app; this browser build has no local describer.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | Imported video asset ID; give exactly one asset_id or clip_id |
| `clip_id` | string |  | Video clip ID; get_shot_log defaults to its source window. Times are source seconds |
| `from` | number |  | Source start seconds; default clip's In or 0 (0..) |
| `to` | number |  | Exclusive source end seconds; default clip's Out or duration; past the end reads to the end (0..) |
| `detail` | "full" \| "brief" |  | full: every field of each moment; brief: one line per moment, alike moments in a shot folded (default for windows over 10 minutes) |
| `format` | "text" \| "json" |  | Screenplay text (default) or structured log JSON |
| `speech` | boolean |  | Include already-heard speech (default true); never starts transcription |
| `query` | string |  | Search instead of read: words for an action or on-screen text; "quoted" phrases must match. Without asset_id, every analyzed video |
| `limit` | integer |  | With query: most matches (default 10) (1..100) |
| `time` | number |  | Look closely at this source second instead (0..) |
| `question` | string |  | With time: what to ask about it |
| `span` | number |  | With time: seconds before and after it (default 1) (0..30) |
| `wait` | number |  | Seconds to wait for a long job (default 45); 0 returns immediately. Follow it with job_status (0..45) |

Example:

```json
{"name":"get_shot_log","arguments":{"query":"\"MISSION CONTROL\"","limit":5}}
```

## Long recordings

Find the best moments of a long stream and turn each into a finished clip project.

### find_highlights

Find the best moments of a long recording by its sound, its speech, its chat (chat_file) and its scenes. Answers source seconds with a score and reasons, ready for create_clips. count, min_length and max_length shape them; times adds moments viewers clipped. Changes nothing unless markers is true.

Rank exciting moments in a long VOD using local audio excitement and speech, picture evidence from an existing shot log, optional chat replay, scene activity and given viewer-clip times. Results are SOURCE seconds, with score 0-1, numeric reasons, signals used and elapsed_seconds. Read-only unless markers is true (one undoable edit). Only candidate windows are transcribed when requested; keywords then refine ranking and quotes. Defaults: count 10, length 15-60 s, lead-in 4 s, lead-out 3 s, minimum peak gap 20 s. Audio uses a surrounding 3-minute median, 3 s short-term and 400 ms momentary BS.1770 loudness; vocal excitement is heuristic, not laughter recognition. Audio is streamed at 16 kHz and compact features cached per asset. Preview candidates with preview_media before making clips.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | Imported source asset id; give exactly one asset_id or clip_id |
| `clip_id` | string |  | Timeline video or audio clip; rank inside its source range. Asset requests can infer a covering timeline clip for markers |
| `count` | integer |  | Maximum candidates to return (default 10); weak moments are omitted (1..100) |
| `min_length` | number |  | Minimum window seconds (default 15); must not exceed max_length (1..300) |
| `max_length` | number |  | Maximum window seconds (default 60) (1..300) |
| `lead_in` | number |  | Seconds before the build-up (default 4), adjusted toward speech pauses (0..60) |
| `lead_out` | number |  | Seconds after the payoff (default 3), adjusted toward speech pauses (0..60) |
| `min_gap` | number |  | Minimum seconds between highlight peaks (default max of 20 and min_length) (1..600) |
| `chat_file` | string |  | Chat replay absolute path on desktop; URL on web. Twitch/TwitchDownloader JSON, chat-downloader JSON/JSONL or timestamped text; at most 32 MiB |
| `times` | number[] |  | Viewer clips or streamer markers in source seconds; strong moment hints |
| `keywords` | string[] |  | Phrases such as no way or clip that; scored in candidate transcripts when transcribe is true |
| `transcribe` | boolean |  | Hear candidate windows plus 5 s margin with local Whisper, snap sentences, add snippet/title and keyword scores (default false) |
| `scenes` | true \| false \| "auto" |  | Sample 96 px frames every 1 s, or every 4 s past 20 minutes, coarse to fine over the whole file; at most 75 s spent sampling. scene_sampling reports interval, samples, covered_seconds (seconds' worth at the interval), even_interval_seconds (the spacing reached across the whole file) and elapsed time. auto enables video up to 2 hours |
| `weights` | { audio, picture, speech, chat, scenes, times, keywords } |  | Relative signal weights; only present signals contribute, score clamped to 0-1 |
| `weights.audio` | number |  | Audio excitement weight (default 0.5) (0..10) |
| `weights.picture` | number |  | Existing shot-log picture signal weight (default 0.25); no vision inference is started (0..10) |
| `weights.speech` | number |  | Voice activity preference (default 0.1) (0..10) |
| `weights.chat` | number |  | Chat rate spikes and emotes/clip mentions (default 0.25) (0..10) |
| `weights.scenes` | number |  | Scene changes per minute (default 0.05) (0..10) |
| `weights.times` | number |  | Given viewer-clip hints (default 0.8) (0..10) |
| `weights.keywords` | number |  | Candidate transcript keyword bonus (default 0.3) (0..1) |
| `markers` | boolean |  | Add Highlight N range markers following clip_id (or a covering clip of asset_id), replacing its earlier highlight markers as one undo step (default false) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"find_highlights","arguments":{"asset_id":"a_vod","count":10,"transcribe":false,"scenes":"auto"}}
```

### create_clips

Turn moments of a long recording into finished vertical clip projects, one each: the facecam over the gameplay, captions, an opening hook, -14 LUFS and the streamer's credit (template). clips takes find_highlights' moments as they are. The open project stays as it is; export_video with project_ids [] exports them all.

Make and save one edited project per source moment, sharing the VOD and its playback proxy. Defaults: vertical stream framing, two-word pop captions, title hook for 2.5 seconds and -14 LUFS dialog. Give credit for an opening credit and appended 2-second Follow card. No facecam fills the canvas with gameplay. Source start/end are seconds; ranked find_highlights moments can be passed directly, including peak. The original stays open and unchanged. Hooks clear the facecam or detected subject; text stays inside the apps' safe column with opaque boxes. Captions default to two words, merging when reading time needs it. Runs the measured social_short check before saving and answers IDs, names, total lengths (end card included), caption counts, notes and remaining findings. End cards extend when their words need more reading time. Up to 100 moments; long batches return a job to poll.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string | yes | Imported video VOD asset ID |
| `clips` | { start, end, title, name, peak }[] | yes | Moments in source seconds, in desired project order |
| `clips[].start` | number | yes | Source start seconds (0..) |
| `clips[].end` | number | yes | Source end seconds, after start (0..) |
| `clips[].title` | string |  | Hook words and default project name |
| `clips[].name` | string |  | Project name override |
| `clips[].peak` | number |  | Optional find_highlights peak; accepted unchanged (0..) |
| `template` | { layout, facecam, gameplay, split, captions, hook, credit, loudness, lead_in, lead_out } |  | Editing template shared by every moment; defaults add framing, captions and a hook. Credit the streamer when publishing. |
| `template.layout` | "stream" \| "full" \| "vertical_fill" |  | stream (default): facecam over gameplay; full: 16:9; vertical_fill: whole source cropped to 9:16 |
| `template.facecam` | { x, y, w, h } |  | Source region in fractions; x/y its top-left corner, positive w/h inside the picture |
| `template.facecam.x` | number | yes | Left edge as a fraction of source width (0..1) |
| `template.facecam.y` | number | yes | Top edge as a fraction of source height (0..1) |
| `template.facecam.w` | number | yes | Fraction of source width (0.0001..1) |
| `template.facecam.h` | number | yes | Fraction of source height (0.0001..1) |
| `template.gameplay` | { x, y, w, h } |  | Gameplay source region; default full source |
| `template.gameplay.x` | number | yes | Left edge as a fraction of source width (0..1) |
| `template.gameplay.y` | number | yes | Top edge as a fraction of source height (0..1) |
| `template.gameplay.w` | number | yes | Fraction of source width (0.0001..1) |
| `template.gameplay.h` | number | yes | Fraction of source height (0.0001..1) |
| `template.split` | number |  | Facecam share of height; default 0.35 (0.1..0.9) |
| `template.captions` | false \| { words, look, y } |  | Default two words at a time in pop look; false disables captions |
| `template.captions.words` | integer |  | Words per caption; default 2 (1..3) |
| `template.captions.look` | "classic" \| "yellow" \| "boxed" \| "pop" \| "neon" \| "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "clean" \| "marker" \| "minimal" |  | Caption look; default pop |
| `template.captions.y` | number |  | Caption vertical offset from canvas center; default the look's safe position (-0.5..0.5) |
| `template.hook` | boolean |  | Default true: title as a brand headline for the opening 2.5 seconds |
| `template.credit` | { name, handle, platform } |  | When given, a small opening credit for 3 seconds and an appended 2-second Follow end card |
| `template.credit.name` | string | yes | Streamer display name |
| `template.credit.handle` | string |  | Streamer handle |
| `template.credit.platform` | "twitch" \| "youtube" \| "kick" | yes | Where to follow the streamer |
| `template.loudness` | number |  | Dialog normalization target LUFS; default -14 (-40..-5) |
| `template.lead_in` | number |  | Extra source seconds before each moment, clamped to source start; default 0 (0..60) |
| `template.lead_out` | number |  | Extra source seconds after each moment, clamped to source end; default 0 (0..60) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"create_clips","arguments":{"asset_id":"a_vod","clips":[{"start":120,"end":150,"title":"He actually did it"}],"template":{"layout":"stream","facecam":{"x":0.02,"y":0.7,"w":0.22,"h":0.28},"captions":{"words":2,"look":"pop"},"credit":{"name":"Northwind","platform":"twitch"}}}}
```

## Timeline

Place, cut and arrange clips.

### add_media_clip

Place an imported asset (video, audio or image) on the timeline. Omit track_id to let the editor choose (main track if free, otherwise an overlay/audio track). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips. Default fit shows the whole source with transparent bands; use fit fill for cutaways that cover an interview, or blur for a covering blurred background.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string | yes | Asset id, from import_media or describe_project |
| `start` | number | yes | Timeline position in seconds (0..) |
| `duration` | number |  | Length in seconds; defaults to the whole source (one loop for animated images, 5 s for stills) (0.001..) |
| `fit` | "fit" \| "fill" \| "blur" |  | Picture fitting: fit (default) shows the whole image, fill covers the canvas by cropping edges, blur fits over a covering blurred copy |
| `in` | number |  | Seconds into the source where the clip begins (0..) |
| `track_id` | string |  | Track id |
| `mode` | "overwrite" \| "insert" |  | overwrite replaces what is under the clip; insert pushes later clips right |
| `volume` | number |  | Its sound's level: 1 as recorded (default), 0 silent (a cutaway over someone talking) (0..) |

Example:

```json
{"name":"add_media_clip","arguments":{"asset_id":"a_123","start":0,"duration":3.5,"in":12,"fit":"fill"}}
```

### add_slideshow

Lay pictures (or video clips) end to end as a slideshow in one call: each is on for seconds_each (or they share duration equally), filling the frame, with a slow steady Ken Burns move (a push in, a drift, a pull out, a drift back, in turn, so no two neighbors move alike) and a transition at every cut. For photo montages, recaps and runs of b-roll. It goes at start on the main track (default: after what is there), or on track_id, over whatever is there. Each picture is an ordinary clip afterwards: frame_region reframes one on what matters in it, set_transition changes a cut, trim_clip a length. For pictures cut on the music use cut_to_beats instead, then frame_region. Example: {asset_ids: ['a_1', 'a_2', 'a_3'], seconds_each: 3.5}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_ids` | string[] | yes | Pictures or videos, in the order shown (an id may repeat) |
| `start` | number |  | Timeline seconds; default the end of the track it goes on (0..) |
| `seconds_each` | number |  | Seconds each one is on; default 3 (0.2..) |
| `duration` | number |  | Instead of seconds_each: seconds for the whole slideshow, shared equally (0.5..) |
| `motion` | "ken_burns" \| "none" |  | ken_burns (default): a slow move on each; none: still |
| `transition` | "dissolve" \| "dipBlack" \| "dipWhite" \| "wipeLeft" \| "wipeRight" \| "wipeUp" \| "wipeDown" \| "circleOpen" \| "clockWipe" \| "slideLeft" \| "slideRight" \| "pushLeft" \| "pushUp" \| "zoomIn" \| "zoomOut" \| "spin" \| "blur" \| "pixelate" \| "glitch" \| "flash" \| "whipLeft" \| "whipRight" \| "zoomPunch" \| "spinBlur" \| "whipUp" \| "whipDown" \| "flip3d" \| "lumaFade" \| "filmBurn" \| "paperTear" \| "flashCut" \| "none" |  | The transition at every cut; default dissolve |
| `transition_seconds` | number |  | Seconds each transition takes; default 0.5, at most a third of the shorter picture (0.05..) |
| `fit` | "fill" \| "fit" \| "blur" |  | fill (default) covers the frame; fit shows all of each picture, with bands; blur fits it over a blurred copy of itself |
| `track_id` | string |  | Video track id; default the main track |

Example:

```json
{"name":"add_slideshow","arguments":{"asset_ids":["a_1","a_2","a_3"],"seconds_each":3.5}}
```

### add_color_clip

Add a solid color layer (backgrounds, flashes, title cards). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `color` | string | yes | CSS color: '#ff3366', '#00000080' (with alpha, see-through), 'rgba(0,0,0,0.5)', 'white' |
| `start` | number | yes | Seconds (0..) |
| `duration` | number | yes | Seconds (0.001..) |
| `track_id` | string |  | Track id |

Example:

```json
{"name":"add_color_clip","arguments":{"color":"#000000","start":8,"duration":1}}
```

### add_adjustment_clip

Add an adjustment layer: its color settings, filter and effects apply to every layer below it for its duration. Without track_id it goes over all the footage of that time and under the titles.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `start` | number | yes | Seconds (0..) |
| `duration` | number | yes | Seconds (0.001..) |
| `track_id` | string |  | Track id |

Example:

```json
{"name":"add_adjustment_clip","arguments":{"start":0,"duration":30}}
```

### edit_track

Add, change, move or delete a track. action add takes kind (and name, role); update takes track_id and what to change; move takes track_id with above_track_id or below_track_id; delete takes track_id and removes its clips too. tracks[0] in describe_project is the top: a new video track lands above the others, under the captions, and an adjustment clip grades every track below it. The main track stays at the bottom.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `action` | "add" \| "update" \| "move" \| "delete" | yes | What to do |
| `kind` | "video" \| "audio" |  | Track kind |
| `name` | string |  | New name |
| `role` | "dialog" \| "music" \| "effects" \| "ambience" \| "auto" |  | Audio tracks: the stem it is (auto clears it: judged by its files) |
| `track_id` | string |  | The track to move |
| `muted` | boolean |  | Mute the track's sound |
| `hidden` | boolean |  | Hide the track's picture |
| `locked` | boolean |  | Prevent edits |
| `volume` | number |  | Linear gain, 1 = unchanged (0..4) |
| `pan` | number |  | -1 left .. 1 right, added to each clip's pan (-1..1) |
| `solo` | boolean |  | While any track is soloed, only soloed tracks sound |
| `color` | "none" \| "red" \| "orange" \| "yellow" \| "green" \| "cyan" \| "blue" \| "purple" \| "pink" |  | Track tint; a clip label takes precedence; none clears it |
| `height` | "small" \| "normal" \| "large" |  | Row height on the timeline |
| `above_track_id` | string |  | Put it just above this track |
| `below_track_id` | string |  | Put it just below this track |

Example:

```json
{"name":"edit_track","arguments":{"action":"move","track_id":"t_grade","below_track_id":"t_captions"}}
```

### split

Cut clips at a time, or one clip at many source times. at cuts every clip there, or clip_ids; source_times (seconds into the clip's file, as a transcript or a shot list gives them) needs clip_id.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `at` | number |  | Seconds (0..) |
| `clip_ids` | string[] |  | Only these clips |
| `clip_id` | string |  | With source_times: the clip to cut |
| `source_times` | number[] |  | Source seconds |

Example:

```json
{"name":"split","arguments":{"clip_id":"c_1","source_times":[4.2,9.6]}}
```

### trim_clip

Move a clip's edge, roll the cut it shares with its neighbor, or slip its media. mode trim (default): the edge goes to `to`, ripple moving later clips with it. roll: the cut at that edge (default end) goes to `to`, one clip growing as the other shrinks, nothing else moving. slip: the clip keeps its place and length and shows its source `by` seconds later (or earlier, negative). Limited by the media and the neighbors: the answer says where it stopped and why. A detached sound is trimmed with its picture.

Move a clip's start or end edge to a time. Limited by the source media and neighbors (the answer says where it stopped and why); ripple=true shifts later clips instead of stopping at them. A picture whose sound is detached (after jl_cut) takes its sound along: the sound's same edge moves by the same amount, a J or L cut keeping its offset; trimming the audio clip itself moves the sound alone.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `edge` | "start" \| "end" |  | Which edge; trim needs it, roll defaults to end |
| `to` | number |  | trim, roll: timeline seconds the edge goes to (0..) |
| `ripple` | boolean |  | Shift later clips |
| `mode` | "trim" \| "roll" \| "slip" |  | What moves; default trim |
| `by` | number |  | slip: seconds of source, positive shows later material |

Example:

```json
{"name":"trim_clip","arguments":{"clip_id":"c_7","mode":"roll","to":8}}
```

### move_clip

Move a clip to a time, on its own track or another of its kind (track_id). By default it overwrites what is there and leaves a gap where it was. mode insert reorders instead: the gap closes and the clips from start on move later, so nothing is lost; start is then where the clip it should come before starts now. Titles and sound on the shot go with it.

Move a clip to a time and (optionally) another track of the same kind. By default it overwrites whatever is under its new position and leaves a gap where it was. mode insert reorders instead (a ripple move): the gap it leaves closes and it is inserted at start, the clips from there on moving later, so a line or a shot changes place in the cut and nothing is lost. With insert, start is a time on the timeline as it is before the move: the start of the clip it should come before, or the end of the track to go last. What sits on the moved shot (its titles, its captions, its detached sound) goes with it.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `start` | number | yes | Seconds (0..) |
| `track_id` | string |  | Destination track id |
| `mode` | "overwrite" \| "insert" |  | overwrite (default) covers what is at start and leaves a gap behind; insert closes the gap and pushes the clips from start on later |

Example:

```json
{"name":"move_clip","arguments":{"clip_id":"c_9","start":12,"mode":"insert"}}
```

### duplicate_clips

Copy clips with everything on them (effects, keys, animations, style), the first copy starting at `at` (default: right after them). The way to repeat a styled title or a lower third. A compound clip's copy shares its contents, unless unique is true.

Copy clips with everything on them (effects, keyframes, animations, style), the earliest copy starting at `at` seconds (default: right after the last of them ends), each on its own clip's track or a new track above where that is taken. Answers with the copies. The way to repeat a styled title or a lower third. A compound clip's copy plays the same nested timeline (an edit inside shows in both) unless unique is true: then it gets its own copy of the timeline, and of every compound nested in it (answered under added_compounds), a template to change with edit_compound, e.g. command replace_clip to put other footage in a styled window.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Clips to copy |
| `at` | number |  | Seconds where the earliest copy starts (0..) |
| `unique` | boolean |  | Compound clips: copy their nested timelines too (and the compounds nested in them), so each copy can change on its own (default false: shared) |

Example:

```json
{"name":"duplicate_clips","arguments":{"clip_ids":["c_window"],"at":6,"unique":true}}
```

### delete_clips

Delete clips, or everything in a stretch of the timeline. Give clip_ids, or start and end: clips crossing the stretch's edges are cut there, on every unlocked track. ripple true closes the gap, false (default) leaves it.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] |  | Clips to remove |
| `ripple` | boolean |  | Close the gaps |
| `start` | number |  | Timeline seconds, with end, instead of clip_ids (0..) |
| `end` | number |  | Timeline seconds (0..) |

Example:

```json
{"name":"delete_clips","arguments":{"start":8,"end":9.5,"ripple":true}}
```

### cut_ranges

Cut parts out of a video or audio clip and close the gaps. ranges are SOURCE seconds, the file's own, as get_transcript and preview_media give them, so one list stays right however the clip is cut. The first piece left keeps the clip's id; the others get new ones. ripple false leaves the gaps.

Remove parts of a video or audio clip. Ranges are SOURCE seconds (seconds into the clip's media file, the way silence detection and transcripts report them; describeProject lists each media clip's in/out), so one list stays valid however the clip is cut. ripple (default true) closes the gaps; a detached audio clip lined up with it is cut too. The clip keeps its id on the first piece left, its head cut or not; the other pieces get new ids. The primitive behind silence and filler removal.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or audio clip id |
| `ranges` | { start, end }[] | yes | Source ranges to remove; overlaps merge, parts outside the clip are ignored |
| `ranges[].start` | number | yes | Source seconds (0..) |
| `ranges[].end` | number | yes | Source seconds (0..) |
| `ripple` | boolean |  | Close the gaps (default true) |

Example:

```json
{"name":"cut_ranges","arguments":{"clip_id":"c_talk","ranges":[{"start":4.2,"end":7.9},{"start":15,"end":21.4}]}}
```

### close_gaps

Close empty space on a track by rippling later clips left: the gap at `at` seconds, or every gap (packing the track from 0) when `at` is left out.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `track_id` | string | yes | Track id |
| `at` | number |  | Timeline seconds inside the gap |

Example:

```json
{"name":"close_gaps","arguments":{"track_id":"t_main"}}
```

### remove_silences

Cut the silent pauses from a talking clip, closing the gaps; fillers true cuts its um, hmm and ah too. One undo step. Answers the source ranges cut and the seconds saved. Whisper does not write down "uh", so those stay. Then punch_in_cuts hides the jump cuts left behind.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or audio clip id |
| `fillers` | boolean |  | Also hear the clip and cut its filler words, in the same edit (default false) |
| `sensitivity` | number |  | 0..1, default 0.5 (0..1) |
| `min_silence` | number |  | Shortest pause to cut, seconds (default 0.4) (0..) |
| `padding` | number |  | Kept around speech, seconds (default 0.1) (0..) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"remove_silences","arguments":{"clip_id":"c_talk","fillers":true}}
```

### jl_cut

Let a shot's sound run on under the next picture (an L cut, by positive) or start before its own (a J cut, by negative), so a conversation or a scene change does not feel chopped. clip_id is a video clip that touches the next one; 0.3 to 1 s is usual, 0 makes the cut straight again. Do it once the picture's cuts are final.

J cut or L cut (a split edit) at the cut between two video clips that touch: the sound's cut moves off the picture's, the way dialog, interviews and scene changes are cut so they do not feel chopped. by is where the sound's cut goes, in seconds from the picture's cut: positive is an L cut (the outgoing clip's sound runs on under the incoming picture: a speaker finishes the thought over what they describe), negative a J cut (the incoming clip's sound starts under the outgoing picture: the next scene is heard before it is seen); 0 makes the cut straight again. 0.3 to 1 s is usual. Each clip's sound moves to an audio clip of its own (grouped with its picture), the two on one audio track, and the cut between them rolls, so both stay in sync and nothing else moves; calling it again on the same cut moves the same sound cut. The sound that grows needs that much more of its file past the cut, and the answer says where it stopped and why. The join gets a 30 ms crossfade so it does not tick (set_crossfade on the first audio clip changes it). It answers the two audio clips; preview_audio hears the join. Keep the cut clear of words: the sound that shrinks loses that much of its head or tail.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | A video clip on one side of the cut |
| `by` | number | yes | Seconds from the picture's cut to the sound's: positive an L cut (outgoing sound runs on), negative a J cut (incoming sound starts early), 0 a straight cut (-30..30) |
| `edge` | "start" \| "end" |  | Which of the clip's cuts: end (default, with the next clip) or start (with the clip before) |

Example:

```json
{"name":"jl_cut","arguments":{"clip_id":"c_7","by":0.6}}
```

### punch_in_cuts

Hide the jump cuts in a talking head by punching in: where two pieces of one shot meet with something cut out between them (after remove_silences or cut_ranges), every other piece is drawn a little larger, so each cut reads as a change of shot size instead of a jump. The standard fix for interviews, vlogs and shorts cut from one take. scale is how much larger (default 1.15: 1.1 to 1.25 reads as meant, less reads as a mistake); focus is the point of the frame that stays where it is, fractions from its top left (default {x: 0.5, y: 0.4}, where a framed face sits: put it on the eyes when the speaker is off center, as preview_frames shows). Every video clip on the main track is considered unless clip_ids names them. moments punches in on stretches you name instead (a key phrase, a reaction: the emphasis zoom of short-form edits), splitting the shot there: from the word itself to the end of its phrase, 1 to 3 s, every 4 s or more, at 1.3x unless scale says; do the cuts first, then the moments. Calling again starts from each piece's own framing, so it never compounds, and after more cuts it evens the pattern out; off: true removes the punch-ins. Framing that is keyed (auto_reframe, a frame_region move, tracking) is scaled key by key, so frame the take first and punch in after; a piece reframed since its punch-in keeps the new framing as its own. A cutaway over a cut hides it too: punch in where there is none.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] |  | Video clips to consider; default every video clip on the main track |
| `scale` | number |  | How much larger the punched-in pieces are; default 1.15 (1.02..2) |
| `focus` | { x, y } |  | The point of the frame that stays where it is; default {x: 0.5, y: 0.4} |
| `focus.x` | number | yes | Across the frame, 0 left to 1 right (0..1) |
| `focus.y` | number | yes | Down the frame, 0 top to 1 bottom (0..1) |
| `moments` | { start, end }[] |  | Punch in on these stretches of the main track instead of at its jump cuts |
| `moments[].start` | number | yes | Timeline seconds it goes in, on the word (0..) |
| `moments[].end` | number | yes | Timeline seconds it goes back out (0..) |
| `off` | boolean |  | Remove the punch-ins instead |

Example:

```json
{"name":"punch_in_cuts","arguments":{"scale":1.15,"focus":{"x":0.5,"y":0.38}}}
```

### switch_angles

Multicam: cut between camera angles of one moment (two cameras on an interview, a wide and a close shot of a talk, a screen and a face). The angles are clips of the same event stacked on different video tracks and already in sync: sync_audio lines a second camera up with the first by their sound, or by a known offset. The first of angles shows until the first cut; each cut's angle shows from its at on. Nothing is split: each angle keeps its place, and the switch is an opacity key that holds (describe_project shows them), so sync cannot slip and calling again with other cuts replaces the program (cuts [] shows the first angle throughout). sound_from keeps one clip's sound, an angle's or a separate recording's (an audio clip), and mutes the other angles; without it the sound is left as it is, and the answer says when more than one angle is heard. Switch a few frames before a new speaker starts (get_transcript has the words' times), hold the wide shot while people talk over each other, and keep switches more than 1.5 s apart. Example: {angles: ['c_wide', 'c_close'], cuts: [{at: 4.2, angle: 'c_close'}, {at: 9.6, angle: 'c_wide'}], sound_from: 'c_wide'}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `angles` | string[] | yes | The angle clips, two or more, on different video tracks; the first shows until the first cut |
| `cuts` | { at, angle }[] | yes | The switches, in any order; [] shows the first angle throughout |
| `cuts[].at` | number | yes | Timeline seconds the angle takes over (0..) |
| `cuts[].angle` | string | yes | The clip id of the angle to show from then |
| `sound_from` | string |  | The one clip whose sound is kept: an angle, or an audio clip (a recorder's); the other angles are muted |

Example:

```json
{"name":"switch_angles","arguments":{"angles":["c_wide","c_close"],"cuts":[{"at":4.2,"angle":"c_close"},{"at":9.6,"angle":"c_wide"}],"sound_from":"c_wide"}}
```

### set_clip

Turn clips off and on, name them, color their label, or group them so they move together. An off clip stays on the timeline and is left out of preview and export.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Clip ids |
| `enabled` | boolean |  | false: off, skipped by preview and export; true: on |
| `name` | string |  | The name, up to 120 characters; empty clears it |
| `label` | "red" \| "orange" \| "yellow" \| "green" \| "cyan" \| "blue" \| "purple" \| "pink" \| "none" |  | A label color, or none |
| `group` | boolean |  | true: group the clips (two or more); false: break up their groups |

Example:

```json
{"name":"set_clip","arguments":{"clip_ids":["c_4","c_5"],"group":true,"label":"blue"}}
```

### transform_group

Move, scale or turn a group as one, keeping its layout: a lower third, an end card, a boxed title. Give group_id (describe_project names it) or clip_ids. x and y are offsets in fractions of the canvas (y -0.1 moves it up), scale multiplies its size, rotation is in degrees. at keys the change at that second.

Move, scale and rotate visual group members about their combined bounds in canvas pixels, preserving their arrangement. Audio members stay unchanged. Specify group_id or clip_ids. at creates keys for every member transform at timeline seconds; omitted, evaluate at the latest member start and update existing keyed paths there. Times outside a member clamp to its first or last frame. One undo step.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `group_id` | string |  | Existing group id; use this or clip_ids |
| `clip_ids` | string[] |  | Explicit members; at least two visuals |
| `x` | number |  | Horizontal offset as a fraction of canvas width; default 0 |
| `y` | number |  | Vertical offset as a fraction of canvas height; default 0 |
| `scale` | number |  | Uniform multiplier about the group center; default 1 (0.01..) |
| `rotation` | number |  | Clockwise rotation offset in degrees; default 0 |
| `at` | number |  | Timeline seconds to key every member; clamped to each member span (0..) |

Example:

```json
{"name":"transform_group","arguments":{"group_id":"g_1","y":-0.1,"scale":1.2}}
```

### edit_compound

Edit inside a compound clip, or make, break apart or rename one. A compound is a nested timeline that plays as one clip. action run (default) runs an editing command inside compound_id (batch works; clip ids and times are the compound's own), and every clip that plays it shows the change. create nests clip_ids; break puts clip_id's contents back on the timeline; rename names compound_id. describe_project lists compounds.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `compound_id` | string |  | Compound id |
| `command` | string |  | Command to run inside, e.g. move_clip or set_param |
| `args` | object |  | That command's arguments |
| `action` | "run" \| "create" \| "break" \| "rename" |  | Default run |
| `clip_ids` | string[] |  | create: the clips to nest |
| `clip_id` | string |  | break: the compound clip |
| `name` | string |  | create, rename: the name |

Example:

```json
{"name":"edit_compound","arguments":{"action":"create","clip_ids":["c_1","c_2"],"name":"Window"}}
```

### batch

Run many edits in one call and one undo step, all or nothing. commands is a list of {command, args}. In args, $1 is the clip step 1 added, $2.2 the second clip step 2 added, $2.track the track it added. Not for tools that listen, render or look (captions, voiceover, music, ducking, previews, checks, exports): call those on their own.

Run several editing commands in order as one edit (one undo step), all or nothing: set_animation on many clips, a whole title sequence. Not the tools that listen, render, look or take a while (duck_under_speech, generate_music, auto_captions, add_voiceover, add_sound_effect, import_media, previews, checks, export): call those on their own. Each step sees what the steps before it did; a failing step names its number and nothing changes. A step can name what an earlier step added: "$2" is the first clip step 2 added, "$2.2" its second, "$2.track" the track it added (steps count from 1), wherever args take an id, e.g. [{command: 'add_text', args: {text: 'SALE', start: 1, duration: 2}}, {command: 'set_animation', args: {clip_id: '$1', slot: 'in', type: 'pop'}}].

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `commands` | { command, args }[] | yes | The steps, in order |
| `commands[].command` | string | yes | Command name, e.g. set_animation |
| `commands[].args` | object |  | That command's arguments |
| `quiet` | boolean |  | Answer only the ids of the clips added, changed and removed, with any notes; additions follow step order and added_by_step maps adding step numbers to their ids (every command a batch takes accepts it on its own too) |

Example:

```json
{"name":"batch","arguments":{"commands":[{"command":"add_text","args":{"text":"SALE","start":1,"duration":2,"role":"headline"}},{"command":"set_animation","args":{"clip_id":"$1","slot":"in","type":"pop","duration":0.4}},{"command":"set_animation","args":{"clip_id":"$1","slot":"out","type":"fade","duration":0.3}}]}}
```

### undo

Undo the last edits, or redo them. Answers what that changed back.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `steps` | integer |  | How many edits; default 1 (1..100) |
| `redo` | boolean |  | true: redo undone edits instead |

Example:

```json
{"name":"undo","arguments":{"steps":2}}
```

## Voice

Write, voice, check and fix a voiceover.

### add_voiceover

Speak a script and place it on the timeline with captions, each line at its real length. lines is a list of {text}; a line can also take at (start it there), caption (how it is written), voice, pace and pause_after. read_as narration, ad or social sets the speed; caption_words 2 or 3 makes a short's pop captions. Answers where each line landed. Help topic voiceover is the guide.

Narrate a script, directed: every line is read on this computer (Kokoro), whole, and placed after the one before at its real length on a new Voiceover track, with a caption for each timed to its voice (or, with caption_words 1-3, captions a few words at a time, each word timed to the voice for the spoken-word highlight: caption_clips per line), as one undo step with its speech files. Pace: each line lands on its words a second over its speech (first word to last; the reader's pauses at commas and sentence ends in, its pause marks out, so a beat written into a line never makes its words faster): read_as narration (2.3-2.8, the default), ad (2.6-3.1) or social (2.8-3.4), moved half a word down by pace slow (and then never read faster than speed 1) or up by fast, or words_per_second [lowest, highest], per call or per line, held as given whatever the pace, except that a band never rushes long words: one whose top would say the line faster than 5 syllables a second moves down until it does not (seven syllables in three words read 1.64-2.14, not 2.3-2.8), and pace_note says so; with no speed given, each line is read, measured and read again at the speed that lands it (up to three reads; the audio is never stretched). A speed given is kept as given. Direct each line: a voice of its own (several speakers in one call), at (a timeline time, such as a beat or a cut; later lines follow it), pause_after (seconds before the next line; by default the line's ending sets it: 0.4 after a sentence, 0.1 after a comma, 0.6 after an ellipsis, 0.8 after a paragraph), pace slow or fast. Pauses inside a line are written in it: [pause] (0.5 s), [pause 0.4], [pause 300ms], [beat] (1 s) or <break time="0.4s"/>; the voice's own pause there is lengthened, so the sentence keeps its intonation, and the caption never shows the mark. A word cannot be marked for emphasis (the voice model has no such control; *word* stars are dropped, with a note): write it last in its phrase, where English puts the main stress, or [pause 0.2] before it. pronounce respells words for the voice only ({"MCP": "M C P", "OpenFrame": "Open Frame"}); captions keep the words as written. The natural finish (default) makes it sit like a recorded read: pauses at commas and sentence ends a reader's length, a low cut and a little presence, every line at one loudness, room tone under the pauses, faded edges, the voice compressor and a touch of room. Answers each line's start and end (placed frame bounds), seconds (the speech file's length), voice, speed, words_per_second (over its speech) and target_words_per_second, and clip ids: cut the footage to them, then review_voiceover to hear it back. Voices: af_heart, af_bella, af_nicole, bf_emma, am_michael, am_fenrir, am_puck, af_aoede, af_kore, af_sarah, bm_george, bm_fable, bf_isabella. The first use downloads the speech model (about 325 MB at quality best); a read takes about a second with WebGPU, several on a CPU.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `lines` | { text, caption, at, voice, speed, words_per_second, read_as, pause_after, paragraph, pace }[] | yes | The script, one sentence or two per line (a breath each) |
| `lines[].text` | string | yes | Words to say and show, with pause marks: [pause], [pause 0.4], [pause 300ms], [beat], <break time="0.4s"/> |
| `lines[].caption` | string |  | What the caption shows instead, when it should differ from the words spoken (20% off for 'twenty percent off', a URL) |
| `lines[].at` | number |  | Timeline seconds this line starts (a beat, a cut); later lines follow it; default after the line before. A line the one before runs past starts where that one ends, and a note says so (0..) |
| `lines[].voice` | string |  | This line's voice (another speaker); default the call's |
| `lines[].speed` | number |  | This line's speed, kept as given; default the call's, or chosen to land on its words a second (0.5..2) |
| `lines[].words_per_second` | number[] |  | This line's [lowest, highest] words a second; default the call's |
| `lines[].read_as` | "narration" \| "ad" \| "social" |  | This line's kind of read (narration, ad or social), whose band it lands on: another speaker's brisk radio call among narration; default the call's |
| `lines[].pause_after` | number |  | Seconds of silence before the next line (overrides gap and the line's ending) (0..10) |
| `lines[].paragraph` | boolean |  | This line ends a paragraph: 0.8 s before the next |
| `lines[].pace` | "slow" \| "normal" \| "fast" |  | The pace the line is meant to have, kept with it: slow (an end-card tagline, a dramatic beat) or fast moves its kind's words a second half a word down or up, for the read and the review, and a slow line is read no faster than speed 1; a words_per_second given wins over it (default normal) |
| `voice` | string |  | Voice id, or a blend of voices' styles ("af_heart:60,af_bella:40"); default af_heart, the most natural |
| `read_as` | "narration" \| "ad" \| "social" |  | The kind of read, whose words a second lines land on: narration 2.3-2.8, ad 2.6-3.1, social 2.8-3.4 (default narration) |
| `words_per_second` | number[] |  | [lowest, highest] words a second over each line's speech, first word to last, its pause marks out (narration [2.3, 2.8]); held exactly as given, whatever the pace; the speed is chosen to land on it |
| `speed` | number |  | Every line's speed, kept as given (1 is the model's own pace, about 4.6 syllables a second); default: chosen per line to land on its words a second (0.5..2) |
| `pronounce` | object |  | Words respelled for the voice only (whole words, case as written), each to the text the voice reads: {"MCP": "M C P", "OpenFrame": "Open Frame"} |
| `start` | number |  | Seconds the first line starts, default 0 (0..) |
| `gap` | number |  | Seconds between every pair of lines, instead of each line's ending choosing (0..) |
| `quality` | "best" \| "draft" |  | best: full-precision weights (default; on WebGPU, or on the CPU about as fast as draft); draft: 8-bit weights, a quarter of the download |
| `finish` | "natural" \| "clean" \| "raw" |  | natural (default): a recorded read's pauses, EQ, one loudness, room tone, the voice compressor and a touch of room; clean: one loudness and faded edges, nothing added; raw: the model's read, trimmed |
| `captions` | boolean |  | A caption per line (default true) |
| `caption_words` | integer |  | Caption each line this many words at a time (1-3; 2 or 3 for a short's pop captions) instead of one caption a line: each word timed to the voice (heard by Whisper, its start fitted to the voice's own start and pauses), its times kept for the spoken-word highlight (caption_style.highlight); a retake captions its line the same way (1..3) |
| `enhance` | boolean |  | Even out each voice with the Enhance voice compressor (default true; finish raw has none) |
| `caption_look` | "classic" \| "yellow" \| "boxed" \| "pop" \| "neon" \| "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "clean" \| "marker" \| "minimal" |  | The captions' look, as set_caption_look takes it; caption_style and caption_y go over it |
| `caption_style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The captions' style, as a title's style takes it; its fields are add_text's style (help add_text) |
| `caption_y` | number |  | Captions' vertical offset from center, canvas fraction (default 0.36, or 0.05 on a tall canvas, above the apps' captions and buttons) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"add_voiceover","arguments":{"lines":[{"text":"Meet OpenFrame. [pause 0.4] The video editor that runs on your own computer."},{"text":"Every edit is a tool an agent can call,","voice":"am_michael"},{"text":"so a whole film can be made by asking.","voice":"am_michael","pause_after":0.8},{"text":"Free. [beat] Open source. Yours.","at":12,"caption":"Free, open source, yours.","pace":"slow"}],"voice":"af_heart","read_as":"ad","pronounce":{"OpenFrame":"Open Frame"}}}
```

### review_voiceover

Listen back to voiceover lines and check them: each is heard against its script and measured for pace, silence, loudness, pitch and its margin over the music. Answers a verdict a line, with the tool and arguments that fix it. Run it after every add_voiceover and retake_voiceover.

Listen back to voiceover lines on this computer: Whisper hears each voice clip and compares it with its script word by word (a misread name or a skipped word shows, with where), and each line is measured: its pace (sign-offs of up to three words are not paced; otherwise words and syllables a second over its speech, first word to last with its pause marks out, as it was read: pause_marks_out says how many seconds; and over its clip) against the words a second it was read to (narration 2.3-2.8 unless add_voiceover was given read_as or words_per_second; pace slow or fast moves a kind's band, never a words_per_second given; any band moves down for long words, as the speed was chosen, so its top says at most 5 syllables a second), the silence before and after it and its longest pause, its loudness and true peak as mixed, its pitch (median and range in semitones; under 3 sounds flat) and how far it sits over the music under it in the line window (this line alone, its first word to its last; at least 8, 10-15 for a promo). Each line ends with a verdict: ok when nothing fails, otherwise what to fix, with fixes: the tool and arguments for each problem (retake_voiceover with a pronunciation or words_per_second, set_param volume, duck_under_speech min_line_lu, trim_clip). advice holds notes that do not fail the line: a pace within a tenth of its band, a speed already chosen that the voice could not bring nearer, short words drawn out. A line that differs from its script is heard again by a larger Whisper (small, downloaded once, about 250 MB) before the voice is blamed, a word heard that is not in the script too (Whisper hears "you" in a breath): each difference says likely recognizer (heard right the second time: no retake, a note says so) or voice, and heard_again has what it heard; minor marks a short word a letter off, which passes. match is the share of words heard as written, a word heard that is not in the script counting against it, so it is under 1 whenever a difference is listed. A misread word gets a respelling as it sounds (does as duz, home as hohm, MCP as M C P); one already respelled, or with nothing that reads differently, gets a slower read and the advice to reword. The summary counts lines ok, to fix and with advice; gives the lines' words a second (lowest, median, highest), the script's words a second with the gaps between lines in (lower than the lines'), the lines' margins over the music and the loudness spread across lines. Lines short of their margin over a music track get one fix in summary.fixes: duck_under_speech on that track (track_id, every piece of the song as one bed), each line pointing at it. detail summary (the default) gives each line its verdict (ok, or to fix: the problems are in its fixes), fixes, advice, words a second against its band, loudness and margin over the music, and what was heard only where it differs from the script; detail full adds every measure (syllables, the clip window, silences, true peak, pitch). Nothing is edited. The first use downloads Whisper (about 80 MB); each line takes a second or two.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] |  | Voice clips to hear (add_voiceover's voice_clip ids); default every voiceover line |
| `music` | boolean |  | Measure each line's margin over the music tracks under it (default true) |
| `recheck` | boolean |  | Hear a line with a difference again with a larger Whisper model (small, 249 MB downloaded once), to say whether the recognizer or the voice is wrong (default true) |
| `detail` | "summary" \| "full" |  | summary (default): each line's verdict and what decides it; full: every measure of every line |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"review_voiceover","arguments":{}}
```

### retake_voiceover

Read one voiceover line again and put it in the line's place. Give what should change (text, voice, pronounce, pace, words_per_second or speed): the same input reads the same way. ripple true moves the later lines when the new take is longer. Its caption and the music's dip follow.

Read one voiceover line again and put it in the line's place, as one undo step: new text (with pause marks), a voice, words_per_second (held as given over any pace the line keeps, moved down only so long words are not said faster than 5 syllables a second: pace_note says so) or read_as (the speed is then chosen by reading and measuring, as add_voiceover does, pause marks out of the pace), a speed (kept as given) or pronunciations (the pronounce fix review_voiceover suggests). With none of these, a line whose speed was chosen is landed on its words a second again, and a line read at a speed given keeps it. The voice model reads the same input the same way every time, so change something. The clip keeps its id, start and settings; its caption takes the new words and length (a line captioned a few words at a time, caption_words, is captioned so again, timed to the new take: caption_clips); the old take leaves the media library. A longer take must fit before the next line unless ripple is true, which moves the lines and captions after it by the difference (the picture stays). Answers the line's new start, end, seconds, voice, speed, words_per_second (over its speech) and target_words_per_second; when the speed was chosen, speed_chosen is true and a note says how many reads it took. Music that duck_under_speech dipped under the line (or under the lines a ripple moved) is dipped again under the new take as it was asked, in the same undo step: ducking lists each, with the voice's margin over it now; music whose volume keys were edited by hand since is left alone and a note says so.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The voice clip (add_voiceover's voice_clip) |
| `text` | string |  | New words, with pause marks; default the line's own |
| `caption` | string |  | What the caption shows, when it should differ from the words; default the new text as written |
| `voice` | string |  | Voice id (list_catalog section voices), or a blend ("af_heart:60,af_bella:40"); default af_heart |
| `read_as` | "narration" \| "ad" \| "social" |  | The kind of read, whose words a second lines land on: narration 2.3-2.8, ad 2.6-3.1, social 2.8-3.4 (default narration) |
| `words_per_second` | number[] |  | [lowest, highest] words a second over the line's speech; default the line's own |
| `speed` | number |  | Kept as given; default the line's own speed, or chosen again when it was chosen (0.5..2) |
| `pronounce` | object |  | Words respelled for the voice, replacing the line's own map ({} clears it) |
| `quality` | "best" \| "draft" |  | best: full-precision weights (default; on WebGPU, or on the CPU about as fast as draft); draft: 8-bit weights, a quarter of the download |
| `finish` | "natural" \| "clean" \| "raw" |  | natural (default): a recorded read's pauses, EQ, one loudness, room tone, the voice compressor and a touch of room; clean: one loudness and faded edges, nothing added; raw: the model's read, trimmed |
| `pace` | "slow" \| "normal" \| "fast" |  | The pace the line is meant to have; default the line's own |
| `ripple` | boolean |  | Move the lines and captions after it by the change in length (default false) |
| `caption_words` | integer |  | Caption the line this many words at a time (1-3), each word timed to the new take, or 0 for one caption for the line; default as the line was captioned (0..3) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"retake_voiceover","arguments":{"clip_id":"c_vo2","pronounce":{"MCP":"M C P"},"words_per_second":[2.3,2.8],"ripple":true}}
```

## Music and beats

Compose a score or read a song, cut the picture on it, fit it to the length.

### generate_music

Compose, render and place original music fitted to a length, or to sections that land on given seconds. Made on this computer, royalty-free, about 10-15 s for a minute. sections names the form ({name: "drop", at: 8}, {name: "outro", end_at: 56}; intro, verse, build, drop, breakdown, outro) and the tempo bends to land them. Answers the cue sheet in timeline seconds: bpm, bars, sections, drops, final_hit, cut_points, and the clip. plan_only answers it without making anything: try a form, then call again with the seed it names. For a bed under talk: no drop, fx false. The same arguments and seed give the same music.

Compose and render an original, royalty-free score on this computer (no samples, nothing downloaded; about 10-15 s for a minute of music), imported as a WAV and placed on an audio track. The same arguments and seed give the same music. Styles: launch (Product launch: modern electronic, driving: four on the floor, pumping supersaw pad, sub bass, arp and a bright hook; 120 BPM); cinematic (Cinematic: big and swelling: string ostinato, legato strings and horns, choir, taiko and big hits, long hall reverb; 90 BPM); corporate (Upbeat corporate: bright and positive: piano eighths, plucked guitar strums, glockenspiel hook, claps, shaker and an eighth-note bass; 116 BPM); lofi (Lo-fi chill: laid back: swung boom-bap drums, Rhodes sevenths and ninths, round bass, sparse melody, vinyl crackle and tape wow; 80 BPM); ambient (Ambient: calm and spacious: evolving pads, glassy bells, a sub drone and a soft pulse, long hall reverb; 92 BPM). Give a length, or sections to fit the edit: [{name: "intro", bars: 4}, {name: "build", bars: 4}, {name: "drop", at: 8}, {name: "breakdown", bars: 4}, {name: "drop"}, {name: "outro", end_at: 56}]; names set what plays (intro, verse, build, drop/chorus/climax, breakdown/bridge, outro); times (at, end_at, seconds, length) land on bar lines by nudging the tempo (at most max_nudge), and fit says how close each came. Mastered to loudness (-14 LUFS) with the true peak under -1 dBTP. ending ring lets the final chord ring out over the last section (an outro: the final hit lands on its first beat, the end card's moment); stop ends on a short hit. stems also imports drums, bass, harmony and lead (they add up to the mix); place stems puts those on four grouped tracks instead of the mix. Answers the cue sheet in timeline seconds: bpm, key, chords, the beat and bar lengths with counts of each (detail full lists every bar and beat), the sections, the drops, final_hit, breaths (silences before drops), cut_points (drop, section, phrase, bar), fit, measured loudness and spectrum, the new asset and clip ids. markers adds analyze_music's markers. plan_only answers the same cue sheet without rendering: plan first, then generate with the seed it names. Placing and marking is one undo step (the files stay in the media); it cannot go in batch.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `style` | "launch" \| "cinematic" \| "corporate" \| "lofi" \| "ambient" | yes | launch (product launch: electronic, driving), cinematic (big, swelling), corporate (upbeat corporate), lofi (lo-fi chill), ambient |
| `bpm` | number |  | Tempo; default the style's (launch 120, cinematic 90, corporate 116, lofi 80, ambient 92) (40..220) |
| `key` | string |  | The tonic, such as A, F# or Bb; Am or A minor also sets the mode (default the style's) |
| `mode` | "major" \| "minor" \| "dorian" \| "mixolydian" \| "lydian" \| "phrygian" \| "harmonic_minor" |  | major, minor, dorian, mixolydian, lydian, phrygian or harmonic_minor (default the style's) |
| `length` | number |  | Seconds in all, when no sections are given: the style's form is fitted to it (default 60, at most 300) (2..300) |
| `sections` | { name, bars, seconds, at, end_at, energy, seed }[] |  | The form, in order; any mix of bars, seconds and fixed times |
| `sections[].name` | string | yes | intro, verse, build, drop (or chorus, climax), breakdown (or bridge), outro, or any name (its energy then decides) |
| `sections[].bars` | integer |  | Its length in bars of 4 beats (1..128) |
| `sections[].seconds` | number |  | Its length in seconds instead, rounded to whole bars (0.5..) |
| `sections[].at` | number |  | Seconds into the music where it must start (a drop at the edit's climax) (0..) |
| `sections[].end_at` | number |  | Seconds into the music where it must end (the outro at the video's end) (0.5..) |
| `sections[].energy` | number |  | How full and loud, 0..1 (default by name: drop 1, build 0.65, verse 0.5, breakdown 0.35, intro and outro 0.3) (0..1) |
| `sections[].seed` | integer |  | Regenerate only this section's drums, fills and touches with another seed (0..) |
| `seed` | integer |  | The same seed and arguments give the same music; default a new one, answered (0..) |
| `ending` | "ring" \| "stop" |  | ring (default): the final chord rings out over the last section; stop: a short final hit, then silence |
| `fx` | boolean |  | Risers, impacts, reverse cymbals and braams into and on the drops (default true) |
| `max_nudge` | number |  | How far the tempo may move to land asked-for times on bar lines, a fraction (default 0.06) (0..0.2) |
| `start` | number |  | Timeline seconds the music starts at (default 0); the answer's times include it (0..) |
| `detail` | "summary" \| "full" |  | summary (default): the bars and beats as counts on the even grid (bar n at start + n x bar); full: every bar and beat listed |
| `brightness` | number |  | The master's tilt about 1 kHz: 1 lifts the highs 6 dB from 3 kHz and lowers the lows 3 dB under 300 Hz, -1 the other way (darker, under a busy voice), loudness and true peak held; default the style's (launch 0.4, the rest 0) (-1..1) |
| `loudness` | number |  | Integrated loudness to master to, LUFS (default -14, online video) (-30..-8) |
| `stems` | boolean |  | Also import the drums, bass, harmony and lead stems (default false) |
| `place` | "mix" \| "stems" \| "none" |  | mix (default): the mix on an audio track at start; stems: the four stems on four grouped tracks; none: import only |
| `markers` | "beats" \| "bars" \| "phrases" \| "sections" \| "drop"[] |  | Markers to add, as analyze_music names them: beats (Beat), bars (Bar), phrases (Phrase), sections (each by name), drop (Drop) |
| `name` | string |  | The media's name (default style, tempo, key and seed) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `plan_only` | boolean |  | Answer the cue sheet without making the music |

Example:

```json
{"name":"generate_music","arguments":{"style":"launch","key":"Am","sections":[{"name":"intro","bars":2},{"name":"build","bars":2},{"name":"drop","at":8},{"name":"breakdown","bars":4},{"name":"build","bars":2},{"name":"drop","bars":8},{"name":"outro","end_at":56}],"seed":7,"stems":true,"markers":["bars","drop"]}}
```

### analyze_music

Hear a song: its tempo, bars, sections and drops in timeline seconds, placed as markers when asked. Then cut_to_beats, add_beat_hits and fit_music work from them. confidence says how sure it is. When it is wrong, or you know the song, correct: true keeps your bpm, first_downbeat and cues (in the file's own seconds) as the song's grid without listening again; without correct they are hints for this one reading. The markers follow the clip through later edits. Example: {"clip_id": "c_3", "markers": ["bars", "drop"]}.

Read a music clip's structure on this computer, as Final Cut's beat grid shows it (song parts, bars, beats), to cut to. It answers bpm; grid, the beats as an even grid (first_beat, beat_seconds, bar_seconds, and off_grid: the beats more than 25 ms off it); downbeats (each bar's first beat, 4 beats a bar, from the whole song's kick, backbeat, chords and parts); phrases (every 4 bars); sections, each {start, end, label, energy} with label intro, verse, build, drop, breakdown or outro and energy 0..1 (1 the loudest part); drops (every qualifying rise after a dip) and drop (the biggest the clip plays, or null); counts of beats, bars, phrases and hits. detail full also lists every beat (beats), each beat's energy 0..1 (beat_energy) and hits (strong onsets on or off the beat: drum hits, stabs), about 2-3 KB a minute of music. Sections may be as short as two bars and their bounds follow bars or phrases. The whole music file is read (once; the reading is kept for every clip of it) and placed through the clip's in-point, speed and position, so a trimmed clip keeps the file's bar phase and drops; source says what was read. All times are TIMELINE seconds, inside the clip. confidence (0..1) says how sure the tempo, the bar lines and the sections are, with a note naming the hint to give when one is low. When one tempo does not hold (a tempo change, a climb, a live player), tempo_changes lists each tempo and where it starts, bpm is the longest one's, and the grid fits only that stretch: cut on Beat markers or detail full's beats, which follow every tempo. When the music's structure is known (a cue sheet, the composer's notes), give it in the file's own seconds: bpm, first_downbeat (a bar's first beat) and cues (each part's start and label) replace what would be detected. markers also drops markers: beats (label Beat), bars (Bar), phrases (Phrase), sections (each by name), drop (a Drop marker for every drop), one undo step; they follow the clip through moves, trims, splits and speed changes (a second the clip no longer plays loses its marker), and a second reading replaces the clip's own markers of those kinds instead of adding to them; cut_to_beats then cuts on them (grid bars or phrases), add_beat_hits hits them (marker_label Bar or Drop) and fit_music moves the drop. bpm is the tempo as the clip plays it (file_bpm, the file's own, when it is sped up). When the reading is wrong for good (bars between the kicks, a drop missed), correct keeps the right grid with the file, and every later reading uses it. Example: {"clip_id": "c_3", "markers": ["bars", "drop"]}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The music clip (audio, or a video with sound) |
| `markers` | "beats" \| "bars" \| "phrases" \| "sections" \| "drop"[] |  | Kinds of markers to add (default none) |
| `bpm` | number |  | The tempo, when known: beats are tracked at it (40..240) |
| `first_downbeat` | number |  | A bar's first beat, in the music file's own seconds (0 for a score that starts on a bar): sets where bars start; with bpm, the whole grid (0..) |
| `cues` | { at, label }[] |  | The parts, when known, in the music file's own seconds: each starts at its at and runs to the next; a drop cue after another part is a drop. [{at: 0, label: 'intro'}, {at: 4, label: 'build'}, {at: 8, label: 'drop'}, {at: 32, label: 'breakdown'}, {at: 36, label: 'drop'}, {at: 48, label: 'outro'}] |
| `cues[].at` | number | yes | Source seconds the part starts (0..) |
| `cues[].label` | "intro" \| "verse" \| "build" \| "drop" \| "breakdown" \| "outro" | yes | What the part is |
| `detail` | "summary" \| "full" |  | summary (default): the grid, bars, phrases, parts and drops with counts; full: also every beat, hit and beat's energy |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `correct` | boolean |  | Keep the given bpm, first_downbeat and cues as the song's grid, without listening |

Example:

```json
{"name":"analyze_music","arguments":{"clip_id":"c_3","correct":true,"bpm":128,"first_downbeat":0.12,"cues":[{"at":0,"label":"intro"},{"at":7.62,"label":"build"},{"at":15.12,"label":"drop"}],"markers":["bars","drop"]}}
```

### cut_music

Take whole bars out of a song without a click, or play them again (repeat) to make it longer. from and to are the music file's own seconds, moved to its nearest bar lines (snap). The song needs a grid: analyze_music it first.

Cut bars out of a song and join it without a click: from and to are the music file's seconds (as cut_ranges takes them), each moved to the song's nearest bar line (snap beat: beat; none: as given) from its grid (analyze_music reads it, or keeps the one you give with correct), the stretch removed and the gap closed. The piece after plays on exactly whole bars later in the file, so the beat runs on, and the two pieces meet with a short equal-power crossfade that ends on the downbeat (crossfade, default 0.03 s; 0 for a butt cut, which plays a few milliseconds of near-silence at the join). The answer's note says the file seconds cut and where the pieces meet; preview_audio's edges then measure the join. repeat n plays the bars from-to n more times right after they play instead of cutting them (a loop: the song grows by whole bars, its later part and every clip after it on its track playing that much later, each jump back joined as a cut's is): to land a final hit later, or to fill a longer cut. Example: {"clip_id": "c_3", "from": 14, "to": 30}; four bars at 120 BPM played twice: {"clip_id": "c_3", "from": 8, "to": 16, "repeat": 1}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The song's audio clip |
| `from` | number | yes | File seconds to cut from (moved to the nearest bar line) (0..) |
| `to` | number | yes | File seconds to cut to (moved to the nearest bar line) (0..) |
| `snap` | "bar" \| "beat" \| "none" |  | Where from and to land: bar (default), beat, or none (as given) |
| `crossfade` | number |  | Seconds the pieces crossfade over, ending at the cut (default 0.03; 0 a butt cut) (0..2) |
| `repeat` | number |  | Play from-to this many more times right after it instead of cutting it (1 plays those bars twice), 1 to 16 (1..16) |

Example:

```json
{"name":"cut_music","arguments":{"clip_id":"c_3","from":14,"to":30}}
```

### fit_music

Fit a song to the cut. drop_at slides it so its drop plays at that second. end finishes it with the picture (video, default) or on the last beat or bar before the picture's end, and end_at at a time you choose, fading out over fade_out seconds (default 1).

Fit a music clip to the cut. With drop_at, first slide the music so its drop plays at drop_at (timeline seconds): drop is where the drop plays now (analyze_music's drop; default the Drop marker on the clip), anything that would fall before 0 is cut off, and its Beat, Bar, Phrase and section markers move with it. Then end it with the picture (end video, default), on the last Beat or Bar marker before the picture ends (end beat or bar), or at end_at, fading out over fade_out seconds (default 1). trim_picture cuts the picture there too, so both stop together. Align the drop before cut_to_beats: the cuts follow the markers. Example: {"clip_id": "c_2", "drop_at": 4.0, "end": "bar", "fade_out": 1.5}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The music clip (audio, or a video's sound) |
| `drop_at` | number |  | Timeline seconds the drop should land on (0..) |
| `drop` | number |  | Timeline seconds where the drop plays now (default the Drop marker on the clip) (0..) |
| `end` | "video" \| "beat" \| "bar" |  | Where the music ends: video (the picture's end, default), beat or bar (the last Beat or Bar marker before it) |
| `end_at` | number |  | Timeline seconds to end at instead (0..) |
| `fade_out` | number |  | Seconds of fade-out (default 1) (0..30) |
| `fade_in` | number |  | Seconds of fade-in (default unchanged) (0..30) |
| `trim_picture` | boolean |  | Also cut the picture (every video track) at the music's end |

Example:

```json
{"name":"fit_music","arguments":{"clip_id":"c_3","drop_at":8.4,"end":"bar","fade_out":1.5}}
```

### cut_to_beats

Cut a montage to the music in one call: lay shots end to end on the main track so every cut lands on the beat grid. The grid is the Beat markers (from analyze_music with markers ["beats"]), Bar or Phrase markers (grid bars or phrases, from analyze_music with markers ["bars"] or ["phrases"]), or beats: your own timeline seconds. Each shot lasts `every` grid steps (default 2 beats, or 1 bar or phrase), or the steps in `pattern` in turn ([4, 4, 2, 2, 1, 1] speeds up), or its own `beats`. The first shot starts at `start`; when no grid point is there, the first one after it counts as beat one, so an intro stays inside the first shot. A shot reads its media from `in` (default: where the last shot of the same file ended, so one long clip gives many different shots), slid back inside the file if it would run past the end; media too short for its slot ends on an earlier grid point. Stops when the shots or the grid run out, or at `end` (an explicit end is also the final boundary, so the last shot can cover the score's ring-out); clips already there are overwritten. Video shots are muted (mute false keeps their sound). An action edit puts the moment of contact on the beat rather than the cut: give hit instead of in, the source second a ball is struck or a foot lands (preview_media with shots lists each shot's impacts), and the shot starts as much earlier as it needs. Example: {"media": [{"asset_id": "a_1"}, {"asset_id": "a_2", "in": 3}, {"asset_id": "a_1", "hit": 21.4, "beats": 4}], "pattern": [2, 2, 1, 1]}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `media` | { asset_id, in, beats, hit, hit_beat, speed }[] | yes | The shots in order; the same asset may appear many times |
| `media[].asset_id` | string | yes | Video or picture asset id (import_media) |
| `media[].in` | number |  | Source seconds the shot starts at (default: where this media's previous shot ended, else 0) (0..) |
| `media[].beats` | integer |  | Grid steps this shot lasts, overriding pattern and every (1..) |
| `media[].hit` | number |  | Instead of in: the source second that lands on a grid point inside the shot (0..) |
| `media[].hit_beat` | integer |  | The grid point hit lands on, counted from the shot's cut, which is 0 (default the middle one: 1 of 2 or 3 steps, 2 of 4) (0..) |
| `media[].speed` | number |  | Playing speed of this shot (default 1) (0.1..10) |
| `grid` | "beats" \| "bars" \| "downbeats" \| "phrases" |  | Which markers make the grid: beats (Beat, default), bars or downbeats (Bar: each bar's first beat), phrases (Phrase: every 4 bars) |
| `beats` | number[] |  | The grid as timeline seconds instead of markers, e.g. analyze_music's downbeats |
| `marker_label` | string |  | Use the markers with this label as the grid instead |
| `every` | integer |  | Grid steps per shot (default 2 for beats, 1 for bars or phrases) (1..64) |
| `pattern` | integer[] |  | Grid steps per shot, cycling: [4, 4, 2, 2, 1, 1] |
| `start` | number |  | Timeline seconds the first shot starts (default 0) (0..) |
| `end` | number |  | Timeline seconds to stop by; also the final boundary when the beat grid ends before the score's ring-out (0..) |
| `track_id` | string |  | A video track instead of the main track |
| `mute` | boolean |  | Mute the shots' own sound (default true: the music carries a montage) |

Example:

```json
{"name":"cut_to_beats","arguments":{"media":[{"asset_id":"a_1","in":2},{"asset_id":"a_2","hit":7.4},{"asset_id":"a_1","in":9,"beats":4}],"grid":"beats","pattern":[4,4,2,2,1,1]}}
```

### add_beat_hits

Punch up beats with short hits: flash (blown out to white), zoom (a zoom punch), shake (camera shake), rgbSplit, glow or zoomBlur, several at once as one layer (["flash", "zoom"]). Each hit is an adjustment layer on a Hits track above the footage (below bars and titles), at its peak on the beat and easing out over `duration` (default 0.2 to 0.35 s by effect), keyframed, so preview and export match. Times: `times` (timeline seconds), the main track's cuts (at_cuts true), or the Beat markers (or marker_label's, e.g. Bar or Drop), between from and to, thinned to every Nth. intensity 0..1 (default 1, strong). Photosensitivity: flashes keep to at most 3 in any second (WCAG 2.3.1); a beat that would break that gets its other effects without the flash, or nothing. Example: {"effects": ["zoom", "rgb_split"], "marker_label": "Bar"}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `effect` | "flash" \| "zoom" \| "shake" \| "rgbSplit" \| "glow" \| "zoomBlur" |  | One hit |
| `effects` | "flash" \| "zoom" \| "shake" \| "rgbSplit" \| "glow" \| "zoomBlur"[] |  | Several hits on each beat, as one layer |
| `times` | number[] |  | Timeline seconds of the hits |
| `at_cuts` | boolean |  | Hit every cut of the main track instead |
| `marker_label` | string |  | Hit the markers with this label (default Beat) |
| `every` | integer |  | Only every Nth time, from the first (default 1) (1..64) |
| `from` | number |  | Timeline seconds: no hit before (0..) |
| `to` | number |  | Timeline seconds: no hit at or after (0..) |
| `duration` | number |  | Seconds each hit lasts (0.04..2) |
| `intensity` | number |  | 0..1, default 1 (0..1) |

Example:

```json
{"name":"add_beat_hits","arguments":{"effects":["flash","zoom"],"marker_label":"Drop"}}
```

### edit_markers

Add, change or delete timeline markers and chapters, any number in one call. Deletes run first, then changes, then additions, so one call can replace every marker with a label.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `add` | { at, label, color, duration, chapter }[] |  | Markers to add: chapter true makes one a chapter of the exported MP4 |
| `add[].at` | number | yes | Seconds (0..) |
| `add[].label` | string |  | Text |
| `add[].color` | string |  | CSS color |
| `add[].duration` | number |  | Range duration in seconds; zero is a point (0..) |
| `add[].chapter` | boolean |  | Include this marker in chapter-enabled MP4 exports |
| `update` | { marker_id, at, label, color, duration, chapter, detach }[] |  | Markers to change, by id |
| `update[].marker_id` | string | yes | Marker id |
| `update[].at` | number |  | Timeline seconds (0..) |
| `update[].label` | string |  | Text |
| `update[].color` | string |  | CSS color |
| `update[].duration` | number |  | Range duration in seconds; zero restores a point (0..) |
| `update[].chapter` | boolean |  | Include this marker in chapter-enabled MP4 exports |
| `update[].detach` | boolean |  | Stop following its clip, staying where it is |
| `delete` | { marker_ids, label, all } |  | Markers to delete: give one of marker_ids, label or all |
| `delete.marker_ids` | string[] |  | Marker ids |
| `delete.label` | string |  | Every marker with this label, any case |
| `delete.all` | boolean |  | Every marker on the timeline |

Example:

```json
{"name":"edit_markers","arguments":{"add":[{"at":8.4,"label":"Drop"},{"at":30,"label":"Part two","chapter":true}]}}
```

## Picture and motion

Frame, crop, mask, speed up and animate pictures.

### frame_region

Zoom a video or picture so one part of it fills the frame. region is the part, {x, y, w, h} in fractions of the picture from its top left. Alone it holds that framing; to_region with from and to moves between two, and moves plays several in turn (the controls of a screen recording). mode fill (default) covers the canvas, fit shows the whole region.

Show one part of a video or picture full screen, as a zoom on a screen recording does: region is a rectangle in fractions of the source picture (x, y its top-left corner; {x:0.5,y:0,w:0.5,h:1} is the right half). fill (default) covers the canvas, fit shows all of the region. The picture slides back where it would leave an empty band, which keeps a part at the picture's edge at the canvas's edge; place_at {x, y} instead puts the region's center at that point of the canvas (fractions from its center, as positions are: {x: 0, y: 0} centers it at any zoom, {x: 0, y: -0.15} above the middle, clear of a tall frame's buttons), leaving a band where the picture runs out. With to_region, it moves from the one to the other between from and to (default the whole clip), easing in and out. moves, instead of region, is any number of moves in one call: each region is shown at its at (timeline seconds), the picture moving there from the move before (ease, default easeInOut); before the first it holds the first, and a hold is the same region again, so a push-in and a later pan is [{region: whole, at: 12.9}, {region: A, at: 13.7}, {region: A, at: 15.4}, {region: B, at: 15.8}]. Replaces the clip's scale and position keyframes; titles, shapes and callouts pinned to the clip (anchor, add_callout) follow.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or image clip id |
| `region` | { x, y, w, h } |  | The part to show or start from, in source fractions with x and y at its top left. A note flags enlargement over 2x on the canvas |
| `region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `to_region` | { x, y, w, h } |  | Where the move ends: the part of the picture shown at `to` |
| `to_region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `to_region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `to_region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `to_region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `mode` | "fill" \| "fit" |  | How the region meets the canvas |
| `from` | number |  | Timeline seconds the move starts; default the clip's start |
| `to` | number |  | Timeline seconds the move ends; default the clip's end |
| `moves` | { region, at, ease, place_at }[] |  | Instead of region, to_region, from and to: the regions in order, each shown at its at, moving there from the one before |
| `moves[].region` | { x, y, w, h } | yes | The part shown at at |
| `moves[].region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `moves[].region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `moves[].region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `moves[].region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `moves[].at` | number | yes | Timeline seconds the region fills the frame (0..) |
| `moves[].ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | How the move into this region goes: linear, hold, easeIn, easeOut, easeInOut, smooth, fastIn, overshoot, anticipate, spring, elastic, bounce; default easeInOut |
| `moves[].place_at` | { x, y } |  | This move's place_at, instead of the call's |
| `moves[].place_at.x` | number |  | Across the canvas from its center: -0.5 left edge .. 0.5 right edge; default 0 (-0.5..0.5) |
| `moves[].place_at.y` | number |  | Down the canvas from its center: -0.5 top .. 0.5 bottom; default 0 (-0.5..0.5) |
| `place_at` | { x, y } |  | Put the region's center at this point of the canvas (fractions from its center) at any zoom, instead of sliding the picture back from its edges; a band shows where the picture runs out |
| `place_at.x` | number |  | Across the canvas from its center: -0.5 left edge .. 0.5 right edge; default 0 (-0.5..0.5) |
| `place_at.y` | number |  | Down the canvas from its center: -0.5 top .. 0.5 bottom; default 0 (-0.5..0.5) |

Example:

```json
{"name":"frame_region","arguments":{"clip_id":"c_123","region":{"x":0.25,"y":0.2,"w":0.5,"h":0.5},"to_region":{"x":0.1,"y":0.1,"w":0.8,"h":0.8},"from":0,"to":3}}
```

### set_param

Set one number on clips by its path: opacity (0..1), volume (1 is 0 dB), pan, transform.x and transform.y (fractions of the canvas from its center), transform.scale, transform.rotation, adjust.exposure and the other color sliders (-100..100), effects.glow.amount. On a path with keyframes, at says which second to key. Help topic params lists the paths.

Set a numeric clip parameter by path, e.g. opacity (0..1), volume (1 = 0 dB), transform.x / transform.y (canvas fractions from center), transform.scale (1 = fit; the horizontal scale when not uniform), transform.scaleY (vertical scale; setting it makes the scale non-uniform), transform.rotation (degrees), adjust.exposure / adjust.contrast / adjust.saturation / adjust.temperature (-100..100), grade values such as adjust.hsl.red.saturation, adjust.wheels.gain.y (-100..100) and adjust.lut.intensity (0..1). If the path has keyframes, sets a keyframe at `at` instead (without at it is refused: set_keyframes clear first to set one value), which ramps from the key before; hold true keeps what plays before `at` as it was (a key on the frame before holds it) and changes the value there, as a step (on a path without keys it makes those two keys). An effect's parameter: effects.<index>.<param> (its place in the stack, from 0), effects.<id>.<param> or effects.<type>.<param>, e.g. effects.0.amount; list_catalog section effects has each one's parameters. Sound fades are frames here; set_fades takes seconds. A clip's place, length, in point and speed are not set here: move_clip, trim_clip (mode slip for the in point), set_speed.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Clips |
| `path` | string | yes | Parameter path |
| `value` | number | yes | New value |
| `at` | number |  | Timeline seconds, for keyframed paths |
| `hold` | boolean |  | With at: hold the value before at until the frame before it, so the change is a step there and not a ramp from the key before |

Example:

```json
{"name":"set_param","arguments":{"clip_ids":["c_123"],"path":"transform.scale","value":1.2}}
```

### set_keyframes

Animate one parameter: add, move, ease or remove its keyframes, any number in one call. Two or more keys on a path move the value between them. A key with value (or color, on a color path) is written; with to, the key at `at` moves there; with ease or bezier alone, its curve changes. clear and remove_at run first. Help topic params lists the paths. Example: {"clip_ids": ["c_1"], "path": "transform.scale", "keys": [{"at": 2, "value": 1, "ease": "easeInOut"}, {"at": 4, "value": 1.2}]}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Clip ids |
| `path` | string |  | Parameter path, e.g. transform.scale, opacity, volume, effects.glow.amount; may be left out only with clear |
| `keys` | { at, value, color, ease, bezier, to }[] |  | Keys, in timeline seconds |
| `keys[].at` | number | yes | Timeline seconds of the key |
| `keys[].value` | number |  | Value at that time |
| `keys[].color` | string |  | For a color path (style.color): the CSS color at that time, instead of value |
| `keys[].ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | Curve toward the next keyframe: linear, hold, easeIn, easeOut, easeInOut, smooth, fastIn, overshoot, anticipate, spring, elastic, bounce. fastIn is the modern expo-out (arrives fast, glides to rest); spring, elastic and bounce overshoot and settle |
| `keys[].bezier` | number[] |  | [x1, y1, x2, y2], a CSS cubic-bezier (x1 and x2 in 0..1, y may overshoot); overrides ease |
| `keys[].to` | number |  | Move the key at `at` to these timeline seconds |
| `remove_at` | number[] |  | Timeline seconds of the keys to remove |
| `clear` | boolean |  | Remove every key on path, or on every path when path is left out |

Example:

```json
{"name":"set_keyframes","arguments":{"clip_ids":["c_123"],"path":"opacity","keys":[{"at":1,"value":0},{"at":1.5,"value":1,"ease":"easeOut"}]}}
```

### set_animation

Animate a clip in, out or in a loop (slot), over duration seconds; type none clears it. For anything: fade, pop, rise, slideUp, zoomIn, blurIn; loops: pulse, float, sway, shake. For titles, by word, letter or line: wordPop, wordSlide, letterRise, typewriter, lineRise, highlightSweep; unit and stagger do that to any other type.

Set a clip's intro (in), outro (out) or looping (loop) animation; type 'none' clears the slot. Whole clip, in/out: fade, zoomIn, zoomOut, slideLeft, slideRight, slideUp, slideDown, rise, drop, pop, spin, tilt, blurIn; loop: pulse, sway, float, shake, flicker, heartbeat. Titles only (kinetic typography), in/out: typewriter (letters appear one by one behind a caret; as out it deletes from the end), letterRise, letterFade, wordPop, wordRise, wordSlide, lineRise (each letter, word or line moves on its own), highlightSweep (a marker box sweeps behind the words) and underlineWipe (an underline draws across them), both in the title's style.accent color. On a title, unit plays any in, out or loop animation per letter, word or line instead (rise by word; a float loop by letter is a wave); stagger spreads the units over the duration and order picks which goes first. duration is the whole animation in seconds, every unit included (a typewriter over 1.5 s suits a 25-letter line); for a loop, one cycle. Example: {clip_id, slot: 'in', type: 'rise', unit: 'word', stagger: 0.6, duration: 0.8}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `slot` | "in" \| "out" \| "loop" | yes | Which animation |
| `type` | "fade" \| "zoomIn" \| "zoomOut" \| "slideLeft" \| "slideRight" \| "slideUp" \| "slideDown" \| "rise" \| "drop" \| "pop" \| "spin" \| "tilt" \| "blurIn" \| "pulse" \| "sway" \| "float" \| "shake" \| "flicker" \| "heartbeat" \| "typewriter" \| "letterRise" \| "letterFade" \| "wordPop" \| "wordRise" \| "wordSlide" \| "lineRise" \| "highlightSweep" \| "underlineWipe" \| "none" | yes | Animation |
| `duration` | number |  | Seconds for the whole animation (loops: one cycle); default 0.5 (0.05..) |
| `unit` | "letter" \| "word" \| "line" |  | Titles only: play it by each letter, word or line instead of the whole title (the kinetic presets have their own; this overrides it) |
| `stagger` | number |  | Titles, per unit: 0 moves every unit together, 1 one after another; default the preset's, else 0.5 (0..1) |
| `order` | "forward" \| "backward" \| "center" \| "random" |  | Titles, per unit: which unit moves first; default forward (a typewriter's out: backward) |

Example:

```json
{"name":"set_animation","arguments":{"clip_id":"c_123","slot":"in","type":"pop","duration":0.4}}
```

### set_speed

Change a clip's speed: constant, a curve, a slow or fast moment, a held frame, or backward. speed 2 is twice as fast, 0.5 slow motion; the clip's length changes and later clips on its track move. ramp keeps the clip's place and length and lands its slow (or fast) moment on a beat. freeze holds one frame, pushing the rest right (mode overwrite covers it instead).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `speed` | number |  | Multiplier (0.05..100) |
| `curve` | { preset, points } |  | A preset, or speed points over the clip; the length changes |
| `curve.preset` | "none" \| "custom" \| "montage" \| "hero" \| "bullet" \| "jumpCut" \| "flashIn" \| "flashOut" |  | A ready-made ramp |
| `curve.points` | { t, speed }[] |  | Speed points across the clip; used when no preset is given |
| `curve.points[].t` | number | yes | 0 = clip start, 1 = clip end (0..1) |
| `curve.points[].speed` | number | yes | Rate there (0.1..10) |
| `ramp` | { at, moment, speed, base, hold, ease, preset } |  | A slow or fast moment landing at `at`, the clip's place and length kept |
| `ramp.at` | number |  | Timeline seconds of the beat, inside the clip (0..) |
| `ramp.moment` | "slow" \| "fast" |  | Which moment lands on the beat |
| `ramp.speed` | number |  | Speed at the moment (0.1..10) |
| `ramp.base` | number |  | Speed before and after it (0.1..10) |
| `ramp.hold` | number |  | Seconds the moment holds after the beat (0..10) |
| `ramp.ease` | number |  | Seconds the speed takes to change into and out of the moment (0.02..5) |
| `ramp.preset` | "montage" \| "hero" \| "bullet" \| "jumpCut" \| "flashIn" \| "flashOut" |  | A ready-made ramp to align instead |
| `freeze` | { at, duration, mode } |  | Hold the frame at `at` |
| `freeze.at` | number | yes | Timeline seconds |
| `freeze.duration` | number |  | Seconds to hold (0.04..) |
| `freeze.mode` | "insert" \| "overwrite" |  | insert pushes the rest of the track right; overwrite covers what is there and moves nothing |
| `reverse` | boolean |  | true plays it backward, false forward |
| `preserve_pitch` | boolean |  | Keep the pitch as the speed changes (default); false lets it rise and fall like tape |
| `frame_blending` | boolean |  | Mix neighboring frames so slow motion looks smoother |
| `optical_flow` | boolean |  | Draw the pictures between frames by moving pixels along the motion: the smoothest slow motion, sharp where frame_blending doubles, also in footage that holds each picture for a few frames. Slower to export |

Example:

```json
{"name":"set_speed","arguments":{"clip_id":"c_7","ramp":{"at":8.4,"moment":"slow"}}}
```

### set_picture

Set how a picture is drawn: crop, flip, blend, border, shadow, 3D tilt, edges, motion blur, camera shake, canvas fill, a wide lens's bend or a dark shot's grain taken out, or a shape's own look. Give only the parts to change; a part's off: true removes it. Example: {"clip_ids": ["c_1"], "border": {"width": 8, "color": "#fff"}, "shadow": {"blur": 60, "y": 24}}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Pictures, titles, shapes or compound clips |
| `crop` | { left, top, right, bottom, feather, ratio } |  | Fractions cut off each side, or a ratio |
| `crop.left` | number |  | Fraction trimmed from the source's left (0..0.95) |
| `crop.top` | number |  | Fraction trimmed from the top (0..0.95) |
| `crop.right` | number |  | Fraction trimmed from the right (0..0.95) |
| `crop.bottom` | number |  | Fraction trimmed from the bottom (0..0.95) |
| `crop.feather` | number |  | Inward edge softness, pixels at a 1080-tall render (0..1080) |
| `crop.ratio` | "original" \| "16:9" \| "9:16" \| "1:1" \| "4:3" \| "3:4" \| "4:5" \| "21:9" |  | Crop to this shape, centered |
| `flip` | { horizontal, vertical } |  | Mirror the picture |
| `flip.horizontal` | boolean |  | Flipped left-right |
| `flip.vertical` | boolean |  | Flipped upside down |
| `blend` | "normal" \| "darken" \| "multiply" \| "colorBurn" \| "lighten" \| "screen" \| "colorDodge" \| "add" \| "overlay" \| "softLight" \| "hardLight" \| "difference" \| "exclusion" \| "hue" \| "saturation" \| "color" \| "luminosity" |  | How it mixes with what is under it: screen or add for light on black, multiply for paper on white, normal undoes it |
| `canvas_fill` | { fill, amount, color } |  | What fills the canvas around a picture that does not cover it |
| `canvas_fill.fill` | "blur" \| "color" \| "none" | yes | Kind of fill |
| `canvas_fill.amount` | number |  | Blur strength 0..100 (0..100) |
| `canvas_fill.color` | string |  | Fill color, CSS hex |
| `border` | { color, width, opacity, off, at } |  | A line around the picture, following its mask |
| `border.color` | string |  | CSS color; its alpha multiplies opacity |
| `border.width` | number |  | Pixels at 1080p outside the picture's edge (0 shows none) (0..200) |
| `border.opacity` | number |  | 0..1 (0..1) |
| `border.off` | boolean |  | Remove the border and its keyframes |
| `border.at` | number |  | Timeline seconds, for keyframed values |
| `shadow` | { color, blur, x, y, opacity, off, at } |  | A drop shadow |
| `shadow.color` | string |  | CSS color; its alpha multiplies opacity |
| `shadow.blur` | number |  | Softness, pixels at 1080p (0 hard-edged) (0..600) |
| `shadow.x` | number |  | Horizontal fall, pixels at 1080p, right positive (-2000..2000) |
| `shadow.y` | number |  | Vertical fall, pixels at 1080p, down positive (-2000..2000) |
| `shadow.opacity` | number |  | 0..1 (0..1) |
| `shadow.off` | boolean |  | Remove the shadow and its keyframes |
| `shadow.at` | number |  | Timeline seconds, for keyframed values |
| `tilt` | { x, y, perspective, at } |  | Turn it in 3D, for a floating window |
| `tilt.x` | number |  | Degrees about the horizontal axis: positive tips the top away (-89..89) |
| `tilt.y` | number |  | Degrees about the vertical axis: positive turns the right side away (-89..89) |
| `tilt.perspective` | number |  | The camera's distance, pixels at 1080p (default 2000): nearer is stronger (100..100000) |
| `tilt.at` | number |  | Timeline seconds, for keyframed values |
| `edge` | "none" \| "mirror" \| "repeat" |  | What fills the frame where the picture ends: mirror its edge, repeat its last pixels, or none (the canvas shows) |
| `motion_blur` | { on, shutter_angle } |  | Blur what moves |
| `motion_blur.on` | boolean | yes | Motion blur on or off |
| `motion_blur.shutter_angle` | number |  | Degrees, 1..720; default 180 (1..720) |
| `wiggle` | { target, frequency, amplitude, strength, seed, at } |  | Handheld drift or shake |
| `wiggle.target` | "position" \| "x" \| "y" \| "rotation" \| "scale" | yes | What shakes: position is x and y together |
| `wiggle.frequency` | number |  | Wiggles per second (Hz); default 3, or the current one (0.05..30) |
| `wiggle.amplitude` | number |  | Largest offset: pixels (position, x, y), degrees (rotation) or percent (scale); 0 removes the wiggle (0..) |
| `wiggle.strength` | number |  | 0..1, multiplies the amplitude; keyed at `at` when given (0..1) |
| `wiggle.seed` | integer |  | Noise seed; default one per clip |
| `wiggle.at` | number |  | Timeline seconds: key strength there |
| `lens` | { amount, fill, off } |  | Video only: straighten a wide lens's bent lines |
| `lens.amount` | number |  | -100..100, default 50 (-100..100) |
| `lens.fill` | boolean |  | Zoom until no empty edge shows; default true |
| `lens.off` | boolean |  | Remove it and its keyframes |
| `noise_reduction` | { amount, off } |  | Video only: take grain and high-ISO noise out |
| `noise_reduction.amount` | number |  | 0..100, default 50 (0..100) |
| `noise_reduction.off` | boolean |  | Remove it and its keyframes |
| `uniform_scale` | boolean |  | Scale both directions together |
| `shape` | { kind, width, height, color, gradient, fill, stroke_color, stroke_width, radius, draw, feather, visualizer, at } |  | Shapes only: the shape's own geometry and paint |
| `shape.kind` | "rectangle" \| "rounded_rectangle" \| "ellipse" \| "line" |  | Shape |
| `shape.width` | number |  | Fraction of the canvas width (0.001..4) |
| `shape.height` | number |  | Fraction of the canvas height (0.001..4) |
| `shape.color` | string |  | Fill color, CSS |
| `shape.gradient` | { from, to, angle, kind, x, y, radius } |  | A two-color fill instead of color: linear or radial |
| `shape.gradient.from` | string | yes | Start color (radial: the center); empty removes the gradient |
| `shape.gradient.to` | string |  | End color (radial: the rim) |
| `shape.gradient.angle` | number |  | Linear: degrees, 0 left to right |
| `shape.gradient.kind` | "linear" \| "radial" |  | linear (default) or radial: from at the center to `to` at the rim, an ellipse fitting the box |
| `shape.gradient.x` | number |  | Radial: the center's move from the box's middle, a fraction of its width (default 0) (-2..2) |
| `shape.gradient.y` | number |  | Radial: the center's move, a fraction of the box's height, down positive (default 0) (-2..2) |
| `shape.gradient.radius` | number |  | Radial: where `to` is reached, a fraction of the box's half size (default 1, its sides) (0.001..10) |
| `shape.fill` | boolean |  | false: outline only |
| `shape.stroke_color` | string |  | Outline color, CSS |
| `shape.stroke_width` | number |  | Pixels at 1080p; 0 removes the outline (0..400) |
| `shape.radius` | number |  | Rectangle corners 0..1 (0..1) |
| `shape.draw` | number |  | Share drawn 0..1 (0..1) |
| `shape.feather` | number |  | Soft edge, pixels at 1080p; 0 crisp (0..1000) |
| `shape.visualizer` | { look, shows, sound_from, bars, thickness, fall, hole, around_clip_id } |  | An audio visualizer's own settings (add_audio_visualizer's); another look also takes that look's size and numbers, except those given here |
| `shape.visualizer.look` | "bars" \| "line" \| "ring" \| "dots" |  | bars: thin bars up and down from a middle line, bass in the middle; line: a smooth curve over a soft fill; ring: bars around a circle, for an album cover or a portrait; dots: columns of cells like a level meter, bass at the left |
| `shape.visualizer.shows` | "spectrum" \| "waveform" |  | spectrum (default): how loud each pitch is, bass to treble. waveform: how loud the sound was over the last moments, now in the middle and flowing outward; best for a voice |
| `shape.visualizer.sound_from` | string |  | What it listens to: a clip's id (every piece of that file, so cutting it up later changes nothing) or a track's id. Default mix: the music and voices of the whole project, without sound effects and ambience |
| `shape.visualizer.bars` | number |  | Bars across, or around the ring; default by look, bars 56, line 40, ring 96, dots 28. For a line, how fine its curve is (8..128) |
| `shape.visualizer.thickness` | number |  | A bar's share of its place, 0.05 thin .. 1 touching the next (0.05..1) |
| `shape.visualizer.fall` | number |  | Seconds a full bar takes to fall to nothing: 0.2 is nervous, 1 is calm. It always rises at once, on the frame of the sound (0.05..2) |
| `shape.visualizer.hole` | number |  | Ring: its empty middle's share of its size (0.2..0.95) |
| `shape.visualizer.around_clip_id` | string |  | Ring: fit it around this picture or video clip and pin it there. The clip is cut to a circle (unless it already has a circle mask) and made smaller if the ring would leave the frame |
| `shape.at` | number |  | Timeline seconds, for animated values |

Example:

```json
{"name":"set_picture","arguments":{"clip_ids":["c_6"],"border":{"width":10,"color":"#ffffff"},"shadow":{"blur":80,"y":30,"opacity":0.55},"tilt":{"y":-18,"x":6}}}
```

### set_mask

Show only part of a picture: a shape, a drawn path, or another clip's alpha or brightness (matte). On an adjustment clip it limits the grade and effects to that part. x, y, width and height are fractions of the picture, from its center; feather softens the edge, invert keeps the outside; shape none removes it. matte cuts the clip to a title or shape (video inside big letters).

Masks on pictures and adjustment layers (canvas fractions on an adjustment): shape linear (keeps above a line), mirror (a band), circle, rectangle, heart, star or path; none removes it. x and y move its center from the picture's center, width and height size it, all as fractions of the visible picture's width and height (so on a 16:9 picture width 0.44 with height 0.44 is an oval: aspect 1 makes a round circle or a square, its height following its width, or its width a height given alone); rotation in degrees turns it; feather 0..1 softens the edge; radius 0..1 rounds a rectangle's corners; invert keeps the outside. A new mask starts centered at 0.6 of the picture (hearts and stars square); a path starts at unit width and height. A circle, rectangle, heart or star reaching past the picture's edge is cut flat there: the answer's notes name the edge and the x, y or size that keeps it whole. Values left out keep theirs. With at (timeline seconds), the values given are keyed there: one with no keys yet first gets a key at the clip's start holding what it was, so two calls (the same values at the moment it leaves, the new ones where it lands) move the mask; on a mask this call makes, at is not used (the answer says so). For path, points are anchors in the mask's own frame as layer fractions; width/height multiply them before rotation and position. in/out are two-number bezier handle offsets; closed defaults true (false leaves an unfilled draft). Points do not animate; at keys only the mask transform. A clip can hold several masks: mask 2 adds a second one (its shape is needed), 3 a third, and the same number changes or, with shape none, removes it; mode is how one joins those before it (add, subtract, intersect) and opacity how much of it counts. Without mask, the call is about the first, and none removes them all. A spotlight that follows a screen recording's zooms is add_callout.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Visual or adjustment clips |
| `mask` | integer |  | Which of the clip's masks, from 1 (default); one more than it has adds one (1..) |
| `shape` | "none" \| "linear" \| "mirror" \| "circle" \| "rectangle" \| "heart" \| "star" \| "path" |  | Mask shape |
| `mode` | "add" \| "subtract" \| "intersect" |  | How it joins the masks before it: add shows it too, subtract cuts it out, intersect keeps only the overlap. The first mask's subtract cuts it out of the whole picture |
| `opacity` | number |  | How much of it counts, 1 all (0..1) |
| `x` | number |  | Center offset, fraction of the picture's width (-1..1) |
| `y` | number |  | Center offset, fraction of the picture's height (-1..1) |
| `width` | number |  | Fraction of the picture's width (0.01..2) |
| `height` | number |  | Fraction of the picture's height (0.01..2) |
| `rotation` | number |  | Degrees, clockwise (-360..360) |
| `feather` | number |  | Edge softness (0..1) |
| `radius` | number |  | Rectangle corner roundness (0..1) |
| `points` | { x, y, in, out }[] |  | Path anchors (maximum 256), local layer fractions; absent handles are straight corners |
| `points[].x` | number | yes | Anchor X, fraction of the layer width (-4..4) |
| `points[].y` | number | yes | Anchor Y, fraction of the layer height (-4..4) |
| `points[].in` | number[] |  | Incoming bezier handle offset [x,y] |
| `points[].out` | number[] |  | Outgoing bezier handle offset [x,y] |
| `closed` | boolean |  | Close the path (default true); false keeps an unfilled draft |
| `invert` | boolean |  | Keep the outside instead |
| `aspect` | number |  | The mask's width over its height in pixels (1: a round circle, a square); its height follows from width, or its width from a height given alone (0.05..20) |
| `at` | number |  | Timeline seconds, for animated values |
| `matte` | { matte_clip_id, mode } |  | Show the clip only where another clip's picture is |
| `matte.matte_clip_id` | string |  | The matte clip's id, 'above' (the video track directly above) or 'none' |
| `matte.mode` | "alpha" \| "alphaInverted" \| "luma" \| "lumaInverted" |  | alpha: show where the matte is opaque (default); alphaInverted: where it is not; luma: where it is bright; lumaInverted: where it is dark |

Example:

```json
{"name":"set_mask","arguments":{"clip_ids":["c_2"],"matte":{"matte_clip_id":"above","mode":"alpha"}}}
```

### apply_layout

Arrange 2 to 4 overlapping visual clips in input order: side by side, stacked, a grid, or picture in picture (the first clip full frame, the others as cards above it). fit cover (default) fills each cell, cropping the picture; contain shows the whole picture in it, over background. follow_subjects finds the person or action in each picture and keeps it in its cell as it moves; focus names the points yourself. The clips move to Layout tracks directly above the highest of their tracks, so titles above them stay on top; their transform, crop, mask and animations are reset. One undo step.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | 2 to 4 distinct visual clip ids in cell order; PIP main first |
| `layout` | "split-vertical" \| "split-horizontal" \| "grid-2x2" \| "triptych" \| "pip-top-right" \| "pip-top-left" \| "pip-bottom-right" \| "pip-bottom-left" \| "pip-center-card" | yes | Cell arrangement |
| `gap` | number |  | Gutter as fraction of the shorter canvas side; default 0.02 (0..0.3) |
| `margin` | number |  | Outer margin as fraction of the shorter canvas side; default 0.04 (0..0.4) |
| `radius` | number |  | Rounded mask radius, 0 square to 1 half the shorter cell side; default 0 (0..1) |
| `border` | { width, color } |  | Optional editable border shapes |
| `border.width` | number | yes | Stroke width in pixels at 1080p (0..100) |
| `border.color` | string | yes | CSS border color |
| `animate` | "none" \| "slide" \| "scale" |  | Entrance over 0.4 seconds, clipped to clip duration; default none |
| `fit` | "cover" \| "contain" |  | cover (default): fill each cell, cropping the picture; contain: the whole picture, centered in its cell (the PIP's full-frame picture always covers) |
| `background` | string |  | With fit contain: a CSS color filling each cell behind its picture, as an editable shape |
| `focus` | { clip_id, x, y, at, zoom }[] |  | What each cell shows instead of its picture's middle: a point of that clip's picture, which the cell centers on as far as the picture reaches. Several for one clip, with at, are followed in straight lines: a player at the edge of a wide shot stays in its panel. With fit cover and animate none |
| `focus[].clip_id` | string | yes | One of clip_ids |
| `focus[].x` | number | yes | Fraction across its picture (0..1) |
| `focus[].y` | number | yes | Fraction down its picture (0..1) |
| `focus[].at` | number |  | Timeline seconds the point is centered at (0..) |
| `focus[].zoom` | number |  | Shows less of the picture, larger; the clip's first point's zoom holds for all of it (default 1) (1..8) |
| `follow_subjects` | boolean |  | Find the subject of each video or picture on this computer (seconds) and keep it in its cell, following it as it moves, instead of showing the picture's middle. Finds focus itself; with fit cover and animate none |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"apply_layout","arguments":{"clip_ids":["c_host","c_guest"],"layout":"split-vertical","gap":0.01}}
```

### align_clips

Line pictures and titles up with the canvas, space them evenly, or fit them to the frame. align puts one clip against a canvas edge or its center (margin 0.05 keeps it title-safe), several against each other; distribute spaces three or more evenly; frame fits, fills or stretches each to the canvas.

Align pictures on the canvas, as CapCut's Transform align row does: one clip against the canvas edge or center, several against their combined bounds. left, center and right move horizontally; top, middle and bottom vertically. A corner (top-left ...) makes a small picture over a large one: a picture larger than half the canvas shrinks to a third (40% on an upright canvas), a smaller one keeps its size, and its shape, mask and animations stay. Animated positions get a keyframe at `at` (default: each clip's first frame).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Visual clips |
| `align` | "left" \| "center" \| "right" \| "top" \| "middle" \| "bottom" \| "top-left" \| "top-right" \| "bottom-left" \| "bottom-right" |  | Where to align |
| `at` | number |  | Timeline seconds, for animated positions |
| `margin` | number |  | One clip: stop this far inside the canvas edge, a fraction of its size (0.05 is the title-safe inset), so titles of any width share one left edge. In a corner: a fraction of the shorter side (default 0.04) (0..0.4) |
| `distribute` | "horizontal" \| "vertical" |  | Even gaps along this direction, for three or more clips |
| `frame` | "fit" \| "fill" \| "stretch" |  | fit shows the whole picture, fill covers the canvas, stretch ignores proportions |

Example:

```json
{"name":"align_clips","arguments":{"clip_ids":["c_logo"],"align":"top","margin":0.05}}
```

### auto_reframe

Frame every wide shot of a timeline on its subject in a tall or square canvas and follow it, in one call: the canvas takes the ratio (its short side kept) and each clip fills it. Finds the subject by itself on this computer, faces first, no box needed: give clip_id for one clip, clip_ids for several, or neither for the whole main track. A subject that stays put gets a still frame, one that moves gets a few smooth position keyframes, each shot inside a clip its own framing on its hard cuts, and black bars burned into a file are left out. Answers how sure it is of each clip and look_at, the few to check: look with preview_frames at those times, and correct a wrong one with box, or set_param transform.x. Clips framed by hand are left alone and listed in skipped, unless replace. One undoable edit.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string |  | One video or picture clip |
| `clip_ids` | string[] |  | Several clips; without these or clip_id, every video and picture on the main track |
| `ratio` | "9:16" \| "1:1" \| "4:5" \| "keep" |  | Canvas shape; keep reframes in the current one |
| `zoom` | number |  | Closer than just covering the canvas, times that size (default 1) (1..4) |
| `replace` | boolean |  | Also reframe clips someone framed by hand (default false) |
| `box` | { x, y, w, h } |  | With clip_id: follow what is in this rectangle of the picture on the clip's first frame, instead of finding the subject |
| `box.x` | number | yes | Left edge, a fraction of the picture's width |
| `box.y` | number | yes | Top edge, a fraction of its height |
| `box.w` | number | yes | Width, a fraction of the picture's width |
| `box.h` | number | yes | Height, a fraction of its height |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"auto_reframe","arguments":{"ratio":"9:16"}}
```

### remove_background

Cut the subject out of its background: by looking (people and objects), or by keying out one color such as a green screen, or the dark or bright part. With clip_id alone a model on this computer makes a matte for every frame of a video (seconds to minutes; the first run downloads it). color (or similarity, smoothness, spill) keys that color out instead, at once; luma keys out black (smoke, sparks, ink filmed on black) or, with invert, white paper. enabled false turns any of them off, true back on.

Remove the background of a video clip of a person or object (CapCut's Remove BG): a segmentation model on this machine makes a matte for every frame (seconds to minutes; the first run downloads the model), then the subject plays over whatever is on the tracks below. One undoable edit; enabled turns it off and on again instantly.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video clip id |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `color` | string |  | Key this color out instead (#00b140 is studio green) |
| `similarity` | number |  | 0..1 (0..1) |
| `smoothness` | number |  | 0..1 (0..1) |
| `spill` | number |  | 0..1 (0..1) |
| `luma` | { threshold, softness, invert, enabled } |  | Key out the dark part instead, or with invert the bright part; {} takes the defaults |
| `luma.threshold` | number |  | How far from black (invert: white) vanishes whole (0..1) |
| `luma.softness` | number |  | How gradually the rest comes in: 1 smoke and glows, 0.2 something solid (0..1) |
| `luma.invert` | boolean |  | Remove the bright part instead of the dark (default false) |
| `luma.enabled` | boolean |  | Keying on (default true) |
| `enabled` | boolean |  | Turn the cutout or key off, or back on |

Example:

```json
{"name":"remove_background","arguments":{"clip_id":"c_2","color":"#00b140"}}
```

### hide_faces

Hide every face it finds in a video or picture file (a photo, or all of a GIF) under a strong blur or blocks, on this computer. The covers belong to the file: every clip of it, cut, copied, sped up, in a compound clip, another version or a project made from it, shows and exports them, and no setting makes them weaker. It looks through all the footage the project's clips of that file show, and a second past their ends; footage nobody looked at is covered whole, and check_project says so: call again after letting a clip out further, which looks only at what is new, or after the file was replaced by another. It can miss a face (turned away, small, dark, covered), so look before you call it done: preview_frames over none_found, the seconds with no cover, and over maybe, what looked a little like a face and was left. faces counts one person again in every shot; covers lists them with where each is at its second `at`: uncover takes those over no face off by name. Where two people pass each other or one moves too fast to follow, one person has several covers in a shot. bare_exports counts exports still in the queue from before, which show these faces: export those again. For a face it missed: an adjustment clip with a blur and a round mask (set_mask), then call_tool track_motion with mask. The file on disk is not altered: other editors, and a timeline or a folder handed over (call_tool export_timeline, call_tool collect_project), get it with its faces bare.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or audio clip id |
| `style` | "blur" \| "pixelate" |  | What covers a face, both as strong (default the one the file has, else blur) |
| `uncover` | string[] |  | The covers to take off, by their face in covers; the rest go back on, so [] puts all back. Looks at nothing new |
| `off` | boolean |  | Show every face of the file again |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"hide_faces","arguments":{"clip_id":"c_street","style":"pixelate"}}
```

### pin_to_footage

Pin titles, shapes or stickers to a clip's picture. anchor holds them to a fixed point of it, so they ride its zooms and pans (a label on a screen recording). follow tracks a moving subject on this computer and keeps one clip beside it (size and turn: growing and turning with it too), or with mask one of its masks on it, sized and turned with it (a blur that stays on a face); keyed in the answer names the numbers that got keyframes, and cut_at the second a cut or dissolve ended the shot at: follow again from there, or from next_at if given, for the next one. none unpins them where they are.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | The clips to pin (follow takes one) |
| `anchor` | { clip_id, x, y } |  | Pin it to a point of a clip's picture instead of giving x and y: its center goes there and follows that clip's position, scale and keys (frame_region zooms and pans included) through later edits |
| `anchor.clip_id` | string | yes | The clip whose picture it follows (the screen recording or shot under it), on the same timeline |
| `anchor.x` | number | yes | The point across that clip's source picture: 0 its left edge, 1 its right (frame_region's units) (-1..2) |
| `anchor.y` | number | yes | The point down it: 0 its top, 1 its bottom (-1..2) |
| `follow` | { box, at, video_clip_id, mask, size, turn } |  | Track a moving subject to the end of the clip |
| `follow.box` | { x, y, w, h } |  | The subject, as a rectangle of the video's picture |
| `follow.box.x` | number | yes | Left edge, a fraction of the picture's width |
| `follow.box.y` | number | yes | Top edge, a fraction of its height |
| `follow.box.w` | number | yes | Width, a fraction of the picture's width |
| `follow.box.h` | number | yes | Height, a fraction of its height |
| `follow.at` | number |  | Timeline seconds where box is drawn; default the playhead (0..) |
| `follow.video_clip_id` | string |  | The video with the subject; default the one under the clip |
| `follow.mask` | integer |  | Move, size and turn this mask of the clip, not the clip: 1 the first. The subject is what the mask covers unless box says; a video's own mask follows its own picture (1..) |
| `follow.size` | boolean |  | The layer grows and shrinks with the subject too (default false; a mask always does) |
| `follow.turn` | boolean |  | The layer turns with the subject too (default false; a mask always does) |
| `none` | boolean |  | true: unpin them; they stay where they are now |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"pin_to_footage","arguments":{"clip_ids":["c_label"],"anchor":{"clip_id":"c_rec","x":0.52,"y":0.31}}}
```

### clean_up_clip

Repair one clip by measuring it: the noise behind a voice, camera shake, light that flickers, or exposure and white balance. fix noise (sound) takes strength, and remove (steady for music and other sounds that are not speech; voice keeps the background instead), shake (shift, roll and zoom; a meant pan or push-in stays) takes level (off removes it), flicker (mains light, a time lapse) evens brightness that pumps and leaves fades, cuts and flashes, exposure reads the frame at the playhead and sets the clip's basic sliders. Grain in the picture is set_picture noise_reduction.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The clip |
| `fix` | "noise" \| "shake" \| "flicker" \| "exposure" | yes | What to repair |
| `strength` | number |  | noise: 0.5 gentle, 0.75 default, 1 strong (0..1) |
| `remove` | "background" \| "voice" \| "steady" |  | noise: background (default) leaves only the voice; voice leaves only the background; steady takes out only hiss and hum |
| `level` | "least-crop" \| "recommended" \| "most-stable" \| "off" |  | shake: how strongly to smooth (default recommended) |
| `off` | boolean |  | flicker: true removes the correction |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"clean_up_clip","arguments":{"clip_id":"c_talk","fix":"noise"}}
```

## Titles and graphics

Text, captions, built ad elements, shapes and callouts.

### set_brand

Save the brand's colors, fonts, logos and tagline, and put them on clips. add_text's role, add_ad_element and apply_to all draw from it, so set it before any title. Only what is given changes; reset true starts it over. apply_to restyles titles or solid color clips already made.

Set the project's brand kit, which add_text's role and add_ad_element draw with, so every part of an ad agrees: colors by role (CSS colors), a heading and a body font (at most two families), logo pictures by variant (asset ids from import_media; a PNG with transparency works best), the brand's name, website and tagline. Only what is given changes; an empty string removes a logo, name, url or tagline; reset clears the kit. describe_project shows it. Example: {primary: '#ff3366', accent: '#ffd23f', background: '#14101f', heading_font: 'Arial Black', body_font: 'Segoe UI', logo: 'a_123', url: 'shop.example.com'}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string |  | Brand name (a wordmark when there is no logo) |
| `primary` | string |  | Main color: buttons, bars |
| `secondary` | string |  | Second color: panels, a lower third's second line |
| `accent` | string |  | Highlight color: badges, labels, marker sweeps |
| `background` | string |  | Behind end cards and text boxes (usually dark) |
| `text` | string |  | Text over footage and the background (usually white) |
| `heading_font` | string |  | Font family for headlines, buttons, badges |
| `body_font` | string |  | Font family for everything else |
| `logo` | string |  | Main logo: an image asset id |
| `logo_light` | string |  | Logo for dark backgrounds: an image asset id |
| `logo_dark` | string |  | Logo for light backgrounds: an image asset id |
| `logo_icon` | string |  | The mark alone: an image asset id |
| `url` | string |  | Website shown on end cards, e.g. shop.example.com |
| `tagline` | string |  | A short line: end cards and lower thirds use it by default |
| `reset` | boolean |  | Clear the brand kit (then apply the rest of this call) |
| `apply_to` | { clip_ids, role } |  | Restyle these clips with the brand; role gives a title that role's whole look |
| `apply_to.clip_ids` | string[] | yes | Text or color clips |
| `apply_to.role` | "headline" \| "subhead" \| "body" \| "label" \| "cta" \| "badge" \| "primary" \| "secondary" \| "accent" \| "background" \| "text" |  | A text role, or a color role for solids |

Example:

```json
{"name":"set_brand","arguments":{"name":"Northwind","primary":"#1f6feb","accent":"#ffd23f","background":"#0d1117","text":"#ffffff","heading_font":"Arial Black","body_font":"Segoe UI","logo":"a_9","url":"northwind.example","tagline":"Run further"}}
```

### add_text

Add a title or any text above everything, for start and duration in seconds. role sizes, places and colors it from the brand (headline, subhead, body, label, cta, badge) and style sets anything else; x and y are offsets from the canvas center in fractions (y 0.35 is near the bottom). Long lines wrap inside the safe area. anchor pins it to a point of a clip's picture, following its zooms. counter makes it count a number where the text holds {n}. Then set_animation for its in and out.

Add a text (title) clip. Position x/y are offsets from the canvas center as fractions of its width/height (y=0.35 is near the bottom). It lands above everything at that time (titles, shapes, a grade or beat hits), sharing a free titles track when one is there; on track_id it goes where asked, and the answer notes an adjustment layer above it (its grade or zoom applies to the title too). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips. Lines wrap inside the title-safe area by default (style.maxWidth): a centered title within 90% of the width, on 9:16 within the column the apps' buttons leave, one off center within twice the room on its nearer side; \n in text breaks a line where you choose.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `text` | string | yes | The words to show; \n for line breaks |
| `start` | number | yes | Seconds (0..) |
| `duration` | number | yes | Seconds (0.001..) |
| `x` | number |  | Horizontal offset, -0.5..0.5 |
| `y` | number |  | Vertical offset, -0.5..0.5 |
| `style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The text's look; fields left out keep their value (or the default look for new text) |
| `style.font` | string |  | Font family |
| `style.size` | number |  | Pixels at 1080p canvas height (4..) |
| `style.color` | string |  | CSS color |
| `style.bold` | boolean |  | Bold (weight 700); setting it clears weight |
| `style.weight` | number |  | Font weight: 100 thin, 300 light, 400 regular, 500 medium, 600 semibold, 700 bold, 800 extra bold, 900 black. Wins over bold; a weight the font lacks draws its nearest face. Pair a heavy display line with a light one (100..900) |
| `style.italic` | boolean |  | Italic |
| `style.align` | "left" \| "center" \| "right" |  | Alignment |
| `style.highlight` | string |  | Captions: color of the word being spoken; an empty string turns it off |
| `style.highlightStyle` | "color" \| "pop" \| "pill" \| "dim" |  | Captions: what the spoken word does besides: color (nothing more, the default), pop (grows and settles as it is said), pill (a rounded box of the highlight color glides from word to word) or dim (words still to come are faint) |
| `style.pill` | { padding, radius, color } |  | The pill's shape and its word's color; left out, they follow the type size and the highlight color |
| `style.pill.padding` | number |  | Pixels at each side of the word (0..) |
| `style.pill.radius` | number |  | Corner radius, pixels (0..) |
| `style.pill.color` | string |  | CSS color of the word on the pill; an empty string returns to black or white, whichever reads on it |
| `style.case` | "none" \| "upper" \| "lower" \| "title" |  | Letter case as shown (the text is kept): none, upper, lower or title |
| `style.background` | { color, padding, radius } |  | A box behind the text, so it reads over busy footage; an empty color removes it |
| `style.background.color` | string | yes | CSS color, e.g. rgba(0,0,0,0.6) |
| `style.background.padding` | number |  | Pixels (0..) |
| `style.background.radius` | number |  | Corner radius, pixels (0..) |
| `style.stroke` | { color, width } |  | An outline around the letters (6-10 for titles over footage); width 0 or an empty color removes it |
| `style.stroke.color` | string | yes | CSS color |
| `style.stroke.width` | number |  | Pixels (0..) |
| `style.stroke2` | { color, width } |  | A second outline outside the first, for a sticker-like double edge |
| `style.stroke2.color` | string | yes | CSS color |
| `style.stroke2.width` | number |  | Pixels beyond the first outline; default 6 (0..) |
| `style.shadow` | { color, blur, x, y } |  | A drop shadow; an empty color removes it |
| `style.shadow.color` | string | yes | CSS color |
| `style.shadow.blur` | number |  | Pixels (0..) |
| `style.shadow.x` | number |  | Pixels |
| `style.shadow.y` | number |  | Pixels |
| `style.glow` | { color, blur, strength } |  | A neon glow around the letters |
| `style.glow.color` | string | yes | CSS color, e.g. #00e5ff |
| `style.glow.blur` | number |  | Pixels, default 24 (0..) |
| `style.glow.strength` | number |  | 1..3, how bright; default 1 (1..3) |
| `style.gradient` | { from, to, angle } |  | A two-color fill instead of color |
| `style.gradient.from` | string | yes | CSS color at the start |
| `style.gradient.to` | string | yes | CSS color at the end |
| `style.gradient.angle` | number |  | Degrees: 0 left to right (default), 90 top to bottom (-360..360) |
| `style.accent` | string |  | Color the highlightSweep marker and the underlineWipe line draw in; an empty string returns to the default |
| `style.letterSpacing` | number |  | Pixels between letters at 1080p (wide-tracked labels: 6 to 20) (-20..200) |
| `style.lineHeight` | number |  | Line spacing, a multiple of the size (default 1.2; 0.9-1.0 for tight display headlines) (0.5..3) |
| `style.maxWidth` | number |  | Lines wrap past this fraction of the canvas width (a vertical title's columns: of its height); a new title defaults to the safe width where it stands (0.9 centered, 0.62 centered on 9:16, clear of the apps' buttons) (0.1..1) |
| `style.vertical` | "none" \| "mixed" \| "upright" |  | Write in columns, top to bottom and right to left, for Japanese, Chinese and Korean titles and tall videos: mixed (Latin words and numbers lie on their side), upright (every letter stands) or none (across, the default). align left starts at the top; on 9:16 y -0.1 leaves the most room. Ends a bend |
| `style.bend` | number |  | Curve the title along an arc, degrees of a circle: 90 a gentle arch, -90 a smile, 360 a full circle, 0 straight. Ends vertical (-360..360) |
| `role` | "headline" \| "subhead" \| "body" \| "label" \| "cta" \| "badge" |  | Style it from the brand kit (set_brand) first, then apply style on top: headline (heading font, about 9% of the frame high, with a shadow), subhead, body, label (small capitals in the accent color), cta (a pill button in the primary color) or badge (a box in the accent color) |
| `track_id` | string |  | Track id; default above everything at that time |
| `anchor` | { clip_id, x, y } |  | Pin it to a point of a clip's picture instead of giving x and y: its center goes there and follows that clip's position, scale and keys (frame_region zooms and pans included) through later edits |
| `anchor.clip_id` | string | yes | The clip whose picture it follows (the screen recording or shot under it), on the same timeline |
| `anchor.x` | number | yes | The point across that clip's source picture: 0 its left edge, 1 its right (frame_region's units) (-1..2) |
| `anchor.y` | number | yes | The point down it: 0 its top, 1 its bottom (-1..2) |
| `counter` | { from, to, count_seconds, decimals, format, ease } |  | Count from one number to another where the text holds {n}, e.g. text "{n}+ users" |
| `counter.from` | number |  | The number it starts at |
| `counter.to` | number |  | The number it ends on |
| `counter.count_seconds` | number |  | Seconds the count takes from the clip's start, the last number held for the rest of the clip; default the whole clip for format time, two thirds of it otherwise (0.04..) |
| `counter.decimals` | number |  | Decimal places shown, 0..6; default 0 (0..6) |
| `counter.format` | "number" \| "plain" \| "time" |  | number (default): thousands grouped, 12,500; plain: no grouping, for a year; time: the value is seconds, shown as a clock (1:05) |
| `counter.ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | The count's curve: easeOut by default (fast, then settling on the number), linear for format time (a clock's pace) |

Example:

```json
{"name":"add_text","arguments":{"text":"50% OFF","start":1,"duration":2.5,"y":-0.1,"role":"headline","style":{"size":160,"stroke":{"color":"#000000","width":8}}}}
```

### set_text

Change text clips' words, style, word art or counter. text needs exactly one clip; style changes only the fields given and works on many. word_art gives a ready look, keeping words, size and place.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string |  | Text clip id; alternatively use clip_ids |
| `clip_ids` | string[] |  | Text clips receiving the same style; text requires one clip |
| `text` | string |  | New words; one clip only |
| `style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The text's look; fields left out keep their value (or the default look for new text); its fields are add_text's style (help add_text) |
| `word_art` | string |  | A Word art look (list_catalog text_templates) |
| `counter` | { from, to, count_seconds, decimals, format, ease, off } |  | Count a number where the text holds {n}; off: true stops it |
| `counter.from` | number |  | The number it starts at |
| `counter.to` | number |  | The number it ends on |
| `counter.count_seconds` | number |  | Seconds the count takes from the clip's start, the last number held for the rest of the clip; default the whole clip for format time, two thirds of it otherwise (0.04..) |
| `counter.decimals` | number |  | Decimal places shown, 0..6; default 0 (0..6) |
| `counter.format` | "number" \| "plain" \| "time" |  | number (default): thousands grouped, 12,500; plain: no grouping, for a year; time: the value is seconds, shown as a clock (1:05) |
| `counter.ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | The count's curve: easeOut by default (fast, then settling on the number), linear for format time (a clock's pace) |
| `counter.off` | boolean |  | Stop counting |

Example:

```json
{"name":"set_text","arguments":{"clip_ids":["c_123"],"style":{"background":{"color":"#000000b3","padding":18,"radius":12}}}}
```

### add_ad_element

Add a finished element that fits its words and stays clear of the captions: lower_third (a name, and a role as subline), end_card, offer_badge, cta_button or logo_reveal, in the brand's colors and fonts. headline and subline are its words; cta is the end card's button, and an empty one leaves it out.

Add a finished title element that fits its words: a speaker's name and role (lower_third), a closing card (end_card), and an ad's badge, button and logo reveal. Built in the brand kit's colors and fonts (set_brand first; neutral defaults otherwise), laid out inside the title-safe area (on 9:16, clear of the apps' buttons and captions) and clear of the captions showing then, animated in, its clips grouped on rows of their own above everything at that time and under the captions (no other clip shares them, so moving another track never reorders its parts). Elements: end_card (a solid card, background brand/primary/scrim/none, with the logo (or the brand name as a wordmark without a logo, unless logo none is asked), headline, subline (a line under it), a call-to-action button and the url; always centered; put it last; cta "" leaves the button out, for a film's end card: {element: 'end_card', headline: 'Earth, right now', subline: 'NASA Earth Science', cta: "", logo: 'none'}), lower_third (a name in a box over a title or role in the primary color; hold it 3 to 6 s), offer_badge (headline is the offer, e.g. '-30%' or '$49', in an accent box, tilted, pulsing; subline a small tag under it, e.g. 'Today only'), cta_button (a pill button, e.g. 'Shop now', pulsing; subline or url a line under it), logo_reveal (the logo pops in, optional glow flare and white flash, with headline or the brand name as a wordmark and the tagline). Centered elements sit on the frame's center line, a badge stays in its half, an element too big for its space is built smaller as a whole, and no text goes under the readable floor (4.5% of the frame's short side, 5% on a tall frame: size 49 on 16:9, 31 on 9:16). Every part is an ordinary clip to edit afterwards. Example: {element: 'end_card', start: 12, headline: 'Fresh roast, every morning', cta: 'Order now'}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `element` | "end_card" \| "lower_third" \| "offer_badge" \| "cta_button" \| "logo_reveal" | yes | Which element |
| `start` | number | yes | Timeline seconds (0..) |
| `duration` | number |  | Seconds; default end_card 3, lower_third 4, offer_badge 3, cta_button 3, logo_reveal 2.5 (0.2..) |
| `headline` | string |  | end_card headline; lower_third name; offer_badge offer; logo_reveal wordmark (default the brand name when there is no logo) |
| `subline` | string |  | lower_third title or role; end_card line under the headline; offer_badge tag; cta_button line under it; logo_reveal line under the wordmark (default the tagline) |
| `cta` | string |  | Button words for end_card and cta_button; default 'Shop now'; "" on an end_card leaves the button out |
| `url` | string |  | end_card and cta_button: website line; default the brand's url |
| `logo` | "auto" \| "main" \| "light" \| "dark" \| "icon" \| "none" |  | Which logo variant: auto (light on dark, dark on light), main, light, dark, icon, or none. end_card and logo_reveal draw one by default (auto); lower_third only when given, left of the name and title and as tall as both; offer_badge and cta_button draw none and refuse it |
| `position` | "top-left" \| "top" \| "top-right" \| "left" \| "center" \| "right" \| "bottom-left" \| "bottom" \| "bottom-right" |  | Where in the safe area: lower_third default bottom-left, offer_badge top-right, cta_button bottom, logo_reveal center (end_card is always centered) |
| `background` | "brand" \| "primary" \| "scrim" \| "none" |  | end_card (default brand) and logo_reveal (default none): brand background color, primary color, scrim (60% black over the footage) or none |
| `glow` | boolean |  | logo_reveal: a glow that flares as the logo lands |
| `flash` | boolean |  | logo_reveal: a white flash as the logo lands |

Example:

```json
{"name":"add_ad_element","arguments":{"element":"end_card","start":12,"headline":"Run further","cta":"Shop now"}}
```

### add_text_template

Add a ready-made title design (a chapter card, a quote, an opener, a subscribe button): text and box layers with in/out/loop animations, stacked above everything at that time. Its layout is tuned for words about as long as its own: for a speaker's name and role or a closing card use add_ad_element (lower_third, end_card), which fits its words and stays readable. Templates: lowerThird, nameTag, subscribe, chapter, quote, countdown, location, opener, news, social, endCard, linkInBio. Word art (one styled text): neonPink, neonBlue, retro, comic, hollow, gold, fire, frost, yellow, hardShadow, candy, sticker, chroma, minimal, typewriter, highlight. texts replaces the template's words, text layers in order (bottom first).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Template key or label |
| `start` | number | yes | Seconds (0..) |
| `texts` | string[] |  | Words for the text layers, in order |

Example:

```json
{"name":"add_text_template","arguments":{"name":"chapter","start":2}}
```

### auto_captions

Hear the speech on the timeline and caption it, or place captions you already have. words_per_caption 2 or 3 with look pop suits a short; left out, captions are whole readable lines. captions ([{start, end, text}], timeline seconds) places those instead of listening. Existing captions are replaced unless replace is false. detail full answers every caption. Fix a misheard name with set_caption_look replace_text.

Caption what the people on the timeline say, using local Whisper and the shared source transcript. Cut clips map their words onto the cut timeline. Spoken voiceovers keep their script spelling. One undo step; refuses when no project or no speech is present. Hears only played source windows plus 3 s context per edge. Answers count, track_id, first and last captions, seconds covered, words heard, audio_seconds actually heard, hearing elapsed_seconds, language and model (default base.en, English); detail full includes every caption. Reversed and speed-curved speech is currently excluded; flatten it first.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `replace` | boolean |  | Remove existing captions first (default true) |
| `words_per_caption` | integer |  | Words per caption, with spoken-word times for highlight; omitted makes whole readable lines (or what the look is made for: quiet one word, stack three) (1..3) |
| `start` | number |  | Start of the timeline stretch in seconds (default 0) (0..) |
| `end` | number |  | End of the timeline stretch in seconds (default timeline end) (0..) |
| `style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The text's look; fields left out keep their value (or the default look for new text); its fields are add_text's style (help add_text) |
| `y` | number |  | Vertical offset from canvas center, a fraction of its height |
| `look` | "classic" \| "yellow" \| "boxed" \| "pop" \| "neon" \| "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "clean" \| "marker" \| "minimal" |  | Caption look, as set_caption_look takes it; style and y override it |
| `language` | string |  | Language spoken, such as es or spanish; auto hears which it is. Default: as the file was last heard, else the app's choice (English until someone changes it) |
| `translate` | boolean |  | Write the captions in English whatever is spoken (default false). Machine translation: read it before it is published |
| `model` | "onnx-community/whisper-tiny.en_timestamped" \| "onnx-community/whisper-base.en_timestamped" \| "onnx-community/whisper-small.en_timestamped" \| "onnx-community/whisper-base_timestamped" \| "onnx-community/whisper-small_timestamped" |  | Whisper model offered by the Captions panel; default balanced English (base.en). Accurate English (small.en) is available for consequential word errors; review names and technical vocabulary |
| `track_ids` | string[] |  | Only speech on these tracks; default audible tracks except music and effects roles |
| `detail` | "summary" \| "full" |  | full answers every caption's text, start and end; default summary |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `captions` | { start, end, text, words }[] |  | Captions to place as they are, instead of listening |
| `captions[].start` | number | yes | Seconds (0..) |
| `captions[].end` | number | yes | Seconds (0..) |
| `captions[].text` | string | yes | Words shown |
| `captions[].words` | number[] |  | Seconds each word of text starts, for the spoken-word highlight |

Example:

```json
{"name":"auto_captions","arguments":{"words_per_caption":2,"look":"pop"}}
```

### set_caption_look

Restyle every caption at once: a look, place and size, words to color, or a misheard word to fix. look is a built-in style (pop for shorts); y, x, size, maxWidth and style adjust it. highlight_words makes the words that carry the point stand out wherever they are said. replace_text corrects what speech recognition misheard. Words and timings stay. Example: {"look": "pop", "y": -0.2, "highlight_words": {"words": ["free"]}}.

Restyle every caption at once (CapCut's caption templates, and its caption panel's position and size). look gives them one of the built-in looks, which sets the whole caption style and its height: boldPunch (heavy condensed capitals, the spoken word pops yellow), pill (a blue pill glides from word to word), serifAccent (words light up as they are said; highlight_words sets a large italic serif), quiet (small, made for one word at a time), stack (heavy capitals about a word a line, yellow pop, made for three words), clean (black on a white box), marker (handwriting on paper), classic, yellow (bold yellow capitals), boxed, pop (capitals, the spoken word in color), neon or minimal. y and x move every caption, size and maxWidth size and narrow them, and style sets any other field of their style (add_text's: color, highlight, font, stroke...), over the look when both are given. Words and timings stay. Example: {y: -0.2, size: 52, maxWidth: 0.6} puts a tall video's captions in its upper band, smaller and narrower.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `look` | "classic" \| "yellow" \| "boxed" \| "pop" \| "neon" \| "boldPunch" \| "pill" \| "serifAccent" \| "quiet" \| "stack" \| "clean" \| "marker" \| "minimal" |  | Look |
| `y` | number |  | Every caption's vertical offset from the center, a canvas fraction (y down; 0.05 on a tall canvas sits above the apps' own captions and buttons) (-0.5..0.5) |
| `x` | number |  | Every caption's horizontal offset from the center, a canvas fraction (-0.04 centers them between a tall canvas's app rails) (-0.5..0.5) |
| `size` | number |  | Every caption's type size, pixels at 1080p (1..) |
| `maxWidth` | number |  | The width every caption wraps within, a fraction of the canvas width (0.05..1) |
| `style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The text's look; fields left out keep their value (or the default look for new text); its fields are add_text's style (help add_text) |
| `highlight_words` | { words, clip_ids, match_case, color, gradient, weight, italic, underline, scale, font, clear } |  | Style chosen words in every caption (default color yellow) |
| `highlight_words.words` | string[] | yes | Words or short phrases to style wherever they are said, whole words only |
| `highlight_words.clip_ids` | string[] |  | Text clips to style instead of every caption |
| `highlight_words.match_case` | boolean |  | Match the case as written (default: any case) |
| `highlight_words.color` | string |  | CSS fill color; replaces the range gradient |
| `highlight_words.gradient` | { from, to, angle } |  | Linear fill gradient |
| `highlight_words.gradient.from` | string | yes | Start CSS color |
| `highlight_words.gradient.to` | string | yes | End CSS color |
| `highlight_words.gradient.angle` | number | yes | Angle in degrees |
| `highlight_words.weight` | number |  | Font weight (100..900) |
| `highlight_words.italic` | boolean |  | Italic letters |
| `highlight_words.underline` | boolean |  | Underline letters |
| `highlight_words.scale` | number |  | Size multiplier relative to the base size (0.25..4) |
| `highlight_words.font` | string |  | Font family, when it differs from the title's (an italic Instrument Serif word in an Inter line); it keeps the line's baseline |
| `highlight_words.clear` | boolean |  | Remove the styling from these words instead |
| `replace_text` | { find, replace, match_case, whole_word } |  | Find and replace in every caption |
| `replace_text.find` | string | yes | Text to find |
| `replace_text.replace` | string | yes | Replacement (may be empty) |
| `replace_text.match_case` | boolean |  | Match case |
| `replace_text.whole_word` | boolean |  | Whole words only |

Example:

```json
{"name":"set_caption_look","arguments":{"look":"pop","y":-0.2,"size":52,"maxWidth":0.6,"highlight_words":{"words":["free","today"],"color":"#ffd84d"}}}
```

### add_callout

Ring a part of a screen recording or a shot and dim the rest, staying on it through the clip's zooms and pans. region is the part, {x, y, w, h} in fractions of the picture (read it off preview_media with grid true); at and duration say when; dim (0..1) darkens around it; to glides on to other parts; sound true clicks on each.

Point at a part of a screen recording or shot, as explainers do: a ring, box or rounded box that draws on around region, with the rest of the frame dimmed through a hole the same shape, both pinned to clip_id's picture, so they stay on the part through that clip's zooms and pans (frame_region, keys) and any later edit of them; to glides them on to other parts. region is in fractions of that clip's source picture, as frame_region takes it (x, y its top-left corner): give the part itself, the ring is drawn a few pixels clear of it. Two shape layers, the dim under the ring, grouped (they move, copy and delete together; each edits like any shape), above everything at that time. Example, the Split button of a 2560x1440 recording, then the clip's edge: {clip_id: 'c_1', region: {x: 0.102, y: 0.542, w: 0.018, h: 0.03}, at: 14.2, duration: 4.3, to: [{region: {x: 0.515, y: 0.825, w: 0.06, h: 0.095}, at: 15.83}], sound: true}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The footage it points at (a video or picture clip on the same timeline) |
| `region` | { x, y, w, h } | yes | The part to point at, in fractions of that clip's source picture: x, y its top-left corner |
| `region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `shape` | "ring" \| "box" \| "rounded" |  | ring (an ellipse around it), box, or rounded (a box with round corners; default) |
| `dim` | number |  | How dark the rest of the frame goes, 0 (no dim, only the ring) .. 1; default 0.5 (0..1) |
| `draw_on` | number |  | Seconds the ring takes to draw on around it; 0 shows it whole at once. Default 0.35 (0..5) |
| `at` | number | yes | Timeline seconds it starts (0..) |
| `duration` | number |  | Seconds it stays; default 2 (0.1..) |
| `to` | { region, at, glide, sound }[] |  | Glides, in order: each reaches its region at its at (timeline seconds), moving there from where it was over glide seconds |
| `to[].region` | { x, y, w, h } | yes | The next part, in the same clip's source fractions |
| `to[].region.x` | number | yes | Left edge, a fraction of the picture's width (0..1) |
| `to[].region.y` | number | yes | Top edge, a fraction of its height (0..1) |
| `to[].region.w` | number | yes | Width, a fraction of the picture's width (0.01..1) |
| `to[].region.h` | number | yes | Height, a fraction of its height (0.01..1) |
| `to[].at` | number | yes | Timeline seconds it arrives there (0..) |
| `to[].glide` | number |  | Seconds the move takes, ending at at; default 0.4 (0.03..10) |
| `to[].sound` | boolean |  | A soft click as it arrives there; default the callout's sound |
| `color` | string |  | The ring's color, CSS; default the brand kit's accent |
| `stroke_width` | number |  | The ring's outline, pixels at 1080p; default 6 (1..40) |
| `sound` | boolean |  | A soft click as the ring draws on and as it arrives at each to (a to's own sound: false leaves that one silent, true clicks it alone), on the effects track (default false). Made on this computer: not inside a batch unless the project has a click already |

Example:

```json
{"name":"add_callout","arguments":{"clip_id":"c_rec","region":{"x":0.102,"y":0.542,"w":0.018,"h":0.03},"at":14.2,"duration":4.3,"dim":0.5,"to":[{"region":{"x":0.515,"y":0.825,"w":0.06,"h":0.095},"at":15.83}],"sound":true}}
```

### add_shape

Add a shape layer: a rectangle, rounded_rectangle, ellipse or line, with a solid or two-color gradient fill, an outline and a draw-on amount. The pieces of lower thirds, callouts, CTA buttons (a rounded_rectangle with radius 1 is a pill), progress bars and end cards. It lands above everything at that time (or on track_id), so add a box before the text that sits on it. Sizes are fractions of the canvas; x and y move its center from the canvas center. Every number animates: set_param or set_keyframes on shape.width, shape.height, shape.radius, shape.stroke.width, shape.draw, shape.feather, shape.gradient.angle, shape.gradient.x, shape.gradient.y, shape.gradient.radius, plus the usual transform.*, opacity. Draw a line or outline on by keying shape.draw from 0 to 1. Soft light without image files: an ellipse with feather (a soft edge, pixels) or a radial gradient to transparent is a glow; add a blur effect (amount up to 500) for more. Example lower-third bar: {kind: 'rectangle', start: 1, duration: 4, x: -0.25, y: 0.33, width: 0.4, height: 0.09, color: '#101418'}; a background glow: {kind: 'ellipse', start: 0, duration: 8, width: 0.6, height: 0.8, gradient: {kind: 'radial', from: '#6a5cffcc', to: 'transparent'}, feather: 120}. Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `kind` | "rectangle" \| "rounded_rectangle" \| "ellipse" \| "line" | yes | Shape |
| `start` | number | yes | Seconds (0..) |
| `duration` | number | yes | Seconds (0.001..) |
| `x` | number |  | Center's horizontal offset from the canvas center, fraction of its width (-0.5 left edge .. 0.5 right edge; default 0) |
| `y` | number |  | Center's vertical offset, fraction of the canvas height (-0.5 top .. 0.5 bottom; 0.35 is lower-third height; default 0) |
| `width` | number |  | Width, fraction of the canvas width (a line's length); default 0.3, an ellipse 0.2 (0.001..4) |
| `height` | number |  | Height, fraction of the canvas height (unused by lines); default 0.1, an ellipse a circle as wide as width (0.001..4) |
| `color` | string |  | Fill color, CSS: '#ff3366', '#00000099' (with alpha), 'rgba(0,0,0,0.6)', 'white'; a line's color. Default #ffffff |
| `gradient` | { from, to, angle, kind, x, y, radius } |  | A two-color fill instead of color: linear (default) or radial |
| `gradient.from` | string | yes | Color at the start (radial: the center) |
| `gradient.to` | string | yes | Color at the end (radial: the rim); 'transparent' fades out |
| `gradient.angle` | number |  | Linear: degrees, 0 runs left to right (default), 90 top to bottom, 45 diagonal |
| `gradient.kind` | "linear" \| "radial" |  | linear (default) or radial: from at the center to `to` at the rim, an ellipse fitting the box |
| `gradient.x` | number |  | Radial: the center's move from the box's middle, a fraction of its width (default 0) (-2..2) |
| `gradient.y` | number |  | Radial: the center's move, a fraction of the box's height, down positive (default 0) (-2..2) |
| `gradient.radius` | number |  | Radial: where `to` is reached, a fraction of the box's half size (default 1, its sides) (0.001..10) |
| `fill` | boolean |  | false draws only the outline (give stroke_width); default true |
| `stroke_color` | string |  | Outline color, CSS; default white, or color when fill is false |
| `stroke_width` | number |  | Outline width in pixels at a 1080-pixel-tall canvas, centered on the edge; a line's thickness (default 8). Default no outline (0..400) |
| `radius` | number |  | Rectangle corner roundness: 0 square, 1 a pill (radius half the shorter side); rounded_rectangle defaults to 0.35 (0..1) |
| `draw` | number |  | Share of the outline or line drawn, 0..1, from the top center clockwise (a line: from its left end), as After Effects' Trim Paths End; fills are not trimmed. Default 1 (0..1) |
| `feather` | number |  | Soft edge: the shape blurred, its edge fading over this many pixels at 1080p, centered on it, with a Gaussian falloff (0 crisp, default); a feather wider than the shape also dims its middle, as a blur would. An ellipse feathered by half its size or more is a soft glow (0..1000) |
| `rotation` | number |  | Degrees, clockwise (turn a line to any angle) |
| `opacity` | number |  | 0..1, default 1 (0..1) |
| `track_id` | string |  | Track id; default above everything at that time |
| `anchor` | { clip_id, x, y } |  | Pin it to a point of a clip's picture instead of giving x and y: its center goes there and follows that clip's position, scale and keys (frame_region zooms and pans included) through later edits |
| `anchor.clip_id` | string | yes | The clip whose picture it follows (the screen recording or shot under it), on the same timeline |
| `anchor.x` | number | yes | The point across that clip's source picture: 0 its left edge, 1 its right (frame_region's units) (-1..2) |
| `anchor.y` | number | yes | The point down it: 0 its top, 1 its bottom (-1..2) |

Example:

```json
{"name":"add_shape","arguments":{"kind":"rounded_rectangle","start":2,"duration":3,"x":-0.25,"y":0.32,"width":0.4,"height":0.1,"color":"#14101fcc","radius":0.3}}
```

### add_sticker

Add a sticker above everything at that time: an emoji, or a drawn arrow, circle, underline, bubble or badge. name is its id, its label or the emoji itself (fire, thumbs-up, curved-arrow-red, circle-yellow, subscribe); list_catalog section stickers with a query searches them.

Add a sticker from the built-in library (emoji, or drawn arrows, circles, underlines, bubbles, badges) as an image overlay above everything at that time. name is a sticker id, label or the emoji itself: 'fire', 'thumbs-up', 'curved-arrow-red', 'circle-yellow', 'subscribe', '🎉'. window.videoEditor.stickers() lists them; window.videoEditor.exec draws the sticker's image before placing it. Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Sticker id, label or emoji |
| `start` | number | yes | Seconds (0..) |
| `duration` | number |  | Seconds; default 3 (0.04..) |
| `x` | number |  | Horizontal offset from center, -0.5..0.5 |
| `y` | number |  | Vertical offset from center, -0.5..0.5 |
| `scale` | number |  | 1 = fit the canvas; default 0.3 (0.01..) |
| `motion` | "still" \| "pop" \| "float" \| "pulse" \| "sway" \| "heartbeat" |  | Entrance and loop animation |

Example:

```json
{"name":"add_sticker","arguments":{"name":"fire","start":3,"duration":1.5,"x":0.3,"y":-0.2,"motion":"pop"}}
```

### add_progress_bar

Add a thin bar that fills from left to right as the video plays, for tutorials, lists and shorts. It covers the project as it is now, so add it last; after the length changes, delete it and add it again.

Add a progress bar: a thin line along the bottom (or top) edge that fills from left to right as the video plays, so a viewer sees how far along it is (tutorials, list videos, shorts). It runs from start to end (default the whole project as it is now, so add it last), above everything. It is a line shape with shape.draw keyed 0 to 1: set_picture, set_param and delete_clips work on it; after the video's length changes, delete it and add it again.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `start` | number |  | Seconds it starts filling; default 0 (0..) |
| `end` | number |  | Seconds it is full; default the project's end (0..) |
| `edge` | "bottom" \| "top" |  | Which edge it runs along; default bottom |
| `thickness` | number |  | Pixels at a 1080-pixel-tall canvas; default 10 (1..200) |
| `color` | string |  | CSS color; default the brand kit's accent |
| `opacity` | number |  | 0..1, default 1 (0..1) |

Example:

```json
{"name":"add_progress_bar","arguments":{"color":"#ffd23f","thickness":12}}
```

### add_audio_visualizer

Add a graphic that moves with the sound, for music, lyric videos and podcast clips. look is bars, line, ring or dots; ring with around_clip_id fits it around a cover or a portrait. It listens to the music and voices unless sound_from names a track or a clip, and shows waveform suits a voice. set_picture shape changes it.

Add an audio visualizer: a graphic that moves with the sound under it, for music, lyric videos and podcast clips. Four looks: bars, line, ring (around an album cover or a portrait) and dots. It draws the same picture at a frame every time, in the preview and in the export, and follows later changes of the sound (trims, volume, speed, mute). It runs over the whole project unless start and duration say otherwise, above everything, low in the frame (a ring in the middle). Sizes are fractions of the canvas. It is a shape layer: set_picture changes it (shape, with shape.visualizer for what is below), its position, scale, rotation, opacity, blend, glow and shadow, and set_keyframes animates it, shape.width and shape.height too. Example, a ring around a cover: {look: 'ring', around_clip_id: 'c_cover', gradient: {from: '#ff5f8f', to: '#ffb35c'}}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `look` | "bars" \| "line" \| "ring" \| "dots" | yes | bars: thin bars up and down from a middle line, bass in the middle; line: a smooth curve over a soft fill; ring: bars around a circle, for an album cover or a portrait; dots: columns of cells like a level meter, bass at the left |
| `shows` | "spectrum" \| "waveform" |  | spectrum (default): how loud each pitch is, bass to treble. waveform: how loud the sound was over the last moments, now in the middle and flowing outward; best for a voice |
| `sound_from` | string |  | What it listens to: a clip's id (every piece of that file, so cutting it up later changes nothing) or a track's id. Default mix: the music and voices of the whole project, without sound effects and ambience |
| `bars` | number |  | Bars across, or around the ring; default by look, bars 56, line 40, ring 96, dots 28. For a line, how fine its curve is (8..128) |
| `thickness` | number |  | A bar's share of its place, 0.05 thin .. 1 touching the next (0.05..1) |
| `fall` | number |  | Seconds a full bar takes to fall to nothing: 0.2 is nervous, 1 is calm. It always rises at once, on the frame of the sound (0.05..2) |
| `hole` | number |  | Ring: its empty middle's share of its size (0.2..0.95) |
| `around_clip_id` | string |  | Ring: fit it around this picture or video clip and pin it there. The clip is cut to a circle (unless it already has a circle mask) and made smaller if the ring would leave the frame |
| `start` | number |  | Seconds; default 0, or where around_clip_id starts (0..) |
| `duration` | number |  | Seconds; default to the end of the project, or of around_clip_id (0.001..) |
| `x` | number |  | Center's horizontal offset from the canvas center, fraction of its width; default 0 |
| `y` | number |  | Center's vertical offset, fraction of the canvas height, down positive |
| `width` | number |  | Fraction of the canvas width (0.001..4) |
| `height` | number |  | Fraction of the canvas height: a full bar's length (0.001..4) |
| `color` | string |  | One color for all of it, CSS |
| `gradient` | { from, to, angle, kind, x, y, radius } |  | Two colors across it instead of color |
| `gradient.from` | string | yes | Color at the start (radial: the center) |
| `gradient.to` | string | yes | Color at the end |
| `gradient.angle` | number |  | Degrees: 0 left to right (default), 90 top to bottom |
| `gradient.kind` | "linear" \| "radial" |  | linear (default) or radial: from at the center to `to` at the rim, an ellipse fitting the box |
| `gradient.x` | number |  | Radial: the center's move from the box's middle, a fraction of its width (default 0) (-2..2) |
| `gradient.y` | number |  | Radial: the center's move, a fraction of the box's height, down positive (default 0) (-2..2) |
| `gradient.radius` | number |  | Radial: where `to` is reached, a fraction of the box's half size (default 1, its sides) (0.001..10) |
| `radius` | number |  | Corners of its bars or cells: 0 square .. 1 round (default) (0..1) |

Example:

```json
{"name":"add_audio_visualizer","arguments":{"look":"ring","around_clip_id":"c_cover","gradient":{"from":"#ff5f8f","to":"#ffb35c"}}}
```

### add_credits

Roll credits up the frame at one steady speed. text is the lines, one a row; an empty line leaves a gap. line_seconds sets how long each stays readable, and the clip's length follows.

Roll credits: lines of text travel up the frame at one steady speed, from below it to above it (Premiere's roll, Resolve's scroll, Final Cut's scrolling credits), for end credits, thanks and long lists. text is the lines, \n between them; an empty line leaves a gap one line high. Without duration every line crosses the frame in line_seconds (default 6: comfortable online, cinema runs 8 to 10, under 3 is hard to read) and the roll lasts as long as its lines need (the answer says how long, so the music and the end can be fitted to it); with duration the whole roll takes that long, and the answer says how long each line is on screen. It is made of grouped titles of up to 8 lines, each on screen only while it crosses, above everything at that time: they move and delete together, and set_text with their clip_ids restyles them. Put it over black (add_color_clip) or over the last shot dimmed (set_param adjust.exposure about -40 on that shot), one with no title or logo of its own where the roll crosses. check_project does not judge a roll by how long it is up or where it enters and leaves. Example: {text: 'Directed by\nJordan Lee\n\nEdited by\nSam Rivera', start: 62}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `text` | string | yes | The lines, \n between them; an empty line is a gap |
| `start` | number | yes | Seconds the first line enters at the bottom (0..) |
| `duration` | number |  | Seconds the whole roll takes, first line in to last line out; default as long as line_seconds needs (0.5..) |
| `line_seconds` | number |  | Seconds a line takes to cross the frame when duration is not given; default 6 (1..60) |
| `x` | number |  | Horizontal offset from the center, -0.5..0.5; default 0 |
| `style` | { font, size, color, bold, weight, italic, align, highlight, highlightStyle, pill, case, background, stroke, stroke2, shadow, glow, gradient, accent, letterSpacing, lineHeight, maxWidth, vertical, bend } |  | The text's look; fields left out keep their value (or the default look for new text); its fields are add_text's style (help add_text) |

Example:

```json
{"name":"add_credits","arguments":{"text":"Directed by\nJordan Lee\n\nEdited by\nSam Rivera","start":62}}
```

### text_behind_subject

Put titles behind the person or product in a shot: the subject is cut out on this computer and drawn again over them. clip_id is the shot, text_clip_ids the titles above it. It takes seconds to minutes, and the first run downloads the model.

Put titles (or stickers) behind the person or product in a video or picture clip, the 'text behind the subject' look: the clip's background is removed on this computer (a video's matte as Remove background makes it; a picture is cut out once into a new picture; the first run downloads the model), and a copy showing only the subject goes on a new track right above the titles' track, silent and grouped with the original so they move together; an adjustment layer between the copy and the clip (a grade kept under the titles) would not reach the copy, so the copy takes its grade (look, sliders, LUT, effects) as its own. The answer says where the copy went (placed) and what grade it took (graded, note). Titles below the clip are lifted above it first. Works best when a large title overlaps the subject. One undoable edit; answers the copy's id (subject_clip_id).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The video or picture clip with the person or product |
| `text_clip_ids` | string[] | yes | The titles (or stickers) to put behind the subject; they must play while the video does |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"text_behind_subject","arguments":{"clip_id":"c_2","text_clip_ids":["c_5"]}}
```

## Short-form elements

What modern shorts are built from, each one call that leaves ordinary clips in a group.

### add_social_card

Add a social-style card over the footage: a comment being answered, a post, a notification, a direct message or a search being typed. One box that fits its words, generic on purpose (no app's logo or colors), readable on 9:16, 1:1 and 16:9, inside the safe area and above the captions showing then; it pops in over 0.2 s and fades out. comment: who and what they said in a bubble with their picture on its corner, the usual opening of a reply video. post: picture, name and handle over the text, with time and likes under it. notification: an icon with a title line and the text. message: a bubble in the accent color. search: a search box the text types itself into. The parts are ordinary clips in one group (transform_group moves it; delete_clips with all their ids removes it); a comment's and a message's box follow the text when it is edited, for the others add the card again. Example: {kind: 'comment', name: 'Maya', text: 'How is it that smooth?', likes: '1.2K', start: 0}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `kind` | "comment" \| "post" \| "notification" \| "message" \| "search" | yes | Which card |
| `text` | string | yes | What it says; a post reads best under 25 words |
| `name` | string |  | Who wrote it, or the app a notification is from; cut with an ellipsis past one line |
| `handle` | string |  | post: a line under the name, as '@maya'; the others use it when there is no name |
| `avatar` | string |  | Image asset id for the picture; default the name's first letter on a color |
| `likes` | string |  | As it should read: '1.2K' becomes '1.2K likes', other words stay |
| `time` | string |  | As it should read: '2h', 'now' |
| `meta` | string |  | Anything more on the small line, as '214 replies' |
| `start` | number | yes | Timeline seconds (0..) |
| `duration` | number |  | Seconds; default 2.7, longer when the words take longer to read (0.3..) |
| `y` | number |  | The card's middle, a fraction of the frame's height from the center (-0.5 top .. 0.5 bottom); default -0.2, kept inside the safe area (-0.5..0.5) |
| `theme` | "light" \| "dark" |  | light (default) or dark |
| `accent` | string |  | CSS color of a message's bubble, a notification's icon and the likes; default the brand's primary |

Example:

```json
{"name":"add_social_card","arguments":{"kind":"comment","name":"Maya","text":"How is it that smooth?","likes":"1.2K","time":"2h","start":0}}
```

### add_chat

Play a text conversation: bubbles come in one after another, theirs on the left and mine on the right, each pushing the ones before it up, with typing dots before theirs and a sound for each. Messages come 0.8 to 1.5 s apart, by how long the one before takes to read; interval sets one pace, and a message's at (timeline seconds) puts it on a word of a voiceover. A longer chat scrolls: bubbles pushed past the top fade out there. Every bubble is a text clip in one group, its box as large as its words; a message edited to more lines grows up over the one before, so for longer words add the chat again. The answer says when each message lands. Keep each message under 12 words. Example: {messages: [{from: 'them', text: 'Did it ship?'}, {from: 'me', text: 'An hour ago'}], name: 'Sam', start: 1}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `messages` | { from, text, at }[] | yes | In order |
| `messages[].from` | "me" \| "them" | yes | me (right, accent color) or them (left) |
| `messages[].text` | string | yes | What it says |
| `messages[].at` | number |  | Timeline seconds it lands at; default after the one before (0..) |
| `name` | string |  | Who the chat is with, on a tag above it |
| `start` | number | yes | Timeline seconds (0..) |
| `interval` | number |  | Seconds between messages, in place of the reading pace (0.4..10) |
| `typing` | boolean |  | Typing dots for half a second before each of theirs (default true) |
| `sound` | boolean |  | A sent and a received sound (default true). Made on this computer: inside a batch only when the project has them already |
| `theme` | "light" \| "dark" |  | Their bubbles: light (default) or dark |
| `accent` | string |  | CSS color of my bubbles; default the brand's primary |
| `y` | number |  | The chat's middle, a fraction of the frame's height from the center; default the safe area's middle (-0.5..0.5) |

Example:

```json
{"name":"add_chat","arguments":{"name":"Sam","messages":[{"from":"them","text":"Did it ship?"},{"from":"me","text":"An hour ago"}],"start":1}}
```

### add_ranked_list

Add a ranking or a list that fills in: the numbers stand in a column from the start and the items come in one at a time, a bar behind the one being talked about. Up to 10 items in one type size that fits them all, a title in a box over them, on the left of the safe area so the footage stays in view. order down counts down to number 1 (items are still given 1 first); style ranked colors the first three gold, silver and bronze. Give each item its at (timeline seconds, when its clip or its line starts), else they come evenly over duration. All parts are text and shape clips in one group. Example: {title: 'Best ramen in town', items: [{text: 'Kojima', at: 9}, {text: 'Ten Ten', at: 5}, {text: 'Moto', at: 1}], start: 0, duration: 13, order: 'down', style: 'ranked'}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `title` | string |  | What is ranked; up to two lines |
| `items` | { text, at }[] | yes | Number 1 first; two or three words each read best |
| `items[].text` | string | yes | The item |
| `items[].at` | number |  | Timeline seconds it comes in at (0..) |
| `start` | number | yes | Timeline seconds (0..) |
| `duration` | number |  | Seconds; default 2 an item and one more (1..) |
| `order` | "up" \| "down" |  | up: 1 comes in first (default); down: a countdown to 1 |
| `style` | "numbered" \| "ranked" |  | numbered (default) or ranked (1. 2. 3. in gold, silver and bronze) |
| `y` | number |  | The list's middle, a fraction of the frame's height from the center; default the safe area's middle (-0.5..0.5) |

Example:

```json
{"name":"add_ranked_list","arguments":{"title":"Best ramen in town","items":[{"text":"Kojima","at":9},{"text":"Ten Ten","at":5},{"text":"Moto","at":1}],"start":0,"duration":13,"order":"down","style":"ranked"}}
```

### add_name_card

Introduce a person with a freeze frame: the shot holds at `at`, turns gray, and the name lands in big type with a shutter and a hit. When the clip has a matte (remove_background run on it before), the person stands out in color with a thick white outline; otherwise the whole held frame moves in slightly. The hold is inserted: the rest of the shot plays on after it. Pick a frame with the face clear and the eyes open (preview_media), and leave the lower third free. Example: {clip_id: 'c_1', at: 3.2, name: 'Ana Ruiz', role: 'Head baker'}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The video clip to freeze |
| `at` | number | yes | Timeline seconds of the frame to hold (0..) |
| `name` | string | yes | The name |
| `role` | string |  | A line under it |
| `seconds` | number |  | How long it holds; default 2 (0.8..10) |
| `sound` | boolean |  | A shutter as it freezes and a hit as the name lands (default true). Made on this computer: inside a batch only when the project has them already |

Example:

```json
{"name":"add_name_card","arguments":{"clip_id":"c_1","at":3.2,"name":"Ana Ruiz","role":"Head baker"}}
```

### add_before_after

Compare two pictures with a wipe: a white line crosses the frame, stops halfway with both showing, then goes on, each side named. before and after are asset ids or clip ids; a before clip stays where it is and is wiped over, an after clip is copied with its look (a graded copy of the same shot shows a grade). Both fill the frame, silent, grouped above everything but the captions. Example: {before: 'c_1', after: 'a_9', duration: 4, labels: ['Before', 'After']}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `before` | string | yes | Clip id (in place) or video or image asset id |
| `after` | string | yes | Clip id (a copy is used) or video or image asset id |
| `start` | number |  | Timeline seconds; default where the before clip starts (0..) |
| `duration` | number |  | Seconds; default 4, at least 2.5 to be read (1..) |
| `direction` | "right" \| "left" \| "down" \| "up" |  | The way the line travels; default right |
| `labels` | string[] |  | The two names, before first; default Before and After; '' leaves one out |

Example:

```json
{"name":"add_before_after","arguments":{"before":"c_1","after":"a_9","duration":4,"labels":["Before","After"]}}
```

## Look

Color, effects and transitions.

### set_color

Grade clips, or everything under an adjustment clip: a look (filter), a LUT, basic adjustments, HSL bands, tone curves and curves over the hue, color wheels or a tint. Give only the parts to change. One look over a whole film: add_adjustment_clip across it, then this on that clip.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Pictures or adjustment clips |
| `filter` | { type, intensity } |  | A color look (list_catalog filters) |
| `filter.type` | "vivid" \| "bright" \| "warm" \| "cool" \| "golden" \| "teal" \| "film" \| "vintage" \| "matte" \| "cinematic" \| "moody" \| "dreamy" \| "neon" \| "forest" \| "mono" \| "noir" \| "silver" \| "none" | yes | Filter (look) |
| `filter.intensity` | number |  | 0..1 (0..1) |
| `lut` | { lut_id, intensity } |  | A .cube file, by the id import_media gave it |
| `lut.lut_id` | string | yes | LUT id, or 'none' |
| `lut.intensity` | number |  | 0..1 (0..1) |
| `adjust` | { exposure, brightness, contrast, saturation, vibrance, temperature, tint, highlights, shadows, whites, blacks, hue, fade, sharpen, vignette, grain, at } |  | Basic sliders |
| `adjust.exposure` | number |  | 0 is unchanged (-100..100) |
| `adjust.brightness` | number |  | 0 is unchanged (-100..100) |
| `adjust.contrast` | number |  | 0 is unchanged (-100..100) |
| `adjust.saturation` | number |  | 0 is unchanged (-100..100) |
| `adjust.vibrance` | number |  | 0 is unchanged (-100..100) |
| `adjust.temperature` | number |  | 0 is unchanged (-100..100) |
| `adjust.tint` | number |  | 0 is unchanged (-100..100) |
| `adjust.highlights` | number |  | 0 is unchanged (-100..100) |
| `adjust.shadows` | number |  | 0 is unchanged (-100..100) |
| `adjust.whites` | number |  | 0 is unchanged (-100..100) |
| `adjust.blacks` | number |  | 0 is unchanged (-100..100) |
| `adjust.hue` | number |  | Degrees (-180..180) |
| `adjust.fade` | number |  | 0 is none (0..100) |
| `adjust.sharpen` | number |  | 0 is none (0..100) |
| `adjust.vignette` | number |  | 0 is none (0..100) |
| `adjust.grain` | number |  | 0 is none (0..100) |
| `adjust.at` | number |  | Timeline seconds: key the values there instead of setting them |
| `hsl` | { band, hue, saturation, lightness, reset }[] |  | One entry a color band |
| `hsl[].band` | "red" \| "orange" \| "yellow" \| "green" \| "cyan" \| "blue" \| "purple" \| "magenta" \| "all" | yes | Color range |
| `hsl[].hue` | number |  | -100..100 (-100..100) |
| `hsl[].saturation` | number |  | -100..100 (-100..100) |
| `hsl[].lightness` | number |  | -100..100 (-100..100) |
| `hsl[].reset` | boolean |  | Zero the band(s) before applying the values given |
| `curves` | { channel, points }[] |  | One entry a channel |
| `curves[].channel` | "luma" \| "r" \| "g" \| "b" \| "hueSat" \| "hueHue" \| "hueLuma" | yes | Which curve |
| `curves[].points` | number[][] |  | [input, output] pairs, each 0..1 |
| `wheels` | { wheel, r, g, b, y, hue, amount, reset }[] |  | One entry a wheel |
| `wheels[].wheel` | "lift" \| "gamma" \| "gain" \| "offset" | yes | Which wheel |
| `wheels[].r` | number |  | Red balance, -100..100 (-100..100) |
| `wheels[].g` | number |  | Green balance, -100..100 (-100..100) |
| `wheels[].b` | number |  | Blue balance, -100..100 (-100..100) |
| `wheels[].y` | number |  | Luminance, -100..100 (-100..100) |
| `wheels[].hue` | number |  | Push the balance toward this hue, degrees (0..360) |
| `wheels[].amount` | number |  | How far toward hue, 0..100 (default 20) (0..100) |
| `wheels[].reset` | boolean |  | Neutral before applying the values given |
| `colorize` | { color, amount, off, at } |  | Tint the picture one color, black staying black |
| `colorize.color` | string |  | CSS color white becomes, e.g. #ffb347 amber; its alpha multiplies amount |
| `colorize.amount` | number |  | 0..1, how much of the colorized picture shows over the original (default 1) (0..1) |
| `colorize.off` | boolean |  | Remove the colorize and its keyframes |
| `colorize.at` | number |  | Timeline seconds, for a keyframed amount |

Example:

```json
{"name":"set_color","arguments":{"clip_ids":["c_grade"],"filter":{"type":"teal","intensity":0.8},"adjust":{"contrast":10,"saturation":8}}}
```

### match_color

Match other shots to a reference shot's color, so every angle and cutaway looks like one film. Replaces the targets' own look; calling it again does not add up. Put one look over everything afterwards, on an adjustment clip.

Match video or picture clips to a reference shot's rendered look. Samples five frames per clip, replaces the targets' look with editable RGB curves and saturation, preserves the master curve, and applies all targets in one undo step. Reports mean channel differences in levels before and after. Re-running samples targets without their look, so the match does not compound.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `reference_clip_id` | string | yes | Video or picture clip whose rendered look to match |
| `clip_ids` | string[] | yes | One or more target video or picture clip IDs, excluding the reference |
| `strength` | number |  | Mix the correction toward identity, 0..1 (default 1); zero leaves the project unchanged (0..1) |
| `match_saturation` | boolean |  | Also match mean chroma using Basic saturation (default true) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"match_color","arguments":{"reference_clip_id":"c_1","clip_ids":["c_2","c_3"]}}
```

### add_effect

Put an effect on a picture or an adjustment clip; type none takes every effect off. params override the effect's defaults (list_catalog effects has each one's, with ranges). Keep a flash at 3 a second or slower: faster can trigger seizures (WCAG 2.3.1).

Add a video effect to a visual or adjustment clip. params override the effect's defaults. Keep the strobe flash (flash) at 3 flashes a second or slower: faster flashing can trigger seizures (WCAG 2.3.1). stepTime (rate 8 to 12) plays the clip as if shot at that many frames a second, the stop-motion look; on an adjustment clip it steps everything under it, cuts staying on time.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `type` | "blur" \| "zoomBlur" \| "pixelate" \| "rgbSplit" \| "glitch" \| "vhs" \| "grain" \| "scanlines" \| "invert" \| "posterize" \| "duotone" \| "mirror" \| "kaleidoscope" \| "fisheye" \| "shake" \| "zoomPulse" \| "zoom" \| "flash" \| "glow" \| "lightLeak" \| "denoise" \| "motionBlur" \| "sketch" \| "halftone" \| "stepTime" \| "camcorder" \| "dust" \| "letterbox" \| "magnify" \| "none" | yes | Effect |
| `params` | object |  | Effect parameters |

Example:

```json
{"name":"add_effect","arguments":{"clip_id":"c_123","type":"glow","params":{"amount":60,"threshold":88}}}
```

### set_transition

Put a transition on the cut after a clip, after several, or on every cut. The next clip must touch it; type none removes it. every_cut covers the main track, keeping transitions already there unless replace is true, and says which cuts it skipped and why.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string |  | The clip before the cut |
| `type` | "dissolve" \| "dipBlack" \| "dipWhite" \| "wipeLeft" \| "wipeRight" \| "wipeUp" \| "wipeDown" \| "circleOpen" \| "clockWipe" \| "slideLeft" \| "slideRight" \| "pushLeft" \| "pushUp" \| "zoomIn" \| "zoomOut" \| "spin" \| "blur" \| "pixelate" \| "glitch" \| "flash" \| "whipLeft" \| "whipRight" \| "zoomPunch" \| "spinBlur" \| "whipUp" \| "whipDown" \| "flip3d" \| "lumaFade" \| "filmBurn" \| "paperTear" \| "flashCut" \| "none" | yes | Transition |
| `duration` | number |  | Seconds; default 0.5, flashCut 0.15 (0.05..) |
| `clip_ids` | string[] |  | Several clips instead of clip_id: the clip before each cut |
| `every_cut` | boolean |  | Every cut on the main track instead |
| `audio` | boolean |  | every_cut: crossfade the sound too |
| `replace` | boolean |  | every_cut: replace the transitions already there |

Example:

```json
{"name":"set_transition","arguments":{"every_cut":true,"type":"dissolve","duration":0.5}}
```

### add_cinematic_bars

Letterbox the film to a wide ratio: 2.39 (default), 2.35, 2 or 1.85, above the footage and below the titles. animate_in and animate_out slide the bars. Calling it again over the same time replaces them.

Cinematic bars: letterbox the picture to a wide ratio, 2.39 (scope, default), 2.35, 2 or 1.85 (pillarboxed when the canvas is already wider), on any canvas shape. An adjustment layer with the letterbox effect on a Bars track above the footage and hits, below titles, from start (default 0) to end (default the picture's end); animate_in and animate_out slide the bars in and out over that many seconds. Calling it again over the same time replaces the bars. Example: {"ratio": 2.39, "start": 4.0, "animate_in": 0.4}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `ratio` | number |  | Width over height of the picture left between the bars (default 2.39) (1..4) |
| `start` | number |  | Timeline seconds (default 0) (0..) |
| `end` | number |  | Timeline seconds (default the end of the picture) (0..) |
| `animate_in` | number |  | Seconds the bars take to slide in (default 0: there at once) (0..10) |
| `animate_out` | number |  | Seconds they take to slide out at the end (default 0) (0..10) |

Example:

```json
{"name":"add_cinematic_bars","arguments":{"ratio":2.39,"animate_in":0.6}}
```

## Sound

Effects, places, levels and the mix.

### add_sound_effect

Add sound effects made on this computer: whooshes, pops, clicks, risers, impacts. start places one at a second; end_at ends it there instead, so a rise or a reverseCymbal peaks on the hit. sounds takes many in one call.

Add built-in sound effects, made on this computer, at a second or ending on one. They are whoosh (Whoosh, 0.8 s), swish (Swish, 0.35 s), pop (Pop, 0.15 s), click (Click, 0.06 s), ding (Ding, 1.4 s), success (Success, 0.5 s), rise (Riser, 2 s), impact (Impact, 1.2 s), subDrop (Sub drop, 1.8 s), braam (Braam, 3 s), reverseCymbal (Reverse cymbal, 2 s), glitch (Glitch, 0.5 s), shutter (Camera shutter, 0.25 s), swooshUp (Swoosh up, 0.9 s), boom (Boom, 1.5 s), messageSent (Message sent, 0.28 s), messageReceived (Message received, 0.5 s), keyboard (Keyboard typing, 1.4 s), cashRegister (Cash register, 1.3 s), recordScratch (Record scratch, 0.6 s), errorBuzz (Error buzz, 0.55 s), paper (Paper, 0.6 s), clockTick (Clock tick, 1 s), heartbeat (Heartbeat, 0.9 s). One lands at `start` (default the playhead), or so that it ENDS at `end_at`: a riser or reverse cymbal then peaks exactly there (put end_at on the drop or a cut); a hit, boom or sub drop goes at the beat with start. They land on the effects stem: an SFX track (made the first time, reused after; overlapping sounds get a second SFX track), never a gap on the voiceover or the music; track_id puts them on a track of your own. `sounds` places many at once, as one undo step: a whoosh on every cut of a montage in one call (it cannot go in batch). Each file is made once per project and reused. add_ambience lays continuous natural sound (wind, water, rain, city, a rocket's rumble, room tone). Answers the new clip ids.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | "whoosh" \| "swish" \| "pop" \| "click" \| "ding" \| "success" \| "rise" \| "impact" \| "subDrop" \| "braam" \| "reverseCymbal" \| "glitch" \| "shutter" \| "swooshUp" \| "boom" \| "messageSent" \| "messageReceived" \| "keyboard" \| "cashRegister" \| "recordScratch" \| "errorBuzz" \| "paper" \| "clockTick" \| "heartbeat" |  | Which effect (list_catalog section sound_effects has their lengths) |
| `start` | number |  | Timeline seconds the sound starts (0..) |
| `end_at` | number |  | Timeline seconds the sound ends instead (start = end_at - its length) (0..) |
| `volume` | number |  | Gain, 1 as made (0.5 is about -6 dB, 0.25 -12 dB); default 1 (0..4) |
| `track_id` | string |  | An audio track to put them on (default the SFX track); where a sound would overlap one there, a new track of its role just below |
| `sounds` | { name, start, end_at, volume, track_id }[] |  | Many sounds in one call instead of name: each with its own name, start or end_at, volume and track_id |
| `sounds[].name` | "whoosh" \| "swish" \| "pop" \| "click" \| "ding" \| "success" \| "rise" \| "impact" \| "subDrop" \| "braam" \| "reverseCymbal" \| "glitch" \| "shutter" \| "swooshUp" \| "boom" \| "messageSent" \| "messageReceived" \| "keyboard" \| "cashRegister" \| "recordScratch" \| "errorBuzz" \| "paper" \| "clockTick" \| "heartbeat" | yes | Which effect |
| `sounds[].start` | number |  | Timeline seconds it starts (default the playhead) (0..) |
| `sounds[].end_at` | number |  | Timeline seconds it ends instead (0..) |
| `sounds[].volume` | number |  | Gain, default 1 (0..4) |
| `sounds[].track_id` | string |  | Its audio track; default the call's track_id, else the SFX track |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"add_sound_effect","arguments":{"sounds":[{"name":"whoosh","start":3.9},{"name":"whoosh","start":7.9,"volume":0.6},{"name":"rise","end_at":12},{"name":"impact","start":12}]}}
```

### add_ambience

Lay a place's own sound under silent pictures, made on this computer: wind, stream, waterfall, surf, rain, rocket, city, or roomTone between lines. It runs from start to end, faded in and out, at a level that sits under a voice.

Lay continuous natural sound under the pictures, made on this computer (no recordings, nothing downloaded): wind (open-air wind in gusts, a low buffeting under it); stream (a brook babbling over stones, close); waterfall (a waterfall's steady roar, close enough to feel); surf (waves breaking on a beach and washing back, a distant roar between); rain (steady rain on leaves and ground, drops near and far); rocket (a rocket's launch heard from a distance: a deep roar with its crackle); city (a city street: cars passing near and far over the city's low hum); roomTone (a quiet room's air: ventilation and the room itself, for under and between lines). It runs from start (default the playhead) to end, or for length seconds (default to the end of the timeline), faded in and out (fade_in 1 s and fade_out 1.5 s by default), on the Ambience track (made the first time, reused after; never the voiceover, the music or the effects). Each bed moves slowly and at random as a recording does (gusts, waves arriving every 7 to 13 s, cars passing near and far) and its file loops without a seam; a bed past 300 s repeats it. Made at a level that sits under a voice with volume 1 (about -27 LUFS; the rocket -21, room tone -46): volume 0.5 is 6 dB quieter. The same name and seed reuse the file; another seed is another take. preview_audio with solo ambience hears it. Answers the clip ids, the file's asset id and the track. It cannot go in batch.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | "wind" \| "stream" \| "waterfall" \| "surf" \| "rain" \| "rocket" \| "city" \| "roomTone" | yes | Which bed (list_catalog section ambience describes each) |
| `start` | number |  | Timeline seconds it starts; default the playhead (0..) |
| `end` | number |  | Timeline seconds it ends; default the end of the timeline (0..) |
| `length` | number |  | Seconds it lasts, instead of end (0.5..) |
| `fade_in` | number |  | Seconds it fades in over; default 1 (0..) |
| `fade_out` | number |  | Seconds it fades out over; default 1.5 (0..) |
| `volume` | number |  | Gain, 1 as made (0.5 is about -6 dB); default 1 (0..4) |
| `seed` | integer |  | Another take of the same bed (default 1) (1..) |
| `track_id` | string |  | An audio track to put it on; default the Ambience track |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"add_ambience","arguments":{"name":"waterfall","start":22,"end":34,"fade_in":1.5,"fade_out":2,"volume":0.7}}
```

### set_sound

Shape clips' sound: clean a voice, change its character or pitch, compress, filter, add a room, echo or a tape stop. Give only the parts to change; a part's off: true removes it. voice_preset replaces the pitch, compressor, filters, echo and reverb, so it runs first. Volume and pan are set_param.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] |  | Video or audio clips |
| `track_id` | string |  | cleanup only: a whole audio track instead of clips, one chain across every cut (best for dialog) |
| `cleanup` | "dialog_cleanup" \| "podcast_voice" \| "music_bed" \| "broadcast_limiter" |  | A chain of EQ, gate, de-esser, compressor and limiter: dialog_cleanup for recorded talk |
| `voice_preset` | "none" \| "chipmunk" \| "deep" \| "robot" \| "radio" \| "telephone" \| "megaphone" \| "cave" \| "monster" |  | Voice character, or none to restore the preset's settings to defaults |
| `pitch` | number |  | Semitones relative to the original pitch; 12 is an octave up (-12..12) |
| `compressor` | { preset, threshold, ratio, knee, attack, release, makeup } |  | Even out loud and quiet |
| `compressor.preset` | "voice" \| "gentle" \| "strong" \| "off" |  | Starting point |
| `compressor.threshold` | number |  | dBFS where compression starts (-60..0) |
| `compressor.ratio` | number |  | dB in over the threshold per dB out (1..20) |
| `compressor.knee` | number |  | Soft knee, dB (0..40) |
| `compressor.attack` | number |  | Seconds (0..1) |
| `compressor.release` | number |  | Seconds (0..1) |
| `compressor.makeup` | number |  | Extra dB after the compressor's own makeup gain (presets: 0) (0..24) |
| `filter` | { type, cutoff, resonance, sweep, off, makeup, keep_loudness } |  | Low-pass (muffled) or high-pass (thin), with an optional sweep |
| `filter.type` | "lowpass" \| "highpass" | yes | Which filter |
| `filter.cutoff` | number |  | Hz (at sweep.start when sweeping) (20..20000) |
| `filter.resonance` | number |  | Peak at the cutoff, dB; 0 = smooth (0..24) |
| `filter.sweep` | { to, start, end, ease } |  | Move the cutoff from cutoff to `to` between two times (a filter sweep): keyframes, so it plays the same in preview and export |
| `filter.sweep.to` | number | yes | Cutoff at the end of the sweep, Hz (20..20000) |
| `filter.sweep.start` | number | yes | Timeline seconds the sweep begins (0..) |
| `filter.sweep.end` | number | yes | Timeline seconds it arrives (0..) |
| `filter.sweep.ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | Curve of the sweep (default linear: the same octaves each second); the keyframe tools' eases |
| `filter.off` | boolean |  | Remove this filter |
| `filter.makeup` | number |  | Gain after the filter, dB, to make up what it takes out (absent: 0) (-24..24) |
| `filter.keep_loudness` | boolean |  | Measure the clip before and after and set makeup so it stays as loud (a fixed filter only; not in a batch) |
| `reverb` | { preset, size, decay, mix, off } |  | A room around the sound |
| `reverb.preset` | "room" \| "hall" \| "cathedral" |  | Starting point |
| `reverb.size` | number |  | Room size, 0..1 (0..1) |
| `reverb.decay` | number |  | Seconds to fall 60 dB (RT60) (0.1..10) |
| `reverb.mix` | number |  | Wet share, 0..1 (0..1) |
| `reverb.off` | boolean |  | Remove the reverb |
| `echo` | { time, feedback, mix, off } |  | Repeats |
| `echo.time` | number |  | Seconds between repeats (0.01..2) |
| `echo.feedback` | number |  | Each repeat's level against the one before (0..0.9) |
| `echo.mix` | number |  | Wet share, 0..1 (0..1) |
| `echo.off` | boolean |  | Remove the echo |
| `tape_stop` | { duration, off } |  | Slow to a stop at the clip's end |
| `tape_stop.duration` | number |  | Seconds the stop takes (0.05..10) |
| `tape_stop.off` | boolean |  | Remove the tape stop |
| `channel_fill` | "both" \| "left" \| "right" |  | Which channel fills both |

Example:

```json
{"name":"set_sound","arguments":{"clip_ids":["c_3"],"filter":{"type":"lowpass","cutoff":400,"sweep":{"to":18000,"start":6,"end":8.4,"ease":"easeIn"}},"reverb":{"preset":"hall","mix":0.25}}}
```

### set_fades

Fade a clip's sound in and out, in SECONDS (a music bed: fade_in 1, fade_out 2). Works on audio clips and on video clips' own sound; a value left out keeps its fade, 0 removes it. curve sets both shapes, curve_in and curve_out override each side. Each fade is at most half the clip. Pictures fade with set_animation (slot in or out, type fade).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Audio or video clips |
| `fade_in` | number |  | Seconds (0..) |
| `fade_out` | number |  | Seconds (0..) |
| `curve` | "linear" \| "equalPower" \| "logarithmic" \| "exponential" \| "sCurve" |  | Fade shape: linear (steady amplitude), equalPower (sine, steady combined power), logarithmic (fast rise), exponential (slow rise), sCurve (smooth at both ends). Omitted keeps today's shape: linear fades, equalPower crossfades. |
| `curve_in` | "linear" \| "equalPower" \| "logarithmic" \| "exponential" \| "sCurve" |  | Fade shape: linear (steady amplitude), equalPower (sine, steady combined power), logarithmic (fast rise), exponential (slow rise), sCurve (smooth at both ends). Omitted keeps today's shape: linear fades, equalPower crossfades. |
| `curve_out` | "linear" \| "equalPower" \| "logarithmic" \| "exponential" \| "sCurve" |  | Fade shape: linear (steady amplitude), equalPower (sine, steady combined power), logarithmic (fast rise), exponential (slow rise), sCurve (smooth at both ends). Omitted keeps today's shape: linear fades, equalPower crossfades. |

Example:

```json
{"name":"set_fades","arguments":{"clip_ids":["c_123"],"fade_in":1,"fade_out":2,"curve_out":"sCurve"}}
```

### set_crossfade

Crossfade an audio clip into the next one on its track, so the join does not click. clip_id is the first of the two. 0.03 s hides a cut inside one song or one take; 0.25 s or more blends two. 0 removes it.

Crossfade an audio clip into the next clip on its track, which starts where it ends (two pieces of a song, two songs, two takes of a bed): with the chosen curve (default equalPower) over seconds, ending at the cut, the next clip's sound rising over the seconds before its start from its file before its in-point (it needs that much), this one falling over its last. 0 makes it a butt cut again. A butt cut ramps each side over 4 ms to stop a click, which leaves a few milliseconds of near-silence at the join; preview_audio's edges measure it. Both clips play at their own speed. Example: {"clip_id": "c_3", "seconds": 0.03}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The audio clip before the join |
| `seconds` | number | yes | Seconds of crossfade (0 removes it; at most 2) (0..2) |
| `curve` | "linear" \| "equalPower" \| "logarithmic" \| "exponential" \| "sCurve" |  | Fade shape: linear (steady amplitude), equalPower (sine, steady combined power), logarithmic (fast rise), exponential (slow rise), sCurve (smooth at both ends). Omitted keeps today's shape: linear fades, equalPower crossfades. |

Example:

```json
{"name":"set_crossfade","arguments":{"clip_id":"c_3","seconds":0.03}}
```

### normalize_loudness

Bring clips to one loudness by setting their volume, without clipping: target -14 LUFS suits online video, -16 podcasts, -23 European broadcast. Answers what each measured, the gain applied, and limited_by where the peak ceiling held it short.

Measure clips' loudness (EBU R128) and set their volume to reach a target without their true peak passing the ceiling (-1 dBTP; -2 for ATSC). Each clip answers lufs (what it measured before), gain_db (what was applied) and now_lufs (where that leaves it); limited_by says when the peak ceiling held it short of the target. -14 LUFS suits social video, -16 podcasts, -23 European broadcast, -24 US TV. spec names a delivery spec instead (its target and ceiling). A ducked clip keeps its duck: its volume keys scale so the loudest is the new level. Each clip is measured alone through its pitch, filters, saturation, ring modulation, compressor, fades and effect tails, using the export mixer at unit clip gain (track/master faders excluded). measure_loudness checks the mix.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Video or audio clip ids |
| `target` | number |  | LUFS, default -14 (-40..-5) |
| `spec` | "online" \| "ebu_r128" \| "atsc_a85" |  | online (-14 LUFS, -1 dBTP), ebu_r128 (-23 LUFS, -1 dBTP) or atsc_a85 (-24 LKFS, -2 dBTP); overrides target |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"normalize_loudness","arguments":{"clip_ids":["c_vo1","c_vo2"],"target":-16}}
```

### duck_under_speech

Lower the music wherever somebody speaks, as volume keys. track_id is the music's track (clip_id for one clip). voice_above_music_lu 10 to 15 sets how far the voice sits over it, and min_line_lu holds every line to at least that much. open_at brings the music up on a drop or a marker between lines. After the voice or the music changes, call it again.

Lower music wherever the other clips with sound under it (inside compound clips too) have speech, as editable volume keyframes: one clip (clip_id), or every clip of a music track as one bed (track_id: a song cut into pieces is ducked in one call, a line across a cut dipping on both sides). A voice's balance over music depends on the window it is measured in, and the answer names it: speech (while the voice speaks, every line from its first word to its last, together) and line (each line alone); measure_loudness by_track also gives program (the whole stretch, music between lines included, which reads lower). voice_above_music_lu aims the voice that many LU over the music in the speech window; min_line_lu holds every line to at least that many LU over the music, each line's dip as deep as it needs (with voice_above_music_lu, or depth, as the usual dip); max_line_lu holds every line to at most that many, a line over a quiet passage dipping less (never raised over its volume), so a quiet intro or a last hit is not emptied: by default 15 LU (or 3 over voice_above_music_lu or min_line_lu, when higher) whenever any of the three is given, and never under voice_above_music_lu (lines each under it cannot sit over it together); a line held under the ceiling moves the others so the lines together stay on voice_above_music_lu. All are measured again on the rendered stems; met is false for any measured line outside the requested bounds, including an infeasible ceiling when the bed is already too quiet at zero dip; balance answers the speech window's numbers, target and met, and per_line the lines' lowest, median and highest margins, the minimum and ceiling held to, and each line with its own dip. When the speech-window voice is under -23 LUFS or the dip exceeds 20 dB, a note names the quiet dialog clips and suggests normalize_loudness target -16 before ducking. Plain depth lowers by that many dB without measuring. Between lines: a pause shorter than min_gap (default 1.1 s) stays down so the music does not pump, and so does the music before a first line or after a last one that close to its start or end (no blip); a longer pause comes back up over release (default 0.4 s) and dips again 0.1 s before the next line. open_at brings the music up on chosen moments whatever their pause: timeline seconds, or marker labels ("Drop": every marker so labeled, as analyze_music marks a song's drops), so a drop between lines plays at the music's level; a moment inside a line stays down under the voice. The answer lists the pauses held down (held, seconds), each open_at moment with where the music is up around it (up) or the line it falls in (inside_line), and notes a drop marker the music stays down through. Volume keys made by hand (added or changed since the last duck: a lift on a drop, a hold before a hit) are kept wherever no line speaks, in place of the duck's own in that pause, the duck's level held at the lines either side; one under a line is replaced, and hand_keys lists both. The music keeps how it was ducked: a voice line that changes later (retake_voiceover) dips it again the same way, and an edit that moves a line under it, or moves the music and its dips (cut_music, move_clip), says so.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string |  | The music clip (or give track_id) |
| `track_id` | string |  | A music track: every clip with sound on it ducked as one bed, instead of clip_id |
| `voice_above_music_lu` | number |  | LU the voice sits over the music while it speaks (all lines together; 10-15 for a promo); measured and met, overrides depth (0..30) |
| `min_line_lu` | number |  | LU every line sits over the music at least (each line alone, its first word to its last); a line short of it dips deeper, measured and met (0..30) |
| `max_line_lu` | number |  | LU every line sits over the music at most; a line past it dips less, measured and met (default 15, or 3 over voice_above_music_lu or min_line_lu when higher) (0..30) |
| `depth` | number |  | dB to lower, default 12; with min_line_lu alone, the least dip under every line (default none) (1..40) |
| `open_at` | any[] |  | Moments the music comes up at between lines: timeline seconds, or marker labels ("Drop": every marker so labeled); default none |
| `min_gap` | number |  | Seconds a pause between lines must last for the music to come up (default 1.1: shorter pauses stay down, so the music does not pump) (0.2..10) |
| `release` | number |  | Seconds the music takes to come back up after a line (default 0.4) (0.05..3) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"duck_under_speech","arguments":{"track_id":"t_music","voice_above_music_lu":12,"min_line_lu":10}}
```

### sync_audio

Line a separately recorded sound up with its video by listening, or put it at a known offset. clip_id moves (the sound, or a second camera's video on a track above the main one, for switch_angles); video_clip_id is what it lines up with. offset places it without listening. Answers the offset and a confidence, and refuses when the sounds do not match.

Line up a separately recorded sound (a lav, a recorder) with the camera clip of the same take by matching their waveforms on this computer (CapCut's Sync video and audio, Resolve's Auto Sync Audio), then move the audio clip into sync, exact to the sample (one undo step; sound before 0 is trimmed off its head). Answers the offset (audio source seconds minus video source seconds) and a confidence; refuses when the sounds do not clearly match. A second camera syncs the same way, for switch_angles: clip_id its video clip (on a track above the main one, never on the main track) and video_clip_id the camera it lines up with.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The audio clip to move; or a second camera's video clip, with video_clip_id |
| `video_clip_id` | string |  | The camera clip; default the video with sound that plays with it longest (required when clip_id is a video) |
| `mute_camera` | boolean |  | Set the video's volume to 0 (default false) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `offset` | number |  | Do not listen: clip_id's source seconds minus video_clip_id's for the same moment (0 for a clip's own detached sound) |

Example:

```json
{"name":"sync_audio","arguments":{"clip_id":"c_mic","video_clip_id":"c_cam","mute_camera":true}}
```

## Check and deliver

Look, listen, check against the rules, export.

### preview_frames

Look at the edit as the export draws it: many moments on one sheet, one moment large, or consecutive frames of a stretch. With nothing given, the middle of every shot (up to 24), with the times shown. times picks the moments. at shows one large, for small type and detail. start (and end, fps) shows movement: frames in a row with the cuts and beat markers in that stretch.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `before` | boolean |  | Bypass the look for an ungraded comparison, without editing the project (default false) |
| `before_clip_ids` | string[] |  | Clip IDs whose look to bypass when before is true; default all visible clips, including adjustment layers |
| `times` | number[] |  | Seconds, up to 24; default the middle of every shot on the main track |
| `columns` | integer |  | Tiles a row, at most 8; default 4 (1..8) |
| `tile_width` | integer |  | Width of each frame, default 320 (120..640) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `at` | number |  | One moment, large (timeline seconds) (0..) |
| `max_width` | integer |  | With at: pixels wide, default 640 (64..1920) |
| `start` | number |  | A stretch to look at frame after frame, from here (0..) |
| `end` | number |  | With start: its end; default start + 2 (0..) |
| `fps` | number |  | With start: frames a second, default 8, at most 36 frames in all (1..30) |

Example:

```json
{"name":"preview_frames","arguments":{"times":[0.5,2,4,6,8,10,12,14]}}
```

### preview_audio

Hear a stretch of the mix, 30 s at most, or one stem (solo voice, music, effects or ambience). Answers the sound, its loudness and peaks, and how each join of two audio clips measures, with the fix for one that clicks; a video's own sound has no join readings. audio false answers the numbers alone.

Hear the sound: a stretch of the mix, or one stem, rendered offline through the mixer export uses (every clip's volume, fades, ducking keys, EQ, compressor, filters, reverb and echo tails), returned as a short audio content block (at most 30 s): format mp3 (default, LAME in WebAssembly, 96 kbps stereo), m4a (AAC, audio/mp4), or wav (16-bit, 24 kHz mono). MP3 falls back to M4A, then WAV if encoding is unavailable; M4A falls back to WAV. The answer names the actual format for a model that can listen, and as text the measurements for one that cannot: integrated loudness, the loudest 3 s and 400 ms, every second's loudness, the true peak, silent stretches, where the energy sits (below 250 Hz, to 4 kHz, above, and the octave slope; speech and most mixes slope -3 to -6 dB an octave), the stereo correlation and clipped samples; with solo mix also each stem's loudness (dialog, music, effects, ambience, by each track's role, and picture: what the video tracks play, their footage's own sound and any compound clip's mix), each its own integrated loudness where it sounds, so they do not add up to the mix's. edges measures, sample by sample, every place in the stretch where an audio clip meets the next on its track (a song's splice) and any clip start or end that is not clean: dip_db (a hole of a few milliseconds at the cut, as a butt cut's click guard leaves: -10 or deeper is heard as a tick), click_db (a sample step steeper than any around it and than the incoming file's own attack there, so a kick on the downbeat a cut lands on is no click), step_db (the level after against before; a join stepping 6 dB or more that the music makes there itself, on a new bar or hit, says so in step_note, and one inside a ring-out (the sound falling 6 dB or more over the second before) that neither file makes there is flagged at 6 dB, not 12), tail_cut_db (the clip's own file rings on that much louder than what follows: a tail cut dead) and cut_in_db (a clip coming in mid-sound), each with a verdict (clean, or what is wrong) and the fix (set_crossfade, set_fades); dropouts lists anywhere the sound falls to nothing for 3-100 ms inside sound (a lost packet, a hole). solo: mix (default), voice (the dialog tracks alone), music, effects or ambience; the picture's own sound plays only in mix. loudness hears it as export_video with that loudness delivers it (the whole mix is measured first, so it takes longer). audio false answers the measurements alone. Nothing is changed.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `start` | number | yes | Timeline seconds (0..) |
| `end` | number |  | Timeline seconds; default start + 10, at most start + 30 (0..) |
| `solo` | "mix" \| "voice" \| "music" \| "effects" \| "ambience" |  | What to hear: the whole mix (default) or one stem by role |
| `loudness` | number |  | Hear it as export_video with this loudness (LUFS) delivers it; default as mixed (-40..-5) |
| `audio` | boolean |  | false: the measurements only, no audio file (default true) |
| `format` | "mp3" \| "m4a" \| "wav" |  | Audio format; default mp3 with M4A then WAV fallback. M4A falls back to WAV; WAV is 16-bit 24 kHz mono. The answer names the actual format |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"preview_audio","arguments":{"start":6,"end":14,"solo":"mix"}}
```

### check_project

Check the edit against professional rules before exporting: titles, captions, flashes, gaps and sound, each finding naming the clip, the time and the tool that fixes it. Run it, fix, run it again. The rules: text outside the 90% title-safe area or under the vertical apps' buttons; text too small for a phone (its share of the frame's height named, under 4.5% of the short side, 5% on a tall frame or kind social_short) or too short to read; text in low contrast with the picture behind it: every title is measured on the rendered picture at a few moments of its life with its box, shadow and outline counted, and a low one is named with its WCAG ratio, the time, and a box or outline that measures better there (contrast.lowest lists every title's ratio); a title that fades unevenly (measured at the middle of each fade: part of it gone while the rest is still seen, as a see-through box over a bright subject does), with the box or outline that fades as one there; captions over 20 characters a second, more than two fonts, a title its subject hides (text_behind_subject on a shape the subject now fills; rendered), flashes over 3 a second (seizure risk), black gaps on the main track, black at the end where the music outlasts the picture, a clip that shows a few frames of another shot of its file at either end (stray_frames, in files whose shots preview_media has listed), media files that can no longer be read, music that stops dead at the end (its last second measured, so a track that fades out in its own audio passes), a sound cut off before the end with no fade while it still sounds (a song or a bed trimmed mid-phrase, a line cut mid-word), a click, a hole or a sound cut off where one audio clip meets the next (each join measured on its own track as preview_audio's edges measure it, the first 24; click_at_join, sound_cut_at_join, the fix a crossfade), and by kind: an ad's end card and shots enlarged over 2x (source_upscaled), an epic edit's cuts on the beat (the Beat, Bar, Phrase and Drop markers, or the grid analyze_music correct gave a song, where its clips play it; cuts counted where the viewer sees them, across tracks). ok is true when there are no errors; warnings and tips can remain beside it, and verdict says so in words. not_checked says what was not measured, and why. Every text rule sees the titles inside compound clips too (an end card built as one), where and as large as the compound clip draws them; such a finding names compound_clip_id. Each finding names the clip, the time and the tool that fixes it; the same finding on three clips or more (the same rule and fix) is given once, with count, every clip_id and every time (at), unless detail is full. Captions shown a few words at a time (runs of captions of up to three words, each within 0.3 s of the one before) are read as the line they make: its characters a second over the run, and each chunk up at least 0.25 s.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `kind` | "ad" \| "epic_edit" \| "social_short" \| "documentary" \| "any" |  | What is being made. Ad checks the end card and flags foreground shots enlarged over 2x on the canvas. Default any (a documentary is judged as any) |
| `detail` | "summary" \| "full" |  | summary (default): alike findings given once with every clip; full: every finding on its own |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"check_project","arguments":{"kind":"ad"}}
```

### measure_loudness

Measure the mix as the export renders it against a delivery spec: online (-14 LUFS), ebu_r128 or atsc_a85. loudness -14 measures it as export_video with loudness -14 delivers it. by_track true adds each track's loudness and the voice's margin over the music.

Measure the mix the way export renders it (48 kHz stereo, every clip's effects, tails and fades) and check it against a delivery spec before exporting. Answers integrated_lufs (BS.1770), loudness_range_lu (EBU Tech 3342 LRA) with range (the LRA against what kind usually spans: film 5-15 LU, ad 3-8, social 3-10, podcast 3-8; a very flat or wide mix gets a note), short_term_max_lufs (loudest 3 s), momentary_max_lufs (loudest 400 ms), true_peak_dbtp (4x oversampled) and sample_peak_dbfs, then pass and the problems against spec: online (-14 LUFS ±1, at most -1 dBTP: YouTube, Spotify, TikTok), ebu_r128 (-23 LUFS ±0.5, at most -1 dBTP: European broadcast) or atsc_a85 (-24 LKFS ±2, at most -2 dBTP: US TV); all three when spec is left out. loudness measures what export_video with that loudness delivers (the mix raised or lowered, its true peak held by the limiter), so a failing mix can be checked as exported: {spec: "ebu_r128", loudness: -23}. by_track measures each audio track alone as mixed (integrated, loudest three seconds, LRA) and, with a Voiceover track and music, the voice over the music in three named windows that differ by design: program (the whole stretch, music between lines included), speech (while the voice speaks, its lines together) and per_line (each line alone: lowest, median, highest, and where the lowest is). start and end (timeline seconds) measure part of it. It takes about a quarter of the mix's length to run (a 60 s mix, some 15 s), twice that with loudness.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `by_track` | boolean |  | Each audio track measured alone as mixed (before master normalization), with its role (describe_project names each track's; edit_track update sets one), and the voice's margin over the music (the dialog and music tracks, by role) by window: program, speech and per_line |
| `per_second` | boolean |  | With by_track, each track's three-second loudness every second too (long; default false: summaries only) |
| `kind` | "film" \| "ad" \| "social" \| "podcast" \| "explainer" \| "any" |  | What the mix is for, to judge its loudness range: film (documentary, brand film), ad, social, podcast, explainer (one voice leading over a ducked bed: a tutorial, a narrated demo or product explainer) or any (default) |
| `spec` | "online" \| "ebu_r128" \| "atsc_a85" |  | Delivery spec to check; default all three |
| `loudness` | number |  | Measure as export_video with this loudness (LUFS) delivers it; default as mixed (-40..-5) |
| `start` | number |  | Timeline seconds, default 0 (0..) |
| `end` | number |  | Timeline seconds, default the end (0..) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"measure_loudness","arguments":{"spec":"online","loudness":-14}}
```

### export_video

Export the open project, one frame of it, or several projects, and answer the file paths. No dialog: files go to the user's Videos folder, or folder. loudness -14 suits online video. An existing file is kept (the new one is numbered) unless replace is true with folder. format mp3, m4a or wav is the sound alone; prores, prores4444 and dnxhr are masters for another editor. transparent leaves the background out (prores4444, webm). queue true answers at once and exports after those before it. captions burn (default), srt (a file beside it), both or none. frame_at with format png or jpg writes that frame: a cover. project_ids exports saved projects (ratios adds shapes; [] for all create_clips made). Other shapes and lengths of the open project are export_versions. Long exports answer a job: follow it with job_status.

Export the open project to a video file in the user's Videos folder (in a folder named after the app), or in folder, with no dialog; an existing file is never replaced: the new one takes a numbered name (Trip (2).mp4) and the answer's note says so, unless replace is true with folder: then a file of the same name in that folder is replaced (to supersede your own earlier export) and the note says so. Returns the file's path when done. loudness brings the mix to an integrated LUFS with its true peak held under -1 dBTP: -14 for YouTube, TikTok and Spotify, -23 for EBU R128 broadcast, -24 for ATSC A/85 US TV (held under -2 dBTP); the answer's loudness says what the mix reached. In a project that hides faces, faces says how many are covered and what was not looked at. Each exported file answers the loudness its mix reached (loudness, info), as export_video does, and titles: a title behind its subject that the subject hides in that shape. Exports that take over about four minutes answer a job: follow it with job_status. format mp3, m4a or wav exports the sound alone; prores (422 HQ), prores4444 and dnxhr (HQX) are 10-bit masters in a .mov with uncompressed sound, for more editing or a client who asks for one: about 220 to 330 Mbps at 1080p, desktop only, through FFmpeg. transparent true leaves the project's background out, so titles, lower thirds and stickers lie over video in another editor (format prores4444, or webm for browsers and OBS); a clip that fills the frame still covers it. queue true adds the export behind those before it and answers its job_id and path at once: the project is taken as it is then, so go on editing, or queue the next format. preview_media with file: the answer's path shows the exported file's own frames. captions decides what becomes of the captions: burn (default) draws them into the picture, srt writes them as a .srt file beside the video (answered as captions_file) and leaves the picture clean, both does both, none leaves them out.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string |  | File name without extension; default the project's name |
| `format` | "mp4" \| "mov" \| "webm" \| "mkv" \| "gif" \| "prores" \| "prores4444" \| "dnxhr" \| "mp3" \| "m4a" \| "wav" \| "png" \| "jpg" |  | Default mp4 (H.264 + AAC); mp3, m4a and wav are sound only; prores, prores4444 and dnxhr are masters (.mov, desktop); png and jpg go with frame_at |
| `transparent` | boolean |  | Leave the project's background out: what no clip covers is see-through (format prores4444 or webm) |
| `resolution` | "480p" \| "720p" \| "1080p" \| "2k" \| "4k" |  | Short side; default from the project |
| `quality` | "lower" \| "recommended" \| "higher" |  | Default recommended |
| `loudness` | number |  | Integrated LUFS for the mix; default as mixed (-40..-5) |
| `start` | number |  | Export from this second (0..) |
| `end` | number |  | Export to this second (0..) |
| `chapters` | boolean |  | Include only chapter-marked timeline markers as real MP4 chapters; default false, MP4 only |
| `captions` | "burn" \| "srt" \| "both" \| "none" |  | The captions: burn into the picture (default), srt file beside it, both, or none |
| `queue` | boolean |  | Export after those already queued and answer a job_id at once (default false: wait for the file) |
| `folder` | string |  | An absolute folder to write into instead of the Videos folder, created if missing (desktop only; the browser build refuses it rather than ignore it) |
| `replace` | boolean |  | true: replace a file of the same name in folder (folder is required) when the export finishes, instead of taking a numbered name; nothing outside folder is touched |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |
| `frame_at` | number |  | Export only the frame at this timeline second, as a picture (png by default) (0..) |
| `project_ids` | string[] |  | Export these saved projects instead of the open one; [] for the ones create_clips made this session |
| `ratios` | "16:9" \| "9:16" \| "1:1" \| "4:5" \| "original"[] |  | With project_ids: more shapes of each |

Example:

```json
{"name":"export_video","arguments":{"name":"spring-sale-16x9","resolution":"1080p","quality":"higher","loudness":-14,"folder":"D:/Deliveries/Spring sale"}}
```

### export_versions

Export the open project in other shapes and lengths, a file each, the project left as it is. ratios and durations make every combination of the two; textless adds one with no words. check true first: it answers one sheet of every version and writes nothing. Footage, titles and callouts adapt to each shape; focus and overrides fix what the sheet shows wrong. save_projects true saves each as a project to finish by hand.

Export the deliverables of an ad in one call, each a separate file in the user's Videos folder (in a folder named after the app), or in folder (on the web, a save dialog per file), never replacing a file (a numbered name instead, with a note) unless replace is true with folder, the project left exactly as it is. A version is a ratio (16:9, 9:16, 1:1, 4:5, or original), optionally a duration in seconds (a cut-down: the opening and the end card are kept, the middle cut out, the music fading at the new end) and textless (titles and captions off: the master that other languages are cut from). Footage that fills the frame keeps filling it (fit fill), or fits over a blurred copy of itself (blur) or over the background (fit), and so does a shot fitted with bands (one spanning the frame edge to edge one way and covering its middle: a widescreen recording in a 9:16 master, pushed in with frame_region fit), which keeps its pixels against the short side and grows where that would not cover the new frame; where fill crops it (a 16:9 shot on 9:16 keeps a third of its width), the crop keeps what the editor chose: what the callouts over the shot point at (rings, a spotlight's hole, add_callout or anything pinned with an anchor), else the region the master frames (frame_region, a zoom past 1.1x: centered on it), else the shot's subject (what stands out in its pictures, looked at every half second), following it as it moves, inside what the master showed (a version wider than the master, 16:9 from 9:16, holds all of it, centered on it), keyed pushes and pans kept (pushes relax or hold eases them; reframe center keeps the old centered crop; focus [{clip_id, x, y}] puts a point of a clip's picture at the frame's center instead, and several with at make a path: each point centered at its time, held, panned to the next over 0.4 s); rings and spotlights over footage (and anything pinned with an anchor) stay on what they point at, moved and sized with the picture under them, a spotlight's hole with them, and a ring around a title stays around it; titles, logos and badges keep their size against the frame's short side and are moved inside its title-safe area (on 9:16 clear of the apps' buttons and captions); a long title wraps to the new frame's safe width, or shrinks to it; nearby titles stacked under it retain their order and gap, moving apart when it wraps, and text_overlaps reports crossed words and text covering a callout target. Try a suggested override in that version alone, then recheck. The upscaling list flags foreground footage enlarged over 2x at the requested output size. Both lists give at in version seconds and master_at for check_times; an effect's pixel sizes (a blur's radius, a pixelate's blocks) and a position wiggle keep their size against the picture they are on. A compound clip that draws only part of the frame (a title card built as a compound: a box, a headline, a subhead) refits as one picture, its parts keeping their layout; when its smallest type would fall under the readable size the whole card grows to meet it, and a card that then does not fit is restacked, its rows in order with their spacing, type held at the readable size, a panel behind them keeping its margins, nothing overlapping. A shape that spans the frame (a gradient scrim, a band) keeps its share of the new frame, as footage does. On a tall version (9:16, 4:5) of a wide film, what stood side by side is stacked in the safe column: a picture (a floating window, a split screen's half, cut again wider) above the title or picture beside it, each as wide as the column, what sat on one (a label, a glow) moving with it; a split screen whose halves filled the frame edge to edge fills the new frame instead (stacked full width on a tall version, side by side full height on a square), its labels inside the safe area. Text never ends under the frame's readable size, and on 4:5 overlays keep clear of the apps' buttons as on 9:16; every title is kept inside the area check_project judges it by, measured as it measures it, with room for the outline it may suggest. overrides [{clip_id, x, y, scale, hidden}] place a clip by hand in a version after all that (a lower third raised, a headline larger, a logo hidden), kept in a saved version project; keyed motion moves with it, and the rings, spotlights and pinned clips pointing into a picture moved so move with it. Every answer's options says what became of focus, pushes and overrides where that was not plainly what was asked (a focus on a clip the version does not crop, and why; a point held back by the picture's edge; pushes that found no keyed zoom; what moved with an override), and coverage names footage covering much less of a version's frame than of the master's (a picture floating in black), with what enlarges it. captions: burn (the default on tall versions, even from a hidden caption track: they sit in the column above the apps' captions, sized by the short side), none, or as_project (the default on the rest). A tall short's captions on a 16:9 or 1:1 version move to that frame's caption place (centered near the bottom, all at one height), and on 16:9 come down to a landscape caption's size (the typical caption at most size 72, 6.7% of the height; one made larger, a countdown, stays as much larger), never under the readable size; overlays keep above them, and a picture-in-picture that would cross them where the master kept it clear is moved above them (caption_overlaps says so in done), unless overrides place it. Ask with versions, or with ratios and durations (every ratio at every duration) plus textless for one textless master. check: true answers one contact sheet of every version (three moments each) and exports nothing: look at it first; an orange outline marks a subject a version's framing still cuts, and subjects lists each (with the focus that keeps it), and one the master's own push-in crops in a wider version (with pushes relax or hold, which show it); explicit focus owns the subject choice, so subjects omits saliency candidates excluded by that focus; a title behind its subject (text_behind_subject) that the subject hides in a shape is outlined too and listed in titles, with the master's share to compare; a picture or graphic drawn across the burned captions in a shape (a picture-in-picture under them, measured by its mask) is outlined and listed in caption_overlaps, with the override that puts it above them; a ring, spotlight or pinned clip that runs off the frame or sits over other content than in the master is outlined and listed in callouts, with what keeps it (each exported version and saved project lists them too). save_projects: true saves each version as a project of its own instead (named as its file, sharing the media): open_project one to fine-tune it, then export_video. Exports that take over about four minutes answer a job: follow it with job_status. Example: {ratios: ['16:9', '9:16', '1:1'], durations: [15, 6], textless: true, loudness: -14}.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `ratios` | "16:9" \| "9:16" \| "1:1" \| "4:5" \| "original"[] |  | Every one of these shapes... |
| `durations` | number[] |  | ...at every one of these lengths in seconds (one as long as the project is the full version); e.g. [30, 15, 6] |
| `textless` | boolean |  | Also a textless version, in the first ratio |
| `fit` | "fill" \| "blur" \| "fit" |  | For every version that does not say: fill (default), blur or fit |
| `captions` | "burn" \| "none" \| "as_project" |  | For every version that does not say: burn, none or as_project; default burn on tall versions, as_project on the rest |
| `reframe` | "subject" \| "center" |  | For every version that does not say: subject (default) or center |
| `focus` | { clip_id, x, y, at }[] |  | Clips framed by hand: [{clip_id, x, y}], the point of the clip's picture (fractions from its top left, as preview_media shows it) to keep at the center of the frame; an axis left out stays on what the version frames by itself (the callouts over it, else the region the master frames, else the subject). Several for one clip, each with at, make a path: each point centered at its time, held until the next, panning to it over the 0.4 s before (a ring gliding through several parts stays in frame; callouts already lead the crop this way without a focus). A focus that cannot apply (a picture-in-picture, a title, a clip the shape does not crop) is named in the answer's options with why. On the call, for every version that does not say |
| `focus[].clip_id` | string | yes | A video or picture clip that fills the master's frame, or spans it edge to edge with bands |
| `focus[].x` | number |  | Across its picture, 0 left to 1 right (0..1) |
| `focus[].y` | number |  | Down its picture, 0 top to 1 bottom (0..1) |
| `focus[].at` | number |  | Timeline seconds of the master this point is centered at, for a path of several (0..) |
| `pushes` | "keep" \| "relax" \| "hold" |  | Keyed pushes of full-frame shots and of shots fitted with bands (a zoom keyed by hand or by frame_region): keep (default), relax (half the zoom) or hold (the shot at its widest throughout). A tall master's push-in frames a narrow column; on a wider version the same zoom crops the picture's top and bottom (a rocket's nose), and relax or hold shows them, the frame still around what the master showed; when no shot has a keyed zoom the answer's options says so. On the call, for every version that does not say |
| `overrides` | { clip_id, x, y, scale, hidden }[] |  | Clips placed by hand in this version, after the automatic adaptation (raise a lower third, enlarge a headline, hide a logo): [{clip_id, x, y, scale, hidden}]. Any clip: a title, a picture, a compound clip, or a clip inside a compound by its own id. A clip in a group (an ad element) moves and resizes with its group; hidden is the clip alone. Kept in a saved version project. On the call, for every version that does not say |
| `overrides[].clip_id` | string | yes | The clip, as describe_project names it in the master |
| `overrides[].x` | number |  | Where it rests across the version's frame: its transform.x, a fraction of the frame from its center (-0.5 left edge .. 0.5 right edge); keyed motion moves with it, and so do the rings and pinned clips pointing into a picture (-1..1) |
| `overrides[].y` | number |  | Where it rests down the frame: its transform.y (-0.5 top .. 0.5 bottom; on a tall frame a title's box stays above y 0.15, where the apps' captions and buttons begin) (-1..1) |
| `overrides[].scale` | number |  | Times its size as the version adapted it (1.25 a quarter larger: a title's type, any other layer's scale), about its own center (0.1..10) |
| `overrides[].hidden` | boolean |  | true: off in this version; false: on, though the master hides it |
| `versions` | { ratio, duration, textless, fit, captions, name, reframe, focus, pushes, overrides }[] |  | Versions spelled out, e.g. [{ratio: '9:16', duration: 6}] |
| `versions[].ratio` | "16:9" \| "9:16" \| "1:1" \| "4:5" \| "original" | yes | Frame shape; original keeps the project's |
| `versions[].duration` | number |  | Seconds; shorter than the project makes a cut-down (1..) |
| `versions[].textless` | boolean |  | Titles and captions off |
| `versions[].fit` | "fill" \| "blur" \| "fit" |  | How full-frame footage meets a new shape: fill (default), blur, fit |
| `versions[].captions` | "burn" \| "none" \| "as_project" |  | burn the captions in (default on 9:16 and 4:5), none, or as_project (default on the rest) |
| `versions[].name` | string |  | File name without extension; default the project's name and the version, e.g. 'Roast 9x16 6s' |
| `versions[].reframe` | "subject" \| "center" |  | Footage the new shape crops: framed on its subject, following it (default), or center |
| `versions[].focus` | { clip_id, x, y, at }[] |  | This version's own focus |
| `versions[].focus[].clip_id` | string | yes | A video or picture clip that fills the master's frame, or spans it edge to edge with bands |
| `versions[].focus[].x` | number |  | Across its picture, 0 left to 1 right (0..1) |
| `versions[].focus[].y` | number |  | Down its picture, 0 top to 1 bottom (0..1) |
| `versions[].focus[].at` | number |  | Timeline seconds of the master this point is centered at, for a path of several (0..) |
| `versions[].pushes` | "keep" \| "relax" \| "hold" |  | This version's own pushes |
| `versions[].overrides` | { clip_id, x, y, scale, hidden }[] |  | This version's own overrides |
| `versions[].overrides[].clip_id` | string | yes | The clip, as describe_project names it in the master |
| `versions[].overrides[].x` | number |  | Where it rests across the version's frame: its transform.x, a fraction of the frame from its center (-0.5 left edge .. 0.5 right edge); keyed motion moves with it, and so do the rings and pinned clips pointing into a picture (-1..1) |
| `versions[].overrides[].y` | number |  | Where it rests down the frame: its transform.y (-0.5 top .. 0.5 bottom; on a tall frame a title's box stays above y 0.15, where the apps' captions and buttons begin) (-1..1) |
| `versions[].overrides[].scale` | number |  | Times its size as the version adapted it (1.25 a quarter larger: a title's type, any other layer's scale), about its own center (0.1..10) |
| `versions[].overrides[].hidden` | boolean |  | true: off in this version; false: on, though the master hides it |
| `save_projects` | boolean |  | true: save each version as a project of its own to fine-tune (open_project it, edit, export_video), and export nothing |
| `keep_end` | number |  | Seconds of the end every cut-down keeps; default the end card's length (add_ad_element end_card), else 0 (0..) |
| `check` | boolean |  | true: preview each version without writing files. For text_overlaps and upscaling, inspect master_at with check_times and recheck any override in that version alone |
| `check_times` | number[] |  | Moments in seconds of the master, up to 8, mutually exclusive with check_at. Removed moments in a cut-down are omitted; its retained end-card moments move with the card |
| `check_at` | number[] |  | The moments the check sheet shows, as fractions of each version's length (0 to 1), mutually exclusive with check_times, up to 8; default [0.15, 0.5, 0.92]. A version's moments wrap into rows at 1600 px |
| `tile_width` | integer |  | Width of each frame on the check sheet, its height following the version's shape; default frames 220 px tall (a 16:9 frame 391 px wide) (120..800) |
| `format` | "mp4" \| "mov" \| "webm" \| "mkv" |  | Default mp4 (H.264 + AAC) |
| `resolution` | "480p" \| "720p" \| "1080p" \| "2k" \| "4k" |  | Short side; default from the project |
| `quality` | "lower" \| "recommended" \| "higher" |  | Default recommended |
| `loudness` | number |  | Integrated LUFS for every version's mix, e.g. -14; default as mixed (-40..-5) |
| `folder` | string |  | An absolute folder to write into instead of the Videos folder, created if missing (desktop only; the browser build refuses it rather than ignore it) |
| `replace` | boolean |  | true: replace a file of the same name in folder (folder is required) when the export finishes, instead of taking a numbered name; nothing outside folder is touched |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"export_versions","arguments":{"ratios":["16:9","9:16","1:1"],"durations":[15,6],"textless":true,"loudness":-14,"check":true}}
```

### job_status

A long tool's progress, and its whole answer when it is done. wait holds the call until then, up to 45 s: one call instead of polling. cancel true stops the job, keeping any files already finished. Without job_id, lists every running and recent job, with the last export (its path, or why it failed) under last_export. Answers stay for 30 minutes; opening another project cancels running work.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `job_id` | string |  | Job ID returned by a long tool; omit to list running and recent jobs |
| `wait` | number |  | With job_id: seconds to wait for the job to finish before answering (default 0: answer at once) (0..45) |
| `cancel` | boolean |  | With job_id: stop the job |

Example:

```json
{"name":"job_status","arguments":{"job_id":"job_1","wait":45}}
```

## Specialist tools

Not in the tool list, to keep it short: `help` with the name gives the parameters and `call_tool` runs it.

### suggest_edit_points

Not in the tool list: run it with call_tool.

Suggest the best In and Out plus up to two alternatives near each chosen source range, with measured reasons: shot cuts, silence, completed action and already-heard word/sentence boundaries. Between consecutive ranges, warns of jump cuts, brightness, motion and sound changes, with existing OpenFrame tool calls for joins. Arguments with angle brackets need the placed clip IDs and timeline seconds; verify source handles and preview_frames before cutting. Everything runs on this computer. Shot logs need the desktop app; this browser build has no local describer.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string |  | Imported video asset ID; give exactly one asset_id or clip_id |
| `clip_id` | string |  | Video clip ID; get_shot_log defaults to its source window. Times are source seconds |
| `ranges` | { start, end }[] | yes | Chosen ranges in source seconds, in planned edit order; clamped to the source duration; an empty range is refused by number |
| `ranges[].start` | number | yes | Source In seconds; clamped to 0-duration |
| `ranges[].end` | number | yes | Exclusive source Out seconds; clamped to 0-duration |
| `window` | number |  | Search this many seconds around each boundary (default 2) (0..30) |

Example:

```json
{"name":"suggest_edit_points","arguments":{"asset_id":"a_vod","ranges":[{"start":30,"end":45},{"start":60,"end":70}]}}
```

### add_highlight_markers

Not in the tool list: run it with call_tool.

Add reviewed highlight ranges in SOURCE seconds as Highlight N range markers following a timeline clip. Replaces that clip's previous Highlight N markers, in one undo step. Ranges must be entirely inside the clip.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Source video or audio clip on the timeline |
| `ranges` | { start, end }[] | yes | Ranked highlight windows in source seconds |
| `ranges[].start` | number | yes | Source start in seconds (0..) |
| `ranges[].end` | number | yes | Source end in seconds (0..) |

Example:

```json
{"name":"add_highlight_markers","arguments":{"clip_id":"c_vod","ranges":[{"start":120,"end":150}]}}
```

### apply_stream_layout

Not in the tool list: run it with call_tool.

Frame one VOD as ordinary grouped facecam and gameplay bands, with sound on gameplay alone. Omit facecam for a full-height gameplay crop. Changes a non-tall canvas to 1080x1920 and reports it. Regions are fractions of the source picture. The Stream layout group moves, trims and splits together; ungroup to edit timing separately.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video clip of the VOD |
| `facecam` | { x, y, w, h } |  | Source region in fractions; x/y its top-left corner, positive w/h inside the picture |
| `facecam.x` | number | yes | Left edge as a fraction of source width (0..1) |
| `facecam.y` | number | yes | Top edge as a fraction of source height (0..1) |
| `facecam.w` | number | yes | Fraction of source width (0.0001..1) |
| `facecam.h` | number | yes | Fraction of source height (0.0001..1) |
| `gameplay` | { x, y, w, h } |  | Gameplay source region; default the full source picture |
| `gameplay.x` | number | yes | Left edge as a fraction of source width (0..1) |
| `gameplay.y` | number | yes | Top edge as a fraction of source height (0..1) |
| `gameplay.w` | number | yes | Fraction of source width (0.0001..1) |
| `gameplay.h` | number | yes | Fraction of source height (0.0001..1) |
| `split` | number |  | Facecam share of the height excluding the gap; default 0.35 (0.1..0.9) |
| `facecam_fit` | "fill" \| "fit" |  | Facecam fill (default) crops to its band; fit shows the whole region |
| `gap` | number |  | Pixels between the bands; default 0 (0..1000) |
| `border` | "none" \| { color, width } |  | Facecam band border, or none (default) |
| `border.color` | string | yes | CSS border color |
| `border.width` | number | yes | Border width in canvas pixels (0..100) |
| `order` | "facecam_top" \| "gameplay_top" |  | Band order; default facecam_top |

### save_project_copy

Not in the tool list: run it with call_tool.

Save the open project as a copy under a new name, sharing its media, and open the copy (default) or stay. For a variant worked by hand, or a try that may be thrown away; the original stays as it was. For another shape of the same film, export_versions with save_projects saves it already laid out in that shape, to fine-tune.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | The copy's name, e.g. 'Ember Roast 16x9' |
| `open` | boolean |  | Open the copy to edit it (default true) |

Example:

```json
{"name":"save_project_copy","arguments":{"name":"Ember Roast 16x9","open":true}}
```

### list_backups

Not in the tool list: run it with call_tool.

List the earlier versions the app kept of a project, newest first, for restore_backup. Each has its time (backup), length in seconds, clip count and how it differs from the project now. One is kept about every five minutes of editing: all of the last two hours, then one an hour, then one a day. For an edit made a moment ago, undo is the way back.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `project` | string |  | Project id or name (default the open one) |

### restore_backup

Not in the tool list: run it with call_tool.

Put an earlier version of a project (list_backups) in place of what it is now, opening the project if it is not open. What it is now is kept as a backup first, and undo takes the restore back. The project keeps its name. When the project's own file is damaged the version opens as a copy instead (copy: true). Answers a summary, as open_project does.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `backup` | string | yes | The version's time, as list_backups gives it |
| `project` | string |  | Project id or name (default the open one) |

Example:

```json
{"name":"restore_backup","arguments":{"project":"Spring sale short","backup":"2026-12-24T18:30:05.123Z"}}
```

### collect_project

Not in the tool list: run it with call_tool.

Copy the project JSON and its local media (proxies, LUTs, cutouts and imported fonts too) into a new folder named after the project (numbered when the name is taken), so it opens on another computer; nothing existing is overwritten. folder (an absolute path, created if missing) is where that new folder goes; without it the native dialog asks. Desktop only (the web downloads the JSON from File > Collect files). Videos and pictures are copied as they are, bare of what hide_faces covers. Answers the collected project.json's path.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `folder` | string |  | Absolute folder the collected project's new folder goes in, created if missing (desktop only); default: ask in the native dialog |

### export_timeline

Not in the tool list: run it with call_tool.

Save the timeline as OpenTimelineIO, FCPXML 1.10 or CMX 3600 EDL through the platform save path. Desktop writes into folder (or its usual exports folder), with numbered names when taken. Web uses a save dialog or download. EDL writes the main video track plus one file per audio track. Answers file paths and format limitations; does not copy media, so faces hidden with hide_faces are bare in what it points at.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `format` | "otio" \| "fcpxml" \| "edl" | yes | Timeline interchange format |
| `folder` | string |  | Absolute destination folder, created if missing (desktop only); omit for the usual exports folder |

### export_lut

Not in the tool list: run it with call_tool.

Save one clip's color as a 33 point .cube LUT file, for other clips, other projects or another editor. It holds the look, the sliders, the clip's own LUT, curves, wheels, HSL and colorize of a visual or adjustment clip. A LUT knows only a pixel's color, so vignette, grain, sharpen, masks and effects are left out; the answer names those this clip has (left_out). An animated color is taken at one moment. Desktop writes into folder (or its usual exports folder), with a numbered name when taken. import_media brings the file into a project; set_color lut applies it.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Visual or adjustment clip id |
| `at` | number |  | Timeline seconds inside the clip, for an animated color; default the playhead, or the clip's start when it is elsewhere (0..) |
| `name` | string |  | File name without .cube; default from the media's name |
| `folder` | string |  | Absolute destination folder, created if missing (desktop only) |

### create_proxies

Not in the tool list: run it with call_tool.

Desktop only: make smaller playback copies, one asset at a time, as one undoable metadata edit. Agents rarely need proxies: exports, review stills and analysis always use the originals or full-resolution decode fallback. Answers each asset's proxy state, size and seconds taken. Unavailable in the browser build.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_ids` | string[] | yes | Video asset IDs to make playback proxies for |
| `size` | "half" \| "quarter" \| "720p" |  | Half or quarter of each dimension, or 720 pixels on the short side; default half |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

### delete_proxies

Not in the tool list: run it with call_tool.

Desktop only: remove playback proxy references and their cached files. Agents rarely need this; export never uses playback proxies. Undo restores references, which become missing until recreated. Answers each asset's state, size and seconds taken. Unavailable in the browser build.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_ids` | string[] | yes | Video asset IDs whose playback proxies to delete |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

### remove_media

Not in the tool list: run it with call_tool.

Remove imported media from the project; the files on disk stay. Media a clip uses is refused unless remove_clips=true, which deletes those clips too. unused=true removes every file no clip uses.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_ids` | string[] |  | Assets |
| `unused` | boolean |  | Remove all media no clip uses |
| `remove_clips` | boolean |  | Also delete the clips that use it |

### relink_media

Not in the tool list: run it with call_tool.

Relink every use of an asset to another imported asset's source. Preserves edits and identity; requires compatible streams and duration. Undoable.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string | yes | Original asset |
| `replacement_asset_id` | string | yes | Imported replacement asset |

### rename_media

Not in the tool list: run it with call_tool.

Rename an imported media file in the project's library; the file on disk keeps its name. Clips without a name of their own show the new name.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string | yes | Media id from assets in describe_project |
| `name` | string | yes | The new name, 1 to 120 characters |

### edit_media_folder

Not in the tool list: run it with call_tool.

Create, rename or delete a virtual media folder. Deleting unfiles its media; source files and clips are preserved.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `action` | "create" \| "rename" \| "delete" | yes | Operation |
| `name` | string | yes | Folder name |
| `new_name` | string |  | New name for rename |

### organize_media

Not in the tool list: run it with call_tool.

Set virtual folder membership and/or favorite status for imported assets. An empty folder name unfiles media; does not move source files.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_ids` | string[] | yes | Assets |
| `folder` | string |  | Existing folder, or empty to unfile |
| `favorite` | boolean |  | Favorite status |

### replace_clip

Not in the tool list: run it with call_tool.

Put another media file of the project in a clip's place (CapCut's Replace): the clip keeps its start, length (shorter only if the new source runs out), transform, effects, animations and sound settings, and plays the new source from its start.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video, image or audio clip |
| `asset_id` | string | yes | Media in the project |

### split_scenes

Not in the tool list: run it with call_tool.

Find every shot change in a video clip and split there (or drop markers). Returns the cut times in source seconds.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or audio clip id |
| `sensitivity` | number |  | 0..1, default 0.5 (0..1) |
| `output` | "split" \| "markers" |  | Default split |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

### mark_beats

Not in the tool list: run it with call_tool.

Mark a music clip's beats (every Nth) with Beat markers, from the whole song's reading (analyze_music's beats, read through the grid set_music_grid gave the file), placed where the clip plays them: trimmed, moved or sped up, the markers stand on the song's beats, and they follow the clip through later edits, replacing its earlier Beat markers. Answers bpm as the clip plays it (file_bpm, the file's own, when it is sped up or slowed), the beats marked in timeline seconds and how many markers it added (0 when they were there already: a second call replaces them, never doubles them).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video or audio clip id |
| `every` | 1 \| 2 \| 4 |  | Marker on every Nth beat (default 1) |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

Example:

```json
{"name":"mark_beats","arguments":{"clip_id":"c_123","every":1}}
```

### extend_edit

Not in the tool list: run it with call_tool.

Move selected start/end edges to timeline seconds. Both touching sides roll; single sides trim, leaving gaps unless ripple is true. Answers every landed frame and any source, neighbor, length or locked-track limit.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `edits` | { clip_id, edge }[] | yes | Edit points; select both sides of a touching cut for a roll |
| `edits[].clip_id` | string | yes | Clip id |
| `edits[].edge` | "start" \| "end" | yes | Selected edge |
| `to` | number | yes | Timeline seconds to extend to (0..) |
| `ripple` | boolean |  | Shift later clips for single-edge trims; default false |

Example:

```json
{"name":"extend_edit","arguments":{"edits":[{"clip_id":"c_123","edge":"end"}],"to":4.5}}
```

### trim_edits

Not in the tool list: run it with call_tool.

Nudge selected edit edges together; touching opposite sides roll. by is integer frames by default; unit seconds converts by to timeline frames. Answers each landed edge and stop reason.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `edits` | { clip_id, edge }[] | yes | Edit points; select both sides of a touching cut for a roll |
| `edits[].clip_id` | string | yes | Clip id |
| `edits[].edge` | "start" \| "end" | yes | Selected edge |
| `by` | number | yes | Signed movement in frames (default) or seconds with unit seconds |
| `unit` | "frames" \| "seconds" |  | Unit of by; default frames |
| `ripple` | boolean |  | Shift later clips for single-edge trims; default false |

Example:

```json
{"name":"trim_edits","arguments":{"edits":[{"clip_id":"c_123","edge":"end"}],"by":-1,"unit":"frames"}}
```

### nudge_clips

Not in the tool list: run it with call_tool.

Move clips by whole frames on their tracks (negative is earlier). Nothing moves when a clip would pass the start, cover another clip or sits on a locked track.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Clips |
| `frames` | number | yes | Frames to move (-100000..100000) |

### edit_from_source

Not in the tool list: run it with call_tool.

Insert or overwrite source media using three/four-point marks (exclusive Outs). Source In/Out plus timeline In places that source range. A timeline range plus source In reads forward, or plus source Out backtimes. Four different-length marks require fit fill (constant speed) or trim (speed 1). Insufficient media rejects the whole edit. Returns sourceEdit with the made clip id and speed.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `asset_id` | string | yes | Source asset id |
| `source_in` | number |  | Source In seconds (0..) |
| `source_out` | number |  | Exclusive source Out seconds (0..) |
| `timeline_in` | number |  | Timeline In seconds; defaults to the playhead when neither timeline mark is given (0..) |
| `timeline_out` | number |  | Exclusive timeline Out seconds (0..) |
| `mode` | "insert" \| "overwrite" | yes | Placement operation |
| `fit` | "fill" \| "trim" |  | Resolve four-point duration mismatch |
| `track_id` | string |  | Destination track id; default main video or first unlocked audio track |

Example:

```json
{"name":"edit_from_source","arguments":{"asset_id":"a_123","source_in":2,"source_out":8,"timeline_in":10,"timeline_out":13,"mode":"overwrite","fit":"fill"}}
```

### seek

Not in the tool list: run it with call_tool.

Move the playhead to a time in seconds: what the viewer shows and where tools that act at the playhead (the Tracking box) start.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `at` | number | yes | Seconds (0..) |

### move_motion_point

Not in the tool list: run it with call_tool.

Move an existing position-key point in one undo step. Sets x and y keys at its time, preserving ease and other keys. Use add_keyframe to create a new time first.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Visual clip id |
| `at` | number | yes | Timeline seconds of an existing x or y key (0..) |
| `x` | number | yes | Position as a fraction of canvas width from center |
| `y` | number | yes | Position as a fraction of canvas height from center |

### detach_audio

Not in the tool list: run it with call_tool.

Move a video clip's sound to its own audio clip (for J/L cuts or separate audio edits).

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Video clip id |

### style_text_range

Not in the tool list: run it with call_tool.

Style characters within a title. UTF-16 offsets are end-exclusive. Alternatively match a literal word or phrase (case-sensitive), choosing a 1-based occurrence or all matches. The style is color, gradient, weight, italic, underline and scale, given flat ({match: 'SALE', color: '#ff0'}) or as a style object as set_text takes one ({match: 'SALE', style: {color: '#ff0'}}). Later styles merge fields; a color replaces a gradient; a scaled run wraps at its own size. clear removes styling in the range, or all runs if no range is supplied. describe_project reports runs.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Text clip id |
| `match` | string |  | Literal word or phrase to find |
| `occurrence` | number |  | 1-based match occurrence; default 1 (1..) |
| `all` | boolean |  | Style every match |
| `start` | number |  | Start UTF-16 character offset, inclusive (0..) |
| `end` | number |  | End UTF-16 character offset, exclusive (1..) |
| `color` | string |  | CSS fill color; replaces the range gradient |
| `gradient` | { from, to, angle } |  | Linear fill gradient |
| `gradient.from` | string | yes | Start CSS color |
| `gradient.to` | string | yes | End CSS color |
| `gradient.angle` | number | yes | Angle in degrees |
| `weight` | number |  | Font weight (100..900) |
| `italic` | boolean |  | Italic letters |
| `underline` | boolean |  | Underline letters |
| `scale` | number |  | Size multiplier relative to the base size (0.25..4) |
| `font` | string |  | Font family, when it differs from the title's (an italic Instrument Serif word in an Inter line); it keeps the line's baseline |
| `style` | { color, gradient, weight, italic, underline, scale, font } |  | The same fields as one object, as set_text takes its style; the flat ones win |
| `style.color` | string |  | CSS fill color; replaces the range gradient |
| `style.gradient` | { from, to, angle } |  | Linear fill gradient |
| `style.gradient.from` | string | yes | Start CSS color |
| `style.gradient.to` | string | yes | End CSS color |
| `style.gradient.angle` | number | yes | Angle in degrees |
| `style.weight` | number |  | Font weight (100..900) |
| `style.italic` | boolean |  | Italic letters |
| `style.underline` | boolean |  | Underline letters |
| `style.scale` | number |  | Size multiplier relative to the base size (0.25..4) |
| `style.font` | string |  | Font family, when it differs from the title's (an italic Instrument Serif word in an Inter line); it keeps the line's baseline |
| `clear` | boolean |  | Remove styles from the range, or the entire title without a range |

### animate_text_style

Not in the tool list: run it with call_tool.

Animate a title's size, letter spacing and color with keyframes: each key sets any of them at a timeline time, and the title moves between keys in the key's ease (the curve toward the next one). A tracking expand: [{at: 1, letter_spacing: 0, ease: 'easeOut'}, {at: 2.5, letter_spacing: 24}]; a title that grows and turns accent-colored: [{at: 0, size: 90, color: '#ffffff'}, {at: 0.6, size: 120, color: '#ffd23f'}]. Keys at a time that already has one replace it. size: pixels at 1080p; letter_spacing: pixels at 1080p; color: CSS (keyed colors are opaque: fade the title with opacity). add_keyframe also keys style.size and style.letterSpacing; style.color keys hold 0xRRGGBB numbers. remove_keyframes on style.size, style.letterSpacing or style.color stops one animating.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Text clip id |
| `keys` | { at, size, letter_spacing, color, ease }[] | yes | Keys, each at a timeline time |
| `keys[].at` | number | yes | Timeline seconds |
| `keys[].size` | number |  | Font size, pixels at 1080p (4..) |
| `keys[].letter_spacing` | number |  | Pixels between letters at 1080p (-20..400) |
| `keys[].color` | string |  | CSS color |
| `keys[].ease` | "linear" \| "hold" \| "easeIn" \| "easeOut" \| "easeInOut" \| "smooth" \| "fastIn" \| "overshoot" \| "anticipate" \| "spring" \| "elastic" \| "bounce" |  | Curve toward the next keyframe: linear, hold, easeIn, easeOut, easeInOut, smooth, fastIn, overshoot, anticipate, spring, elastic, bounce. fastIn is the modern expo-out (arrives fast, glides to rest); spring, elastic and bounce overshoot and settle |

Example:

```json
{"name":"animate_text_style","arguments":{"clip_id":"c_5","keys":[{"at":1,"letter_spacing":0,"ease":"easeOut"},{"at":2.5,"letter_spacing":24}]}}
```

### edit_effects

Not in the tool list: run it with call_tool.

Manage a clip's effect stack. Move/reset/remove need effect_id; enable/disable without it affects all effects. Clear removes the entire stack. Reset/remove/clear also remove the affected effect keyframes; other settings stay unchanged.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Clip id |
| `action` | "move_up" \| "move_down" \| "reset" \| "remove" \| "clear" \| "enable" \| "disable" | yes | Stack action |
| `effect_id` | string |  | Effect id from effectStack in describeProject |

### copy_effects

Not in the tool list: run it with call_tool.

Append a source clip's effect stack and effect keyframes to target clips. Each copy gets fresh effect IDs; existing effects, grading, transforms and clip timing stay intact. Animation keeps clip-relative timing, including keys beyond a shorter target's end. Locked or nonvisual targets are rejected.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `source_clip_id` | string | yes | Clip whose effects to reuse |
| `clip_ids` | string[] | yes | Target visual or adjustment clip IDs |

### apply_effect_preset

Not in the tool list: run it with call_tool.

Append a serialized effect preset (id, name, stack with effects/keyframes/fps) to visual clips. Validates catalog parameters, remaps effect IDs and converts animation timing.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_ids` | string[] | yes | Target clips |
| `preset_json` | string | yes | Effect preset JSON |

### paste_attributes

Not in the tool list: run it with call_tool.

Copy selected groups from a source clip to targets. Replaces those settings/keyframes; effects append by default. Keeps timing/source offsets and respects locks.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `source_clip_id` | string | yes | Source clip |
| `clip_ids` | string[] | yes | Target clips |
| `groups` | "transform" \| "color" \| "repair" \| "audio" \| "effects"[] | yes | Which attributes to paste: transform, color, repair, audio, effects |
| `replace_effects` | boolean |  | Replace target effect stacks |

### add_audio_insert

Not in the tool list: run it with call_tool.

Add an ordered audio insert to an audio track or a sounding clip. Track clips sum before inserts, then volume and pan; detectors keep state across cuts. Give exactly one track_id or clip_id. type eq is up to eight parametric bands, after the legacy three-band EQ. With preset, adds that complete chain (dialog_cleanup, podcast_voice, music_bed, broadcast_limiter); type is then omitted. Example: {track_id: 't_dialog', preset: 'dialog_cleanup'}. index is zero-based; omitted appends. A limiter holds sample peaks before subsequent inserts/faders, with 5 ms lookahead; the export master limiter is separate.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `track_id` | string |  | Audio track id |
| `clip_id` | string |  | Audio, video or compound clip id |
| `type` | "eq" \| "compressor" \| "gate" \| "deesser" \| "limiter" \| "reverb" \| "echo" |  | Processor type; required without preset |
| `params` | { threshold, ratio, attack, hold, release, range, amount, low, high, ceiling, knee, makeup, time, feedback, mix, size, decay, bands } |  | Processor settings; omitted numbers retain their values, or use defaults on add. attack, hold, release, time and decay are seconds; frequencies Hz; threshold dBFS; range, amount, gain, makeup and ceiling dB; ratio/Q dimensionless; mix/feedback/size 0..1 |
| `params.threshold` | number |  | threshold, dBFS; processor-specific range (use its controls or defaults) |
| `params.ratio` | number |  | ratio, :1; processor-specific range (use its controls or defaults) |
| `params.attack` | number |  | attack, s; processor-specific range (use its controls or defaults) |
| `params.hold` | number |  | hold, s; processor-specific range (use its controls or defaults) |
| `params.release` | number |  | release, s; processor-specific range (use its controls or defaults) |
| `params.range` | number |  | range, dB; processor-specific range (use its controls or defaults) |
| `params.amount` | number |  | amount, dB; processor-specific range (use its controls or defaults) |
| `params.low` | number |  | low, Hz; processor-specific range (use its controls or defaults) |
| `params.high` | number |  | high, Hz; processor-specific range (use its controls or defaults) |
| `params.ceiling` | number |  | ceiling, dBFS; processor-specific range (use its controls or defaults) |
| `params.knee` | number |  | knee, dB; processor-specific range (use its controls or defaults) |
| `params.makeup` | number |  | makeup, dB; processor-specific range (use its controls or defaults) |
| `params.time` | number |  | time, s; processor-specific range (use its controls or defaults) |
| `params.feedback` | number |  | feedback, ratio; processor-specific range (use its controls or defaults) |
| `params.mix` | number |  | mix, ratio; processor-specific range (use its controls or defaults) |
| `params.size` | number |  | size, ratio; processor-specific range (use its controls or defaults) |
| `params.decay` | number |  | decay, s; processor-specific range (use its controls or defaults) |
| `params.bands` | { type, freq, gain, q, on }[] |  | Parametric EQ bands in order, up to eight |
| `params.bands[].type` | "peaking" \| "lowshelf" \| "highshelf" \| "highpass" \| "lowpass" \| "notch" |  | Biquad shape |
| `params.bands[].freq` | number |  | Center or cutoff, Hz, 20..20000 |
| `params.bands[].gain` | number |  | Boost or cut, dB, -24..24 (peaking and shelves) |
| `params.bands[].q` | number |  | Q ratio, 0.1..30 (shelves use slope 1) |
| `params.bands[].on` | boolean |  | Enable this band; default true |
| `index` | number |  | Zero-based insertion position; omitted appends (0..) |
| `preset` | "dialog_cleanup" \| "podcast_voice" \| "music_bed" \| "broadcast_limiter" |  | Add a complete cleanup chain |

Example:

```json
{"name":"add_audio_insert","arguments":{"track_id":"t_dialog","preset":"dialog_cleanup"}}
```

### update_audio_insert

Not in the tool list: run it with call_tool.

Change settings or bypass an audio insert by its id from describe_project. Omitted numbers retain their setting; bands replaces the EQ band list. Settings are clamped to each processor's safe ranges.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `insert_id` | string | yes | Insert id |
| `params` | { threshold, ratio, attack, hold, release, range, amount, low, high, ceiling, knee, makeup, time, feedback, mix, size, decay, bands } |  | Processor settings; omitted numbers retain their values, or use defaults on add. attack, hold, release, time and decay are seconds; frequencies Hz; threshold dBFS; range, amount, gain, makeup and ceiling dB; ratio/Q dimensionless; mix/feedback/size 0..1 |
| `params.threshold` | number |  | threshold, dBFS; processor-specific range (use its controls or defaults) |
| `params.ratio` | number |  | ratio, :1; processor-specific range (use its controls or defaults) |
| `params.attack` | number |  | attack, s; processor-specific range (use its controls or defaults) |
| `params.hold` | number |  | hold, s; processor-specific range (use its controls or defaults) |
| `params.release` | number |  | release, s; processor-specific range (use its controls or defaults) |
| `params.range` | number |  | range, dB; processor-specific range (use its controls or defaults) |
| `params.amount` | number |  | amount, dB; processor-specific range (use its controls or defaults) |
| `params.low` | number |  | low, Hz; processor-specific range (use its controls or defaults) |
| `params.high` | number |  | high, Hz; processor-specific range (use its controls or defaults) |
| `params.ceiling` | number |  | ceiling, dBFS; processor-specific range (use its controls or defaults) |
| `params.knee` | number |  | knee, dB; processor-specific range (use its controls or defaults) |
| `params.makeup` | number |  | makeup, dB; processor-specific range (use its controls or defaults) |
| `params.time` | number |  | time, s; processor-specific range (use its controls or defaults) |
| `params.feedback` | number |  | feedback, ratio; processor-specific range (use its controls or defaults) |
| `params.mix` | number |  | mix, ratio; processor-specific range (use its controls or defaults) |
| `params.size` | number |  | size, ratio; processor-specific range (use its controls or defaults) |
| `params.decay` | number |  | decay, s; processor-specific range (use its controls or defaults) |
| `params.bands` | { type, freq, gain, q, on }[] |  | Parametric EQ bands in order, up to eight |
| `params.bands[].type` | "peaking" \| "lowshelf" \| "highshelf" \| "highpass" \| "lowpass" \| "notch" |  | Biquad shape |
| `params.bands[].freq` | number |  | Center or cutoff, Hz, 20..20000 |
| `params.bands[].gain` | number |  | Boost or cut, dB, -24..24 (peaking and shelves) |
| `params.bands[].q` | number |  | Q ratio, 0.1..30 (shelves use slope 1) |
| `params.bands[].on` | boolean |  | Enable this band; default true |
| `on` | boolean |  | Enable the insert; false bypasses it without losing settings |

Example:

```json
{"name":"update_audio_insert","arguments":{"insert_id":"insert_gate","params":{"threshold":-48},"on":true}}
```

### move_audio_insert

Not in the tool list: run it with call_tool.

Move an insert within its track or clip's ordered chain. One move is one undo step; order changes the sound.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `insert_id` | string | yes | Insert id |
| `index` | number | yes | New zero-based position in this chain (0..) |

Example:

```json
{"name":"move_audio_insert","arguments":{"insert_id":"insert_gate","index":0}}
```

### remove_audio_insert

Not in the tool list: run it with call_tool.

Remove an audio insert and its settings from its track or clip. Undo restores it.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `insert_id` | string | yes | Insert id |

Example:

```json
{"name":"remove_audio_insert","arguments":{"insert_id":"insert_echo"}}
```

### set_dynamics

Not in the tool list: run it with call_tool.

Set a clip's gate, split-band de-esser, lookahead limiter and parametric EQ in one undo step. Each object updates the first matching insert or adds one; on false bypasses it. preset replaces the clip's insert chain with editable settings, then supplied objects override it. eq bands replaces up to eight bands. Existing legacy EQ/compressor remain. A track takes one through add_audio_insert, so one cleanup chain runs across every dialog cut.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | Audio, video or compound clip id |
| `preset` | "dialog_cleanup" \| "podcast_voice" \| "music_bed" \| "broadcast_limiter" |  | Starting chain |
| `gate` | { threshold, ratio, attack, hold, release, range, on } |  | Gate settings; omitted values retain their setting |
| `gate.threshold` | number |  | threshold, dBFS, -90..0 |
| `gate.ratio` | number |  | ratio, :1, 1..100 |
| `gate.attack` | number |  | attack, s, 0.0001..0.2 |
| `gate.hold` | number |  | hold, s, 0..1 |
| `gate.release` | number |  | release, s, 0.005..2 |
| `gate.range` | number |  | range, dB, 0..96 |
| `gate.on` | boolean |  | Enable this processor; false bypasses it |
| `deesser` | { amount, low, high, on } |  | De-esser settings; omitted values retain their setting |
| `deesser.amount` | number |  | amount, dB, 0..24 |
| `deesser.low` | number |  | low, Hz, 2000..16000 |
| `deesser.high` | number |  | high, Hz, 2500..20000 |
| `deesser.on` | boolean |  | Enable this processor; false bypasses it |
| `limiter` | { ceiling, release, on } |  | Limiter settings; omitted values retain their setting |
| `limiter.ceiling` | number |  | ceiling, dBFS, -24..0 |
| `limiter.release` | number |  | release, s, 0.01..2 |
| `limiter.on` | boolean |  | Enable this processor; false bypasses it |
| `eq` | { bands, on } |  | Parametric EQ settings; omitted values retain their setting |
| `eq.bands` | { type, freq, gain, q, on }[] |  | Parametric EQ bands in order, up to eight |
| `eq.bands[].type` | "peaking" \| "lowshelf" \| "highshelf" \| "highpass" \| "lowpass" \| "notch" |  | Biquad shape |
| `eq.bands[].freq` | number |  | Center or cutoff, Hz, 20..20000 |
| `eq.bands[].gain` | number |  | Boost or cut, dB, -24..24 (peaking and shelves) |
| `eq.bands[].q` | number |  | Q ratio, 0.1..30 (shelves use slope 1) |
| `eq.bands[].on` | boolean |  | Enable this band; default true |
| `eq.on` | boolean |  | Enable this processor; false bypasses it |

Example:

```json
{"name":"set_dynamics","arguments":{"clip_id":"c_voice","gate":{"threshold":-50,"range":30},"deesser":{"amount":4},"limiter":{"ceiling":-1}}}
```

### text_to_speech

Not in the tool list: run it with call_tool.

Read a title aloud in a voice made on this computer (Kokoro), placing the voice on an audio track at the title's start, as one undo step with its speech file. With no speed given it lands on a narrator's words a second (2.3-2.8; pace slow or fast moves it half a word), its speed chosen by reading and measuring. Voices (list_catalog section voices describes each): af_heart, af_bella, af_nicole, bf_emma, am_michael, am_fenrir, am_puck, af_aoede, af_kore, af_sarah, bm_george, bm_fable, bf_isabella. The first use downloads the speech model.

| Parameter | Type | Required | Meaning |
|---|---|---|---|
| `clip_id` | string | yes | The title (text clip) |
| `voice` | string |  | Voice id (list_catalog section voices), or a blend ("af_heart:60,af_bella:40"); default af_heart |
| `pace` | "slow" \| "normal" \| "fast" |  | The pace the line is meant to have, kept with it: slow (an end-card tagline, a dramatic beat) or fast moves its kind's words a second half a word down or up, for the read and the review, and a slow line is read no faster than speed 1; a words_per_second given wins over it (default normal) |
| `speed` | number |  | 1 is the model's own pace; kept as given. Default: chosen per line to land on its words a second (Heart narrates at 0.6-0.9) (0.5..2) |
| `pronounce` | object |  | Words respelled for the voice only (whole words, case as written), each to the text the voice reads: {"MCP": "M C P", "OpenFrame": "Open Frame"} |
| `quality` | "best" \| "draft" |  | best: full-precision weights (default; on WebGPU, or on the CPU about as fast as draft); draft: 8-bit weights, a quarter of the download |
| `finish` | "natural" \| "clean" \| "raw" |  | natural (default): a recorded read's pauses, EQ, one loudness, room tone, the voice compressor and a touch of room; clean: one loudness and faded edges, nothing added; raw: the model's read, trimmed |
| `wait` | number |  | Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status (0..45) |

## Older names

Tools a listed one does now. Each still works, called directly, through `call_tool`, or as a step of `batch`.

| Older name | Now |
|---|---|
| `find_clips` | describe_project with query |
| `list_projects` | open_project with nothing given |
| `open_project_file` | open_project with file |
| `import_timeline` | open_project with file |
| `find_shots` | get_shot_log with query |
| `describe_moment` | get_shot_log with time |
| `add_track` | edit_track action add |
| `update_track` | edit_track action update |
| `move_track` | edit_track action move |
| `delete_track` | edit_track action delete |
| `split_at_times` | split with source_times |
| `roll_edit` | trim_clip mode roll |
| `slip_clip` | trim_clip mode slip |
| `lift_range` | delete_clips with start and end |
| `remove_filler_words` | remove_silences with fillers |
| `group_clips` | set_clip group true |
| `ungroup_clips` | set_clip group false |
| `set_clip_enabled` | set_clip enabled |
| `set_clip_label` | set_clip label |
| `rename_clip` | set_clip name |
| `create_compound_clip` | edit_compound action create |
| `break_compound_clip` | edit_compound action break |
| `rename_compound` | edit_compound action rename |
| `redo` | undo with redo |
| `plan_music` | generate_music with plan_only |
| `set_music_grid` | analyze_music with correct |
| `add_marker` | edit_markers add |
| `add_markers` | edit_markers add |
| `update_marker` | edit_markers update |
| `delete_markers` | edit_markers delete |
| `add_keyframe` | set_keyframes keys |
| `move_keyframe` | set_keyframes keys with to |
| `set_keyframe_ease` | set_keyframes keys with ease |
| `remove_keyframes` | set_keyframes remove_at or clear |
| `frame_clips` | align_clips frame |
| `distribute_clips` | align_clips distribute |
| `set_uniform_scale` | set_picture uniform_scale |
| `set_flip` | set_picture flip |
| `set_crop` | set_picture crop |
| `set_blend` | set_picture blend |
| `set_canvas_fill` | set_picture canvas_fill |
| `set_chroma_key` | remove_background with color |
| `set_luma_key` | remove_background with luma |
| `set_background_removal` | remove_background with enabled |
| `track_motion` | pin_to_footage follow |
| `layout_on_subjects` | apply_layout with follow_subjects |
| `set_anchor` | pin_to_footage anchor |
| `stabilize_clip` | clean_up_clip fix shake |
| `deflicker_clip` | clean_up_clip fix flicker |
| `reduce_noise` | clean_up_clip fix noise |
| `auto_adjust` | clean_up_clip fix exposure |
| `set_shape` | set_picture shape |
| `set_shadow` | set_picture shadow |
| `set_border` | set_picture border |
| `set_tilt` | set_picture tilt |
| `set_motion_blur` | set_picture motion_blur |
| `set_edge_mode` | set_picture edge |
| `set_wiggle` | set_picture wiggle |
| `set_lens` | set_picture lens |
| `set_noise_reduction` | set_picture noise_reduction |
| `set_track_matte` | set_mask matte |
| `set_speed_curve` | set_speed curve |
| `set_speed_ramp` | set_speed ramp |
| `set_reverse` | set_speed reverse |
| `set_preserve_pitch` | set_speed preserve_pitch |
| `set_frame_blending` | set_speed frame_blending or optical_flow |
| `freeze_frame` | set_speed freeze |
| `add_counter` | add_text counter |
| `set_counter` | set_text counter |
| `apply_word_art` | set_text word_art |
| `add_captions` | auto_captions with captions |
| `highlight_words` | set_caption_look highlight_words |
| `replace_caption_text` | set_caption_look replace_text |
| `apply_brand` | set_brand apply_to |
| `apply_default_transitions` | set_transition every_cut |
| `set_filter` | set_color filter |
| `set_hsl` | set_color hsl |
| `set_curve` | set_color curves |
| `set_color_wheel` | set_color wheels |
| `apply_lut` | set_color lut |
| `set_colorize` | set_color colorize |
| `set_pitch` | set_sound pitch |
| `apply_voice_preset` | set_sound voice_preset |
| `set_audio_filter` | set_sound filter |
| `set_reverb` | set_sound reverb |
| `set_echo` | set_sound echo |
| `set_tape_stop` | set_sound tape_stop |
| `set_compressor` | set_sound compressor |
| `set_channel_fill` | set_sound channel_fill |
| `sync_to_clip` | sync_audio with offset |
| `preview_frame` | preview_frames with at |
| `preview_motion` | preview_frames with start |
| `export_frame` | export_video with frame_at |
| `export_projects` | export_video with project_ids |
| `export_status` | job_status |
| `cancel_job` | job_status with cancel |
