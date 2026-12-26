import { VOICE_PRESETS } from "./soundFx";
// What an AI model needs beside the tools themselves to make a video well:
// the catalog of names the tools accept, the tools grouped in the order a
// video gets made, which tools only read, worked examples, and playbooks
// (an ad, an epic edit, a social short) served as MCP prompts, resources
// and the help tool. Pure, so the reference in docs/MCP tools.md is
// generated from it and a test keeps the two in step (ADR-055).

import { ANIMATIONS, BLEND_MODES, BUNDLED_FONTS, EFFECTS, FILTERS, FONTS, TRANSITIONS } from "./catalog";
import { KINETIC_ANIMATIONS } from "./kinetic";
import { CAPTION_LOOKS } from "./captionLooks";
import { RATIOS } from "./canvas";
import { TEXT_STYLE_SCHEMA, type JsonSchema } from "./commands";
import { ANIMATABLE_PATHS } from "./animatable";
import { EXPORT_PRESETS } from "./export";
import { MASK_SHAPES } from "./mask";
import { SFX } from "./sfx";
import { AMBIENCE } from "./ambience";
import { PRESETS as SPEED_PRESETS } from "./speed";
import { HIGHLIGHT_STYLES } from "./spoken";
import { searchStickers, STICKER_CATEGORIES, STICKER_MOTIONS, STICKERS } from "./stickers";
import { TEXT_TEMPLATES } from "./templates";
import { DEFAULT_VOICE, VOICES } from "./tts";
import { REVIEW } from "./voiceReview";
import { CHOSEN_MAX_SPS, PACE_BANDS } from "./voicePace";
import { LINE_CEILING_LU } from "./analysis/balance";
import { DUCK_MIN_GAP } from "./analysis/duck";

export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: JsonSchema;
}

// ---- groups, in the order a video gets made ----------------------------------

/**
 * The tools tools/list offers, in the order a video gets made (ADR-157).
 * Listing a new tool is one name here; a tool that is not here is named in
 * UNLISTED (a test fails on one in neither). About 90: a model chooses
 * worse the more it is shown.
 */
export const TOOL_GROUPS: { name: string; blurb: string; tools: string[] }[] = [
  { name: "Start here", blurb: "The guide, the timeline, and the names the tools accept.", tools: ["help", "describe_project", "list_catalog"] },
  { name: "One call", blurb: "A finished edit in one call; then fix single things with the tools below.", tools: ["make_short", "build_video", "apply_edit_style"] },
  { name: "Projects and media", blurb: "Work in a new project so the user's own stay untouched; bring files in and look at them.", tools: ["new_project", "open_project", "set_project", "import_media", "preview_media", "get_transcript", "analyze_footage", "get_shot_log"] },
  { name: "Long recordings", blurb: "Find the best moments of a long stream and turn each into a finished clip project.", tools: ["find_highlights", "create_clips"] },
  {
    name: "Timeline",
    blurb: "Place, cut and arrange clips.",
    tools: ["add_media_clip", "add_slideshow", "add_color_clip", "add_adjustment_clip", "edit_track", "split", "trim_clip", "move_clip", "duplicate_clips", "delete_clips", "cut_ranges", "close_gaps", "remove_silences", "jl_cut", "punch_in_cuts", "switch_angles", "set_clip", "transform_group", "edit_compound", "batch", "undo"],
  },
  { name: "Voice", blurb: "Write, voice, check and fix a voiceover.", tools: ["add_voiceover", "review_voiceover", "retake_voiceover"] },
  { name: "Music and beats", blurb: "Compose a score or read a song, cut the picture on it, fit it to the length.", tools: ["generate_music", "analyze_music", "cut_music", "fit_music", "cut_to_beats", "add_beat_hits", "edit_markers"] },
  {
    name: "Picture and motion",
    blurb: "Frame, crop, mask, speed up and animate pictures.",
    tools: ["frame_region", "set_param", "set_keyframes", "set_animation", "set_speed", "set_picture", "set_mask", "apply_layout", "align_clips", "auto_reframe", "remove_background", "hide_faces", "pin_to_footage", "clean_up_clip"],
  },
  { name: "Titles and graphics", blurb: "Text, captions, built ad elements, shapes and callouts.", tools: ["set_brand", "add_text", "set_text", "add_ad_element", "add_text_template", "auto_captions", "set_caption_look", "add_callout", "add_shape", "add_sticker", "add_progress_bar", "add_audio_visualizer", "add_credits", "text_behind_subject"] },
  { name: "Short-form elements", blurb: "What modern shorts are built from, each one call that leaves ordinary clips in a group.", tools: ["add_social_card", "add_chat", "add_ranked_list", "add_name_card", "add_before_after"] },
  { name: "Look", blurb: "Color, effects and transitions.", tools: ["set_color", "match_color", "add_effect", "set_transition", "add_cinematic_bars"] },
  { name: "Sound", blurb: "Effects, places, levels and the mix.", tools: ["add_sound_effect", "add_ambience", "set_sound", "set_fades", "set_crossfade", "normalize_loudness", "duck_under_speech", "sync_audio"] },
  { name: "Check and deliver", blurb: "Look, listen, check against the rules, export.", tools: ["preview_frames", "preview_audio", "check_project", "measure_loudness", "export_video", "export_versions", "job_status"] },
];

/**
 * Every tool that is not listed, all of them still callable by name
 * (ADR-157). A name with words after it is an older tool that a listed one
 * does now: the words are the call to make instead. An empty one does what
 * no listed tool does, too rarely to spend a client's context on: help
 * names it, and call_tool runs it.
 */
export const UNLISTED: Record<string, string> = {
  // specialist tools
  suggest_edit_points: "", add_highlight_markers: "", apply_stream_layout: "", save_project_copy: "", list_backups: "", restore_backup: "", collect_project: "", export_timeline: "", export_lut: "",
  create_proxies: "", delete_proxies: "", remove_media: "", relink_media: "", rename_media: "", edit_media_folder: "", organize_media: "",
  replace_clip: "", split_scenes: "", mark_beats: "", extend_edit: "", trim_edits: "", nudge_clips: "", edit_from_source: "", seek: "", move_motion_point: "", detach_audio: "",
  style_text_range: "", animate_text_style: "", edit_effects: "", copy_effects: "", apply_effect_preset: "", paste_attributes: "",
  add_audio_insert: "", update_audio_insert: "", move_audio_insert: "", remove_audio_insert: "", set_dynamics: "", text_to_speech: "",
  // projects and media
  find_clips: "describe_project with query", list_projects: "open_project with nothing given", open_project_file: "open_project with file", import_timeline: "open_project with file",
  find_shots: "get_shot_log with query", describe_moment: "get_shot_log with time",
  // timeline
  add_track: "edit_track action add", update_track: "edit_track action update", move_track: "edit_track action move", delete_track: "edit_track action delete",
  split_at_times: "split with source_times", roll_edit: "trim_clip mode roll", slip_clip: "trim_clip mode slip", lift_range: "delete_clips with start and end", remove_filler_words: "remove_silences with fillers",
  group_clips: "set_clip group true", ungroup_clips: "set_clip group false", set_clip_enabled: "set_clip enabled", set_clip_label: "set_clip label", rename_clip: "set_clip name",
  create_compound_clip: "edit_compound action create", break_compound_clip: "edit_compound action break", rename_compound: "edit_compound action rename", redo: "undo with redo",
  // music and markers
  plan_music: "generate_music with plan_only", set_music_grid: "analyze_music with correct",
  add_marker: "edit_markers add", add_markers: "edit_markers add", update_marker: "edit_markers update", delete_markers: "edit_markers delete",
  // picture and motion
  add_keyframe: "set_keyframes keys", move_keyframe: "set_keyframes keys with to", set_keyframe_ease: "set_keyframes keys with ease", remove_keyframes: "set_keyframes remove_at or clear",
  frame_clips: "align_clips frame", distribute_clips: "align_clips distribute", set_uniform_scale: "set_picture uniform_scale", set_flip: "set_picture flip", set_crop: "set_picture crop", set_blend: "set_picture blend", set_canvas_fill: "set_picture canvas_fill",
  set_chroma_key: "remove_background with color", set_luma_key: "remove_background with luma", set_background_removal: "remove_background with enabled", track_motion: "pin_to_footage follow", layout_on_subjects: "apply_layout with follow_subjects", set_anchor: "pin_to_footage anchor",
  stabilize_clip: "clean_up_clip fix shake", deflicker_clip: "clean_up_clip fix flicker", reduce_noise: "clean_up_clip fix noise", auto_adjust: "clean_up_clip fix exposure",
  set_shape: "set_picture shape", set_shadow: "set_picture shadow", set_border: "set_picture border", set_tilt: "set_picture tilt", set_motion_blur: "set_picture motion_blur", set_edge_mode: "set_picture edge", set_wiggle: "set_picture wiggle", set_lens: "set_picture lens", set_noise_reduction: "set_picture noise_reduction", set_track_matte: "set_mask matte",
  set_speed_curve: "set_speed curve", set_speed_ramp: "set_speed ramp", set_reverse: "set_speed reverse", set_preserve_pitch: "set_speed preserve_pitch", set_frame_blending: "set_speed frame_blending or optical_flow", freeze_frame: "set_speed freeze",
  // text and brand
  add_counter: "add_text counter", set_counter: "set_text counter", apply_word_art: "set_text word_art", add_captions: "auto_captions with captions", highlight_words: "set_caption_look highlight_words", replace_caption_text: "set_caption_look replace_text", apply_brand: "set_brand apply_to",
  // look
  apply_default_transitions: "set_transition every_cut", set_filter: "set_color filter", set_hsl: "set_color hsl", set_curve: "set_color curves", set_color_wheel: "set_color wheels", apply_lut: "set_color lut", set_colorize: "set_color colorize",
  // sound
  set_pitch: "set_sound pitch", apply_voice_preset: "set_sound voice_preset", set_audio_filter: "set_sound filter", set_reverb: "set_sound reverb", set_echo: "set_sound echo", set_tape_stop: "set_sound tape_stop", set_compressor: "set_sound compressor", set_channel_fill: "set_sound channel_fill", sync_to_clip: "sync_audio with offset",
  // check and deliver
  preview_frame: "preview_frames with at", preview_motion: "preview_frames with start", export_frame: "export_video with frame_at", export_projects: "export_video with project_ids", export_status: "job_status", cancel_job: "job_status with cancel",
};

