// What happens when a library card (text preset, effect, filter,
// transition) is clicked or dropped. CapCut's rules: an effect or filter
// dropped on a clip attaches to that clip; dropped on empty timeline (or
// added with nothing selected) it becomes its own layer clip that affects
// everything below for its duration. A drop (`at` given) always acts where
// it lands, never on the selection, so it does what its preview shows.

import { crossfadeJoin, newCrossfade } from "../lib/crossfadeJoin";
import { edit } from "./actions";
import { prefsStore } from "./prefs";
import { player } from "../engine/player";
import { effectDefaults, FILTERS, TRANSITIONS } from "../lib/catalog";
import { createAdjustmentClip, createColorClip, createTextClip, createTrack, uid } from "../lib/project/defaults";
import * as ops from "../lib/project/ops";
import { animationSpan, placeOnTop, revealSpan } from "../lib/overlays";
import type { Clip, Id, Project, TextClip, TextStyle, Track } from "../lib/project/types";
import { addTemplate, TEXT_TEMPLATES, wordArtStyle } from "../lib/templates";
import { framesToSeconds, secondsToFrames, type Rational } from "../lib/time";
import { shrinkToLines, titleSpot } from "../lib/titleSpot";
import { cutNeighbors, splitEdit } from "../lib/project/splitEdit";
import { COUNTER_TOKEN } from "../lib/counter";
import { showInspectorTab } from "./inspectorTab";
import { footageUnder, underPoint } from "../lib/anchors";
import { commandSounds, runCommand } from "../lib/commands";
import { ELEMENT_CARDS } from "../lib/elementCards";
import type { SoundLook } from "../lib/shapes";
import { projectWork } from "./projectWork";
import { soundFiles } from "./sfx";
import { store } from "./store";
import { sayRefused } from "./lockNotice";
import { toast } from "./toast";

export interface TextPreset {
  label: string;
  text: string;
  style: Partial<TextStyle>;
  y?: number;
  anim?: string;
}

export const TEXT_PRESETS: Record<string, TextPreset> = {
  default: { label: "Default text", text: "Default text", style: {} },
  title: { label: "Title", text: "Your title", style: { size: 150, bold: true, letterSpacing: 2 }, anim: "rise" },
  subtitle: {
    label: "Lower third",
    text: "Name Surname",
    style: { size: 64, bold: true, background: { color: "#000000cc", padding: 18, radius: 8 } },
    y: 0.32,
    anim: "slideRight",
  },
  outline: { label: "Outline", text: "OUTLINE", style: { size: 140, bold: true, color: "#ffffff", stroke: { color: "#000000", width: 8 } } },
  neon: { label: "Neon", text: "Neon glow", style: { size: 120, color: "#7df9ff", shadow: { color: "#00e5ff", blur: 28, x: 0, y: 0 } } },
  caption: {
    label: "Caption",
    text: "Words people say",
    style: { size: 70, bold: true, stroke: { color: "#000000", width: 6 } },
    y: 0.36,
  },
  quote: { label: "Quote", text: "“A line worth quoting”", style: { size: 84, italic: true, font: "Georgia" } },
  label: { label: "Label", text: "NEW", style: { size: 56, bold: true, color: "#111111", background: { color: "#ffd84d", padding: 14, radius: 999 } } },
};

const visualSelection = (p: Project): Clip[] =>
  store.get().selection
    .map((id) => ops.findClip(p, id)?.clip)
    .filter((c): c is Clip => !!c && c.type !== "audio");

/** Seconds a new title, effect, filter or adjustment layer lasts. */
export const layerSeconds = () => prefsStore.get().layerSeconds;
/** Seconds a new transition lasts (shorter when a clip beside it is). */
export const transitionSeconds = () => prefsStore.get().transitionSeconds;
export const audioCrossfadeSeconds = () => prefsStore.get().audioCrossfadeSeconds;

/** A new top video track (CapCut stacks the newest layer on top), under
 * the captions (ADR-121): an effect layer over them would blur them too. */
function topTrack(p: Project, name: string): [Project, Id] {
  const t = createTrack("video", name);
  return [ops.addTrack(p, t), t.id];
}

/** The clip a preset adds; the library card's preview renders this same
 * clip. On a canvas it takes that canvas's size, wrap and height
 * (lib/titleSpot.ts). */
