// Long random sequences of the registered commands with schema-valid
// arguments, the document's invariants checked after each: whole frames, no
// overlaps, ids used once, clips inside their files, locked tracks left
// alone, and that every reader (the planner, the mixer, describe_project,
// save and open) takes what came out (ADR-152). Deterministic by seed.
//
// SEEDS=200 STEPS=150 FROM=1 ONLY=split,trim_clip npx vitest run src/lib/commands.fuzz.test.ts
// widens or narrows it; a failure prints the seed and the step that broke it.
import { expect, it, vi } from "vitest";
import { soundGainAt, soundingClips, soundSpan } from "./audio";
import { ANIMATIONS, EFFECTS, TRANSITIONS } from "./catalog";
import { CommandError, COMMANDS, describeProject, runAgentCommand, type JsonSchema } from "./commands";
import { pruneCompounds, reaches } from "./project/compound";
import { createProject, normalizeProject } from "./project/defaults";
import { isTimed, projectDuration, sourceRange, sourceSeconds } from "./project/ops";
import type { Asset, Clip, Project, Track } from "./project/types";
import { planFrame } from "./render/plan";
import { cleanRuns } from "./textRuns";
import { FPS_PRESETS, framesToSeconds } from "./time";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ids from the seed too, so a failure replays. */
function seedIds(seed: number) {
  let n = seed * 1e6;
  vi.spyOn(crypto, "randomUUID").mockImplementation(() => (n++).toString(16).padStart(32, "0").split("").reverse().join("") as ReturnType<typeof crypto.randomUUID>);
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

const ASSETS: Asset[] = [
  { id: "v1", kind: "video", name: "talk.mp4", src: "C:/m/talk.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true },
  { id: "v2", kind: "video", name: "phone.mp4", src: "C:/m/phone.mp4", duration: 7.337, width: 1080, height: 1920, fps: 29.97, hasVideo: true, hasAudio: true },
  { id: "v3", kind: "video", name: "short.mp4", src: "C:/m/short.mp4", duration: 1.01, width: 640, height: 480, fps: 25, hasVideo: true, hasAudio: false },
  { id: "a1", kind: "audio", name: "song.mp3", src: "C:/m/song.mp3", duration: 31.234, hasVideo: false, hasAudio: true, role: "music" },
  { id: "a2", kind: "audio", name: "click.wav", src: "C:/m/click.wav", duration: 0.25, hasVideo: false, hasAudio: true, role: "effects", sound: { id: "click" } },
  { id: "i1", kind: "image", name: "logo.png", src: "C:/m/logo.png", duration: 0, width: 800, height: 600, hasVideo: true, hasAudio: false },
];

const WORDS = ["hello", "big SALE", "the quick brown fox", "{n}+ creators", "a", "Line one\nLine two"];
const COLORS = ["#ff3366", "#00000080", "white", "rgba(0,0,0,0.5)"];
const PATHS = ["opacity", "volume", "pan", "transform.x", "transform.y", "transform.scale", "transform.rotation", "adjust.exposure", "mask.x", "mask.width", "mask.2.x", "shape.width", "shape.draw", "style.size", "border.width", "shadow.blur", "lowpass.cutoff", "echo.mix", "reverb.mix", "eq.low", "effects.0.amount", "adjust.hsl.red.hue", "adjust.wheels.gain.y", "lens.amount", "denoise.amount"];

interface Step { command: string; args: Record<string, unknown> }

function makeArgs(r: () => number, p: Project, name: string, schema: JsonSchema): Record<string, unknown> {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const clips = p.tracks.flatMap((t) => t.clips);
  const end = framesToSeconds(projectDuration(p), p.fps);
  // Mostly clips the command takes, sometimes any.
  const fits = WANTS[name] ? clips.filter((c) => WANTS[name](c, p)) : clips;
  const clipId = () => (fits.length && r() < 0.95 ? pick(fits).id : clips.length ? pick(clips).id : "none");
  const time = (): number => {
    // Edges of clips are where bugs are.
    const e = clips.length && r() < 0.5 ? pick(clips) : null;
    const t = e ? framesToSeconds(pick([e.start, e.start + e.duration, e.start + 1, e.start + e.duration - 1, e.start + Math.floor(e.duration / 2)]), p.fps) : r() * (end + 2);
    return Math.max(0, r() < 0.3 ? +t.toFixed(2) : t);
  };
  const gen = (s: JsonSchema, key: string, parent: string): unknown => {
    if (s.anyOf) return gen(pick(s.anyOf), key, parent);
    if (s.enum) return pick(s.enum);
    if (/clip_id$|^sound_from$|^angle$/.test(key)) return clipId();
    if (key === "asset_id" || key === "replacement_asset_id") return pick(p.assets).id;
    if (/track_id$/.test(key)) return pick(p.tracks).id;
    if (key === "marker_id") return p.markers.length ? pick(p.markers).id : "none";
    if (key === "group_id") return clips.find((c) => c.group)?.group ?? "none";
    if (key === "compound_id") return p.compounds?.length ? pick(p.compounds).id : "none";
    if (key === "effect_id") return clips.flatMap((c) => ("effects" in c ? c.effects : []))[0]?.id ?? "none";
    if (key === "insert_id") return "none";
    if (s.type === "array") {
      const n = 1 + Math.floor(r() * 3);
      if (/^clip_ids$|^angles$/.test(key)) return [...new Set(Array.from({ length: n }, clipId))];
      if (key === "asset_ids") return Array.from({ length: n }, () => pick(p.assets).id);
      if (key === "marker_ids") return p.markers.slice(0, n).map((m) => m.id);
      if (key === "bezier") return [r(), r() * 2, r(), r() * 2];
      if (key === "points" && name === "set_curve") return [[0, 0], [r(), r()], [1, 1]];
      return Array.from({ length: n }, () => gen(s.items!, key, name));
    }
    if (s.type === "object") return genObj(s);
    if (s.type === "boolean") return r() < 0.5;
    if (s.type === "string") {
      if (/color|primary|secondary|accent|background|^text$|^from$|^to$/.test(key) && !(key === "text" && name !== "set_brand")) return pick(COLORS);
      if (key === "path") return pick(PATHS);
      return pick(WORDS);
    }
    const lo = s.minimum ?? -1, hi = s.maximum;
    let v: number;
    if (/^(at|start|to|from|end|timeline_in|timeline_out|drop_at|drop|end_at)$/.test(key) && !/^(add_counter|set_counter|set_audio_filter)$/.test(name)) v = time();
    else if (/^(in|source_in|source_out)$/.test(key)) v = r() * 22;
    else if (/duration|seconds|fade|by$|every/.test(key)) v = r() < 0.15 ? 0.01 : r() * 4;
    else if (hi !== undefined) v = r() < 0.2 ? pick([lo, hi]) : lo + r() * (hi - lo);
    else v = r() * 3;
    if (key === "by" && r() < 0.5) v = -v;
    if (key === "frames") v = Math.round((r() - 0.5) * 60);
    if (key === "width" && name === "set_project") return pick([1080, 1920]);
    if (key === "height" && name === "set_project") return pick([1080, 1920]);
    if (s.minimum !== undefined) v = Math.max(s.minimum, v);
    if (hi !== undefined) v = Math.min(hi, v);
    return s.type === "integer" ? Math.max(Math.ceil(lo), Math.round(v)) : v;
  };
  const genObj = (s: JsonSchema): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, sub] of Object.entries(s.properties ?? {})) {
      const need = s.required?.includes(k);
      if (need || r() < 0.3) out[k] = gen(sub, k, "");
    }
    return out;
  };
  const a = genObj(schema);
  // The arguments a random draw rarely gets right together.
  const c0 = clips.find((c) => c.id === a.clip_id);
  if (c0 && ["split", "freeze_frame", "trim_clip", "add_keyframe", "set_speed_ramp", "add_callout", "roll_edit"].includes(name)) { const at = framesToSeconds(c0.start + Math.floor(r() * c0.duration), p.fps); if (name === "trim_clip" || name === "roll_edit") a.to = r() < 0.6 ? at : time(); else a.at = at; }
  if (c0 && ["move_keyframe", "move_motion_point", "set_keyframe_ease"].includes(name) && c0.keyframes) { const path = name === "move_motion_point" ? "transform.x" : pick(Object.keys(c0.keyframes)); const k = c0.keyframes[path]?.length ? pick(c0.keyframes[path]) : null; if (k) { a.at = framesToSeconds(c0.start + k.f, p.fps); if (name !== "move_motion_point") a.path = path; } }
  if (name === "set_keyframe_ease") { a.ease = pick(["linear", "easeInOut", "spring"]); }
  if (name === "set_music_grid" && r() < 0.8) { a.bpm = 60 + r() * 120; a.first_downbeat = r(); delete a.clear; delete a.sections; a.markers = ["beats", "bars"]; }
  if (["cut_ranges", "add_highlight_markers"].includes(name) && c0 && isTimed(c0)) { const [lo, hi] = sourceRange(c0, p.fps); a.ranges = Array.from({ length: 1 + Math.floor(r() * 3) }, () => { const x = lo + r() * (hi - lo), y = lo + r() * (hi - lo); return { start: Math.max(0, Math.min(x, y)), end: Math.max(0, Math.max(x, y)) }; }); }
  if (name === "split_at_times" && c0 && isTimed(c0)) { const [lo, hi] = sourceRange(c0, p.fps); a.times = [lo + r() * (hi - lo), lo + r() * (hi - lo)].map((x) => Math.max(0, x)); }
  if (name === "cut_music") { a.from = r() * 8; a.to = 8 + r() * 10; if (a.repeat) a.repeat = 1 + Math.floor(r() * 2); }
  if (name === "style_text_range") { delete a.match; a.start = 0; a.end = 1; }
  if (name === "set_audio_filter") { delete a.sweep; delete a.keep_loudness; }
  if (name === "set_canvas_fill") delete a.color;
  if (name === "apply_word_art") a.name = "neon";
  if (name === "set_background_removal" || name === "apply_lut") a.enabled = true;
  if (name === "add_captions") a.captions = Array.from({ length: 3 }, (_, i) => ({ start: i * 1.2 + r(), end: i * 1.2 + 1 + r(), text: pick(WORDS), ...(r() < 0.5 ? { words: [i * 1.2 + r(), i * 1.2 + 1] } : {}) }));
  if (name === "set_project" && a.name) delete a.name;
  if (name === "update_track" && r() < 0.8) a.locked = false;
  if (name === "trim_edits" && a.unit !== "seconds") a.by = Math.round((r() - 0.5) * 30);
  if (name === "apply_effect_preset") a.preset_json = JSON.stringify({ id: "x", name: "x", stack: { effects: [], keyframes: {}, fps: p.fps } });
  if (name === "add_effect") delete a.params;
  if (a.region) a.region = { x: 0.1, y: 0.2, w: 0.3, h: 0.3 };
  if (a.to_region) a.to_region = { x: 0.4, y: 0.4, w: 0.5, h: 0.5 };
  if (name === "set_transition" && r() < 0.7) a.type = pick(Object.keys(TRANSITIONS));
  if (name === "add_effect") a.type = pick(Object.keys(EFFECTS));
  if (name === "set_animation") a.type = pick(Object.keys(ANIMATIONS));
  if (name === "edit_compound") {
    const k = p.compounds?.find((x) => x.id === a.compound_id);
    if (k) {
      const inner = pick(COMMANDS.filter((c) => !SKIP.has(c.name) && c.name !== "edit_compound"));
      a.command = inner.name;
      a.args = makeArgs(r, { ...p, tracks: k.tracks, markers: k.markers }, inner.name, inner.input);
    } else a.command = "split";
  }
  return a;
}