/**
 * The short list (tools/list for a client that asks for it, ADR-149): the
 * listed tools that take a video from footage to an export, and the ones
 * check_project names in its fixes (a model told to set_crossfade should
 * have it). Every other tool runs through call_tool. About fifty, since a
 * small model loses its way among more.
 */
export const CORE_TOOLS = [
  "help", "make_short", "build_video", "describe_project", "list_catalog", "new_project", "import_media", "preview_media",
  "add_media_clip", "add_color_clip", "add_adjustment_clip", "split", "trim_clip", "move_clip", "delete_clips", "cut_ranges", "close_gaps", "remove_silences", "jl_cut", "batch", "undo",
  "add_voiceover", "get_transcript", "auto_captions", "add_text", "set_text", "set_animation", "add_ad_element", "set_caption_look", "transform_group", "align_clips", "set_brand",
  "frame_region", "auto_reframe", "add_callout", "set_param", "set_keyframes", "set_speed", "set_transition", "set_color", "add_effect",
  "generate_music", "analyze_music", "cut_to_beats", "duck_under_speech", "set_fades", "set_crossfade", "add_sound_effect", "normalize_loudness",
  "preview_frames", "preview_audio", "check_project", "measure_loudness", "export_video", "job_status",
];

/**
 * What the list says of a tool whose own description runs long: enough to
 * choose it and call it, in a paragraph. help and the reference give this,
 * then the whole description under it.
 */
export const OPENINGS: Record<string, string> = {
  import_media: "Bring files into the project: video, sound, pictures, a .cube LUT, a font. files is a list of {src, name}: src an absolute path on the desktop, a URL in the browser. folder instead takes a whole folder with the folders inside it (desktop). Answers one entry a file, in order, with the asset id the other tools take (a font answers the family to write in style.font); a file that failed says why.",
  preview_media: "Look inside imported media before using it: a sheet of frames with their source seconds. times picks the moments, count spreads frames over the file (default 12), and shots true lists every shot between the file's own cuts. One time with grid true rules the frame in tenths, to read a region off for frame_region or add_callout. file looks at a file on disk, such as an export.",
  get_transcript: "Hear the speech of a clip (clip_id), or of a recording not placed yet (asset_id, with start and end for a part of it): its sentences with source seconds and the pause after each, and every word. Choose the lines to keep, then cut_ranges from one sentence's end to the next kept one's start. words false answers the sentences alone, much shorter.",
  find_highlights: "Find the best moments of a long recording by its sound, its speech, its chat (chat_file) and its scenes. Answers source seconds with a score and reasons, ready for create_clips. count, min_length and max_length shape them; times adds moments viewers clipped. Changes nothing unless markers is true.",
  create_clips: "Turn moments of a long recording into finished vertical clip projects, one each: the facecam over the gameplay, captions, an opening hook, -14 LUFS and the streamer's credit (template). clips takes find_highlights' moments as they are. The open project stays as it is; export_video with project_ids [] exports them all.",
  cut_ranges: "Cut parts out of a video or audio clip and close the gaps. ranges are SOURCE seconds, the file's own, as get_transcript and preview_media give them, so one list stays right however the clip is cut. The first piece left keeps the clip's id; the others get new ones. ripple false leaves the gaps.",
  jl_cut: "Let a shot's sound run on under the next picture (an L cut, by positive) or start before its own (a J cut, by negative), so a conversation or a scene change does not feel chopped. clip_id is a video clip that touches the next one; 0.3 to 1 s is usual, 0 makes the cut straight again. Do it once the picture's cuts are final.",
  move_clip: "Move a clip to a time, on its own track or another of its kind (track_id). By default it overwrites what is there and leaves a gap where it was. mode insert reorders instead: the gap closes and the clips from start on move later, so nothing is lost; start is then where the clip it should come before starts now. Titles and sound on the shot go with it.",
  duplicate_clips: "Copy clips with everything on them (effects, keys, animations, style), the first copy starting at `at` (default: right after them). The way to repeat a styled title or a lower third. A compound clip's copy shares its contents, unless unique is true.",
  transform_group: "Move, scale or turn a group as one, keeping its layout: a lower third, an end card, a boxed title. Give group_id (describe_project names it) or clip_ids. x and y are offsets in fractions of the canvas (y -0.1 moves it up), scale multiplies its size, rotation is in degrees. at keys the change at that second.",
  batch: "Run many edits in one call and one undo step, all or nothing. commands is a list of {command, args}. In args, $1 is the clip step 1 added, $2.2 the second clip step 2 added, $2.track the track it added. Not for tools that listen, render or look (captions, voiceover, music, ducking, previews, checks, exports): call those on their own.",
  add_voiceover: "Speak a script and place it on the timeline with captions, each line at its real length. lines is a list of {text}; a line can also take at (start it there), caption (how it is written), voice, pace and pause_after. read_as narration, ad or social sets the speed; caption_words 2 or 3 makes a short's pop captions. Answers where each line landed. Help topic voiceover is the guide.",
  review_voiceover: "Listen back to voiceover lines and check them: each is heard against its script and measured for pace, silence, loudness, pitch and its margin over the music. Answers a verdict a line, with the tool and arguments that fix it. Run it after every add_voiceover and retake_voiceover.",
  retake_voiceover: "Read one voiceover line again and put it in the line's place. Give what should change (text, voice, pronounce, pace, words_per_second or speed): the same input reads the same way. ripple true moves the later lines when the new take is longer. Its caption and the music's dip follow.",
  cut_music: "Take whole bars out of a song without a click, or play them again (repeat) to make it longer. from and to are the music file's own seconds, moved to its nearest bar lines (snap). The song needs a grid: analyze_music it first.",
  fit_music: "Fit a song to the cut. drop_at slides it so its drop plays at that second. end finishes it with the picture (video, default) or on the last beat or bar before the picture's end, and end_at at a time you choose, fading out over fade_out seconds (default 1).",
  frame_region: "Zoom a video or picture so one part of it fills the frame. region is the part, {x, y, w, h} in fractions of the picture from its top left. Alone it holds that framing; to_region with from and to moves between two, and moves plays several in turn (the controls of a screen recording). mode fill (default) covers the canvas, fit shows the whole region.",
  set_param: "Set one number on clips by its path: opacity (0..1), volume (1 is 0 dB), pan, transform.x and transform.y (fractions of the canvas from its center), transform.scale, transform.rotation, adjust.exposure and the other color sliders (-100..100), effects.glow.amount. On a path with keyframes, at says which second to key. Help topic params lists the paths.",
  set_animation: "Animate a clip in, out or in a loop (slot), over duration seconds; type none clears it. For anything: fade, pop, rise, slideUp, zoomIn, blurIn; loops: pulse, float, sway, shake. For titles, by word, letter or line: wordPop, wordSlide, letterRise, typewriter, lineRise, highlightSweep; unit and stagger do that to any other type.",
  add_ad_element: "Add a finished element that fits its words and stays clear of the captions: lower_third (a name, and a role as subline), end_card, offer_badge, cta_button or logo_reveal, in the brand's colors and fonts. headline and subline are its words; cta is the end card's button, and an empty one leaves it out.",
  add_callout: "Ring a part of a screen recording or a shot and dim the rest, staying on it through the clip's zooms and pans. region is the part, {x, y, w, h} in fractions of the picture (read it off preview_media with grid true); at and duration say when; dim (0..1) darkens around it; to glides on to other parts; sound true clicks on each.",
  add_sticker: "Add a sticker above everything at that time: an emoji, or a drawn arrow, circle, underline, bubble or badge. name is its id, its label or the emoji itself (fire, thumbs-up, curved-arrow-red, circle-yellow, subscribe); list_catalog section stickers with a query searches them.",
  add_progress_bar: "Add a thin bar that fills from left to right as the video plays, for tutorials, lists and shorts. It covers the project as it is now, so add it last; after the length changes, delete it and add it again.",
  add_audio_visualizer: "Add a graphic that moves with the sound, for music, lyric videos and podcast clips. look is bars, line, ring or dots; ring with around_clip_id fits it around a cover or a portrait. It listens to the music and voices unless sound_from names a track or a clip, and shows waveform suits a voice. set_picture shape changes it.",
  add_credits: "Roll credits up the frame at one steady speed. text is the lines, one a row; an empty line leaves a gap. line_seconds sets how long each stays readable, and the clip's length follows.",
  text_behind_subject: "Put titles behind the person or product in a shot: the subject is cut out on this computer and drawn again over them. clip_id is the shot, text_clip_ids the titles above it. It takes seconds to minutes, and the first run downloads the model.",
  match_color: "Match other shots to a reference shot's color, so every angle and cutaway looks like one film. Replaces the targets' own look; calling it again does not add up. Put one look over everything afterwards, on an adjustment clip.",
  add_cinematic_bars: "Letterbox the film to a wide ratio: 2.39 (default), 2.35, 2 or 1.85, above the footage and below the titles. animate_in and animate_out slide the bars. Calling it again over the same time replaces them.",
  add_sound_effect: "Add sound effects made on this computer: whooshes, pops, clicks, risers, impacts. start places one at a second; end_at ends it there instead, so a rise or a reverseCymbal peaks on the hit. sounds takes many in one call.",
  add_ambience: "Lay a place's own sound under silent pictures, made on this computer: wind, stream, waterfall, surf, rain, rocket, city, or roomTone between lines. It runs from start to end, faded in and out, at a level that sits under a voice.",
  set_crossfade: "Crossfade an audio clip into the next one on its track, so the join does not click. clip_id is the first of the two. 0.03 s hides a cut inside one song or one take; 0.25 s or more blends two. 0 removes it.",
  normalize_loudness: "Bring clips to one loudness by setting their volume, without clipping: target -14 LUFS suits online video, -16 podcasts, -23 European broadcast. Answers what each measured, the gain applied, and limited_by where the peak ceiling held it short.",
  duck_under_speech: "Lower the music wherever somebody speaks, as volume keys. track_id is the music's track (clip_id for one clip). voice_above_music_lu 10 to 15 sets how far the voice sits over it, and min_line_lu holds every line to at least that much. open_at brings the music up on a drop or a marker between lines. After the voice or the music changes, call it again.",
  preview_audio: "Hear a stretch of the mix, 30 s at most, or one stem (solo voice, music, effects or ambience). Answers the sound, its loudness and peaks, and how each join of two audio clips measures, with the fix for one that clicks; a video's own sound has no join readings. audio false answers the numbers alone.",
  measure_loudness: "Measure the mix as the export renders it against a delivery spec: online (-14 LUFS), ebu_r128 or atsc_a85. loudness -14 measures it as export_video with loudness -14 delivers it. by_track true adds each track's loudness and the voice's margin over the music.",
  export_versions: "Export the open project in other shapes and lengths, a file each, the project left as it is. ratios and durations make every combination of the two; textless adds one with no words. check true first: it answers one sheet of every version and writes nothing. Footage, titles and callouts adapt to each shape; focus and overrides fix what the sheet shows wrong. save_projects true saves each as a project to finish by hand.",
};