export function presetClip(preset: TextPreset, start: number, fps: Rational, canvas?: { width: number; height: number }): TextClip {
  const { style, y } = canvas ? titleSpot(canvas, preset.style, preset.y) : { style: preset.style, y: preset.y ?? 0 };
  const clip = createTextClip(preset.text, start, secondsToFrames(layerSeconds(), fps), style);
  return {
    ...clip,
    transform: { ...clip.transform, y },
    ...(preset.anim ? { animIn: { type: preset.anim, duration: secondsToFrames(0.5, fps) } } : {}),
  };
}

/** A text preset added at `at`, above whatever shows then, like stickers
 * and templates. Pure: the timeline's drop preview runs it too. */
export function placeTextPreset(p: Project, key: string, at: number): { project: Project; clipId: Id } | null {
  const preset = TEXT_PRESETS[key];
  if (!preset) return null;
  const clip = shrinkToLines(p, presetClip(preset, at, p.fps, p));
  return { project: placeOnTop(p, clip, "Text"), clipId: clip.id };
}

export function addTextPreset(key: string, at?: number) {
  const preset = TEXT_PRESETS[key];
  if (!preset) return;
  const f = at ?? store.get().playhead;
  let id = "";
  store.edit(`Add ${preset.label.toLowerCase()}`, (p0) => {
    const r = placeTextPreset(p0, key, f)!;
    id = r.clipId;
    return r.project;
  });
  store.select([id]);
  revealAdded([id]);
}

/**
 * UX-15: a title added at the playhead starts on the first frame of its In
 * animation, where nothing shows yet. Play the animation once, silently,
 * then restore the playhead; reduced motion skips the preview. Leaves playback, and
 * a playhead the clips already show at, alone.
 */
export function revealAdded(ids: Id[]) {
  const s = store.get();
  if (s.playing) return;
  const clips = ids.map((id) => ops.findClip(s.project, id)?.clip).filter((c): c is Clip => !!c);
  const span = revealSpan(clips, s.playhead);
  if (!span) return;
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  player.preview(span.from, span.to);
}

/**
 * CapCut's preview on pick: an animation chosen in the Animation tab plays
 * once in the viewer, silently, over the clip's In, Out or one loop cycle
 * (animationSpan), and stops where that ends. Playback, if any, gives way
 * to it, as to any transport command. With reduced motion nothing plays;
 * the playhead goes to where the clip shows settled.
 */
export function previewAnimation(id: Id, slot: "in" | "out" | "loop") {
  const clip = ops.findClip(store.get().project, id)?.clip;
  const span = clip && animationSpan(clip, slot);
  if (!span) return;
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) store.seek(slot === "out" ? span.from : span.to);
  else player.preview(span.from, span.to);
}

/** Text tab cards a command makes (add_counter, add_credits,
 * add_progress_bar) rather than a template. */
export const MADE_TEXT: Record<string, { label: string; make: (p: Project, start: number) => Project }> = {
  counter: {
    label: "Counter",
    make: (p, start) => {
      const { style, y } = titleSpot(p, { size: 170, bold: true });
      return runCommand(p, "add_counter", { text: COUNTER_TOKEN, from: 0, to: 100, start, duration: layerSeconds(), y, style: { size: style.size, bold: true, ...(style.maxWidth ? { maxWidth: style.maxWidth } : {}) } });
    },
  },
  credits: { label: "Credits", make: (p, start) => runCommand(p, "add_credits", { text: "Directed by\nYour name\n\nEdited by\nYour name\n\nThank you for watching", start }) },
  progress: { label: "Progress bar", make: (p) => runCommand(p, "add_progress_bar", {}) },
};

/** One of them on a project at a frame, and the clips it added. Pure: the
 * card's preview and the timeline's drop preview run it too. */
export function madeText(p: Project, key: string, at: number): { project: Project; clipIds: Id[] } | null {
  const made = MADE_TEXT[key];
  if (!made) return null;
  const had = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const project = made.make(p, framesToSeconds(at, p.fps));
  return { project, clipIds: project.tracks.flatMap((t) => t.clips.map((c) => c.id)).filter((id) => !had.has(id)) };
}

/** A word art or title template from the Text tab. Word art restyles text
 * when there is some to restyle — the text clip it was dropped on, or the
 * selected text clips on a click — as CapCut's text Effects do; otherwise
 * it, like every template, adds its clips at `at` (default: the playhead). */
