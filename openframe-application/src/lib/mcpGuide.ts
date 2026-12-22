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

export const TOOL_GROUPS: { name: string; blurb: string; tools: string[] }[] = [
  { name: "Start here", blurb: "Read before editing: the guide, the timeline and the names the tools accept.", tools: ["help", "describe_project", "find_clips", "list_catalog"] },
  { name: "One call", blurb: "A finished edit in one call; then fix single things with the tools below.", tools: ["make_short", "build_video", "apply_edit_style"] },
  { name: "Projects", blurb: "Work in a new project so the user's own stay untouched.", tools: ["list_projects", "open_project", "new_project", "save_project_copy", "open_project_file", "collect_project", "import_timeline", "export_timeline", "set_project"] },
  { name: "Shot log", blurb: "Read what the picture and sound do, search moments, and choose cuts. Everything runs on this computer in the desktop app.", tools: ["analyze_footage", "get_shot_log", "find_shots", "suggest_edit_points", "describe_moment"] },
  { name: "Clips", blurb: "Find the best moments in a long stream, then turn them into finished clip projects and export the batch.", tools: ["find_highlights", "add_highlight_markers", "apply_stream_layout", "create_clips", "export_projects"] },
  { name: "Media", blurb: "Bring files in and keep the library tidy.", tools: ["import_media", "create_proxies", "delete_proxies", "remove_media", "relink_media", "replace_clip", "rename_media", "edit_media_folder", "organize_media"] },
  {
    name: "Timeline",
    blurb: "Place, cut, move and arrange clips. batch runs many edits as one undo step.",
    tools: ["add_media_clip", "add_slideshow", "add_color_clip", "add_adjustment_clip", "add_track", "update_track", "move_track", "delete_track", "split", "split_at_times", "trim_clip", "extend_edit", "trim_edits", "edit_from_source", "roll_edit", "jl_cut", "punch_in_cuts", "switch_angles", "slip_clip", "move_clip", "nudge_clips", "duplicate_clips", "delete_clips", "lift_range", "close_gaps", "cut_ranges", "split_scenes", "group_clips", "ungroup_clips", "transform_group", "set_clip_enabled", "set_clip_label", "rename_clip", "freeze_frame", "detach_audio", "sync_to_clip", "create_compound_clip", "break_compound_clip", "edit_compound", "rename_compound", "batch", "undo", "redo", "seek"],
  },
  {
    name: "Music, beats and markers",
    blurb: "Compose an original score that fits the edit, or read an imported track's structure; cut and hit on it, fit it to the picture; mark moments.",
    tools: ["generate_music", "plan_music", "analyze_music", "set_music_grid", "cut_music", "cut_to_beats", "add_beat_hits", "fit_music", "mark_beats", "add_marker", "add_markers", "update_marker", "delete_markers"],
  },
  {
    name: "Picture and motion",
    blurb: "Position, scale, crop, mask, key and animate pictures; keyframes for anything numeric.",
    tools: ["set_param", "add_keyframe", "move_keyframe", "move_motion_point", "set_keyframe_ease", "remove_keyframes", "frame_region", "frame_clips", "apply_layout", "align_clips", "distribute_clips", "set_uniform_scale", "set_flip", "set_crop", "set_mask", "set_blend", "set_chroma_key", "set_canvas_fill", "set_background_removal", "remove_background", "set_animation", "add_cinematic_bars", "track_motion", "auto_reframe", "stabilize_clip"],
  },
  {
    name: "Graphics and compositing",
    blurb: "Shapes (bars, boxes, lines that draw on, soft glows), callouts that ring a part of a screen recording and follow its zooms, overlays pinned to footage, drop shadows, borders and perspective tilt for floating windows and picture-in-picture, track mattes, motion blur, mirrored edges and camera shake.",
    tools: ["add_shape", "set_shape", "add_progress_bar", "add_callout", "set_anchor", "set_shadow", "set_border", "set_tilt", "set_track_matte", "set_motion_blur", "set_edge_mode", "set_wiggle"],
  },
  { name: "Speed", blurb: "Constant speed, ramps, reverse and smoother slow motion.", tools: ["set_speed", "set_speed_curve", "set_speed_ramp", "set_reverse", "set_preserve_pitch", "set_frame_blending"] },
  { name: "Text and captions", blurb: "Titles, counters, credits, templates, stickers, captions and the transcript.", tools: ["add_text", "set_text", "style_text_range", "animate_text_style", "add_counter", "set_counter", "add_credits", "add_text_template", "apply_word_art", "add_sticker", "add_captions", "auto_captions", "set_caption_look", "highlight_words", "replace_caption_text", "get_transcript"] },
  {
    name: "Brand and ad elements",
    blurb: "A brand kit every part of an ad draws from, built ad elements, and titles behind the subject.",
    tools: ["set_brand", "apply_brand", "add_ad_element", "text_behind_subject"],
  },
  { name: "Effects, transitions and color", blurb: "Effects stacks, transitions at cuts, looks and the color grade.", tools: ["add_effect", "edit_effects", "copy_effects", "apply_effect_preset", "paste_attributes", "set_transition", "apply_default_transitions", "match_color", "set_filter", "auto_adjust", "set_hsl", "set_curve", "set_color_wheel", "apply_lut", "set_colorize"] },
  {
    name: "Sound",
    blurb: "Voice, music, effects and the mix.",
    tools: ["add_voiceover", "review_voiceover", "retake_voiceover", "text_to_speech", "add_sound_effect", "add_ambience", "set_fades", "set_pitch", "apply_voice_preset", "set_audio_filter", "set_reverb", "set_echo", "set_tape_stop", "set_compressor", "add_audio_insert", "update_audio_insert", "move_audio_insert", "remove_audio_insert", "set_dynamics", "set_channel_fill", "set_crossfade", "normalize_loudness", "duck_under_speech", "reduce_noise", "sync_audio", "remove_silences", "remove_filler_words"],
  },
  { name: "Check and deliver", blurb: "Look at the media and the result, check it against the rules, then export.", tools: ["preview_media", "preview_frames", "preview_motion", "preview_frame", "preview_audio", "check_project", "measure_loudness", "export_video", "export_versions", "export_frame", "export_status", "job_status", "cancel_job"] },
];

/**
 * The short list (tools/list for a client that asks for it, ADR-149): the
 * tools that take a video from footage to an export, in the order they are
 * used, and the ones check_project names in its fixes (a model told to
 * set_crossfade should have it). Every other tool runs through call_tool.
 * Fifty or so, since a
 * small model loses its way among more and some clients accept no more
 * than 128 (or 40).
 */