/** Where help and the reference file a tool. */
export const SPECIALIST = "Specialist tools", OLDER = "Older names";
export const groupOf = (name: string) => TOOL_GROUPS.find((g) => g.tools.includes(name))?.name ?? (UNLISTED[name] === "" ? SPECIALIST : UNLISTED[name] ? OLDER : "More");
const specialists = Object.keys(UNLISTED).filter((n) => UNLISTED[n] === "");

/** Tools that only read: clients may run them without asking. */
const READ_ONLY = new Set(["analyze_footage", "get_shot_log", "find_shots", "suggest_edit_points", "describe_moment", "plan_music", "help", "describe_project", "find_clips", "list_catalog", "list_projects", "preview_frame", "preview_frames", "preview_motion", "preview_media", "preview_audio", "check_project", "measure_loudness", "export_status", "get_transcript", "review_voiceover", "seek", "list_backups"]);
/** Tools that remove things (all are still undoable, but say so). */
const DESTRUCTIVE = new Set(["edit_track", "edit_markers", "delete_proxies", "delete_clips", "delete_track", "delete_markers", "remove_media", "cut_ranges", "cut_music", "lift_range", "remove_silences", "remove_filler_words", "close_gaps"]);
/** Tools that reach outside the project: files on disk, downloads. */
const OPEN_WORLD = new Set(["make_short", "build_video", "apply_edit_style", "analyze_footage", "get_shot_log", "describe_moment", "find_highlights", "create_clips", "export_projects", "create_proxies", "delete_proxies", "open_project", "import_timeline", "export_timeline", "import_media", "export_video", "export_versions", "export_frame", "text_behind_subject", "remove_background", "text_to_speech", "add_voiceover", "retake_voiceover", "review_voiceover", "remove_silences", "remove_filler_words", "auto_captions", "get_transcript"]);

const title = (name: string) => name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** MCP's tool title and behavior hints (spec 2025-06-18), each hint only
 * where it differs from the spec's default (readOnlyHint false,
 * destructiveHint true and meaningful only for a tool that writes,
 * openWorldHint true): 156 tools spelling out the defaults cost 3 KB of
 * every tools/list (ADR-095). */
export function annotations(name: string): { title: string; readOnlyHint?: true; destructiveHint?: boolean; openWorldHint?: false } {
  return {
    title: title(name),
    ...(READ_ONLY.has(name) ? { readOnlyHint: true as const } : { destructiveHint: DESTRUCTIVE.has(name) }),
    ...(OPEN_WORLD.has(name) ? {} : { openWorldHint: false as const }),
  };
}

// ---- worked examples ----------------------------------------------------------

/** One realistic call per tool that is easy to get wrong; tests check each
 * against its schema. Ids are placeholders an agent replaces. */