export function applyTemplate(key: string, at?: number, clipId?: Id) {
  const t = TEXT_TEMPLATES[key];
  const s = store.get();
  if (!t) {
    const made = MADE_TEXT[key];
    if (!made) return;
    let ids: Id[] = [];
    try {
      store.edit(`Add ${made.label.toLowerCase()}`, (p) => {
        const r = madeText(p, key, at ?? s.playhead)!;
        ids = r.clipIds;
        return r.project;
      });
    } catch (e) {
      sayRefused(e, "Add your video first, then the progress bar");
      return;
    }
    store.select(ids);
    return;
  }
  if (t.category === "Word art") {
    const ids = clipId ? [clipId] : at === undefined ? s.selection : [];
    const texts = ids.map((id) => ops.findClip(s.project, id)?.clip).filter((c): c is TextClip => c?.type === "text");
    if (texts.length) {
      store.edit(`${t.label} style`, (p) => texts.reduce((q, c) => ops.updateClip(q, c.id, (x) => (x.type === "text" ? { ...x, style: wordArtStyle(x.style, t) } : x)), p));
      return;
    }
  }
  let ids: Id[] = [];
  store.edit(`Add ${t.label.toLowerCase()}`, (p) => {
    const r = addTemplate(p, t, at ?? s.playhead);
    ids = r.clipIds;
    return r.project;
  });
  store.select(ids);
  revealAdded(ids);
}

/** The clips an effect or filter attaches to: `clipId` when it was dropped
 * on one, the selection on a click, none for a drop on empty timeline. */
const attachTargets = (p: Project, clipId?: Id, at?: number): Clip[] =>
  clipId ? [ops.findClip(p, clipId)?.clip].filter((c): c is Clip => !!c && c.type !== "audio") : at === undefined ? visualSelection(p) : [];

/** Attach an effect to `clipId`, or to the selection, or add it as a layer. */
export function applyEffect(type: string, clipId?: Id, at?: number) {
  const s = store.get();
  const targets = attachTargets(s.project, clipId, at);
  if (targets.length) {
    store.edit("Add effect", (p) => {
      for (const c of targets) {
        p = ops.updateClip(p, c.id, (x) =>
          "effects" in x ? ({ ...x, effects: [...x.effects, { id: uid("fx"), type, enabled: true, params: effectDefaults(type) }] } as Clip) : x,
        );
      }
      return p;
    });
    if (targets.length === 1) showEffect(targets[0].id);
    return;
  }
  const f = at ?? s.playhead;
  let id = "";
  store.edit("Add effect layer", (p0) => {
    const [p, tid] = topTrack(p0, "Effect");
    const clip = { ...createAdjustmentClip(f, secondsToFrames(layerSeconds(), p.fps)), effects: [{ id: uid("fx"), type, enabled: true, params: effectDefaults(type) }] };
    id = clip.id;
    return ops.addClip(p, tid, clip);
  });
  showEffect(id);
}

/** Select a clip and open its Effects tab at the effect just added. */
function showEffect(id: Id) {
  if (store.get().selection.join() !== id) store.select([id]);
  const c = ops.findClip(store.get().project, id)?.clip;
  if (c && "effects" in c) showInspectorTab("effects", c.effects.at(-1)?.id);
}

export function applyFilter(type: string, clipId?: Id, at?: number) {
  if (!FILTERS[type]) return;
  const s = store.get();
  const targets = attachTargets(s.project, clipId, at);
  if (targets.length) {
    store.edit("Apply filter", (p) => {
      for (const c of targets) p = ops.updateClip(p, c.id, (x) => ("adjust" in x ? ({ ...x, filter: { type, intensity: 1 } } as Clip) : x));
      return p;
    });
    return;
  }
  const f = at ?? s.playhead;
  let id = "";
  store.edit("Add filter layer", (p0) => {
    const [p, tid] = topTrack(p0, "Filter");
    const clip = { ...createAdjustmentClip(f, secondsToFrames(layerSeconds(), p.fps)), filter: { type, intensity: 1 } };
    id = clip.id;
    return ops.addClip(p, tid, clip);
  });
  store.select([id]);
}

/** Crossfade a touching audio join using the preferred audio length,
 * capped to its handles. The clip menu can toggle an existing one off. */
export function crossfadeInto(clipId: Id, toggle: boolean): boolean {
  const join = crossfadeJoin(store.get().project, clipId);
  if (!join) return false;
  const off = toggle && join.plays > 0;
  if (!off && join.why) {
    toast(join.why, "error");
    return false;
  }
  const seconds = off ? 0 : newCrossfade(join, audioCrossfadeSeconds());
  try {
    edit(seconds ? "Crossfade" : "Remove crossfade", (p) => runCommand(p, "set_crossfade", { clip_id: clipId, seconds }));
    return true;
  } catch (err) {
    sayRefused(err, (err as Error).message);
    return false;
  }
}

