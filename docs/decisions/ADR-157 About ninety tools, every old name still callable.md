# ADR-157: About ninety tools, every old name still callable

**Date:** 2026-12-22. **Status:** accepted. Amends
[[ADR-149 A short tool list for small models, and descriptions with a budget]]
(the default list) and [[ADR-055 The MCP guide is generated from the tools]].

## Context

A client that connected was offered 207 tools, about 76,700 tokens. The
list had grown one command at a time, and a model paid for that twice: in
context, and in choosing.

- **One job had several names.** Moving a track, renaming it, adding it and
  deleting it were four tools; keyframes were four; a clip's sound was
  eight; how a picture is drawn was twelve. Looking at the edit was
  three (`preview_frame`, `preview_frames`, `preview_motion`).
- **The names said how the app is built**, not what an editor wants:
  `sync_to_clip` beside `sync_audio`, `set_anchor` beside `track_motion`,
  `open_project_file` beside `open_project`.
- **ADR-149's short list treats the symptom.** It serves a small model, and
  the default list was still the one every other client loads.

## Decision

**A client is offered 98 tools and `call_tool`**: 90 that take the place
of the 207, the three that make a finished edit in one call
([[ADR-158 A finished short in one call]]) and the five short-form elements
of ADR-154. Every name that worked
before still works: called directly, through `call_tool`, as a step of
`batch`, inside `edit_compound` and from `window.videoEditor`. Nothing an
agent, a script or a saved prompt already does has to change.

### What a listed tool does now

| Listed tool | Older names it does the work of |
|---|---|
| `describe_project` {query, kind} | `find_clips` |
| `open_project` {project, file} | `list_projects`, `open_project_file`, `import_timeline` |
| `get_shot_log` {query, time, question} | `find_shots`, `describe_moment` |
| `edit_track` {action} | `add_track`, `update_track`, `move_track`, `delete_track` |
| `split` {source_times} | `split_at_times` |
| `trim_clip` {mode: trim, roll, slip} | `roll_edit`, `slip_clip` |
| `delete_clips` {start, end} | `lift_range` |
| `remove_silences` {fillers} | `remove_filler_words` |
| `set_clip` | `set_clip_enabled`, `set_clip_label`, `rename_clip`, `group_clips`, `ungroup_clips` |
| `edit_compound` {action} | `create_compound_clip`, `break_compound_clip`, `rename_compound` |
| `undo` {steps, redo} | `redo` |
| `generate_music` {plan_only} | `plan_music` |
| `analyze_music` {correct} | `set_music_grid` |
| `edit_markers` {add, update, delete} | `add_marker`, `add_markers`, `update_marker`, `delete_markers` |
| `set_keyframes` {keys, remove_at, clear} | `add_keyframe`, `move_keyframe`, `set_keyframe_ease`, `remove_keyframes` |
| `align_clips` {distribute, frame} | `distribute_clips`, `frame_clips` |
| `set_picture` | `set_crop`, `set_flip`, `set_blend`, `set_canvas_fill`, `set_border`, `set_shadow`, `set_tilt`, `set_edge_mode`, `set_motion_blur`, `set_wiggle`, `set_uniform_scale`, `set_shape` |
| `set_mask` {matte} | `set_track_matte` |
| `remove_background` {color, enabled} | `set_chroma_key`, `set_background_removal` |
| `pin_to_footage` {anchor, follow, none} | `set_anchor`, `track_motion` |
| `clean_up_clip` {fix} | `reduce_noise`, `stabilize_clip`, `auto_adjust` |
| `set_speed` | `set_speed_curve`, `set_speed_ramp`, `freeze_frame`, `set_reverse`, `set_preserve_pitch`, `set_frame_blending` |
| `add_text`, `set_text` {counter, word_art} | `add_counter`, `set_counter`, `apply_word_art` |
| `auto_captions` {captions} | `add_captions` |
| `set_caption_look` {highlight_words, replace_text} | `highlight_words`, `replace_caption_text` |
| `set_brand` {apply_to} | `apply_brand` |
| `set_transition` {every_cut} | `apply_default_transitions` |
| `set_color` | `set_filter`, `apply_lut`, `set_hsl`, `set_curve`, `set_color_wheel`, `set_colorize`, and the basic sliders |
| `sync_audio` {offset} | `sync_to_clip` |
| `set_sound` | `apply_voice_preset`, `set_pitch`, `set_compressor`, `set_audio_filter`, `set_reverb`, `set_echo`, `set_tape_stop`, `set_channel_fill`; also the cleanup chains the inspector had |
| `preview_frames` {at, start, end, fps} | `preview_frame`, `preview_motion` |
| `export_video` {frame_at, project_ids} | `export_frame`, `export_projects` |
| `job_status` {cancel} | `cancel_job`, `export_status` |

Thirty-five more do what no listed tool does, too rarely to spend every
client's context on (`export_timeline`, `create_proxies`, `edit_effects`,
the four audio insert tools and so on). `help`'s overview names them and
`call_tool` runs them. The full table, name by name, is at the end of
[[MCP tools]], generated from `UNLISTED` in `src/lib/mcpGuide.ts`.