export const EXAMPLES: Record<string, Record<string, unknown>> = {
  make_short: { asset_id: "a_1", start: 42.5, end: 88, style: "boldPunch", hook: "The ocean is running a fever", highlight_words: ["two degrees", "coral"], cues: [{ phrase: "the reef", asset_id: "a_2", in: 4 }], music: { style: "ambient" } },
  build_video: { name: "Tide pools", style: "pill", voice: "af_heart", shots: [{ asset_id: "a_1", in: 3, line: "Twice a day, this rock becomes a city." }, { asset_id: "a_2", line: "Every pool has its own weather.", to_region: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, region: { x: 0, y: 0, w: 1, h: 1 } }, { asset_id: "a_3", duration: 2.5, title: "Look closer", sound: "pop" }], end_card: { headline: "Go at low tide" } },
  apply_edit_style: { style: "serifAccent", hook: "What the ice remembers", highlight_words: ["800,000 years"] },
  help: { topic: "ad" },
  describe_project: { query: "Sale", kind: "text" },
  list_catalog: { section: "effects" },
  // projects and media
  new_project: { name: "Spring sale short", width: 1080, height: 1920 },
  open_project: { project: "Spring sale short" },
  set_project: { fps: "30", background: "#0d1117" },
  import_media: { files: [{ src: "C:/Footage/product.mp4", name: "Product hero" }, { src: "C:/Music/track.mp3" }] },
  preview_media: { asset_id: "a_123", shots: true },
  get_transcript: { asset_id: "a_talk", words: false },
  analyze_footage: { asset_id: "a_vod", interval: 8, wait: 0 },
  get_shot_log: { query: '"MISSION CONTROL"', limit: 5 },
  find_highlights: { asset_id: "a_vod", count: 10, transcribe: false, scenes: "auto" },
  create_clips: { asset_id: "a_vod", clips: [{ start: 120, end: 150, title: "He actually did it" }], template: { layout: "stream", facecam: { x: 0.02, y: 0.7, w: 0.22, h: 0.28 }, captions: { words: 2, look: "pop" }, credit: { name: "Northwind", platform: "twitch" } } },
  // timeline
  add_media_clip: { asset_id: "a_123", start: 0, duration: 3.5, in: 12, fit: "fill" },
  add_slideshow: { asset_ids: ["a_1", "a_2", "a_3"], seconds_each: 3.5 },
  add_color_clip: { color: "#000000", start: 8, duration: 1 },
  add_adjustment_clip: { start: 0, duration: 30 },
  edit_track: { action: "move", track_id: "t_grade", below_track_id: "t_captions" },
  split: { clip_id: "c_1", source_times: [4.2, 9.6] },
  trim_clip: { clip_id: "c_7", mode: "roll", to: 8 },
  move_clip: { clip_id: "c_9", start: 12, mode: "insert" },
  duplicate_clips: { clip_ids: ["c_window"], at: 6, unique: true },
  delete_clips: { start: 8, end: 9.5, ripple: true },
  cut_ranges: { clip_id: "c_talk", ranges: [{ start: 4.2, end: 7.9 }, { start: 15, end: 21.4 }] },
  close_gaps: { track_id: "t_main" },
  remove_silences: { clip_id: "c_talk", fillers: true },
  jl_cut: { clip_id: "c_7", by: 0.6 },
  punch_in_cuts: { scale: 1.15, focus: { x: 0.5, y: 0.38 } },
  switch_angles: { angles: ["c_wide", "c_close"], cuts: [{ at: 4.2, angle: "c_close" }, { at: 9.6, angle: "c_wide" }], sound_from: "c_wide" },
  add_social_card: { kind: "comment", name: "Maya", text: "How is it that smooth?", likes: "1.2K", time: "2h", start: 0 },
  add_chat: { name: "Sam", messages: [{ from: "them", text: "Did it ship?" }, { from: "me", text: "An hour ago" }], start: 1 },
  add_ranked_list: { title: "Best ramen in town", items: [{ text: "Kojima", at: 9 }, { text: "Ten Ten", at: 5 }, { text: "Moto", at: 1 }], start: 0, duration: 13, order: "down", style: "ranked" },
  add_name_card: { clip_id: "c_1", at: 3.2, name: "Ana Ruiz", role: "Head baker" },
  add_before_after: { before: "c_1", after: "a_9", duration: 4, labels: ["Before", "After"] },
  set_clip: { clip_ids: ["c_4", "c_5"], group: true, label: "blue" },
  transform_group: { group_id: "g_1", y: -0.1, scale: 1.2 },
  edit_compound: { action: "create", clip_ids: ["c_1", "c_2"], name: "Window" },
  batch: { commands: [{ command: "add_text", args: { text: "SALE", start: 1, duration: 2, role: "headline" } }, { command: "set_animation", args: { clip_id: "$1", slot: "in", type: "pop", duration: 0.4 } }, { command: "set_animation", args: { clip_id: "$1", slot: "out", type: "fade", duration: 0.3 } }] },
  undo: { steps: 2 },
  // voice
  add_voiceover: {
    lines: [
      { text: "Meet OpenFrame. [pause 0.4] The video editor that runs on your own computer." },
      { text: "Every edit is a tool an agent can call,", voice: "am_michael" },
      { text: "so a whole film can be made by asking.", voice: "am_michael", pause_after: 0.8 },
      { text: "Free. [beat] Open source. Yours.", at: 12, caption: "Free, open source, yours.", pace: "slow" },
    ],
    voice: "af_heart",
    read_as: "ad",
    pronounce: { OpenFrame: "Open Frame" },
  },
  review_voiceover: {},
  retake_voiceover: { clip_id: "c_vo2", pronounce: { MCP: "M C P" }, words_per_second: [2.3, 2.8], ripple: true },
  // music
  generate_music: { style: "launch", key: "Am", sections: [{ name: "intro", bars: 2 }, { name: "build", bars: 2 }, { name: "drop", at: 8 }, { name: "breakdown", bars: 4 }, { name: "build", bars: 2 }, { name: "drop", bars: 8 }, { name: "outro", end_at: 56 }], seed: 7, stems: true, markers: ["bars", "drop"] },
  analyze_music: { clip_id: "c_3", correct: true, bpm: 128, first_downbeat: 0.12, cues: [{ at: 0, label: "intro" }, { at: 7.62, label: "build" }, { at: 15.12, label: "drop" }], markers: ["bars", "drop"] },
  cut_music: { clip_id: "c_3", from: 14, to: 30 },
  fit_music: { clip_id: "c_3", drop_at: 8.4, end: "bar", fade_out: 1.5 },
  cut_to_beats: { media: [{ asset_id: "a_1", in: 2 }, { asset_id: "a_2", hit: 7.4 }, { asset_id: "a_1", in: 9, beats: 4 }], grid: "beats", pattern: [4, 4, 2, 2, 1, 1] },
  add_beat_hits: { effects: ["flash", "zoom"], marker_label: "Drop" },
  edit_markers: { add: [{ at: 8.4, label: "Drop" }, { at: 30, label: "Part two", chapter: true }] },
  // picture and motion
  frame_region: { clip_id: "c_123", region: { x: 0.25, y: 0.2, w: 0.5, h: 0.5 }, to_region: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, from: 0, to: 3 },
  set_param: { clip_ids: ["c_123"], path: "transform.scale", value: 1.2 },
  set_keyframes: { clip_ids: ["c_123"], path: "opacity", keys: [{ at: 1, value: 0 }, { at: 1.5, value: 1, ease: "easeOut" }] },
  set_animation: { clip_id: "c_123", slot: "in", type: "pop", duration: 0.4 },
  set_speed: { clip_id: "c_7", ramp: { at: 8.4, moment: "slow" } },
  set_picture: { clip_ids: ["c_6"], border: { width: 10, color: "#ffffff" }, shadow: { blur: 80, y: 30, opacity: 0.55 }, tilt: { y: -18, x: 6 } },
  set_mask: { clip_ids: ["c_2"], matte: { matte_clip_id: "above", mode: "alpha" } },
  apply_layout: { clip_ids: ["c_host", "c_guest"], layout: "split-vertical", gap: 0.01 },
  align_clips: { clip_ids: ["c_logo"], align: "top", margin: 0.05 },
  auto_reframe: { ratio: "9:16" },
  remove_background: { clip_id: "c_2", color: "#00b140" },
  pin_to_footage: { clip_ids: ["c_label"], anchor: { clip_id: "c_rec", x: 0.52, y: 0.31 } },
  clean_up_clip: { clip_id: "c_talk", fix: "noise" },
  hide_faces: { clip_id: "c_street", style: "pixelate" },
  // titles and graphics
  set_brand: { name: "Northwind", primary: "#1f6feb", accent: "#ffd23f", background: "#0d1117", text: "#ffffff", heading_font: "Arial Black", body_font: "Segoe UI", logo: "a_9", url: "northwind.example", tagline: "Run further" },
  add_text: { text: "50% OFF", start: 1, duration: 2.5, y: -0.1, role: "headline", style: { size: 160, stroke: { color: "#000000", width: 8 } } },
  set_text: { clip_ids: ["c_123"], style: { background: { color: "#000000b3", padding: 18, radius: 12 } } },
  add_ad_element: { element: "end_card", start: 12, headline: "Run further", cta: "Shop now" },
  add_text_template: { name: "chapter", start: 2 },
  auto_captions: { words_per_caption: 2, look: "pop" },
  set_caption_look: { look: "pop", y: -0.2, size: 52, maxWidth: 0.6, highlight_words: { words: ["free", "today"], color: "#ffd84d" } },
  add_callout: { clip_id: "c_rec", region: { x: 0.102, y: 0.542, w: 0.018, h: 0.03 }, at: 14.2, duration: 4.3, dim: 0.5, to: [{ region: { x: 0.515, y: 0.825, w: 0.06, h: 0.095 }, at: 15.83 }], sound: true },
  add_shape: { kind: "rounded_rectangle", start: 2, duration: 3, x: -0.25, y: 0.32, width: 0.4, height: 0.1, color: "#14101fcc", radius: 0.3 },
  add_sticker: { name: "fire", start: 3, duration: 1.5, x: 0.3, y: -0.2, motion: "pop" },
  add_progress_bar: { color: "#ffd23f", thickness: 12 },
  add_audio_visualizer: { look: "ring", around_clip_id: "c_cover", gradient: { from: "#ff5f8f", to: "#ffb35c" } },
  add_credits: { text: "Directed by\nJordan Lee\n\nEdited by\nSam Rivera", start: 62 },
  text_behind_subject: { clip_id: "c_2", text_clip_ids: ["c_5"] },
  // look
  set_color: { clip_ids: ["c_grade"], filter: { type: "teal", intensity: 0.8 }, adjust: { contrast: 10, saturation: 8 } },
  match_color: { reference_clip_id: "c_1", clip_ids: ["c_2", "c_3"] },
  add_effect: { clip_id: "c_123", type: "glow", params: { amount: 60, threshold: 88 } },
  set_transition: { every_cut: true, type: "dissolve", duration: 0.5 },
  add_cinematic_bars: { ratio: 2.39, animate_in: 0.6 },
  // sound
  add_sound_effect: { sounds: [{ name: "whoosh", start: 3.9 }, { name: "whoosh", start: 7.9, volume: 0.6 }, { name: "rise", end_at: 12 }, { name: "impact", start: 12 }] },
  add_ambience: { name: "waterfall", start: 22, end: 34, fade_in: 1.5, fade_out: 2, volume: 0.7 },
  set_sound: { clip_ids: ["c_3"], filter: { type: "lowpass", cutoff: 400, sweep: { to: 18000, start: 6, end: 8.4, ease: "easeIn" } }, reverb: { preset: "hall", mix: 0.25 } },
  set_fades: { clip_ids: ["c_123"], fade_in: 1, fade_out: 2, curve_out: "sCurve" },
  set_crossfade: { clip_id: "c_3", seconds: 0.03 },
  normalize_loudness: { clip_ids: ["c_vo1", "c_vo2"], target: -16 },
  duck_under_speech: { track_id: "t_music", voice_above_music_lu: 12, min_line_lu: 10 },
  sync_audio: { clip_id: "c_mic", video_clip_id: "c_cam", mute_camera: true },
  // check and deliver
  preview_frames: { times: [0.5, 2, 4, 6, 8, 10, 12, 14] },
  preview_audio: { start: 6, end: 14, solo: "mix" },
  check_project: { kind: "ad" },
  measure_loudness: { spec: "online", loudness: -14 },
  export_video: { name: "spring-sale-16x9", resolution: "1080p", quality: "higher", loudness: -14, folder: "D:/Deliveries/Spring sale" },
  export_versions: { ratios: ["16:9", "9:16", "1:1"], durations: [15, 6], textless: true, loudness: -14, check: true },
  job_status: { job_id: "job_1", wait: 45 },
  // specialist tools
  suggest_edit_points: { asset_id: "a_vod", ranges: [{ start: 30, end: 45 }, { start: 60, end: 70 }] },
  add_highlight_markers: { clip_id: "c_vod", ranges: [{ start: 120, end: 150 }] },
  save_project_copy: { name: "Ember Roast 16x9", open: true },
  restore_backup: { project: "Spring sale short", backup: "2026-12-24T18:30:05.123Z" },
  extend_edit: { edits: [{ clip_id: "c_123", edge: "end" }], to: 4.5 },
  trim_edits: { edits: [{ clip_id: "c_123", edge: "end" }], by: -1, unit: "frames" },
  edit_from_source: { asset_id: "a_123", source_in: 2, source_out: 8, timeline_in: 10, timeline_out: 13, mode: "overwrite", fit: "fill" },
  mark_beats: { clip_id: "c_123", every: 1 },
  animate_text_style: { clip_id: "c_5", keys: [{ at: 1, letter_spacing: 0, ease: "easeOut" }, { at: 2.5, letter_spacing: 24 }] },
  add_audio_insert: { track_id: "t_dialog", preset: "dialog_cleanup" },
  update_audio_insert: { insert_id: "insert_gate", params: { threshold: -48 }, on: true },
  move_audio_insert: { insert_id: "insert_gate", index: 0 },
  remove_audio_insert: { insert_id: "insert_echo" },
  set_dynamics: { clip_id: "c_voice", gate: { threshold: -50, range: 30 }, deesser: { amount: 4 }, limiter: { ceiling: -1 } },
};

// ---- the catalog --------------------------------------------------------------

const labels = <T extends { label: string }>(r: Record<string, T>) => Object.entries(r).map(([id, d]) => ({ id, label: d.label }));