/** How far a J or L cut made from the clip menu moves the sound: the
 * middle of the 0.3 to 1 s editors use. */
const SPLIT_EDIT_SECONDS = 0.5;

/** A J cut (the next clip's sound starts first) or an L cut (this clip's
 * runs on) where a clip meets the next (jl_cut). */
export function splitEditCut(clipId: Id, kind: "J" | "L") {
  const by = kind === "L" ? SPLIT_EDIT_SECONDS : -SPLIT_EDIT_SECONDS;
  const p = store.get().project, pair = cutNeighbors(p, clipId, "end");
  if (typeof pair === "string") return;
  try {
    const r = splitEdit(p, pair[0].id, pair[1].id, Math.sign(by) * secondsToFrames(SPLIT_EDIT_SECONDS, p.fps));
    if (r.at === r.cut) return void toast(kind === "L" ? "This clip's sound has nothing after the cut to run on with: trim its end first" : "The next clip's sound has nothing before the cut to start with: trim its start first", "error");
    edit(`${kind} cut`, (q) => runCommand(q, "jl_cut", { clip_id: clipId, by }));
  } catch (e) {
    sayRefused(e, `Both clips need sound of their own for ${kind === "J" ? "a J" : "an L"} cut`);
  }
}

/** Put a transition on a cut: the one after `clipId`, or on a click (not
 * `dropped`) the selected clip's or the one nearest the playhead on the
 * main track. */
export function applyTransition(type: string, clipId?: Id, dropped = false) {
  if (!TRANSITIONS[type]) return;
  const s = store.get();
  const p = s.project;
  let left: Clip | undefined;
  if (clipId) left = ops.findClip(p, clipId)?.clip;
  else if (!dropped) {
    const sel = s.selection.length === 1 ? ops.findClip(p, s.selection[0]) : null;
    const cutsOn = ({ clips }: Track) => clips.filter((c, i) => clips[i + 1]?.start === ops.clipEnd(c));
    let cuts = cutsOn(sel?.track ?? ops.mainTrack(p));
    // The song under the shots, or a title over them, has no cut of its own.
    if (!cuts.length) cuts = cutsOn(ops.mainTrack(p));
    left = sel && cuts.includes(sel.clip) ? sel.clip : cuts.sort((a, b) => Math.abs(a.start + a.duration - s.playhead) - Math.abs(b.start + b.duration - s.playhead))[0];
  }
  if (!left) {
    toast("Transitions go between two touching clips — add another clip first");
    return;
  }
  if (left.type === "audio") {
    if (crossfadeInto(left.id, false)) store.select([left.id]);
    return;
  }
  const before = store.get().project;
  store.edit(`Add ${TRANSITIONS[type].label.toLowerCase()}`, (q) => ops.setTransition(q, left!.id, { type, duration: secondsToFrames(TRANSITIONS[type].seconds ?? transitionSeconds(), q.fps) }));
  if (store.get().project === before) toast("Transitions go between two touching clips on the same track");
  else {
    store.select([left.id]);
    store.set({ transitionEdit: left.id });
  }
}

/** CapCut's "Custom adjustment": an empty adjustment layer at the playhead. */
/** A solid color layer (CapCut's color background) on a new top track at
 * the playhead, white until its Color is set. */
export function addColorLayer(at?: number) {
  const f = at ?? store.get().playhead;
  let id = "";
  store.edit("Add solid color", (p0) => {
    const [p, tid] = topTrack(p0, "Color");
    const clip = createColorClip("#ffffff", f, secondsToFrames(layerSeconds(), p.fps));
    id = clip.id;
    return ops.addClip(p, tid, clip);
  });
  store.select([id]);
}

/** A callout (ADR-120) on the video or picture under the playhead: a
 * rounded ring around the middle of what the viewer shows, the rest
 * dimmed, both pinned to that clip. The ring is selected, to be dragged
 * onto what it points at (its hole goes with it) and sized in Shape. */
