// build_video (ADR-158): a plan of shots (lib/videoPlan.ts) laid out as a
// timeline in one step. The voice is read first and sets the shots'
// lengths, the music is made to the length that gives, then the shots,
// moves, titles and transitions go in as one edit and the edit style
// (state/autoEdit.ts) adds captions, grade, sounds and levels.

import { clipSubjects } from "../lib/clipTemplate";
import { runCommand } from "../lib/commands";
import { headIn, headsOn, share } from "../lib/heads";
import { DEFAULT_EDIT_STYLE, EDIT_STYLES, type EditStyle } from "../lib/editStyles";
import { STYLES as MUSIC, type StyleId } from "../lib/music/styles";
import { canvasSize } from "../lib/canvas";
import { clipEnd, findClip, getAsset, mainTrack, projectDuration, updateClip } from "../lib/project/ops";
import type { Id, Project, VisualClip } from "../lib/project/types";
import { framesToSeconds, secondsToFrames } from "../lib/time";
import { planProblems, type PlanShot, shotSource, shotTimes, type VideoPlan } from "../lib/videoPlan";
import { added, applyEditStyle, dress, importOne, makeShort, openShort, openWith, pass, pushed, refuse, type ShortRequest, type StyleAnswer, styleProblems, type StyleRequest, titled } from "./autoEdit";
import { generateMusic } from "./music";
import { addSoundEffects } from "./sfx";
import { store } from "./store";
import { lookAtShots } from "./subjects";
import { voiceover } from "./tts";

const RATIOS = ["9:16", "16:9", "1:1", "4:5"];

/** Everything wrong with the plan, before anything is made. */
export function videoProblems(plan: VideoPlan): string[] {
  const p = store.document();
  const out = planProblems(plan, p);
  if (plan.style === "stack") out.push("the stack style is for one speaker over a second video: make_short or apply_edit_style");
  else out.push(...styleProblems(p, { style: plan.style, music: plan.music }));
  if (plan.ratio !== undefined && !RATIOS.includes(plan.ratio)) out.push(`ratio must be one of ${RATIOS.join(", ")}`);
  return [...new Set(out)];
}

/** The new project build_video works in (see openShort). */
export async function openVideo(plan: VideoPlan): Promise<void> {
  refuse(videoProblems(plan));
  await openWith(plan.name ?? plan.hook ?? "New video", [...plan.shots.map((s) => s.asset_id), plan.music ? plan.music.asset_id : undefined]);
}

export interface BuiltVideo extends StyleAnswer {
  project: { id: string; name: string; width: number; height: number };
  shots: { clip_id: Id; start: number; end: number; line?: string }[];
}