/** The common set_param / set_keyframes paths, in the values they store. */
export const PARAM_PATHS: { path: string; range: string; meaning: string }[] = [
  { path: "transform.x", range: "-0.5..0.5 (and past)", meaning: "Horizontal offset of the picture's center from the canvas center, in canvas widths" },
  { path: "transform.y", range: "-0.5..0.5 (and past)", meaning: "Vertical offset, in canvas heights; positive is down (0.35 sits near the bottom)" },
  { path: "transform.scale", range: "0.01..5", meaning: "1 fits the picture inside the canvas; text is drawn at its style size at 1" },
  { path: "transform.rotation", range: "degrees", meaning: "Clockwise" },
  { path: "opacity", range: "0..1", meaning: "0 invisible" },
  { path: "volume", range: "0..4", meaning: "Gain: 1 is 0 dB, 0.5 about -6 dB, 0 silent" },
  { path: "pan", range: "-1..1", meaning: "Left to right" },
  { path: "eq.low / eq.mid / eq.high", range: "-12..12", meaning: "A sound's three-band EQ, dB; 0 is flat" },
  { path: "adjust.exposure", range: "-100..100", meaning: "Also brightness, contrast, saturation, vibrance, temperature, tint, hue, highlights, shadows, whites, blacks; fade, sharpen, vignette and grain run 0..100. Temperature cannot warm pure white (a white sprite or logo): set_color colorize can" },
  { path: "adjust.lut.intensity", range: "0..1", meaning: "Strength of an applied LUT" },
  { path: "adjust.colorize.amount", range: "0..1", meaning: "Strength of set_color colorize's color (white becomes it)" },
  { path: "mask.x / mask.y / mask.width / mask.height / mask.feather / mask.opacity", range: "fractions", meaning: "Animate a mask set with set_mask; a clip's second mask is mask.2.x" },
  { path: "lumaKey.threshold / lumaKey.softness / chromaKey.similarity / chromaKey.smoothness / chromaKey.spill", range: "0..1", meaning: "A key set with remove_background" },
  { path: "effects.<index|id|type>.<param>", range: "per effect", meaning: "An effect's parameter: its place in the stack from 0 (effects.0.amount), its id, or its type (effects.glow.threshold); list_catalog section effects has each one's parameters and range" },
];

/**
 * Everything the tools accept by name, in one place. With no section, a
 * compact index of every section; a section in detail; `query` searches
 * stickers (there are many).
 */
export function fullCatalog(section?: string, query?: string): unknown {
  const all: Record<string, unknown> = {
    effects: Object.entries(EFFECTS).map(([id, d]) => ({ id, label: d.label, category: d.category, params: d.params })),
    transitions: Object.entries(TRANSITIONS).map(([id, d]) => ({ id, label: d.label, category: d.category })),
    animations: {
      in_out: Object.entries(ANIMATIONS).filter(([, d]) => d.from).map(([id, d]) => ({ id, label: d.label })),
      loop: Object.entries(ANIMATIONS).filter(([, d]) => d.loop).map(([id, d]) => ({ id, label: d.label })),
      titles_only: Object.entries(KINETIC_ANIMATIONS).map(([id, d]) => ({ id, label: d.label, unit: d.text?.unit })),
    },
    filters: Object.entries(FILTERS).map(([id, d]) => ({ id, label: d.label, category: d.category })),
    text_templates: Object.entries(TEXT_TEMPLATES).map(([id, t]) => ({ id, label: t.label, category: t.category, seconds: t.seconds, texts: t.layers.filter((l) => l.text !== undefined).length })),
    caption_looks: labels(CAPTION_LOOKS),
    highlight_styles: Object.keys(HIGHLIGHT_STYLES),
    speed_presets: labels(SPEED_PRESETS),
    voice_presets: Object.entries(VOICE_PRESETS).map(([id, p]) => ({ id, ...p })),
    sound_effects: Object.entries(SFX).map(([id, s]) => ({ id, label: s.label, seconds: s.seconds })),
    ambience: Object.entries(AMBIENCE).map(([id, b]) => ({ id, label: b.label, about: b.blurb, lufs: b.lufs })),
    voices: VOICES.map((v) => ({ id: v.id, name: v.label.split(" (")[0], accent: v.accent, gender: v.gender, grade: v.grade, character: v.character, suited: v.suited, ...(v.id === DEFAULT_VOICE ? { default: true } : {}) })),
    blend_modes: BLEND_MODES.map(([id, label]) => ({ id, label })),
    mask_shapes: MASK_SHAPES,
    fonts: { builtin: FONTS, bundled: BUNDLED_FONTS, note: "The bundled ones ship with the app and draw the same on every computer. Any font installed on the user's computer works by its family name too, and so does a font file brought in with import_media (its answer gives the family)." },
    canvas_ratios: RATIOS.map((r) => r.label),
    export_presets: EXPORT_PRESETS.map((x) => ({ id: x.id, label: x.label, ...x.settings })),
    sticker_motions: Object.keys(STICKER_MOTIONS),
    stickers: { count: STICKERS.length, categories: STICKER_CATEGORIES, note: "Search with list_catalog section stickers and a query (fire, arrow, subscribe...)." },
    param_paths: PARAM_PATHS,
  };
  if (section === "stickers") return searchStickers(query ?? "").slice(0, 60).map((s) => ({ id: s.id, label: s.label, category: s.category }));
  if (section) {
    if (!(section in all)) throw new Error(`No catalog section ${section}; there are ${Object.keys(all).join(", ")}`);
    return all[section];
  }
  // The index: names only, so it stays small; a section has the details.
  const names = (v: unknown): unknown => (Array.isArray(v) ? v.map((x) => (typeof x === "object" && x && "id" in x ? (x as { id: string }).id : x)) : v);
  return {
    sections: Object.keys(all),
    ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, k === "effects" || k === "param_paths" ? names(v) : typeof v === "object" && v && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, names(b)])) : names(v)])),
    note: "list_catalog with a section (effects, param_paths...) gives the details: effect parameter ranges, labels, durations.",
  };
}

// ---- playbooks ------------------------------------------------------------------

/** Rules of thumb that make a video look made by a professional. */
export const DESIGN = `Design rules (apply them unless the user asks otherwise; from broadcast specs, the platforms' creative guides and WCAG):
- Hook: the product or the most striking image in the first 1-2 s, the proposition within 3 s, the brand within 5 s (TikTok's and YouTube's creative guides).
- Pacing: social ads 1-3 s a shot, brand spots 2-5 s; epic edits cut on the beat, every 2-4 beats in a build and every beat after the drop.
- Words: one idea per title, 2-6 words for a headline, on screen long enough to read twice (0.4 s a word, 1.5 s at least); lower thirds 3-6 s; captions at most 20 characters a second, two lines.
- Type: at most two font families, a bold one for headlines and a clean sans for the rest. style.size is in pixels of a 1080-tall canvas. 16:9: headlines 90-160 (one- or two-word slams up to 240), nothing under 49. 9:16: hooks 70-110, other titles 50-90, 2-4 words a line, nothing under 31. Nothing under 49 on 1:1 or 43 on 4:5.
- Place: inside the 90% title-safe area (align_clips margin 0.05); on 9:16 clear of the bottom 35% and the right 19%, where the apps' buttons sit.
- Contrast: text over footage needs a 2-3 px outline (style.stroke) or a box (style.background); a soft shadow barely helps over a bright sky. Aim for 4.5:1; check_project measures it on the rendered picture.
- Color: one grade over every shot, so the piece reads as one film: add_adjustment_clip over the whole length, then set_color on it. Titles and shapes added without track_id land above it and keep their own colors.
- A region: set_mask on an adjustment clip limits what it does to that part (a circle over a face with add_effect blur; a feathered band over the sky with set_color adjust exposure; invert treats everything outside).
- Motion: titles get an in and an out animation (set_animation); push slowly into stills (frame_region); do not move everything at once; a whip transition follows the direction of motion.
- Screen recordings: the parts are small. preview_media with one time and grid true shows a frame with tenths ruled on it: read the control's region there. frame_region pushes in on it and moves between controls; add_callout rings it as the voice names it, dims the rest and glides to the next with to (sound true clicks on arrival); add_text anchor pins a label to it. Look for a ring carried off screen in check_project.
- Flashes: never more than three in any one second (WCAG 2.3.1; UK ad rules test for it).
- Sound: voice first, music 10-15 dB under it (duck_under_speech); a whoosh on fast transitions; an impact on a reveal, with a riser that peaks on it (add_sound_effect end_at) and a beat of silence before the biggest hit; silent footage gets its place's own sound, low (add_ambience); music fades out over 1-2 s (set_fades). Listen with preview_audio before exporting.
- Loudness: online -14 LUFS with true peak at most -1 dBTP; EU broadcast -23 LUFS / -1 dBTP (EBU R128); US broadcast -24 LKFS / -2 dBTP (ATSC A/85).
- End: logo, product, one call to action and where to go, held 2-3 s.
- Check: preview_frames over the whole piece, preview_frames with start around cuts and moves, then check_project; fix, check again, export.`;

/** What a playbook says in place of the design rules: they were repeated in
 * full in three playbooks (1.2k tokens each time a model read one, the
 * Claude film test found, ADR-105), so a model reads them once. */
export const DESIGN_POINTER = "Design rules: help topic design (hook, pacing, words, type sizes, contrast, color, motion, flashes, sound, loudness, end card), read once for every playbook; check_project measures the result against them.";

