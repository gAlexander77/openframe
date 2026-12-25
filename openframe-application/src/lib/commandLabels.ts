// Undo labels are user-facing, even when an agent issued the command: the
// AI agent's notice shows the same words (ADR-093).
import { enableLabel } from "./clipEnable";
import { paramLabel } from "./paramInfo";

const LABELS: Record<string, string> = {
  add_highlight_markers: "Add highlight markers", find_highlights: "Find highlights",
  apply_stream_layout: "Apply stream layout", create_clips: "Make clips", export_projects: "Export projects",
  create_proxies: "Create playback proxies", delete_proxies: "Delete playback proxies",
  extend_edit: "Extend edit", trim_edits: "Trim edits", edit_from_source: "Edit from source", jl_cut: "J/L cut", punch_in_cuts: "Punch in jump cuts", switch_angles: "Switch angles",
  add_audio_insert: "Add audio insert", update_audio_insert: "Change audio insert", move_audio_insert: "Reorder audio inserts", remove_audio_insert: "Remove audio insert", set_dynamics: "Change dynamics",
  match_color: "Match color",
  apply_default_transitions: "Apply default transitions",
  set_pitch: "Pitch", apply_voice_preset: "Voice changer",
  add_media_clip: "Add clip", set_param: "Change parameter", set_text: "Edit text",
  set_project: "Project settings", batch: "Edit clips", edit_compound: "Edit compound clip",
  set_hsl: "Change HSL", apply_lut: "Apply LUT", set_chroma_key: "Change chroma key", set_luma_key: "Change luma key",
  set_colorize: "Colorize", set_crossfade: "Crossfade", set_anchor: "Pin to footage",
  edit_track: "Edit track", edit_markers: "Edit markers",
};
/** What `off: true` (or seconds 0, preset off) removes, by command (ADR-109). */
const REMOVES: Record<string, string> = {
  set_border: "Remove border", set_shadow: "Remove shadow", set_colorize: "Remove colorize", set_crossfade: "Remove crossfade", set_compressor: "Compressor off",
};
/** Merged tools (ADR-157), and the commands their parts are labeled as. */
const MERGED = new Set(["set_picture", "set_color", "set_sound", "set_clip"]);
const PARTS: Record<string, string> = { border: "set_border", shadow: "set_shadow", colorize: "set_colorize", compressor: "set_compressor", lut: "apply_lut", enabled: "set_clip_enabled", voice_preset: "apply_voice_preset", pitch: "set_pitch" };
/** Path parts that only hold a parameter: "transform.scaleY" is the scale y. */
const HOLDERS = new Set(["transform", "adjust", "style", "effects"]);
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.]+/g, " ").toLowerCase();
/** A parameter as the keyframe panel names it ("border.width" is "border
 * width", "transform.x" "position x"), else by its path's last two parts,
 * so a border's width is never just "width" (ADR-109). */
const paramName = (path: string) => {
  const known = paramLabel(path);
  if (known) return known.toLowerCase();
  const parts = path.split(".").filter((s, i, all) => !HOLDERS.has(s) && all[i - 1] !== "effects");
  return words(parts.slice(-2).join(" ")).replace(/\beq\b/, "EQ");
};
const record = (args: unknown): Record<string, unknown> => (args && typeof args === "object" ? (args as Record<string, unknown>) : {});

export function commandLabel(name: string, args: unknown = {}): string {
  const a = record(args);
  if (name === "set_param" && typeof a.path === "string") return `Change ${paramName(a.path)}`;
  if (name === "set_clip_enabled" && typeof a.enabled === "boolean") return enableLabel(a.enabled, Array.isArray(a.clip_ids) ? Math.max(1, a.clip_ids.length) : 1);
  if (name === "apply_voice_preset" && a.preset === "none") return "Clear voice changer";
  if (name === "set_anchor" && a.none === true) return "Unpin";
  // One part of a merged tool is named as its own command was ("Change border").
  if (MERGED.has(name)) {
    const parts = Object.keys(a).filter((k) => !/^(clip_ids|track_id)$/.test(k));
    if (parts.length === 1) return PARTS[parts[0]] ? commandLabel(PARTS[parts[0]], { clip_ids: a.clip_ids, ...(parts[0] === "enabled" ? { enabled: a.enabled } : record(a[parts[0]])) }) : `Change ${words(parts[0]).replace("hsl", "HSL")}`;
  }
  if (REMOVES[name] && (a.off === true || a.seconds === 0 || a.preset === "off")) return REMOVES[name];
  const label = LABELS[name] ?? words(name).replace(/^set /, "change ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}