/** Lay the plan out in the empty project openVideo opened. */
export async function buildVideo(plan: VideoPlan): Promise<BuiltVideo> {
  return pass("Building the video", async (signal, step) => {
    const styleId = plan.style ?? DEFAULT_EDIT_STYLE, style = (EDIT_STYLES as Record<string, EditStyle>)[styleId];
    const doc = () => store.get().project;
    const notes: string[] = [];
    const [rw, rh] = (plan.ratio ?? "9:16").split(":").map(Number);
    const [width, height] = canvasSize(rw, rh, 1080);
    store.edit("Canvas", (p) => ({ ...p, width, height, canvasFixed: true, fps: { num: Math.round(plan.fps ?? 30), den: 1 } }));
    const shots: PlanShot[] = [];
    for (const [i, s] of plan.shots.entries()) {
      step(0.01 + (0.1 * i) / plan.shots.length, "Importing");
      shots.push(s.file ? { ...s, asset_id: (await importOne(s.file, signal)).id } : s);
    }
    const silent = shots.findIndex((s) => s.asset_id && getAsset(doc(), s.asset_id)?.kind === "audio");
    if (silent >= 0) throw new Error(`shots[${silent}]: ${shots[silent].file} is sound only`);

    // The voice first: its real length is what the shots are cut to.
    const spoken = shots.flatMap((s, i) => (s.line ? [i] : []));
    const said: (number | undefined)[] = shots.map(() => undefined);
    let voiceClips: Id[] = [];
    if (spoken.length) {
      step(0.12, "Reading the lines");
      const read = await voiceover(spoken.map((i) => ({ text: shots[i].line!, ...(shots[i].voice ? { voice: shots[i].voice } : {}) })), { captions: false, readAs: "social", ...(plan.voice ? { voice: plan.voice } : {}) });
      signal.throwIfAborted();
      voiceClips = read.lines.map((l) => l.voice_clip);
      read.lines.forEach((l, k) => (said[spoken[k]] = l.end - l.start));
      notes.push(...(read.notes ?? []));
    }
    const music = plan.music === false ? undefined : (plan.music ?? {});
    const musicStyle = (music?.style ?? style.music.style) as StyleId;
    const bpm = music?.bpm ?? MUSIC[musicStyle]?.bpm ?? 120;
    const times = shotTimes(shots, said, 60 / bpm);
    const end = times[times.length - 1].end;
    const card = plan.end_card && { duration: 3, ...plan.end_card };

    step(0.35, "Laying the shots");
    const clips: Id[] = [];
    store.edit("Shots", (p) => {
      clips.length = 0;
      spoken.forEach((i, k) => { p = updateClip(p, voiceClips[k], (c) => ({ ...c, start: secondsToFrames(times[i].line!, p.fps) })); });
      for (const [i, s] of shots.entries()) {
        const t = times[i], before = p, seconds = t.end - t.start, track_id = mainTrack(p).id;
        const asset = s.asset_id ? getAsset(p, s.asset_id) : undefined;
        if (!asset) p = runCommand(p, "add_color_clip", { color: s.color, start: t.start, duration: seconds, track_id });
        else {
          const from = asset.kind === "video" ? shotSource(asset, s.in ?? 0, seconds) : undefined;
          p = runCommand(p, "add_media_clip", { asset_id: asset.id, start: t.start, duration: from ? Math.min(seconds, asset.duration - from.in) : seconds, fit: s.fit ?? "fill", track_id, ...(from ? { in: from.in, volume: s.volume ?? (spoken.length || music ? 0 : 1) } : {}) });
          const [id] = added(before, p);
          if (from && from.speed < 1) p = runCommand(p, "set_speed", { clip_id: id, speed: from.speed });
          if (from?.short) notes.push(`shots[${i}] is ${from.short} s short of footage for its line: give it another shot, or a duration its file has.`);
        }
        clips.push(added(before, p)[0]);
      }
      return p;
    });
    // Footage is framed on its subject where no region says what to show.
    const looks = await lookAtShots(doc(), signal, clips.flatMap((id, i) => { const c = findClip(doc(), id)?.clip; return c && (c.type === "video" || c.type === "image") && (shots[i].fit ?? "fill") === "fill" && !shots[i].region ? [c] : []; }));
    signal.throwIfAborted();
    const mine: Id[] = [];
    store.edit("Moves, titles and transitions", (p) => {
      mine.length = 0;
      shots.forEach((s, i) => {
        const id = clips[i], t = times[i], at = (sec: number) => +sec.toFixed(4);
        const clip = () => findClip(p, id)!.clip as VisualClip;
        const last = framesToSeconds(clipEnd(clip()), p.fps);
        if (s.region) p = runCommand(p, "frame_region", { clip_id: id, region: s.region, ...(s.to_region ? { to_region: s.to_region } : {}) });
        else if (looks[id]) p = centered(p, id, looks);
        if (clip().type === "image" && !s.to_region) p = pushed(p, id, 1.06);
        if (s.callout) p = runCommand(p, "add_callout", { clip_id: id, region: s.callout, at: at(Math.min(t.start + 0.4, last - 0.2)), duration: at(Math.max(0.3, last - t.start - 0.6)) });
        if (s.title) {
          const before = p, seen = looks[id] && clip().type === "video" ? looks[id] : undefined, found = headIn(headsOn(p, [clip() as never], looks));
          const subject = found?.faces ? found : clipSubjects(p, clip() as never, seen).map((b) => share(p, b))[0];
          p = titled(p, s.title, t.start, s.color ? t.end : Math.min(t.end, t.start + 3.5), style, subject).project;
          if (p === before) notes.push(`shots[${i}]: there was no clear room for the title "${s.title}".`);
        }
        if (s.transition && s.transition !== "none") p = runCommand(p, "set_transition", { clip_id: clips[i - 1], type: s.transition, duration: 0.4 });
      });
      if (card) p = runCommand(p, "add_ad_element", { element: "end_card", start: end, duration: card.duration, headline: card.headline ?? "", subline: card.subline ?? "", cta: card.cta ?? "", url: card.url ?? "", logo: Object.keys(p.brand?.logos ?? {}).length ? "auto" : "none" });
      return p;
    });
    const sounds = shots.flatMap((s, i) => (s.sound ? [{ name: s.sound, at: times[i].start, volume: 0.35 }] : []));
    if (sounds.length) await addSoundEffects(sounds);
    signal.throwIfAborted();
    if (music && !music.asset_id) {
      step(0.45, "Making the music");
      const length = framesToSeconds(projectDuration(doc()), doc().fps), k = music.drop_at_shot, drop = k === undefined ? undefined : times[k].start;
      await generateMusic({ style: musicStyle, ending: "ring", max_nudge: shots.some((s) => s.beats !== undefined) ? 0 : 0.06, ...(shots.some((s) => s.beats !== undefined) || music.bpm ? { bpm } : {}), ...(drop !== undefined && drop > 1 ? { sections: [{ name: "build", at: 0 }, { name: "drop", at: drop }, { name: "outro", seconds: Math.max(2, Math.min(6, (length - drop) / 3)), end_at: length }] } : { length: Math.max(2, Math.min(300, length)), fx: false }) });
      signal.throwIfAborted();
      // The final chord may ring past the last frame: the video ends with the picture.
      store.edit("Music", (p) => {
        const stop = secondsToFrames(length, p.fps);
        return p.tracks.filter((t) => t.role === "music" || t.name === "Music").flatMap((t) => t.clips).reduce((q, c) => (clipEnd(c) > stop && c.start < stop ? updateClip(q, c.id, (x) => ({ ...x, duration: stop - x.start })) : q), p);
      });
    }
    const done = await dress({ style: styleId, hook: plan.hook, highlight_words: plan.highlight_words, captions: plan.captions, sounds: plan.sounds, punch: false, loudness: plan.loudness, music: music?.asset_id ? { asset_id: music.asset_id } : music ? undefined : false }, signal, (n, text) => step(0.5 + n / 2, text));
    const p = doc();
    return {
      project: { id: p.id, name: p.name, width: p.width, height: p.height },
      shots: clips.map((clip_id, i) => ({ clip_id, start: +times[i].start.toFixed(2), end: +times[i].end.toFixed(2), ...(shots[i].line ? { line: shots[i].line } : {}) })),
      ...done,
      notes: [...notes, ...done.notes],
    };
  });
}