export const PLAYBOOKS: Record<string, { title: string; text: string }> = {
  shot_log: {
    title: "The shot log, a second transcript",
    text: `Desktop app only. A local vision model describes the picture (a 2.9 GB download the first time) and ffmpeg measures the shots and sound; everything runs on this computer.
1. analyze_footage {asset_id} reads a video; speech true also hears it. It takes minutes: follow it with job_status. A canceled run keeps what it described, and the same call continues it.
2. get_shot_log {asset_id, from, to} reads the picture, on-screen text, cuts, sound and words heard; detail brief skims a long file. get_shot_log {query} searches every analyzed video for an action or on-screen text ("quoted" words must match). get_shot_log {asset_id, time, question} looks at one moment again.
3. Before cutting ranges out, call_tool suggest_edit_points {asset_id, ranges} answers better In and Out points and how to join them (cut, dissolve, punch-in, J or L cut). They are hints: look at each range with preview_media first.`,
  },
  stream_clips: {
    title: "Stream clips, from a long VOD to a batch of shorts",
    text: `1. import_media the recording.
2. find_highlights {asset_id, count: 10, min_length: 15, max_length: 60}. chat_file adds the chat replay, which often beats sound alone; times adds moments viewers clipped (source seconds). Videos up to two hours also get their scenes read; ask scenes true on a longer one.
3. preview_media {asset_id, times: [one highlight], grid: true}: read the facecam's rectangle (x, y, w, h, fractions of the picture).
4. create_clips {asset_id, clips: the highlights, template: {layout: "stream", facecam: {x, y, w, h}, captions: {words: 2, look: "pop"}, hook: true, credit: {name, handle, platform}, loudness: -14}} makes one project a clip: facecam over gameplay, captions (look takes any other, such as boldPunch or pill), an opening hook, the streamer's credit.
5. open_project one of them, preview_frames and check_project {kind: "social_short"}; fix its hook, captions and framing. They are ordinary clips.
6. export_video {project_ids: [], loudness: -14} exports every clip made this session (folder chooses where); follow it with job_status. ratios adds other shapes.
Credit the streamer in every clip and work with permission. A bare re-upload is not a finished clip: captions, a hook and deliberate framing are. Check the platform's current rules before publishing.

${DESIGN_POINTER}`,
  },
  ad: {
    title: "A professional ad",
    text: `Making an ad (15, 30 or 60 s):
1. new_project {name, width, height}: 1920x1080 for YouTube and TV, 1080x1920 for Reels, TikTok and Shorts, 1080x1080 or 1080x1350 for feeds.
2. import_media the shots, the logo (PNG with transparency), the music and the brand's font files (each answers the family to name). preview_media each video to see what is in it. set_brand {name, primary, accent, background, text, heading_font, body_font, logo, url, tagline}: every title role and ad element draws from it.
3. Script it in beats: hook (0-3 s), problem or desire, the product, proof (a feature, a number, a demo), offer, call to action. Short lines.
4. add_voiceover {lines: [{text}], read_as: "ad"} (help topic voiceover to direct it): voice and captions land at their real lengths, and the answer says where. review_voiceover hears it back; retake_voiceover fixes a line. Then cut the picture to the voice.
5. A shot under each line: add_media_clip {asset_id, start, duration, in, fit: "fill"}. frame_region pushes in on stills and details; set_picture canvas_fill blurs behind footage that does not fill the frame; set_speed 0.5 slows a hero shot. A screen recording needs its parts large: help topic design, Screen recordings.
6. The look: add_adjustment_clip over the whole ad, then set_color on it ({filter: {type: "teal", intensity: 0.6}} or a lut). set_transition between shots, or plain cuts.
7. Words: add_text with a role (headline, subhead, label, cta, badge) for each idea, then set_animation in (wordPop, letterRise, typewriter) and out. add_ad_element offer_badge for the offer, cta_button for the ask, lower_third for a name; add_text counter counts a proof number up ({n}); text_behind_subject puts the hero title behind the person. set_caption_look {look, y} styles the captions (boldPunch, pill or boxed read well on social) and moves them clear of what a callout points at.
8. Sound: music on an audio track (add_media_clip, or generate_music with its final hit on the end card), fit_music to end it with the video, duck_under_speech {track_id: the music's} under the voice, add_sound_effect on reveals, set_fades at the end.
9. add_ad_element {element: "end_card", start, headline, cta}: the logo, the button and the url, held 2-3 s.
10. preview_frames over the whole ad, preview_audio across the hook and the last line, check_project {kind: "ad"}, measure_loudness {spec: "online", loudness: -14}. Fix what they find and check again.
11. export_video {loudness: -14}; export_video {frame_at, format: "jpg"} for the thumbnail. Other shapes and lengths: export_versions {ratios: ["16:9", "9:16", "1:1"], durations: [15, 6], textless: true, loudness: -14, check: true} answers one sheet of them all; fix a version with its own overrides or focus (check_times shows the same moment again), then call it without check. A version that needs work by hand: save_projects true, open_project it, fix, export_video.

${DESIGN_POINTER}`,
  },
  epic_edit: {
    title: "An epic edit",
    text: `Making an epic edit (a hype video, a montage, a music-synced velocity edit):
1. new_project; import_media the clips and one strong track with a clear beat and a drop. No track? generate_music {style: "launch" or "cinematic", sections: [{name: "intro"}, {name: "build"}, {name: "drop", at: the climax}, {name: "outro", end_at: the length}], markers: ["beats", "bars", "drop"]} (their bars are chosen to land on those times; plan_only true tries a form first), then go to step 4.
2. add_media_clip the track, then analyze_music {clip_id, markers: ["beats", "bars", "drop"]}: tempo, bars, sections and the drop in timeline seconds, as markers that follow the music. When the bars fall between the kicks or the drop is wrong, correct it with what you know: analyze_music {clip_id, correct: true, bpm, first_downbeat, cues: [{at, label: "drop"}]}, in the file's seconds.
3. fit_music {clip_id, drop_at} puts the drop at the climax, often 25-40% in. cut_music takes whole bars out of a song that is too long, or repeats them in one too short. No drop? delete_clips {start, end} the beat before a bar about a third in, for a breath of silence, and edit_markers add label "Drop" at that bar.
4. preview_media each clip with shots: true for its shots and their impacts, then cut_to_beats {media: [{asset_id, in}, {asset_id, hit: an impact}, ...], grid: "beats", pattern: [4, 4, 2, 2, 1, 1]} lays them end to end, every cut on the beat, and with hit the action too. Shape it to the song: wide shots and the title in the intro (every 4 beats), faster in the build (2), every beat on the drop, slow motion in the breakdown. One call a section with start and end, or one pattern for all.
5. Speed: set_speed {clip_id, ramp: {at: a beat, moment: "slow"}} lands a slow moment on a hit without moving the cuts. Add optical_flow: true to anything slowed, so it glides instead of stepping.
6. Hits: add_beat_hits {effects: ["flash", "zoom"], marker_label: "Drop"}, or at_cuts true; it keeps flashes to 3 a second. set_transition whipLeft, whipRight, zoomPunch or spinBlur at a few cuts, in the direction of the motion.
7. The look: add_adjustment_clip over everything with set_color {clip_ids, filter: {type: "teal", intensity: 0.6}, adjust: {grain: 0.15}} on it; add_cinematic_bars; set_picture {motion_blur: {on: true}, edge: "mirror"} on clips that punch or whip, so no black shows at the edges, and wiggle for a shake on the drop.
8. Titles: big, short, bold words (one face, size 160-240, a dark style.stroke over bright shots) with set_animation pop or zoomIn; text_behind_subject for the hero shot.
9. Sound design: add_sound_effect rise with end_at on the drop, impact or subDrop on it, whoosh on the whips; set_sound filter lowpass with a sweep that opens on the drop. fit_music {clip_id, end: "bar", fade_out: 1.5, trim_picture: true} ends the song on a bar and the picture with it.
10. preview_frames {start, end} around the drop shows the cuts beside the beats; check_project {kind: "epic_edit"}; measure_loudness; export_video {loudness: -14}.

${DESIGN_POINTER}`,
  },
  documentary: {
    title: "An interview or documentary",
    text: `Making an interview-led piece (a documentary short, a testimonial, a talking head with cutaways):
1. new_project; import_media the interviews, the b-roll and the music. preview_media {asset_id, shots: true} on every reel before using it: each shot between its own cuts, with source seconds. A dissolve is not found as a cut, and a title can come and go inside a shot: look closer (times a second apart) at the stretch you will use. Do it for the interviews too: which sentences show the speaker, and the name and title burned in.
2. add_media_clip each interview on the main track, then get_transcript {clip_id}: its sentences with source seconds and the pause after each. Choose the lines and their order before cutting: a strong first line, one idea a line, the ending last.
3. Cut the talk: cut_ranges {clip_id, ranges} removes what is not used, in source seconds (so one transcript stays right through every cut), from one kept sentence's end to the next one's start. remove_silences {clip_id, fillers: true} tightens what is left. move_clip {clip_id, start, mode: "insert"} reorders lines. Cut in the breath between words; preview_audio hears each join.
4. When the cuts are final, smooth the joins: jl_cut {clip_id, by: 0.6} lets a line finish over the next picture (negative: the next voice starts before its face). set_crossfade softens a sound join. Two pieces of one take cut together jump: cover the join (step 5) or punch_in_cuts, which draws every other piece a little larger. A second camera: sync_audio it to the first, then switch_angles.
5. Cover with b-roll: edit_track {action: "add", kind: "video"} once, then add_media_clip {track_id, asset_id, start, duration, in, fit: "fill", volume: 0} over the words each shot illustrates, 2-5 s each, from inside one shot of its reel. Start about half a second before a join it hides. Show the speaker when they first speak and on the lines that matter most. frame_region moves slowly over photos.
6. auto_captions: whole lines for a documentary, words_per_caption 2 or 3 for a short. Its answer lists any title a caption lands on, with the move that clears it. set_caption_look replace_text corrects a misheard name.
7. add_ad_element {element: "lower_third", start, headline: name, subline: role} on each speaker's first appearance, 3-6 s, only while they are on screen. add_text counter counts a number as it is said. edit_markers add with chapter true marks the parts of a longer piece.
8. Sound: set_sound {clip_ids: the talk, cleanup: "dialog_cleanup"} and normalize_loudness on the same clips. Music low under it: a song, or generate_music {style: "ambient", sections: [{name: "intro", seconds: 8}, {name: "verse"}, {name: "outro", end_at: the length}], fx: false} (no drop: a hit under a line fights the voice). duck_under_speech {track_id}, with open_at where it may rise between parts; add_ambience under silent b-roll; set_fades at the end.
9. Picture: match_color {reference_clip_id, clip_ids} brings every angle and cutaway to one shot, then one look on an adjustment clip (add_adjustment_clip, set_color). clean_up_clip fix shake steadies a cutaway.
10. End: add_ad_element {element: "end_card", headline, subline, cta: ""} for a headline and a line with no button; add_credits rolls credits over black.
11. preview_frames with no times (the middle of every shot), preview_frames {start, end} at the joins, preview_audio, check_project {kind: "documentary"}, measure_loudness {spec: "online", loudness: -14, by_track: true}; fix, then export_video {loudness: -14, chapters: true} and export_video {frame_at, format: "jpg"} for the cover.

${DESIGN_POINTER}`,
  },
  voiceover: {
    title: "A directed voiceover",
    text: `Voicing a video so it sounds read by a person (add_voiceover, review_voiceover, retake_voiceover):
1. Cast: ${DEFAULT_VOICE} is the most natural and the default; am_michael is the US man to cast first, bf_emma and bm_george the British pair (list_catalog section voices has them all). Two speakers are lines with different voices in one call. "af_heart:70,af_bella:30" mixes two.
2. Write for the ear: one breath a line (8-16 words), short words, numbers as they are said, with caption for how they are written ({text: "twenty percent off", caption: "20% off"}). pronounce respells what the voice gets wrong ({"MCP": "M C P"}). No mark stresses a word: write it last in its phrase, or put [pause 0.2] before it.
3. Pace: leave speed out. read_as sets the band, in words a second, and each line is read again until it lands: narration ${PACE_BANDS.narration.join("-")} (default), ad ${PACE_BANDS.ad.join("-")}, social ${PACE_BANDS.social.join("-")}. pace slow or fast on a line moves its band half a word a second; words_per_second [lowest, highest] is held as given. Long words are never rushed past ${CHOSEN_MAX_SPS} syllables a second (pace_note says when that moved a band).
4. Breathe: a comma rests 0.25-0.35 s, a sentence 0.5-0.8 s; paragraph true or pause_after gives more. [pause 0.4] before a reveal and [beat] before a punchline, at most one every four to six words. at puts a line on a beat or a cut, and the lines after it follow.
5. Captions come with it, one a line; caption_words 2 or 3 makes a short's pop captions, each word timed to the voice. finish natural (default) is mixed and ready; clean or raw when it is processed elsewhere.
6. Listen back: review_voiceover after every voiceover and retake answers each line's verdict, and the tool and arguments that fix it; advice alone does not fail a line. retake_voiceover {clip_id, ...} fixes one line in place (ripple true when it grows). The same input reads the same way, so change the text, voice, pronounce or pace. "likely recognizer" needs no retake; when a respelling did not help, reword the line. Then cut the picture to the lines' final times (describe_project).
7. Mix: the voice ${REVIEW.overMusicAim} LU over the music (10-15 for a promo, never under ${REVIEW.overMusicMin}): duck_under_speech {track_id: the music's, voice_above_music_lu: 12, min_line_lu: 10}. min_line_lu holds every line up, max_line_lu (${LINE_CEILING_LU}) keeps the music from emptying under a quiet one. Pauses under min_gap (${DUCK_MIN_GAP} s) stay down so the music does not pump; open_at ["Drop"] brings it up on a drop between lines. A retake ducks its line again by itself. Level the lines with normalize_loudness (review_voiceover flags one ${REVIEW.levelSpread} LU off) and measure with measure_loudness by_track.
8. Recorded speech: set_sound cleanup dialog_cleanup on its clips, or with track_id on its whole track. A voice filtered to a radio or a phone loses 2-4 LU: set_sound filter keep_loudness true makes it up.`,
  },
  social_short: {
    title: "A short for TikTok, Reels or Shorts",
    text: `Making a vertical short from a talking-head clip or a screen recording:
1. import_media, then get_transcript {asset_id, words: false} to choose the best 15-45 s, the strongest line first.
2. make_short {asset_id, start, end, style, hook, highlight_words, cues} (parts instead of start and end when the best lines are apart) does the rest in one call, in a new project: frames the speaker, cuts pauses and fillers, punches in on the key words, captions, lays your cutaways on the phrases they belong to, adds a hook title, a look, sounds and music under the voice, sets the levels and checks it. The style argument says what each of the seven is for. For a voiced video out of several shots, build_video takes the whole plan.
3. Look at the sheet it answers with, then preview_frames where a cutaway or a title sits. Wrong style: apply_edit_style another, which takes the first one's place. Fix single things with the tools below; everything it made is an ordinary clip.
4. check_project {kind: "social_short"}; fix and check again; export_video {loudness: -14}, and export_video {frame_at, format: "jpg"} for the cover.

By hand, step by step, when the one call does not fit:
1. new_project {name, width: 1080, height: 1920}; add_media_clip {asset_id, start: 0, in, duration} the part you chose.
2. Frame it while it is one clip, so every piece keeps the framing: auto_reframe {ratio: "9:16"} finds the speaker and follows them (a timeline of many shots takes the same one call; check only its look_at); frame_region frames the part of a screen that matters. Then cut_ranges the lines you leave out, remove_silences {clip_id, fillers: true} on each piece left (added_clips names the new ones), and punch_in_cuts to hide the jump cuts.
3. Captions a few words at a time: auto_captions {words_per_caption: 2, look: "boldPunch"} for recorded speech (pill and pop too; quiet makes one word a caption); add_voiceover {caption_words: 2} captions itself. set_caption_look {highlight_words: {words: [...]}} colors the one or two words a sentence that matter; replace_text fixes a misheard one; y and size move and size them all, y between -0.3 and 0.06: lower, a second line is under the apps' buttons.
4. A hook title in the first second: add_text {text, start: 0, duration: 2.5, x: -0.04, y: -0.16, style: {size: 72, maxWidth: 0.59, background: {color: "#000000b3", padding: 18, radius: 12}}}, up to 6 words, then set_animation pop. Its box clears the apps' tabs and side buttons there.
5. Extras on punchlines, a few: add_sticker, add_sound_effect, add_text counter for a number; add_progress_bar for a list or a tutorial. set_transition whipUp, whipDown or flashCut, a few in the whole video; add_effect stepTime for the stop-motion look.
6. Sound: normalize_loudness on the talk; music low under it (add_media_clip or generate_music, then duck_under_speech {track_id}, set_fades).

Formats made in one call, on a short made either way: add_social_card comment for a video that answers a comment, add_ranked_list with each item at the second it is said, add_chat for a story told in messages, add_name_card to freeze on a person and name them, add_before_after for a change.

${DESIGN_POINTER}`,
  },
};