const sound = (c: Clip) => c.type === "audio" || c.type === "video";
const touches = (c: Clip, p: Project) => p.tracks.some((t) => t.clips.some((x) => x === c) && t.clips.some((x) => x.start === c.start + c.duration));
const keyed = (c: Clip) => !!c.keyframes && Object.keys(c.keyframes).length > 0;
const shown = (c: Clip) => "transform" in c;
/** The clips a command is about. */
const WANTS: Record<string, (c: Clip, p: Project) => boolean> = {
  sync_to_clip: sound, set_audio_filter: sound, set_reverb: sound, set_echo: sound, set_tape_stop: sound, set_pitch: sound, apply_voice_preset: sound, set_fades: sound, set_speed: sound, set_speed_curve: sound, set_reverse: sound, set_speed_ramp: sound, cut_ranges: sound, split_at_times: sound, slip_clip: sound, set_preserve_pitch: sound, add_highlight_markers: sound,
  jl_cut: (c, p) => c.type === "video" && touches(c, p), set_transition: touches, roll_edit: touches,
  set_crossfade: (c, p) => c.type === "audio" && touches(c, p),
  set_music_grid: (c) => c.type === "audio", cut_music: (c) => c.type === "audio", fit_music: (c) => c.type === "audio",
  detach_audio: (c) => c.type === "video", freeze_frame: (c) => c.type === "video", frame_region: (c) => c.type === "video" || c.type === "image", replace_clip: (c) => "assetId" in c, set_chroma_key: (c) => c.type === "video" || c.type === "image", set_luma_key: (c) => c.type === "video" || c.type === "image", set_canvas_fill: (c) => c.type === "video" || c.type === "image", apply_stream_layout: (c) => c.type === "video", punch_in_cuts: (c) => c.type === "video", switch_angles: (c) => c.type === "video",
  style_text_range: (c) => c.type === "text", set_text: (c) => c.type === "text", animate_text_style: (c) => c.type === "text", apply_word_art: (c) => c.type === "text", set_counter: (c) => c.type === "text", highlight_words: (c) => c.type === "text",
  move_keyframe: keyed, set_keyframe_ease: keyed, remove_keyframes: keyed, move_motion_point: (c) => !!c.keyframes?.["transform.x"],
  set_shape: (c) => c.type === "color" && !!c.shape, break_compound_clip: (c) => c.type === "compound", add_callout: shown, set_anchor: shown, apply_layout: shown, transform_group: shown, set_track_matte: shown, set_mask: shown, set_crop: shown, set_wiggle: shown, set_tilt: shown, set_shadow: shown, set_border: shown, set_motion_blur: shown, set_animation: shown, add_effect: shown, set_edge_mode: shown, set_blend: shown, align_clips: shown, frame_clips: shown, distribute_clips: shown,
};

