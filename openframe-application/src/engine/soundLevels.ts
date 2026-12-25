// The levels audio visualizers draw (ADR-171): the mix each listens to,
// rendered the way export renders it (mixdown.ts), measured once for the
// whole stretch it is on screen (lib/analysis/spectrum.ts) and kept until
// the sound under it changes. resolveSources asks here for every frame, so
// the preview, stills and export draw from the same numbers.

import { FINE_BANDS, finishAnalysis, FLOOR, GRID, LOOKBACK, LOUD_RATE, type SoundAnalysis } from "../lib/analysis/spectrum";
import { EXPORT_SAMPLE_RATE } from "../lib/export";
import type { Project, SoundGraphic } from "../lib/project/types";
import { planLayers, type PlanItem } from "../lib/render/plan";
import { drawnLevels, heardProject, heardSignature, heardSpan, soundSources, sourceKey } from "../lib/soundGraphic";
import { workerRequest } from "../lib/workerRequest";
import { memoryOwners } from "./memory";
import { hasSound, mixPreroll, renderMixWindow } from "./mixdown";
import { modelWorker } from "./modelWorker";

type Source = SoundGraphic["source"];

/** What a project asks for one source: `key` names the sound itself. */
interface Ask {
  key: string;
  heard: Project;
  span: [number, number];
  failed?: boolean;
}
const asks = new WeakMap<Project, Map<string, Ask>>();
function askFor(p: Project, source: Source): Ask {
  let of = asks.get(p);
  if (!of) asks.set(p, (of = new Map()));
  const id = sourceKey(source);
  let ask = of.get(id);
  if (!ask) {
    const heard = heardProject(p, source), span = heardSpan(p, source) ?? [0, 0];
    of.set(id, (ask = { key: heardSignature(p, heard, span), heard, span }));
  }
  return ask;
}

/** The newest measurements (about 0.5 MB a minute), so undoing a change of
 * volume shows the old levels at once. */
const KEEP = 6;
const measured = new Map<string, SoundAnalysis>();
/** Being measured. `keep`: an export or a still waits for it. */
const jobs = new Map<string, { result: Promise<SoundAnalysis>; stop: AbortController; keep: boolean }>();
/** For the viewer: what each source last showed, and what it waits for. */
const shown = new Map<string, SoundAnalysis>();
const live = new Map<string, string>();
memoryOwners.register(
  "sound_levels",
  () => ({ bytes: [...measured.values()].reduce((n, a) => n + a.bands.byteLength + a.loud.byteLength, 0), count: measured.size }),
  () => { for (const id of [...live.keys()]) stopLive(id); measured.clear(); shown.clear(); },
);