`add_cinematic_bars` and `add_progress_bar` stay two tools. One is a
picture ratio and one shows how far along the video is; sharing the word
"bar" is all they have in common.

### How it is built

- **A merged command is a command** (`src/lib/mergedTools.ts`), so it runs
  in `batch`, in a compound and in the in-app assistant. It turns its
  arguments into a list of older calls and runs them as `batch` does: one
  undo step, all or nothing. It holds no editing logic, and its schema
  uses the older commands' own property schemas by reference, so a new
  range or option on `set_shadow` is in `set_picture` the same day.
- **A merge that reaches the app** (looking, listening, exporting, jobs) is
  a **route**: the call is renamed before the tool is looked up, as
  `call_tool` already did. The error, the job and the notice in the app
  behave as they do for a direct call.
- **An error names the part** that failed (`update[0]: ...`, `shape: ...`),
  not a command the model never called.
- **Three lists** (`offeredTools`): the usual one; `core`, 55 of them and
  `call_tool`, for a small model (`?tools=core`, `--core-tools`); and
  `full`, all 224 (`?tools=full`, `--full-tools`), for a client that loads
  schemas on demand and would rather see every name.
- **Adding a tool to the list is one line** in `TOOL_GROUPS`. A test fails
  when a tool is in neither `TOOL_GROUPS` nor `UNLISTED`, when it is in
  both, when a listed tool that needs arguments has no example, and when
  the guide, a playbook or a check's fix names a tool that is not listed
  without saying `call_tool`.

### What a listed tool says

- A tool whose description runs long has an **opening** written for the
  list (`OPENINGS`): what it is for and how to call it, in a paragraph.
  The rest stays in `help` with its name and in [[MCP tools]].
- A parameter's description is cut at the end of a sentence or a clause
  (180 characters, 110 on `core`), and fields that repeat inside one tool
  are spelled out once. The first version of that rule took every list of
  objects for a repeat of itself: 28 parameters, `batch`'s commands and
  `cut_ranges`' ranges among them, reached the client with no fields. Its
  author knew the fields and never missed them. A test now walks every
  offered schema against the tool's own.
- The guide, the playbooks and the prompts use the listed names only, and
  give each call with its arguments, so a playbook can be followed without
  looking anything up.

## Sizes

`tools/list` as JSON, characters divided by four:

| List | Before | After |
|---|---|---|
| default | 207 tools, 76,700 tokens | 99 tools, 52,300 tokens |
| `core` | 59 tools, 22,000 tokens | 56 tools, 28,000 tokens |
| `full` | | 224 tools, 86,000 tokens |

The short list grew: fewer tools, and the ones on it do more. What it
gained is reach, not size.

## Tried as a client

A 20.9 s captioned vertical short was cut from a 77 s NASA interview
through `scripts/mcp-web.mjs`, over HTTP, with listed tools only. No older
name was needed. What got in the way, and what was done:

| Found | Done |
|---|---|
| `new_project` refused `fps: 30`: the choices are strings | a number is read as the choice it spells, for every tool |
| `remove_silences` did not name the pieces it made, and the next step needs their ids | it answers `added_clips` like any edit |
| `auto_reframe` answered `lost: 2307` and nothing more | a note says what that means and what to do |
| the playbook's own title failed `check_project` (under the apps' buttons) | its numbers are the ones the check asks for, and it says where captions may go |
| the playbook reframed the whole 77 s before cutting it to 20 | choose the lines first, cut the ends off, then reframe |
| `args.filter must be an object` | the error lists the object's fields |
| a caption flashing by was to be "joined to the chunk before", which no tool does | the fix names `words_per_caption` 3 |
| `job_status` with no id answered every finished job's whole result, pictures as text included | the list says what ran; each answer stays with its `job_id` |

## Alternatives

- **Remove the older names.** Cleaner, and it breaks saved prompts, scripts
  and every drive for no gain in what a client loads.
- **Make `core` the default.** It is chosen for a small model: no
  multicam, masks or voiceover review. A capable model would go
  through `call_tool` for ordinary work.
- **Fewer, bigger tools** (`edit`, `sound`, `text`). ADR-149's reason
  stands: fewer names, the same tokens, and schemas a model fills in
  worse. A merge here had to be one thing an editor would call by one name.
- **Tell the model the new name in the answer to an older call.** Every
  answer would carry it, to clients that already know what they are doing.
  `help` with an older name says it instead.

## Consequences

- A new option on an older command shows up in the listed tool by itself
  when it is on a part that is taken whole; a new command needs a home:
  a part of a merged tool, or a line in `TOOL_GROUPS` or `UNLISTED`.
- `set_picture` is the widest schema on the list (about 1,900 tokens). If
  it grows, split off `shape`.
- A client that was connected before the update is told the tools changed
  over stdio, and reconnects over HTTP ([[Automation]]).
- The in-app assistant keeps its 15 tools and their short schemas
  (`plainTools`): a 9B model does worse with the wide ones.
- Two checks could not run on this machine, whose Application Control
  policy blocks new executables: `cargo clippy` (a dependency's build
  script) and the empty test binary of `main.rs`. The library's Rust tests
  ran, the new flag's among them.