/** A filled shot moved sideways (or up and down) so its subject is in the
 * middle, as far as the picture reaches. */
function centered(p: Project, id: Id, looks: Awaited<ReturnType<typeof lookAtShots>>): Project {
  const c = findClip(p, id)!.clip as VisualClip;
  const boxes = clipSubjects(p, { ...c, transform: { ...c.transform, scale: 1 } } as never, looks[id]).map((b) => share(p, b));
  const asset = "assetId" in c ? getAsset(p, c.assetId) : undefined;
  if (!boxes.length || !asset?.width || !asset.height) return p;
  const mean = (f: (b: (typeof boxes)[number]) => number) => boxes.reduce((n, b) => n + f(b), 0) / boxes.length;
  const fit = Math.min(p.width / asset.width, p.height / asset.height);
  const move = (center: number, size: number) => {
    const room = Math.max(0, size - 1) / 2;
    return +Math.max(-room, Math.min(room, -(center - 0.5) * c.transform.scale)).toFixed(5);
  };
  const x = move(mean((b) => (b.left + b.right) / 2), (asset.width * fit * c.transform.scale) / p.width);
  const y = move(mean((b) => (b.top + b.bottom) / 2), (asset.height * fit * c.transform.scale) / p.height);
  return updateClip(p, id, (q) => ({ ...q, transform: { ...(q as VisualClip).transform, x, y } }) as VisualClip);
}

/** The three one-call tools as the MCP host runs them: `opening` checks the
 * request and opens the project it works in, and does nothing else. */
export async function autoEditTool(tool: "make_short" | "build_video" | "apply_edit_style", args: Record<string, unknown>, opening = false): Promise<unknown> {
  if (tool === "apply_edit_style") return applyEditStyle(args as StyleRequest);
  if (tool === "make_short") return opening ? openShort(args as ShortRequest) : makeShort(args as ShortRequest);
  const { dry_run, ...plan } = args as unknown as VideoPlan & { dry_run?: boolean };
  if (dry_run) {
    const problems = videoProblems(plan);
    return problems.length ? { ok: false, problems } : { ok: true, shots: plan.shots.length, note: "The plan is sound: call again without dry_run to make it." };
  }
  return opening ? openVideo(plan) : buildVideo(plan);
}