/** The topics help() answers, beside any tool's name. */
export const HELP_TOPICS = ["overview", "design", ...Object.keys(PLAYBOOKS), "catalog", "params"];

const typeOf = (s: JsonSchema): string =>
  s.anyOf ? s.anyOf.map(typeOf).join(" | ") : s.enum ? s.enum.map((v) => JSON.stringify(v)).join(" | ") : s.type === "array" ? `${s.items ? typeOf(s.items) : "any"}[]` : s.type === "object" && s.properties ? `{ ${Object.keys(s.properties).join(", ")} }` : (s.type ?? "any");

/** Object parameters several tools share, by their fields, with the tool
 * and parameter whose help lists them: a title's style is 24 rows (about
 * 3 KB), which help add_voiceover's caption_style, set_text and
 * add_captions repeated whole (ADR-105). */
const SHARED_FIELDS = new Map<object, { tool: string; param: string }>([[TEXT_STYLE_SCHEMA.properties!, { tool: "add_text", param: "style" }]]);

/** A tool's parameters as a markdown table; the fields of object
 * parameters (style, region) and of array items (files[], lines[]) get
 * rows of their own, since that is where models guess wrong. Fields
 * another tool's help lists (SHARED_FIELDS) are named there instead. */
export function paramTable(schema: JsonSchema, tool?: string): string {
  const rows: string[] = [];
  const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const walk = (s: JsonSchema, prefix: string, depth: number) => {
    for (const [k, p] of Object.entries(s.properties ?? {})) {
      const range = p.minimum !== undefined || p.maximum !== undefined ? ` (${p.minimum ?? ""}..${p.maximum ?? ""})` : "";
      const shared = p.properties && SHARED_FIELDS.get(p.properties);
      const elsewhere = shared && shared.tool !== tool ? `; its fields are ${shared.tool}'s ${shared.param} (help ${shared.tool})` : "";
      rows.push(`| \`${prefix}${k}\` | ${cell(typeOf(p))} | ${(s.required ?? []).includes(k) ? "yes" : ""} | ${cell(p.description ?? "")}${range}${elsewhere} |`);
      if (elsewhere) continue;
      for (const choice of p.anyOf ?? []) if (choice.properties) walk(choice, `${prefix}${k}.`, depth + 1);
      if (depth < 2 && p.type === "object" && p.properties) walk(p, `${prefix}${k}.`, depth + 1);
      if (depth < 2 && p.type === "array" && p.items?.type === "object" && p.items.properties) walk(p.items, `${prefix}${k}[].`, depth + 1);
    }
  };
  walk(schema, "", 0);
  return rows.length ? ["| Parameter | Type | Required | Meaning |", "|---|---|---|---|", ...rows].join("\n") : "No parameters.";
}