/** Not useful at random: batch (its steps are these), and whole-doc file jobs. */
const SKIP = new Set(["batch", "add_sticker", "set_brand", "edit_media_folder", "organize_media", "rename_media", "remove_media", "relink_media", "add_text_template", "update_audio_insert", "move_audio_insert", "remove_audio_insert"]);

function seedProject(fpsLabel = "30", vertical = false): Project {
  const p = createProject({ fps: FPS_PRESETS.find((f) => f.label === fpsLabel)!.fps, ...(vertical ? { width: 1080, height: 1920 } : {}) });
  p.assets = structuredClone(ASSETS);
  p.createdAt = p.updatedAt = 0;
  return p;
}

// ---- invariants --------------------------------------------------------------------

function nonFinite(o: unknown, path = ""): string | null {
  if (typeof o === "number") return Number.isFinite(o) ? null : path;
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
    const bad = nonFinite(v, `${path}.${k}`);
    if (bad) return bad;
  }
  return null;
}

/** JSON the file would hold, with keys sorted, undefined and empties gone,
 * and neighboring text runs of one look as the one they draw as. */
function canon(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(canon);
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, k === "runs" ? cleanRuns(canon(v), Infinity) : canon(v)]));
  return o;
}

/** What opening a file tidies without a change to see: a field at its
 * default, an empty list, an outline 0 wide. */