export const CORE_TOOLS = [
  "help", "describe_project", "list_catalog", "new_project", "set_project", "import_media", "preview_media",
  "add_media_clip", "add_color_clip", "add_adjustment_clip", "split", "trim_clip", "move_clip", "delete_clips", "cut_ranges", "close_gaps", "jl_cut", "batch", "undo",
  "add_voiceover", "get_transcript", "auto_captions", "add_text", "set_text", "set_animation", "add_ad_element", "add_text_template", "set_caption_look", "transform_group", "align_clips", "set_brand",
  "frame_region", "add_callout", "set_param", "add_keyframe", "set_speed", "set_transition", "set_filter", "add_effect",
  "generate_music", "analyze_music", "cut_to_beats", "duck_under_speech", "set_fades", "set_crossfade", "add_sound_effect", "normalize_loudness", "remove_silences",
  "preview_frames", "preview_motion", "preview_audio", "check_project", "measure_loudness", "export_video", "export_frame", "export_status", "job_status", "cancel_job",
];

/** A tool's group; new tools land in "More" until they are filed. */
export const groupOf = (name: string) => TOOL_GROUPS.find((g) => g.tools.includes(name))?.name ?? "More";

/** Tools that only read: clients may run them without asking. */
const READ_ONLY = new Set(["analyze_footage", "get_shot_log", "find_shots", "suggest_edit_points", "describe_moment","plan_music", "help", "describe_project", "find_clips", "list_catalog", "list_projects", "preview_frame", "preview_frames", "preview_motion", "preview_media", "preview_audio", "check_project", "measure_loudness", "export_status", "job_status", "get_transcript", "review_voiceover", "seek"]);
/** Tools that remove things (all are still undoable, but say so). */
const DESTRUCTIVE = new Set(["delete_proxies", "delete_clips", "delete_track", "delete_markers", "remove_media", "cut_ranges", "cut_music", "lift_range", "remove_silences", "remove_filler_words", "close_gaps"]);
/** Tools that reach outside the project: files on disk, downloads. */
const OPEN_WORLD = new Set(["make_short", "build_video", "apply_edit_style", "analyze_footage", "describe_moment","find_highlights", "create_clips", "export_projects", "create_proxies", "delete_proxies", "import_timeline", "export_timeline", "import_media", "export_video", "export_versions", "export_frame", "text_behind_subject", "remove_background", "text_to_speech", "add_voiceover", "retake_voiceover", "review_voiceover", "remove_filler_words", "get_transcript"]);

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
  analyze_footage: { asset_id: "a_vod", interval: 8, wait: 0 },
  get_shot_log: { asset_id: "a_vod", from: 30, to: 60 },
  find_shots: { query: '"MISSION CONTROL"', limit: 5 },
  suggest_edit_points: { asset_id: "a_vod", ranges: [{ start: 30, end: 45 }, { start: 60, end: 70 }] },
  describe_moment: { asset_id: "a_vod", time: 35, question: "What changes across these frames?" },
  find_highlights: { asset_id: "a_vod", count: 10, transcribe: false, scenes: "auto" },
  add_highlight_markers: { clip_id: "c_vod", ranges: [{ start: 120, end: 150 }] },
  help: { topic: "ad" },
  find_clips: { query: "Sale", kind: "text", limit: 10 },
  list_catalog: { section: "effects" },
  new_project: { name: "Spring sale ad" },
  set_project: { width: 1080, height: 1920, fps: "30" },
  import_media: { files: [{ src: "C:/Footage/product.mp4", name: "Product hero" }, { src: "C:/Music/track.mp3" }] },
  extend_edit: { edits: [{ clip_id: "c_123", edge: "end" }], to: 4.5 },
  trim_edits: { edits: [{ clip_id: "c_123", edge: "end" }], by: -1, unit: "frames" },
  edit_from_source: { asset_id: "a_123", source_in: 2, source_out: 8, timeline_in: 10, timeline_out: 13, mode: "overwrite", fit: "fill" },
  add_media_clip: { asset_id: "a_123", start: 0, duration: 3.5, in: 12 },
  add_text: { text: "50% OFF", start: 1, duration: 2.5, y: -0.1, style: { size: 160, bold: true, color: "#ffffff", font: "Arial Black", stroke: { color: "#000000", width: 8 } } },
  set_text: { clip_ids: ["c_123"], style: { background: { color: "#000000b3", padding: 18, radius: 12 } } },
  set_animation: { clip_id: "c_123", slot: "in", type: "pop", duration: 0.4 },
  add_text_template: { name: "lowerThird", start: 2, texts: ["Jordan Lee", "Head of Design"] },
  set_param: { clip_ids: ["c_123"], path: "transform.scale", value: 1.2 },
  add_keyframe: { clip_id: "c_123", path: "transform.x", at: 1, value: 0.75, ease: "fastIn" },
  frame_region: { clip_id: "c_123", region: { x: 0.25, y: 0.2, w: 0.5, h: 0.5 }, to_region: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, from: 0, to: 3 },
  apply_default_transitions: { clip_ids: ["c_1", "c_2", "c_3"], kind: "video", type: "dissolve", duration: 0.5 },
  set_transition: { clip_id: "c_123", type: "dissolve", duration: 0.5 },
  add_effect: { clip_id: "c_123", type: "glow", params: { amount: 60, threshold: 88 } },
  set_filter: { clip_id: "c_123", type: "teal", intensity: 0.8 },
  set_speed_curve: { clip_id: "c_123", preset: "hero" },
  set_blend: { clip_ids: ["c_123"], mode: "screen" },
  set_canvas_fill: { clip_ids: ["c_123"], fill: "blur", amount: 60 },
  set_fades: { clip_ids: ["c_123"], fade_in: 1, fade_out: 2, curve_out: "sCurve" },
  set_pitch: { clip_ids: ["c_123"], semitones: 5 },
  apply_voice_preset: { clip_ids: ["c_123"], preset: "radio" },
  mark_beats: { clip_id: "c_123", every: 1 },
  generate_music: { style: "launch", key: "Am", sections: [{ name: "intro", bars: 2 }, { name: "build", bars: 2 }, { name: "drop", at: 8 }, { name: "breakdown", bars: 4 }, { name: "build", bars: 2 }, { name: "drop", bars: 8 }, { name: "outro", end_at: 56 }], seed: 7, stems: true, markers: ["bars", "drop"] },
  plan_music: { style: "cinematic", length: 45, ending: "stop" },
  analyze_music: { clip_id: "c_3", markers: ["beats", "bars", "drop"] },
  set_music_grid: { clip_id: "c_3", bpm: 128, first_downbeat: 0.12, sections: [{ at: 0, label: "intro" }, { at: 7.62, label: "build" }, { at: 15.12, label: "drop" }], markers: ["beats", "bars", "drop"] },
  cut_to_beats: { media: [{ asset_id: "a_1", in: 2 }, { asset_id: "a_2" }, { asset_id: "a_1", in: 9, beats: 4 }], grid: "beats", pattern: [4, 4, 2, 2, 1, 1] },
  add_beat_hits: { effects: ["flash", "zoom"], marker_label: "Drop" },
  set_speed_ramp: { clip_id: "c_7", at: 8.4, moment: "slow" },
  roll_edit: { clip_id: "c_7", to: 8 },
  jl_cut: { clip_id: "c_7", by: 0.6 },
  punch_in_cuts: { scale: 1.15, focus: { x: 0.5, y: 0.38 } },
  switch_angles: { angles: ["c_wide", "c_close"], cuts: [{ at: 4.2, angle: "c_close" }, { at: 9.6, angle: "c_wide" }], sound_from: "c_wide" },
  add_slideshow: { asset_ids: ["a_1", "a_2", "a_3"], seconds_each: 3.5 },
  add_counter: { text: "{n}+ creators", from: 0, to: 12500, start: 3, duration: 3, count_seconds: 1.5, style: { size: 150 } },
  add_credits: { text: "Directed by\nJordan Lee\n\nEdited by\nSam Rivera", start: 62 },
  highlight_words: { words: ["free", "today"], font: "Instrument Serif", italic: true, scale: 1.35, color: "#ffd84d" },
  add_progress_bar: { color: "#ffd23f", thickness: 12 },
  export_frame: { at: 3.5, name: "spring-sale-cover", format: "jpg", resolution: "1080p" },
  freeze_frame: { clip_id: "c_7", at: 6.267, duration: 1.733, mode: "overwrite" },
  fit_music: { clip_id: "c_3", drop_at: 8.4, end: "bar", fade_out: 1.5 },
  cut_music: { clip_id: "c_3", from: 14, to: 30 },
  set_crossfade: { clip_id: "c_3", seconds: 0.03 },
  add_cinematic_bars: { ratio: 2.39, animate_in: 0.6 },
  add_shape: { kind: "rounded_rectangle", start: 2, duration: 3, x: -0.25, y: 0.32, width: 0.4, height: 0.1, color: "#14101fcc", radius: 0.3 },
  add_callout: { clip_id: "c_rec", region: { x: 0.102, y: 0.542, w: 0.018, h: 0.03 }, at: 14.2, duration: 4.3, dim: 0.5, to: [{ region: { x: 0.515, y: 0.825, w: 0.06, h: 0.095 }, at: 15.83 }], sound: true },
  set_shape: { clip_ids: ["c_8"], draw: 1, at: 2.6 },
  set_track_matte: { clip_id: "c_2", matte_clip_id: "above", mode: "alpha" },
  set_motion_blur: { clip_ids: ["c_4", "c_5"], on: true, shutter_angle: 180 },
  set_edge_mode: { clip_ids: ["c_4"], edge: "mirror" },
  set_shadow: { clip_ids: ["c_6"], blur: 80, y: 30, opacity: 0.55 },
  set_border: { clip_ids: ["c_6"], width: 10, color: "#ffffff" },
  set_colorize: { clip_ids: ["c_7"], color: "#ffb347", amount: 1 },
  set_tilt: { clip_ids: ["c_6"], y: -18, x: 6 },
  animate_text_style: { clip_id: "c_5", keys: [{ at: 1, letter_spacing: 0, ease: "easeOut" }, { at: 2.5, letter_spacing: 24 }] },
  set_wiggle: { clip_ids: ["c_4"], target: "position", frequency: 4, amplitude: 12 },
  set_audio_filter: { clip_ids: ["c_3"], type: "lowpass", cutoff: 400, sweep: { to: 18000, start: 6, end: 8.4, ease: "easeIn" } },
  set_reverb: { clip_ids: ["c_9"], preset: "hall", mix: 0.25 },
  add_audio_insert: { track_id: "t_dialog", preset: "dialog_cleanup" },
  update_audio_insert: { insert_id: "insert_gate", params: { threshold: -48 }, on: true },
  move_audio_insert: { insert_id: "insert_gate", index: 0 },
  remove_audio_insert: { insert_id: "insert_echo" },
  set_dynamics: { clip_id: "c_voice", gate: { threshold: -50, range: 30 }, deesser: { amount: 4 }, limiter: { ceiling: -1 } },
  set_echo: { clip_ids: ["c_9"], time: 0.375, feedback: 0.4, mix: 0.3 },
  set_tape_stop: { clip_ids: ["c_3"], duration: 0.8 },
  measure_loudness: { spec: "online", loudness: -14 },
  set_brand: { name: "Northwind", primary: "#1f6feb", accent: "#ffd23f", background: "#0d1117", text: "#ffffff", heading_font: "Arial Black", body_font: "Segoe UI", logo: "a_9", url: "northwind.example", tagline: "Run further" },
  add_ad_element: { element: "end_card", start: 12, headline: "Run further", cta: "Shop now" },
  text_behind_subject: { clip_id: "c_2", text_clip_ids: ["c_5"] },
  export_versions: { ratios: ["16:9", "9:16", "1:1"], durations: [15, 6], textless: true, loudness: -14, check: true },
  add_sound_effect: { sounds: [{ name: "whoosh", start: 3.9 }, { name: "whoosh", start: 7.9, volume: 0.6 }, { name: "rise", end_at: 12 }, { name: "impact", start: 12 }] },
  add_ambience: { name: "waterfall", start: 22, end: 34, fade_in: 1.5, fade_out: 2, volume: 0.7 },
  duplicate_clips: { clip_ids: ["c_window"], at: 6, unique: true },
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
  remove_keyframes: { clip_ids: ["c_title"], path: "opacity" },
  retake_voiceover: { clip_id: "c_vo2", pronounce: { MCP: "M C P" }, words_per_second: [2.3, 2.8], ripple: true },
  duck_under_speech: { track_id: "t_music", voice_above_music_lu: 12, min_line_lu: 10 },
  set_caption_look: { look: "pop", y: -0.2, size: 52, maxWidth: 0.6 },
  auto_reframe: { clip_id: "c_123", ratio: "9:16" },
  preview_frames: { times: [0.5, 2, 4, 6, 8, 10, 12, 14] },
  preview_motion: { start: 7.5, end: 9.5, fps: 10 },
  preview_audio: { start: 6, end: 14, solo: "mix" },
  preview_media: { asset_id: "a_123", count: 12 },
  check_project: { kind: "ad" },
  export_video: { name: "spring-sale-16x9", resolution: "1080p", quality: "higher", loudness: -14, folder: "D:/Deliveries/Spring sale" },
  slip_clip: { clip_id: "c_4", by: 1.5 },
  save_project_copy: { name: "Ember Roast 16x9", open: true },
  move_track: { track_id: "t_grade", below_track_id: "t_captions" },
  batch: { commands: [{ command: "add_text", args: { text: "SALE", start: 1, duration: 2, style: { size: 140, bold: true } } }, { command: "set_animation", args: { clip_id: "$1", slot: "in", type: "pop", duration: 0.4 } }, { command: "set_animation", args: { clip_id: "$1", slot: "out", type: "fade", duration: 0.3 } }] },
};