/** One tool, fully: what it does, its parameters and an example call. */
export function toolHelp(t: ToolInfo): string {
  const ex = EXAMPLES[t.name], now = UNLISTED[t.name];
  return [`## ${t.name} (${groupOf(t.name)})`, "", ...(now ? [`Now ${now}. This name still works.`, ""] : now === "" ? ["Not in the tool list: run it with call_tool.", ""] : []), t.description, "", paramTable(t.inputSchema, t.name), ...(ex ? ["", "Example:", "", "```json", JSON.stringify({ name: t.name, arguments: ex }), "```"] : [])].join("\n");
}

/** The help tool's answer for a topic or a tool's name. */
export function helpText(topic: string | undefined, tools: ToolInfo[], instructions: string): string {
  const t = (topic ?? "overview").trim();
  const tool = tools.find((x) => x.name === t);
  if (tool) return toolHelp(tool);
  if (t === "overview") {
    const groups = TOOL_GROUPS.map((g) => `- ${g.name}: ${g.blurb} ${g.tools.join(", ")}`);
    return [instructions, "", "Tools by step:", ...groups, "", `Specialist tools, not in your list (help with the name has the parameters; run it with call_tool {name, arguments}): ${specialists.join(", ")}.`, "", `Help topics: ${HELP_TOPICS.join(", ")}, or any tool's name for its parameters and an example.`].join("\n");
  }
  if (t === "design") return DESIGN;
  if (t === "catalog") return `list_catalog returns every name the tools accept. Sections: ${Object.keys(fullCatalog() as object).filter((k) => k !== "sections" && k !== "note").join(", ")}. Call it with a section for details (effect parameter ranges, template text counts) and with section "stickers" and a query to search stickers.`;
  if (t === "params") return ["set_param and set_keyframes paths:", ...PARAM_PATHS.map((x) => `- ${x.path} (${x.range}): ${x.meaning}`), "", `Paths that animate (set_keyframes refuses any other, naming the ones the clip has): ${ANIMATABLE_PATHS.join(", ")}.`].join("\n");
  const book = PLAYBOOKS[t];
  if (book) return book.text;
  const near = tools.filter((x) => !UNLISTED[x.name] && (x.name.includes(t) || t.includes(x.name))).map((x) => x.name);
  throw new Error(`No help topic ${t}. Topics: ${HELP_TOPICS.join(", ")}${near.length ? `; tools like it: ${near.join(", ")}` : ", or a tool's name"}.`);
}

// ---- MCP prompts ------------------------------------------------------------------

export const PROMPTS = [
  {
    name: "make_ad",
    title: "Make an ad",
    description: "Plan and edit a professional ad from the media given, following the ad playbook.",
    arguments: [
      { name: "product", description: "What is advertised, and the offer if any", required: true },
      { name: "length", description: "Seconds: 15, 30 or 60 (default 30)", required: false },
      { name: "shape", description: "16:9, 9:16, 1:1 or 4:5 (default 16:9)", required: false },
      { name: "media", description: "Paths of the footage, pictures, logo and music to use", required: false },
    ],
  },
  {
    name: "epic_edit",
    title: "Make an epic edit",
    description: "Cut a music-synced montage or hype edit from the clips and track given.",
    arguments: [
      { name: "theme", description: "What the edit is about (a trip, a team, a season...)", required: true },
      { name: "length", description: "Seconds (default 30)", required: false },
      { name: "media", description: "Paths of the clips and the music track", required: false },
    ],
  },
  {
    name: "documentary",
    title: "Make an interview or documentary piece",
    description: "Cut an interview-led story with cutaways from the footage given, following the documentary playbook.",
    arguments: [
      { name: "story", description: "What the piece is about, and who speaks in it", required: true },
      { name: "length", description: "Target seconds (default 90)", required: false },
      { name: "media", description: "Paths of the interviews, the b-roll and the music", required: false },
    ],
  },
  {
    name: "social_short",
    title: "Make a vertical short",
    description: "Turn a talking-head clip or screen recording into a captioned 9:16 short.",
    arguments: [
      { name: "media", description: "Path of the clip, and music if any", required: true },
      { name: "length", description: "Target seconds (default 45)", required: false },
    ],
  },
];

/** prompts/get: the playbook with the user's details on top. */
export function promptMessages(name: string, args: Record<string, string>) {
  const p = PROMPTS.find((x) => x.name === name);
  if (!p) throw new Error(`unknown prompt ${name}`);
  const missing = p.arguments.filter((a) => a.required && !args[a.name]).map((a) => a.name);
  if (missing.length) throw new Error(`prompt ${name} needs ${missing.join(", ")}`);
  const book = PLAYBOOKS[name === "make_ad" ? "ad" : name];
  const given = p.arguments.filter((a) => args[a.name]).map((a) => `- ${a.name}: ${args[a.name]}`);
  // A prompt starts a task once, so it carries the design rules whole.
  const text = [`${p.description}`, "", "Details:", ...(given.length ? given : ["- (none given: ask for what is missing, or choose sensibly)"]), "", book.text.replace(DESIGN_POINTER, DESIGN)].join("\n");
  return { description: p.description, messages: [{ role: "user", content: { type: "text", text } }] };
}

// ---- the reference ------------------------------------------------------------

/** docs/MCP tools.md, generated: every listed tool by group with its
 * parameters, the specialist ones after them, and what the older names
 * became. */
export function toolReference(tools: ToolInfo[], instructions: string, guide: string): string {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const groups = [...TOOL_GROUPS, { name: SPECIALIST, blurb: "Not in the tool list, to keep it short: `help` with the name gives the parameters and `call_tool` runs it.", tools: specialists }];
  const listed = TOOL_GROUPS.flatMap((g) => g.tools).length, older = Object.entries(UNLISTED).filter(([, now]) => now);
  return [
    "# MCP tools",
    "",
    "<!-- Generated from src/lib/mcpGuide.ts and the tool definitions by",
    "     `UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts` in openframe-application/;",
    "     npm test fails when this file is out of date. Do not edit by hand. -->",
    "",
    `The ${listed} tools the editor offers an AI model over MCP, in the order a video gets made, then the ${specialists.length} specialist ones \`call_tool\` runs and the ${older.length} older names that still work ([[ADR-157 About ninety tools, every old name still callable]]). How to connect is in [[Automation]]; the playbooks are in [[Agent playbook]]. Every edit is undoable; times are seconds; ids come from describe_project.`,
    "",
    "## What the server tells a model first",
    "",
    "The server's instructions, kept short because some clients copy them into every tool's description ([[ADR-095 Media is known by its file, agents choose where files go, the guide is read once]]):",
    "",
    "```text",
    instructions,
    "```",
    "",
    "## The guide (help's overview)",
    "",
    "```text",
    guide,
    "```",
    "",
    "## The three lists",
    "",
    `A client is offered the ${listed} tools and \`call_tool\`. One that connects with \`?tools=core\` (HTTP) or \`--core-tools\` (stdio) is offered ${CORE_TOOLS.length} of them and \`call_tool\`, for a small model or a client that caps the number of tools ([[ADR-149 A short tool list for small models, and descriptions with a budget]]); \`?tools=full\` or \`--full-tools\` offers every name there is. Every list gives descriptions by their opening sentences, the rest left to \`help\` with the tool's name; this page has them whole. The short list, in the order a video gets made:`,
    "",
    CORE_TOOLS.map((n) => `\`${n}\``).join(", "),
    "",
    "## Contents",
    "",
    ...groups.map((g) => `- **${g.name}**: ${g.tools.map((n) => `\`${n}\``).join(", ")}`),
    `- **${OLDER}**: the table at the end`,
    "",
    ...groups.flatMap((g) => [`## ${g.name}`, "", g.blurb, "", ...g.tools.flatMap((n) => [toolHelp(byName.get(n)!).replace(/^## (\S+) \([^)]*\)/, "### $1"), ""])]),
    `## ${OLDER}`,
    "",
    "Tools a listed one does now. Each still works, called directly, through `call_tool`, or as a step of `batch`.",
    "",
    "| Older name | Now |",
    "|---|---|",
    ...older.map(([name, now]) => `| \`${name}\` | ${now} |`),
    "",
  ].join("\n");
}

/** docs/Agent playbook.md, generated: the playbooks and design rules the
 * help tool and the MCP prompts serve, for people wiring up a model. */
export function agentPlaybook(): string {
  return [
    "# Agent playbook",
    "",
    "<!-- Generated from src/lib/mcpGuide.ts by",
    "     `UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts` in openframe-application/;",
    "     npm test fails when this file is out of date. Do not edit by hand. -->",
    "",
    "How an AI model should make a video with OpenFrame's MCP tools. A model gets the same text three ways: the `help` tool (topics `ad`, `epic_edit`, `documentary`, `voiceover`, `social_short`, `design`), the MCP prompts `make_ad`, `epic_edit`, `documentary` and `social_short`, and the resources `guide://...`. Every tool is in [[MCP tools]]; connecting is in [[Automation]].",
    "",
    "## Design rules",
    "",
    DESIGN.replace(/^Design rules[^\n]*\n/, ""),
    "",
    ...Object.values(PLAYBOOKS).flatMap((b) => [`## ${b.title}`, "", b.text.replace(`\n\n${DESIGN_POINTER}`, ""), ""]),
    "## Prompts",
    "",
    ...PROMPTS.flatMap((p) => [`- \`${p.name}\`: ${p.description} Arguments: ${p.arguments.map((a) => `${a.name}${a.required ? " (required)" : ""}`).join(", ")}.`]),
    "",
  ].join("\n");
}