const blank = (v: unknown) => v === undefined || typeof v === "boolean" || v === 0 || v === 1 || (Array.isArray(v) && !v.length) || (!!v && typeof v === "object" && (v as { width?: number }).width === 0);

function firstDiff(a: unknown, b: unknown, path = ""): string | null {
  if (a === b || ((a === undefined || b === undefined) && blank(a) && blank(b))) return null;
  // A matte whose clip is gone cuts nothing (lib/trackMatte.ts), nor do a
  // path's points on another shape of mask: opening drops both.
  if (/\.(trackMatte|mask\.points|moreMasks\.\d+\.points)$/.test(path) && b === undefined) return null;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
      if (d) return d;
    }
    return null;
  }
  return `${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`;
}

function problems(p: Project): string[] {
  const out: string[] = [];
  const bad = nonFinite(p);
  if (bad) out.push(`non-finite at ${bad}`);
  const timelines: [string, Track[], { frame: number; duration?: number; follows?: { clip: string } }[]][] = [["root", p.tracks, p.markers], ...(p.compounds ?? []).map((k) => [k.id, k.tracks, k.markers] as [string, Track[], typeof p.markers])];
  const ids = new Set<string>();
  const inserts = new Set<string>();
  for (const [name, tracks, markers] of timelines) {
    if (tracks.filter((t) => t.main && t.kind === "video").length !== 1 || tracks.some((t) => t.main && t.kind !== "video")) out.push(`${name}: not exactly one main video track`);
    const here = new Map(tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
    const groups = new Map<string, number>();
    for (const t of tracks) {
      if (ids.has(t.id)) out.push(`track id ${t.id} twice`);
      ids.add(t.id);
      for (const i of t.inserts ?? []) { if (inserts.has(i.id)) out.push(`insert id ${i.id} twice`); inserts.add(i.id); }
      let prev = 0;
      for (const c of t.clips) {
        const at = `${name}/${t.kind}/${c.type} ${c.id}`;
        if (ids.has(c.id)) out.push(`${at}: clip id twice`);
        ids.add(c.id);
        if ("inserts" in c) for (const i of c.inserts ?? []) { if (inserts.has(i.id)) out.push(`${at}: insert id twice`); inserts.add(i.id); }
        if (!Number.isInteger(c.start) || !Number.isInteger(c.duration)) out.push(`${at}: fractional frames start ${c.start} duration ${c.duration}`);
        if (c.start < 0) out.push(`${at}: start ${c.start} < 0`);
        if (c.duration < 1) out.push(`${at}: duration ${c.duration} < 1`);
        if (c.start < prev) out.push(`${at}: overlaps or out of order (${c.start} < ${prev})`);
        prev = c.start + c.duration;
        if ((c.type === "audio") !== (t.kind === "audio")) out.push(`${at}: wrong kind of track`);
        if ("assetId" in c && !p.assets.some((a) => a.id === c.assetId)) out.push(`${at}: no asset ${c.assetId}`);
        if (c.type === "compound" && !p.compounds?.some((k) => k.id === c.compoundId)) out.push(`${at}: no compound ${c.compoundId}`);
        if (c.group) groups.set(c.group, (groups.get(c.group) ?? 0) + 1);
        if (isTimed(c)) {
          if (!(c.speed > 0)) out.push(`${at}: speed ${c.speed}`);
          const [lo, hi] = sourceRange(c, p.fps);
          const len = sourceSeconds(p, c);
          // A frame of slack for rounding, at the speed at the edges.
          // A sound's last frame is part silence (ADR-113), and stays so long
          // at a faster rate; each change of rate rounds it again.
          const slack = Math.max(p.fps.den / p.fps.num, c.type === "audio" ? 2002 / 24000 : 0) * Math.max(c.speed, ...(c.speedCurve?.points.map((x) => x.speed) ?? [1])) * 1.01 + 1e-6;
          if (c.in < -1e-6) out.push(`${at}: in ${c.in} < 0`);
          if (lo < -slack) out.push(`${at}: reads before its source (${lo})`);
          // A compound's own timeline may shrink under it; a file may not.
          if (c.type !== "compound" && hi > len + slack) out.push(`${at}: reads past its source (${hi.toFixed(4)} of ${len}, speed ${c.speed}${c.reverse ? " reversed" : ""}${c.speedCurve ? " curve" : ""})`);
          for (const k of ["fadeIn", "fadeOut"] as const) if (!Number.isInteger(c[k]) || c[k] < 0) out.push(`${at}: ${k} ${c[k]}`);
        }
        for (const [path, keys] of Object.entries(c.keyframes ?? {})) {
          if (!keys.length) out.push(`${at}: empty keyframes ${path}`);
          keys.forEach((k, i) => {
            if (!Number.isInteger(k.f)) out.push(`${at}: ${path} key at ${k.f}`);
            if (i && k.f <= keys[i - 1].f) out.push(`${at}: ${path} keys unsorted or doubled at ${k.f}`);
          });
        }
        for (const k of ["animIn", "animOut", "animLoop", "transitionOut"] as const) {
          const a = (c as Partial<Record<typeof k, { duration: number }>>)[k];
          if (a && (!Number.isInteger(a.duration) || a.duration < 1)) out.push(`${at}: ${k} duration ${a.duration}`);
        }
        const v = c as { anchor?: { clipId: string; keys: { f: number }[] } };

        if (v.anchor && !here.has(v.anchor.clipId)) out.push(`${at}: anchor names a clip not on its timeline`);
        if (v.anchor?.keys.some((k) => !Number.isInteger(k.f))) out.push(`${at}: anchor key fractional`);
      }
    }
    for (const m of markers) {
      if (!Number.isInteger(m.frame) || m.frame < 0) out.push(`${name}: marker at ${m.frame}`);
      if (m.duration !== undefined && (!Number.isInteger(m.duration) || m.duration < 0)) out.push(`${name}: marker duration ${m.duration}`);
      if (m.follows && !p.tracks.concat((p.compounds ?? []).flatMap((k) => k.tracks)).some((t) => t.clips.some((c) => c.id === m.follows!.clip))) out.push(`${name}: marker follows a missing clip`);
    }
  }
  for (const k of p.compounds ?? []) if (reaches(p, k.tracks, k.id)) out.push(`compound ${k.id} plays itself`);
  return out;
}

/** What reads the document must not throw, and saving must keep it. */
function readers(p: Project, r: () => number): string[] {
  const out: string[] = [];
  const attempt = (what: string, fn: () => void) => { try { fn(); } catch (e) { out.push(`${what} threw ${(e as Error).stack?.split("\n").slice(0, 3).join(" | ")}`); } };
  attempt("describeProject", () => { const bad = nonFinite(describeProject(p)); if (bad) out.push(`describeProject non-finite at ${bad}`); });
  attempt("save and open", () => {
    const saved = JSON.parse(JSON.stringify(p));
    const d = firstDiff(canon(saved), canon(JSON.parse(JSON.stringify(normalizeProject(saved)))));
    if (d) out.push(`save and open changes ${d}`);
  });
  const end = projectDuration(p);
  for (const f of [0, Math.floor(r() * end), Math.floor(r() * end), end - 1]) if (f >= 0) attempt(`planFrame(${f})`, () => { const bad = nonFinite(planFrame(p, f)); if (bad) out.push(`planFrame(${f}) non-finite at ${bad}`); });
  attempt("sound", () => {
    for (const s of soundingClips(p, () => true)) {
      const [lo, hi] = soundSpan(s, p.fps);
      for (const t of [lo, (lo + hi) / 2, hi - 1e-4]) { const g = soundGainAt(s, p.fps, t); if (!Number.isFinite(g) || g < 0) out.push(`gain ${g} on ${s.clip.id} at ${t}`); }
    }
  });
  return out;
}

/** A callout pinned to a picture follows it, locked or not (ADR-120). An
 * empty track holds nothing to protect. */
const lockedOf = (p: Project, before: Project) => {
  const pinned = new Set(before.tracks.flatMap((t) => t.clips.filter((c) => "anchor" in c && c.anchor).map((c) => c.id)));
  return JSON.stringify(before.tracks.filter((t) => t.locked && t.clips.length).map(({ id }) => p.tracks.find((t) => t.id === id)?.clips.filter((c) => !pinned.has(c.id))));
};

interface Failure { seed: number; at: number; step: Step; what: string }

/** Run one sequence; every distinct problem found, each with its history. */
function fuzz(seed: number, steps: number, only?: string[]): { failures: Failure[]; ran: Set<string> } {
  seedIds(seed);
  const r = rng(seed);
  let p = seedProject(FPS_PRESETS[seed % FPS_PRESETS.length].label, seed % 3 === 0);
  const pool = COMMANDS.filter((c) => !SKIP.has(c.name) && (!only || only.includes(c.name)));
  const adders = pool.filter((c) => /^add_(media_clip|text|shape|color_clip)$/.test(c.name));
  const failures: Failure[] = [], ran = new Set<string>();
  for (let i = 0; i < steps; i++) {
    const n = p.tracks.reduce((k, t) => k + t.clips.length, 0);
    const cmd = n < 4 && r() < 0.7 && adders.length ? adders[Math.floor(r() * adders.length)] : pool[Math.floor(r() * pool.length)];
    if (cmd.name === "delete_clips" && r() < 0.6) continue;
    if (cmd.name === "delete_track" && r() < 0.6) continue;
    if (cmd.name === "set_project" && r() < 0.6) continue;
    const args = makeArgs(r, p, cmd.name, cmd.input);
    const step = { command: cmd.name, args };
    deepFreeze(p);
    const before = p;
    const fail = (what: string) => failures.push({ seed, at: i, step, what });
    let next: Project;
    try {
      next = pruneCompounds(runAgentCommand(p, cmd.name, args, {}));
    } catch (e) {
      // A refusal is fine; a TypeError is a crash.
      if (!(e instanceof CommandError) && /TypeError|RangeError|ReferenceError/.test((e as Error).name)) fail(`threw ${(e as Error).stack?.split("\n").slice(0, 4).join(" | ")}`);
      continue;
    }
    if (next === p) continue;
    ran.add(cmd.name);
    const found = [...problems(next), ...readers(next, r)];
    if (!["update_track", "set_project"].includes(cmd.name) && lockedOf(before, before) !== lockedOf(next, before)) found.push("edited a locked track");
    for (const w of new Set(found)) fail(w);
    // Go on from the last sound document, so one break is told once.
    if (!found.length) p = next;
  }
  return { failures, ran };
}

/** A failure's kind: its command and message without ids or numbers. */
const kindOf = (f: Failure) => `${f.step.command}${f.step.command === "edit_compound" ? `(${f.step.args.command})` : ""}: ${f.what.replace(/[a-z]+_[0-9a-f]{10}/g, "ID").replace(/-?\d+(\.\d+)?(e-?\d+)?/g, "N").slice(0, 220)}`;

const env = (k: string, d: number) => Number(process.env[k] ?? d);

it("random command sequences keep the document whole", () => {
  const kinds = new Map<string, { n: number; first: Failure }>(), ran = new Set<string>();
  for (let s = env("FROM", 1); s < env("FROM", 1) + env("SEEDS", 8); s++) {
    const o = fuzz(s, env("STEPS", 90), process.env.ONLY?.split(","));
    for (const f of o.failures) {
      const had = kinds.get(kindOf(f));
      if (had) had.n++;
      else kinds.set(kindOf(f), { n: 1, first: f });
    }
    o.ran.forEach((k) => ran.add(k));
  }
  const told = [...kinds].sort((a, b) => b[1].n - a[1].n).map(([k, { n, first: f }]) => `${n}x ${k}\n  ${f.what.slice(0, 200)}\n  seed ${f.seed} step ${f.at} ${JSON.stringify(f.step).slice(0, 400)}`);
  expect(told.join("\n")).toBe("");
  // The sequences still get somewhere: most commands took at least once.
  if (!process.env.ONLY) expect(ran.size).toBeGreaterThan(60);
}, 600_000);