export function addCalloutLayer(at?: number) {
  const s = store.get(), f = at ?? s.playhead, p = s.project;
  const shot = footageUnder(p, f);
  if (!shot) return void toast("Move the playhead over a video or picture to point at");
  // A box an eighth of the frame high around the canvas center, in the
  // picture's own fractions, kept inside it.
  const r = underPoint(p, shot, f, 0, 0, (0.16 * p.height) / p.width, 0.125);
  const w = Math.min(1, r.w), h = Math.min(1, r.h);
  const region = { x: Math.min(1 - w, Math.max(0, r.x - w / 2)), y: Math.min(1 - h, Math.max(0, r.y - h / 2)), w, h };
  let ring = "";
  try {
    store.edit("Add callout", (q) => {
      const next = runCommand(q, "add_callout", { clip_id: shot.id, region, at: framesToSeconds(f, q.fps), duration: 2 });
      ring = next.tracks.flatMap((t) => t.clips).find((c) => c.name === "Callout" && !ops.findClip(q, c.id))?.id ?? "";
      return next;
    });
  } catch (e) {
    return sayRefused(e, e instanceof Error ? e.message : String(e));
  }
  if (ring) store.select([ring]);
}

/** How long an audio visualizer added at `at` lasts: to the end of what is
 * there, else as any layer. */
export function visualizerFrames(p: Project, at: number): number {
  const rest = ops.projectDuration(p) - at;
  return rest > 0 ? rest : secondsToFrames(layerSeconds(), p.fps);
}

/** An audio visualizer (ADR-171) from the playhead or a drop on. A ring
 * added from the library with one picture selected goes around it. */
export function addVisualizer(look: SoundLook, at?: number) {
  const s = store.get(), f = at ?? s.playhead, picked = visualSelection(s.project);
  const picture = look === "ring" && at === undefined && picked.length === 1 && (picked[0].type === "image" || picked[0].type === "video") ? picked[0] : undefined;
  let id = "";
  try {
    edit("Add audio visualizer", (p) => {
      const when = { start: framesToSeconds(f, p.fps), duration: framesToSeconds(visualizerFrames(p, f), p.fps) };
      const next = runCommand(p, "add_audio_visualizer", { look, ...(picture ? { around_clip_id: picture.id } : when) });
      id = next.tracks.flatMap((t) => t.clips).find((c) => !ops.findClip(p, c.id))?.id ?? "";
      return next;
    });
  } catch (e) {
    return sayRefused(e, e instanceof Error ? e.message : String(e));
  }
  if (!id) return;
  store.select([id]);
  revealAdded([id]);
}

/** A short-form element (ADR-154) at the playhead or a drop, with its
 * sample words, as its command adds it: a name card freezes the video
 * there, a before and after wipes from the selected clip to the other one
 * selected, or to the next on its track. Its clips come selected. */
export async function addElement(id: string, at?: number) {
  const card = ELEMENT_CARDS[id];
  if (!card) return;
  const s = store.get(), f = at ?? s.playhead, p = s.project;
  let args: Record<string, unknown> = { ...card.args, start: framesToSeconds(f, p.fps) };
  if (id === "name_card") {
    const shot = footageUnder(p, f);
    if (shot?.type !== "video") return void toast("Move the playhead over a video to freeze");
    args = { ...card.args, clip_id: shot.id, at: args.start };
  } else if (id === "before_after") {
    const shots = visualSelection(p).filter((c) => c.type === "video" || c.type === "image").sort((a, b) => a.start - b.start);
    const before = shots[0] ?? footageUnder(p, f);
    const after = shots[1] ?? (before && ops.findClip(p, before.id)?.track.clips.find((c) => c.start === ops.clipEnd(before)));
    if (!before || !after) return void toast("Select the before clip and the after clip first");
    args = { before: before.id, after: after.id };
  }
  const signal = projectWork.capture();
  try {
    const { add, done } = await soundFiles(commandSounds(card.command, args));
    signal.throwIfAborted();
    const had = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
    edit(`Add ${card.label.toLowerCase()}`, (q) => runCommand(add(q), card.command, args));
    done();
    const ids = store.get().project.tracks.flatMap((t) => t.clips).filter((c) => !had.has(c.id) && c.type !== "audio" && c.group).map((c) => c.id);
    store.select(ids);
    revealAdded(ids);
  } catch (e) {
    if (!signal.aborted) sayRefused(e, e instanceof Error ? e.message : String(e));
  }
}

export function addAdjustmentLayer(at?: number) {
  const f = at ?? store.get().playhead;
  let id = "";
  store.edit("Add adjustment layer", (p0) => {
    const [p, tid] = topTrack(p0, "Adjustment");
    const clip = createAdjustmentClip(f, secondsToFrames(layerSeconds(), p.fps));
    id = clip.id;
    return ops.addClip(p, tid, clip);
  });
  store.select([id]);
}