// ---- the catalog --------------------------------------------------------------

const labels = <T extends { label: string }>(r: Record<string, T>) => Object.entries(r).map(([id, d]) => ({ id, label: d.label }));

/** The common set_param / add_keyframe paths, in the values they store. */
export const PARAM_PATHS: { path: string; range: string; meaning: string }[] = [
  { path: "transform.x", range: "-0.5..0.5 (and past)", meaning: "Horizontal offset of the picture's center from the canvas center, in canvas widths" },
  { path: "transform.y", range: "-0.5..0.5 (and past)", meaning: "Vertical offset, in canvas heights; positive is down (0.35 sits near the bottom)" },
  { path: "transform.scale", range: "0.01..5", meaning: "1 fits the picture inside the canvas; text is drawn at its style size at 1" },
  { path: "transform.rotation", range: "degrees", meaning: "Clockwise" },
  { path: "opacity", range: "0..1", meaning: "0 invisible" },
  { path: "volume", range: "0..4", meaning: "Gain: 1 is 0 dB, 0.5 about -6 dB, 0 silent" },
  { path: "pan", range: "-1..1", meaning: "Left to right" },
  { path: "eq.low / eq.mid / eq.high", range: "-12..12", meaning: "A sound's three-band EQ, dB; 0 is flat" },
  { path: "adjust.exposure", range: "-100..100", meaning: "Also brightness, contrast, saturation, vibrance, temperature, tint, hue, highlights, shadows, whites, blacks; fade, sharpen, vignette and grain run 0..100. Temperature cannot warm pure white (a white sprite or logo): set_colorize can" },
  { path: "adjust.lut.intensity", range: "0..1", meaning: "Strength of an applied LUT" },
  { path: "adjust.colorize.amount", range: "0..1", meaning: "Strength of set_colorize's color (white becomes it)" },
  { path: "mask.x / mask.y / mask.width / mask.height / mask.feather", range: "fractions", meaning: "Animate a mask set with set_mask" },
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
- Hook: the product or the most striking image in the first 1-2 s; the proposition in the first 3 s, the hook within 6 s, the brand within 5 s (TikTok's and YouTube's creative guides).
- Pacing: ad shots average under 2 s (social ads 1-3 s, brand spots 2-5 s); epic edits cut on the beat, every 2-4 beats in a build and every beat after the drop.
- Words: one idea per title, 2-6 words for a headline, on screen long enough to read twice (about 0.4 s per word, 1.5 s at least); lower thirds 3-6 s; captions at most 20 characters a second, two lines.
- Type: at most two font families (a bold display face for headlines, a clean sans for the rest); style.size counts pixels at a 1080-tall canvas and scales with the height, so on 16:9 headlines are size 90-160 (8-12% of the frame height; an epic edit's one- or two-word slams up to 240), and on 9:16, where the frame is narrow, ordinary titles size 50-90 with 2-4 words a line; 9:16 hooks size 70-110 with 2-4 words a line; nothing smaller than 4.5% of the frame's short side, 5% on a tall frame or a short for the apps, since a phone shows every shape at its width (size 49 on 16:9 and 1:1, 43 on 4:5, 31 on 9:16, 54 for a 16:9 short; check_project names a smaller title with its share of the frame's height); inside the 90% title-safe area (align_clips margin 0.05); on 9:16 clear of the bottom 35% and the right 19%, where the apps' buttons sit (the viewer's TikTok, Reels, Shorts guide).
- Contrast: text over footage gets an outline, a shadow or a box (style.stroke, style.shadow, style.background); aim for 4.5:1 against what is behind it. A soft shadow (blur 16 on small type) barely helps over a bright sky; a box or a 2-3 px outline does. check_project measures every title on the rendered picture.
- A region: add_adjustment_clip, then set_mask with a circle around a face and add_effect blur on the adjustment to soften only that region. Or set_param adjust.exposure to darken a masked sky; feather blends its edge, invert grades everything outside. On adjustments the mask uses canvas fractions.
- Color: one grade over every shot (set_filter or apply_lut on an adjustment clip over everything), so the piece reads as one film. Titles and shapes added without track_id land above it and above the beat hits, so the grade and the punches leave them alone; one put under it by track_id is named in the answer's notes.
- Motion: titles get an in and an out animation; push slowly into stills (frame_region); do not move everything at once; whip transitions follow the direction of motion.
- Screen recordings: use preview_media with one time and grid true to read a control's region in tenths. Use frame_region moves to push in and pan. With place_at, a detail near the edge can sit mid-frame with a band beyond the picture. Ring the control with add_callout as the voice names it, dim the rest and glide to the next part with to. Use sound for clicks on arrival. Pin labels with add_text anchor. Check for a ring carried off screen with check_project. In export_versions, crops follow the callout target or the region framed by the push. Inspect callouts for rings off the frame and coverage for footage left too small.
- Flashes: never more than three flashes in any one second (WCAG 2.3.1; UK ad rules test for it).
- Sound: voice first, music ducked 10-15 dB under it (duck_under_speech; open_at ["Drop"] lets a drop between lines play), a whoosh on fast transitions, an impact on reveals with a riser whose peak lands on it, a beat of silence before the biggest hit; fade the music out over 1-2 s (set_fades). Silent footage gets its place's own sound under it (add_ambience: wind, water, rain, a city, a rocket's rumble, room tone), well under the voice. Listen before export: preview_audio plays a stretch of the mix or one stem (and measures it): format mp3 by default (LAME), falling back to AAC in M4A then 16-bit 24 kHz mono WAV; format m4a or wav asks for one directly, and the answer names the actual format.
- Loudness: online -14 LUFS with true peak at most -1 dBTP; EU broadcast -23 LUFS / -1 dBTP (EBU R128); US broadcast -24 LKFS / -2 dBTP (ATSC A/85).
- End: logo, product, one call to action and where to go, held 2-3 s.
- Check: preview_frames across the whole piece, preview_motion around cuts and moves, check_project for the rules above; fix, check again, then export.`;

/** What a playbook says in place of the design rules: they were repeated in
 * full in three playbooks (1.2k tokens each time a model read one, the
 * Claude film test found, ADR-105), so a model reads them once. */
export const DESIGN_POINTER = "Design rules: help topic design (hook, pacing, words, type sizes, contrast, color, motion, flashes, sound, loudness, end card), read once for every playbook; check_project measures the result against them.";

export const PLAYBOOKS: Record<string, { title: string; text: string }> = {
  shot_log: {
    title: "The shot log, a second transcript",
    text: `In the desktop app, analyze_footage measures shots and sound with ffmpeg and describes frames with a local vision model. Everything runs on this computer; first use downloads about 2.9 GB once. Two descriptions run at once; progress counts finished moments. Cancel drains in-flight requests and preserves partial descriptions; repeat the call to continue. Set speech true to also hear the full source through bounded transcript windows (default false). The web build has no describer.
Read get_shot_log for the picture, sound, cuts and already-heard speech, or find_shots to search actions and on-screen text across analyzed assets. Undescribed moments retain their measurements. Neither read tool starts hearing speech. Search expands a few editing synonyms at half direct-match weight; quoted phrases remain literal. Videos without sound say no audio and supply no sound-based edit advice. Ranges clamp to the source; an empty range is refused by number. Clip reads explain reverse and speed changes.
Before cutting chosen ranges, suggest_edit_points gives In/Out alternatives and advice for joins (hard cut, dissolve, punch-in, J- or L-cut). These are measured hints, not an edit. Replace tool placeholders with the placed clip IDs, current scale and timeline seconds; check source handles. Check each chosen range with preview_frames before cutting. describe_moment checks a specific source time or answers a question about it.`,
  },
  stream_clips: {
    title: "Stream clips, from a long VOD to a batch of shorts",
    text: `1. Import the VOD with import_media. For long files create_proxies for smooth previews; clip projects share the file and playback proxy.
2. Find moments: find_highlights with asset_id (or clip_id when it is on the timeline), count, min_length and max_length. Supply chat_file when a replay exists: sudden chat activity, emotes and clip requests often beat sound alone. Desktop takes an absolute chat path; the web takes a URL. times adds viewer-made clip times or streamer markers in source seconds. Audio streams in bounded memory and reuses per-file features. An existing shot log adds picture reactions, changed text/people and motion spikes; signals includes shot_log and reasons name the picture evidence. No vision inference is started. scenes auto samples one small picture per second only on video up to two hours; ask scenes true explicitly on longer VODs. Keep clips short, usually 15-60 seconds.
3. Look at the source with preview_media to find the facecam rectangle (x, y, w, h fractions of the source). create_clips takes the moments directly and applies a stream template: facecam over gameplay, one to three words per caption (default two, pop look; captions.look takes any other, such as boldPunch or pill), an opening hook and -14 LUFS dialog. Give credit {name, handle, platform} for the opening credit and Follow end card. If find_highlights is unavailable, use range markers labeled Highlight N and Media > Make clips from markers.
4. Open one returned project; preview_frames and check_project kind social_short. Adjust the hook, credit, captions and framing. These are ordinary clips; a stream group moves, trims and splits together.
5. export_projects with the returned project_ids (or omit for all clips made this session), folder and loudness -14. Poll export_status for a long export. Each file reports length, loudness and quick check findings. ratios adds other shapes through versions; use 16:9 compilations for YouTube long-form.
Credit the streamer in every clip and work with permission. Add real editing: captions, a hook and deliberate framing; a bare re-upload is not a finished clip. Editing and credit do not guarantee monetization. Review the current channel and platform rules before publishing.

${DESIGN_POINTER}`,
  },
  ad: {
    title: "A professional ad",
    text: `Making an ad (15, 30 or 60 s) with these tools:
1. new_project with a name; set_project for the shape: 1920x1080 for YouTube and TV, 1080x1920 for Reels, TikTok and Shorts, 1080x1080 or 1080x1350 for feeds.
2. import_media: product shots, b-roll, the logo (PNG with transparency), music, and the brand's font files (TTF, OTF, WOFF, WOFF2: each answers the family to name). describe_project for asset ids and durations; preview_media to see what is in each video. set_brand with the brand's colors, two fonts, the logo, url and tagline: every title role, ad element and caption then agrees.
3. Script in beats: hook (0-3 s), problem or desire, the product, proof (features, numbers, a demo), offer, call to action. Write the voice lines short. Put the grade's adjustment clip (step 7) on the timeline before any titles: new tracks stack on top (under the captions, which stay the top layer), and a grade added last would tint the titles and end card too (move_track below_track_id fixes the order later).
4. add_voiceover with the script, directed (help topic voiceover: casting, pace, pauses, pronunciations; a line's caption can show other words than it says: "20% off" for "twenty percent off"): the voice and captions are placed at their real lengths, and it answers where each line landed. review_voiceover hears it back and names what to fix; retake_voiceover fixes a line; then cut the picture to the voice.
5. Picture: add_media_clip a shot under each line; frame_region for slow push-ins on stills and product details; set_canvas_fill blur when footage does not fill the frame; set_speed for slow motion on hero shots. An app, a game or an overlay is a screen recording, and its parts are small: preview_media with one time and grid true shows a frame large with tenths ruled on it, to read each part's region off; frame_region pushes into the part and add_callout rings it as its name is said (help topic design, Screen recordings). frame_region and check_project kind ad flag enlargement over 2x on the canvas. Inspect fine detail and widen the region or use a sharper recording if needed.
6. Words: a headline per idea with add_text and a role (headline, subhead, label...: sized and styled from the brand), animated per word or letter (set_animation wordPop, letterRise or typewriter; unit and stagger for any other) with an out; add_ad_element lower_third for a name, offer_badge for the offer, cta_button for the ask; add_counter counts a proof number up (users, savings, a score); text_behind_subject puts the hero title behind the person or product; set_caption_look for the captions (boldPunch, pill or boxed read well on social; y moves them, since they sit low by default, where an app's own bar or an overlay's widgets often are: check_project names a caption drawn across a part a callout points at).
7. Look: one grade for all shots (an adjustment layer with set_filter or apply_lut over everything), set_transition dissolve or a fast cut between shots. Graphics: add_shape for bars, boxes and lines that draw on (keyframe shape.draw), set_track_matte to show footage inside big title letters, set_border to frame a picture-in-picture shot (a rounded mask gets a rounded border), set_motion_blur on fast moves. A styled layer stack used again (a floating window: footage, mask, border) is a template: create_compound_clip it once, then duplicate_clips with unique true for each use and edit_compound replace_clip to put that use's footage in.
8. Sound: music with add_media_clip on an audio track (or an original score with generate_music, its sections fitted to the cut and its final hit on the end card); a song given is read with analyze_music (its bars, parts and drop), the cuts moved onto its bars and the end card onto a phrase, and cut_music or fit_music ends it with the video; duck_under_speech under the voice, set_fades out at the end, add_sound_effect on reveals, normalize_loudness on the voice.
9. End card: add_ad_element end_card (logo, headline, the call-to-action button and the url, in the brand), held 2-3 s; or logo_reveal for a brand spot.
10. preview_frames across the whole ad and check_project with kind ad; fix what they find (text cut off, too small, low in contrast, no end card); listen with preview_audio across the hook and the last line, then measure_loudness with spec online (or the broadcast spec) and loudness -14. Use export_video (loudness -14), and export_frame for its thumbnail. The other deliverables in one call: export_versions with check true first (a sheet of every shape and length), then without check: ratios 16:9, 9:16, 1:1, durations 30, 15, 6 and a textless master. Each version's crops keep what callouts point at and the regions the master pushes into, else follow the shots' subjects; the check sheet outlines in orange a subject a framing still cuts, or a callout off the frame (focus [{clip_id, x, y}] on that version places it by hand). Inspect text_overlaps and upscaling at the intended resolution. For each issue use check_times [master_at] to see the same moment even in a cut-down. Try a suggested override in just that version's overrides, recheck the frame and the rest of the move, and keep the override when exporting. Where a version needs more work by hand (an end card to lay out), export_versions with save_projects true saves it as a project in that shape: open_project it, fix it, export_video.

${DESIGN_POINTER}`,
  },
  epic_edit: {
    title: "An epic edit",
    text: `Making an epic edit (a hype video, montage or music-synced velocity edit):
1. new_project; import_media the clips and one strong track (a clear beat and a drop), or compose one: generate_music (style launch or cinematic) with sections that fit the edit (a drop at the climax, the outro ending with the video; plan_music tries them without rendering) places the music and answers its cue sheet: tempo, bars, beats, sections, drops and the final hit.
2. Put the music on an audio track first and analyze_music it with markers beats, bars and drop (generate_music's markers option does this for its own score): it answers the tempo, the beat grid, bars, phrases, named sections (intro, build, drop, breakdown, outro) and the drop, in timeline seconds (detail full adds every beat and hit); the markers follow the music clip through later trims, moves and speed changes. When the reading is wrong (the bars fall between the kicks in preview_motion, the drop is missed or early, a confidence is low), give the song's grid with set_music_grid (its tempo, a bar's first beat and the parts, in the file's seconds): the markers move onto it, and analyze_music, mark_beats and check_project use it from then on. Cut on downbeats and at phrase starts.
3. fit_music drop_at to slide the music so its drop lands where the edit's climax should be (often 25-40% in for a short edit). A song too long for the cut loses whole bars with cut_music (the file's seconds, kept on its bar lines, the join crossfaded so it does not click), and one too short plays bars again with cut_music repeat (a final hit landing later); preview_audio's edges then measure the join, and a join into a silent breath before a hit is rolled a bar (roll_edit), not crossfaded. A flat loop has no drop (analyze_music answers drop null): make one at a bar about a third in by lifting the beat before it for a moment of silence (lift_range on the music), then add_marker label Drop at the bar; add_beat_hits marker_label Drop and the riser's end_at use it.
4. preview_media each clip to find its best moments, then cut_to_beats with the shots in order (each with its in point): one call lays them end to end on the main track, every cut on the grid. Shape it to the music: intro (wide shots, bars, the title; pattern 4s), build (cuts every 2 beats), drop (every beat), breakdown (slow motion, a freeze with the title), final drop, logo. Run cut_to_beats per section with start and end, or one pattern for all.
5. Speed: velocity edits run fast between beats and slow on the hit: set_speed_ramp lands a clip's slow (or fast) moment on a beat without moving its cuts.
6. Hits: add_beat_hits flash, zoom, shake, rgbSplit, glow or zoomBlur on the drop (marker_label Drop), on bars, or at_cuts; it keeps flashes to 3 a second. Transitions whipLeft, whipRight, zoomPunch or spinBlur at a few cuts, in the direction of the motion.
7. Look: one grade over everything (filter teal or a LUT on an adjustment clip), grain, and add_cinematic_bars (2.39) for a film feel. set_motion_blur on clips that move fast (punch-ins, whips) and set_edge_mode mirror on them so a shake or zoom never shows black; set_wiggle for a handheld shake on the drop.
8. Titles: big, short, bold words (one display face, size 160-240) with pop or zoomIn; text behind the subject (remove_background on a copy above the title) for the hero shot.
9. Sound design: add_sound_effect rise or reverseCymbal with end_at on the drop (it peaks there), impact, braam or subDrop on the drop's beat, whoosh on whip transitions; a set_audio_filter lowpass sweep that opens onto the drop, set_tape_stop for a stop before it; then fit_music end bar (or video) with fade_out to end the music cleanly.
10. preview_motion around the drop and other key cuts (the beats are listed beside the frames), check_project with kind epic_edit (cuts on the beat, no more than 3 flashes a second, no black), measure_loudness, then export_video (loudness -14).

${DESIGN_POINTER}`,
  },
  documentary: {
    title: "An interview or documentary",
    text: `Making an interview-led piece (a documentary short, a testimonial, a talking-head story with cutaways):
1. new_project; import_media the interviews, the b-roll and the music. Read every b-roll reel as a shot list before placing any of it: preview_media with shots true lists each shot between the reel's own hard cuts with its source seconds, a tile each and several for a long one. A dissolve or a wipe is not a cut it finds, and a title or a logo can come and go inside a shot: look closer at the stretch you will use (preview_media with times a second apart) before placing it. In the desktop app analyze_footage also describes the footage, so find_shots can search it by what it shows (help topic shot_log).
2. Hear it and look at it before cutting: add_media_clip each interview on the main track, then get_transcript: its sentences with source seconds and the pause after each, and its words. An interview file is often already edited (its own cutaways, wipes, title cards, the speaker's name burned in): preview_media with shots true on it too, to know which sentences show the speaker, and read their name and title there. A name the source burned in stays in the shot: frame_region crops it out where your own goes. Choose the lines that tell the story and their order on paper first: a strong first line (the hook), one idea a line, the ending last.
3. Cut the talk (the radio edit): cut_ranges removes what is not used (source seconds, so one transcript stays valid through every cut), from one kept sentence's end to the next one's start; remove_silences and remove_filler_words tighten what is left; move_clip with mode insert reorders lines (it closes the gap a line leaves and makes room where it lands). Cut in the breath between words, never inside one; preview_audio hears each join.
4. Smooth the joins once the cuts are final (a sound moved off its picture is no longer cut with it): jl_cut at the cuts between speakers and scenes, by 0.3 to 1 s. An L cut lets a line finish over the next picture; a J cut lets the next voice start before its face. set_crossfade softens a sound join. Two pieces of one take cut together jump: cover the join with a cutaway (next step), or punch_in_cuts, which draws every other piece a little larger at every such cut in one call. Two cameras on the talk: sync_audio the second to the first, then switch_angles cuts between them.
5. Cover with b-roll: add_track (video) once, then add_media_clip with that track_id and fit fill over the words each shot illustrates, 2 to 5 s each, each taken from inside one shot of its reel (in and duration within one entry of the shot list). A cutaway that hides a join in the talk starts about half a second before the cut and runs on past it; one that only illustrates starts a few frames after a cut; none runs across a change of subject. Its own sound off or low under the voice: add_media_clip with volume 0 (0.1 to 0.2 keeps a little); a reel's music left on fights the voice and the score. Show the speaker when they first speak and on the lines that matter most; where the source itself cuts away from them, cover that stretch with your own cutaway rather than show its. frame_region pushes slowly into photos and documents.
6. Captions before names, so the names are laid out clear of them: auto_captions (whole lines for a documentary; for a short, words_per_caption 2 or 3 and highlight_words on the words that carry the point). Its answer lists any title the captions landed on (overlaps), with the move that clears it.
7. Names and facts: add_ad_element lower_third on each speaker's first appearance, 3 to 6 s and only while they are on screen: it fits the name and role and is placed above the captions showing then; add_counter counts a number up as it is said; add_marker with chapter true marks the parts of a longer piece.
8. Sound: normalize_loudness the talk (its clips, wherever their sound is: still in the footage on the main track, or on the audio track jl_cut moved it to), and dialog cleanup: add_audio_insert preset dialog_cleanup on that audio track, or set_dynamics on each clip while the sound is still in the footage. Music low under the talk with duck_under_speech, up in the pauses between parts (open_at); with none given, generate_music composes it: for a bed under talk, sections with no drop ([{name: \"intro\", seconds: 8}, {name: \"verse\"}, {name: \"outro\", end_at: the film's length}]) and fx false, since a drop or a hit under a line fights the voice; add_ambience under silent b-roll; set_fades at the end. measure_loudness by_track gives the voice's margin over the music either way. normalize_loudness evens the lines and stops at their peaks, so the mix may sit a little under the spec: the export's loudness target and limiter deliver it.
9. Picture: match_color brings every interview angle and cutaway to one reference shot, then one look over all of it on an adjustment clip (set_filter or apply_lut); stabilize_clip a shaky cutaway. add_ad_element end_card with cta \"\" closes the film on a headline and a line under it (subline), no button; add_credits rolls the credits over black or a dimmed last shot (one with no title or logo of its own).
10. preview_frames with no times (the middle of every shot), preview_motion at the joins, preview_audio to hear the mix, check_project, measure_loudness with spec online and loudness -14 (the mix as export_video with loudness -14 delivers it; kind explainer for one voice over a held-down bed, film for a piece whose scenes breathe); then export_video with loudness -14 (chapters true writes the chapter markers) and export_frame for its cover.

${DESIGN_POINTER}`,
  },
  voiceover: {
    title: "A directed voiceover",
    text: `Voicing a video so it sounds read by a person (add_voiceover, review_voiceover, retake_voiceover):
1. Cast: list_catalog section voices describes every voice (accent, gender, the model author's grade, character, what it suits). ${DEFAULT_VOICE} (grade A) is the most natural and the default; am_michael is the US man to cast first, bf_emma and bm_george the British pair. Two speakers in one call are lines with different voices: a question and its answer, a host and a product. A blend ("af_heart:70,af_bella:30") mixes two voices' styles.
2. Write for the ear: one breath per line (8-16 words, a sentence or two); short words; no parentheses or symbols the voice cannot say; numbers as they are said, with caption for how they are written ("twenty percent off" shown as "20% off"). pronounce respells names and acronyms the voice gets wrong ({"MCP": "M C P", "OpenFrame": "Open Frame"}); captions keep the written words. Emphasis cannot be directed: the voice takes no mark that stresses a word (raising a word's stress was measured and changed nothing a listener would hear, so *word* stars are dropped with a note). To make a word stand out, write it last in its phrase, where English puts the main stress and the voice lengthens it ("The one I meant was her."), or [pause 0.2] before it.
3. Pace: each line lands on its words a second over its speech (first word to last, the reader's own pauses at commas and sentence ends in, its pause marks out: a [pause] is the script's beat, so a line given one is not read faster to make up for it): read_as narration ${PACE_BANDS.narration.join("-")} (the default, a natural narrator), ad ${PACE_BANDS.ad.join("-")} or social ${PACE_BANDS.social.join("-")}; pace slow (an end-card tagline) or fast moves that band half a word a second, and a slow line is never read faster than the voice's own speed 1. words_per_second [lowest, highest] is held as given, whatever the pace; read_as and words_per_second go per call or per line (mission control's radio calls read as social among a narrator's lines). A band never rushes long words: one whose top would say a line's words faster than ${CHOSEN_MAX_SPS} syllables a second moves down until it does not ("Honestly? Mostly water.", seven syllables in three words, reads 1.64-2.14 words a second, not 2.3-2.8), and the line's answer says so in pace_note; a speed given reads it faster. Leave speed out: each line is read, measured and read again at the speed that lands it (up to three reads, never time-stretched), and its answer gives the speed, the words a second and the band. With Heart, narration lands at speeds 0.6-0.9 (short words need the slowest); the old fixed 0.9 read the same lines at 3.7-4.2 words a second. A speed given is kept as given. review_voiceover reports each line's words and syllables a second over its speech and over its clip, and the script's words a second with the gaps between lines in (lower: 2.3-2.8 inside lines reads about 1.8-2.4 across a script).
4. Breathe: a comma rests 0.25-0.35 s, a sentence 0.5-0.8 s, a paragraph or section 1-1.5 s; each line's ending sets the gap after it (pause_after or paragraph: true for more). Inside a line, [pause 0.4] before a reveal or the product's name and [beat] before a punchline; not more than one every four to six words. at puts a line on a beat or a cut; the lines after it follow.
5. Finish: natural (the default) gives every line a reader's pauses, a low cut and a little presence, one loudness, room tone under the pauses, the voice compressor and a touch of room; clean or raw when the voice is processed elsewhere. Captions: one a line by default; caption_words 1-3 shows a few words at a time, each word timed to the voice (a short's pop captions), and a retake captions its line the same way.
6. A dialog track's cleanup goes on the track (add_audio_insert with track_id and preset dialog_cleanup): high-pass 80 Hz, gate, de-esser, voice compressor and limiter, continuous across cuts. Fine-tune with update_audio_insert; set_dynamics treats a single clip. Mix: the voice ${REVIEW.overMusicAim} LU over the music (10-15 for a promo, never under ${REVIEW.overMusicMin}). How far over depends on the window, and every answer names it: program (the whole stretch, the music between lines counted: it reads lowest), speech (while the voice speaks, its lines together) and line (each line alone). duck_under_speech (track_id ducks every clip of a music track in one call, a song cut into pieces included) voice_above_music_lu aims the speech window; min_line_lu holds every line to a minimum, each dipping only as deep as it needs, and max_line_lu to a ceiling (${LINE_CEILING_LU} LU unless given), so a line over a quiet intro or a last hit dips less instead of emptying it. Pauses between lines under min_gap (${DUCK_MIN_GAP} s) stay down so the music does not pump, and the answer lists them (held); open_at ["Drop"] brings the music up on a song's drops (or any marker or second) between lines. Volume keys made by hand outside the lines (a lift on a drop, a hold before the last hit) survive ducking again. A voice band-passed for a radio or a phone (set_audio_filter) loses 2-4 LU: keep_loudness true makes it up. The music keeps how it was ducked: retake_voiceover dips it again under the new take, and an edit that moves a line under it says so. review_voiceover measures each line; measure_loudness by_track gives all three windows, and kind film, ad, social or explainer judges the mix's loudness range (a film that measures 2 LU is very flat; a voice-led explainer over a ducked bed sits at 1.5-6 LU). A drop or a final hit inside a line plays ducked, and the answer says which: start the line after it and duck again with open_at. The voice at one loudness across lines (review_voiceover flags any line ${REVIEW.levelSpread} LU off); export at loudness -14 for online.
7. Listen back: review_voiceover after every voiceover and retake. Each line answers what was heard against the script, its pace against its band, silences, pitch range (under ${REVIEW.flatSt} semitones sounds flat), loudness and margin over the music, and a verdict: ok when nothing fails, otherwise fixes, the tool and arguments to call; advice is a note that does not fail the line (a pace a tenth off its band, short words drawn out). retake_voiceover fixes one line in place (new text, voice, words_per_second, speed or pronounce; ripple true when it grows); the voice reads the same input the same way, so change something. A difference heard again by the larger model and called likely recognizer needs no retake; one called likely voice comes with a respelling to try, and when a respelling did not help, reword the line. Review again until every line is ok, then cut the picture to the lines' final times (describe_project).`,
  },
  social_short: {
    title: "A short for TikTok, Reels or Shorts",
    text: `Making a vertical short from a talking-head clip or screen recording:
1. new_project; set_project 1080x1920; import_media.
2. add_media_clip the clip, and frame it for the tall canvas before cutting it up, so every piece takes the framing with it: auto_reframe to 9:16 (it follows the speaker), or frame_region onto the speaker or the part of the screen that matters; set_canvas_fill blur for anything that does not fill the frame.
3. remove_silences and remove_filler_words tighten the talk; punch_in_cuts then hides the jump cuts they leave, every other piece a little larger about the speaker's face.
4. Captions a few words at a time (the pop look): a voiceover made here captions itself so, add_voiceover caption_words 2 or 3 (each word timed to the voice; a caption of one word keeps its color, the highlight lights the word being spoken among several); for recorded speech, auto_captions captions what the people on the timeline say: words_per_caption 2 or 3 and look boldPunch, pill or pop (quiet makes one word a caption). check_project reads such captions as the line they make. On a tall canvas captions sit at y 0.05, clear of the apps' captions and buttons; set_caption_look y, size and maxWidth move, size and narrow every caption at once. highlight_words colors the one or two words a sentence that carry the point, in every caption at once.
5. Hook title in the first second (add_text at y about -0.2: higher runs under the apps' tabs; on 9:16 size 70-110 with 2-4 words a line; ordinary titles size 50-90; with a box or outline), a few stickers or sound effects on punchlines (add_sticker, add_sound_effect); add_counter for a number that counts up; add_progress_bar last, for a list or a tutorial.
6. Music low under the voice (duck_under_speech), set_fades, normalize_loudness.
7. preview_frames, then export_video with the social preset sizes (1080p), and export_frame for its cover.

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
  const ex = EXAMPLES[t.name];
  return [`## ${t.name} (${groupOf(t.name)})`, "", t.description, "", paramTable(t.inputSchema, t.name), ...(ex ? ["", "Example:", "", "```json", JSON.stringify({ name: t.name, arguments: ex }), "```"] : [])].join("\n");
}

/** The help tool's answer for a topic or a tool's name. */
export function helpText(topic: string | undefined, tools: ToolInfo[], instructions: string): string {
  const t = (topic ?? "overview").trim();
  const tool = tools.find((x) => x.name === t);
  if (tool) return toolHelp(tool);
  if (t === "overview") {
    const groups = TOOL_GROUPS.map((g) => `- ${g.name}: ${g.blurb} ${g.tools.filter((n) => tools.some((x) => x.name === n)).join(", ")}`);
    const more = tools.filter((x) => groupOf(x.name) === "More").map((x) => x.name);
    return [instructions, "", "For an interview or vlog, auto_captions captions what the people on the timeline say; help topic documentary cuts one: the transcript, J and L cuts (jl_cut), cutaways.", "The shot log is a second transcript of the picture and sound: analyze_footage, then get_shot_log or find_shots, then suggest_edit_points before cutting. Check chosen ranges with preview_frames. help topic shot_log explains first use and partial logs.", "", "On the short tool list (yours has call_tool)? Every tool named below that is not in your list runs through call_tool: name, and arguments as help with that name lists them.", "", "Tools by step:", ...groups, ...(more.length ? [`- More: ${more.join(", ")}`] : []), "", `Help topics: ${HELP_TOPICS.join(", ")}, or any tool's name for its parameters and an example.`].join("\n");
  }
  if (t === "design") return DESIGN;
  if (t === "catalog") return `list_catalog returns every name the tools accept. Sections: ${Object.keys(fullCatalog() as object).filter((k) => k !== "sections" && k !== "note").join(", ")}. Call it with a section for details (effect parameter ranges, template text counts) and with section "stickers" and a query to search stickers.`;
  if (t === "params") return ["set_param and add_keyframe paths:", ...PARAM_PATHS.map((x) => `- ${x.path} (${x.range}): ${x.meaning}`), "", `Paths that animate (add_keyframe refuses any other, naming the ones the clip has): ${ANIMATABLE_PATHS.join(", ")}.`].join("\n");
  const book = PLAYBOOKS[t];
  if (book) return book.text;
  const near = tools.filter((x) => x.name.includes(t) || t.includes(x.name)).map((x) => x.name);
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

/** docs/MCP tools.md, generated: every tool by group with its parameters. */
export function toolReference(tools: ToolInfo[], instructions: string, guide: string): string {
  const byName = new Map(tools.map((t) => [t.name, t]));
  const groups = [...TOOL_GROUPS.map((g) => ({ ...g, list: g.tools.filter((n) => byName.has(n)) })), { name: "More", blurb: "Not filed in a group yet.", list: tools.filter((t) => groupOf(t.name) === "More").map((t) => t.name) }].filter((g) => g.list.length);
  return [
    "# MCP tools",
    "",
    "<!-- Generated from src/lib/mcpGuide.ts and the tool definitions by",
    "     `UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts` in openframe-application/;",
    "     npm test fails when this file is out of date. Do not edit by hand. -->",
    "",
    `Every tool the editor offers an AI model over MCP, ${tools.length} in all, in the order a video gets made. How to connect is in [[Automation]]; the playbooks are in [[Agent playbook]]. Every edit is undoable; times are seconds; ids come from describe_project.`,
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
    "## The short list",
    "",
    `A client that connects with \`?tools=core\` (HTTP) or \`--core-tools\` (stdio) is offered ${CORE_TOOLS.length} tools and \`call_tool\`, which runs any other tool by name, in place of all ${tools.length}: about a fifth of the tokens, for a small model or a client that caps the number of tools ([[ADR-149 A short tool list for small models, and descriptions with a budget]]). Either list gives descriptions by their opening sentences, the rest left to \`help\` with the tool's name; this page has them whole. The short list, in the order a video gets made:`,
    "",
    CORE_TOOLS.map((n) => `\`${n}\``).join(", "),
    "",
    "## Contents",
    "",
    ...groups.map((g) => `- **${g.name}**: ${g.list.map((n) => `\`${n}\``).join(", ")}`),
    "",
    ...groups.flatMap((g) => [`## ${g.name}`, "", g.blurb, "", ...g.list.flatMap((n) => [toolHelp(byName.get(n)!).replace(/^## (\S+) \([^)]*\)/, "### $1"), ""])]),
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