const managed = modelWorker("worker_sound_levels", () => new Worker(new URL("./soundLevels.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;
async function pieceMeasured(b: AudioBuffer, ends: number[], signal: AbortSignal): Promise<{ bands: Int16Array; loud: Int16Array }> {
  const go = () => managed.run("sound levels", 0, (worker, active) =>
    workerRequest<{ bands: Int16Array; loud: Int16Array }>(worker, { id: nextId++, left: b.getChannelData(0), right: b.getChannelData(1), ends, rate: b.sampleRate }, { signal: active }), signal);
  try { return await go(); }
  catch (e) {
    // Closing the project stops every worker, and an export goes on.
    if (signal.aborted || !(e instanceof DOMException && e.name === "AbortError")) throw e;
    return go();
  }
}

/** The mix is rendered in short pieces, some at a time: the browser takes
 * longer with the square of a piece's length, as every packet decoded into
 * it is a node of its graph. A minute of an MP3 took 4.0 s in pieces of 10
 * s, 1.6 s in pieces of 2 s, and 0.7 s with four of those at once. */
const PIECE_SECONDS = 2, AT_ONCE = 4;
/** Seconds of sound played into each piece first, at most.
 * ponytail: export replays a compressor's or gate's whole history
 * (mixPreroll), which would take minutes here; a drawing a decibel off in
 * a long release is not seen. Raise it if one is. */
const PREROLL = 3;
/** Milliseconds between two looks at a measurement under way. */
const PART_MS = 700;

/** The viewer's part in a measurement: the frame it shows, measured first,
 * and what to do with the numbers so far. */
interface Watch {
  near: number;
  part: (a: SoundAnalysis) => void;
}

async function measure({ heard, span: [from, to] }: Ask, signal: AbortSignal, watch?: Watch): Promise<SoundAnalysis> {
  const fps = heard.fps.num / heard.fps.den, rate = EXPORT_SAMPLE_RATE;
  const frames = hasSound(heard) ? to - from : 0;
  const bands = new Int16Array(frames * FINE_BANDS).fill(FLOOR), loud = new Int16Array(Math.ceil((frames / fps) * LOUD_RATE)).fill(FLOOR);
  const now = () => finishAnalysis({ from, frames, fps, bands, loud });
  if (!frames) return now();
  const origin = Math.floor(((from / fps) * rate) / GRID) * GRID;
  const length = PIECE_SECONDS * rate, preroll = Math.min(PREROLL, mixPreroll(heard));
  const at = watch ? (Math.max(from, Math.min(to, watch.near)) - from) / fps / PIECE_SECONDS : 0;
  const pieces = Array.from({ length: Math.ceil(frames / fps / PIECE_SECONDS) }, (_, i) => i).sort((a, b) => Math.abs(a + 0.5 - at) - Math.abs(b + 0.5 - at));
  let told = performance.now() - PART_MS;
  const work = async () => {
    for (let i = pieces.shift(); i !== undefined; i = pieces.shift()) {
      // From LOOKBACK before the piece, which its first frames read.
      const start = i * length;
      const b = await renderMixWindow(heard, (origin + start - LOOKBACK) / rate, LOOKBACK + length, rate, 2, preroll);
      signal.throwIfAborted();
      // The frames that end in it.
      const ends: number[] = [];
      let first = 0;
      for (let f = Math.max(0, Math.floor(i * PIECE_SECONDS * fps) - 1); f < frames; f++) {
        const end = Math.round(((from + f + 1) / fps) * rate) - origin - start;
        if (end > length) break;
        if (end <= 0) continue;
        if (!ends.length) first = f;
        ends.push(end);
      }
      const piece = await pieceMeasured(b, ends, signal);
      signal.throwIfAborted();
      bands.set(piece.bands, first * FINE_BANDS);
      const at = i * PIECE_SECONDS * LOUD_RATE;
      loud.set(piece.loud.subarray(0, loud.length - at), at);
      if (watch && pieces.length && performance.now() - told > PART_MS) { told = performance.now(); watch.part(now()); }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return now();
}

function analysis(ask: Ask, watch?: Watch): Promise<SoundAnalysis> {
  const have = measured.get(ask.key);
  if (have) return Promise.resolve(have);
  let job = jobs.get(ask.key);
  if (!job) {
    const stop = new AbortController();
    const result = measure(ask, stop.signal, watch).then((a) => {
      measured.set(ask.key, a);
      if (measured.size > KEEP) measured.delete(measured.keys().next().value!);
      return a;
    });
    const mine = (job = { result, stop, keep: false });
    const over = () => { if (jobs.get(ask.key) === mine) jobs.delete(ask.key); };
    result.then(over, over);
    jobs.set(ask.key, job);
  }
  if (!watch) job.keep = true;
  return job.result;
}
function stopLive(id: string) {
  const key = live.get(id);
  live.delete(id);
  const job = key === undefined ? undefined : jobs.get(key);
  if (!job || job.keep) return;
  job.stop.abort();
  jobs.delete(key!);
}

/** While a slider is dragged, only where it stops is measured. */
const SETTLE_MS = 200;

/** What the viewer draws now at frame `near`: the levels if they are
 * measured, else the last ones, with `later` called when there are more. */
function analysisNow(ask: Ask, id: string, near: number, later: () => void): SoundAnalysis | null {
  const have = measured.get(ask.key);
  if (have) {
    if (live.has(id)) stopLive(id);
    shown.set(id, have);
    return have;
  }
  if (live.get(id) !== ask.key && !ask.failed) {
    stopLive(id);
    live.set(id, ask.key);
    void new Promise((r) => setTimeout(r, shown.has(id) ? SETTLE_MS : 0)).then(async () => {
      const mine = () => live.get(id) === ask.key;
      if (!mine()) return;
      await analysis(ask, { near, part: (a) => { if (mine()) { shown.set(id, a); later(); } } }).catch((e) => {
        if (!mine()) return;
        ask.failed = true; // until the next edit
        console.warn("The sound under an audio visualizer could not be read:", e);
      });
      if (!mine()) return;
      live.delete(id);
      if (!ask.failed) later();
    });
  }
  return shown.get(id) ?? null;
}

/** Is the viewer still waiting for sound to be measured? */
export const soundPending = () => live.size > 0;

/** Measure for every visualizer of the project: an export waits here, not
 * at its first frame, and fails here when the sound cannot be read. */
export async function soundReady(p: Project): Promise<void> {
  for (const s of soundSources(p)) if (heardSpan(p, s)) await analysis(askFor(p, s));
}

/** Give each visualizer in a plan the heights it draws. Waits for the
 * sound to be measured, unless `later` takes it when it is. */
export async function loadSoundLevels(p: Project, plan: PlanItem[], later?: () => void): Promise<void> {
  await Promise.all(planLayers(plan).map(async ({ source: s }) => {
    if (s.kind !== "shape" || !s.shape.sound || s.heardAt === undefined) return;
    const sound = s.shape.sound, ask = askFor(p, sound.source);
    const a = later
      ? analysisNow(ask, sourceKey(sound.source), s.heardAt, later)
      : await analysis(ask).catch((e) => { console.warn("The sound under an audio visualizer could not be read:", e); return null; });
    s.levels = drawnLevels(sound, a, s.heardAt);
  }));
}