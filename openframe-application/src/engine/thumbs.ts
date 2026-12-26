import { ByteLru, oneIn } from "../lib/memory";
import { memoryOwners, MiB, onGpuLost, trackCache } from "./memory";
import { sourceForPurpose } from "./playbackProxies";
// Thumbnails and waveforms, generated in the background after import, held
// for the session and kept on this computer for the next one. At most two
// files decode at once, and pictures only while nothing plays: two 4K files
// took a third of the viewer's frames for minutes, every time a project
// opened. Results arrive progressively: the timeline repaints as each batch
// lands.
//
// Separate mediabunny Inputs are used here (not the playback ones), so a
// thumbnail scan never moves a playback decoder.

import { ALL_FORMATS, AudioSampleSink, CanvasSink, EncodedPacketSink, Input } from "mediabunny";
import { coverAt, fillCovers, hidingName, type Cover } from "../lib/hideFaces";
import type { Asset } from "../lib/project/types";
import { platform } from "../platform";
import { store } from "../state/store";
import { borrowImage, mediaOrigin, soundOrigin } from "./media";

export interface Filmstrip {
  /** Seconds between thumbnails. */
  step: number;
  /** Thumbnail i stands for source time i * step. Missing until decoded. */
  frames: (ImageBitmap | undefined)[];
  /** The source second of the frame each is, up to an eighth of a step off. */
  times: number[];
  aspect: number;
}

export interface Peaks {
  /** Max absolute amplitude per bucket, 0..1, all channels mixed. */
  data: Float32Array;
  /** Buckets per second of source. */
  rate: number;
}

const THUMB_H = 96;
const PEAK_RATE = 100;

const started = new Set<string>();
/** 8 MB a file at full detail; past 24 files each holds fewer pictures. */
const STRIPS = 192 * MiB;
const strips = new ByteLru<string, Filmstrip>(STRIPS, (strip, src) => { strip.frames.forEach(f => f?.close()); started.delete(src); });
const peaks = new ByteLru<string, Peaks>(16 * MiB, (_peaks, src) => { started.delete(src); });
/** A file's picture and its source second; under a hiding's name too, covered. */
const posters = new ByteLru<string, { url: string; at: number }>(8 * MiB, ({ url }) => URL.revokeObjectURL(url));
const covering = new Set<string>();
trackCache("filmstrips", strips); trackCache("waveform_peaks", peaks); trackCache("posters", posters);
let session = new AbortController();
const stopJobs = () => { session.abort(); session = new AbortController(); queue.length = 0; started.clear(); };
memoryOwners.register("thumbnail_jobs", () => ({ bytes: 0, count: active + queue.length }), stopJobs);
onGpuLost(() => { stopJobs(); strips.clear(); bump(); });

let version = 0;
const listeners = new Set<() => void>();
const bump = () => {
  version++;
  for (const l of listeners) l();
};
/** Repaint what shows thumbnails: compound clips' strips arrive this way. */
export const notifyThumbs = bump;
export const thumbs = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  version: () => version,
  strip: (a: Asset) => { const strip = strips.get(sourceForPurpose(a, "filmstrip")) ?? strips.get(a.proxy ?? a.src); if (!strip) prepare(a); return strip; },
  peaks: (a: Asset) => { const peak = peaks.get(a.proxy ?? a.src); if (!peak) prepare(a); return peak; },
  /** A file's picture, with its faces covered: not there until it is. */
  poster(a: Asset): string | undefined {
    const bare = posters.get(a.src), cover = bare && coverAt(a.hideFaces, bare.at);
    if (!bare || !cover) return bare?.url;
    const key = `${a.src} ${hidingName(a.hideFaces)}`, had = posters.get(key);
    if (!had && !covering.has(key)) {
      covering.add(key);
      const img = new Image(), { signal } = session;
      img.src = bare.url;
      void img.decode().then(() => setPoster(key, img, bare.at, signal, cover)).then(bump, () => undefined).finally(() => covering.delete(key));
    }
    return had?.url;
  },
};

// ---- job queue -------------------------------------------------------------------

const queue: (() => Promise<void>)[] = [];
let active = 0;
/** Waveforms go `first`: they take a moment, and pictures of a 4K file many. */
function enqueue(job: () => Promise<void>, first = false) {
  if (first) queue.unshift(job);
  else queue.push(job);
  pump();
}
function pump() {
  while (active < 2 && queue.length) {
    const job = queue.shift()!;
    active++;
    void job()
      // Canceling a job disposes its input, which mediabunny reports as InputDisposedError.
      .catch((e) => { if (!(e instanceof Error && (e.name === "AbortError" || e.name === "InputDisposedError"))) console.warn("thumbnail job failed:", e); })
      .finally(() => {
        active--;
        pump();
      });
  }
}

/** Resolves once nothing plays. */
async function quiet(signal: AbortSignal) {
  while (store.get().playing) {
    await new Promise((r) => setTimeout(r, 250));
    signal.throwIfAborted();
  }
}
async function* whenQuiet(times: number[], signal: AbortSignal, near?: (t: number) => Promise<number>) {
  for (const t of times) {
    await quiet(signal);
    yield near ? await near(t) : t;
  }
}

// ---- kept between sessions -------------------------------------------------------

/** ponytail: past this many the oldest go, whatever their size (about 300 KB
 * a file) or use. Count bytes if someone's cache grows past a few hundred MB. */
const KEPT = 600;
const cache = () => caches.open("timeline-thumbs");
/** A file replaced by another under the same name is a new file. */
const keyOf = (a: Asset, what: "strip" | "peaks") => `https://kept.invalid/${what}?${encodeURIComponent(JSON.stringify([a.src, a.size, a.duration]))}`;

async function kept<T>(a: Asset, what: "strip" | "peaks"): Promise<{ about: T; body: Response } | null> {
  try {
    const body = await (await cache()).match(keyOf(a, what));
    return body ? { about: JSON.parse(body.headers.get("x-about")!) as T, body } : null;
  } catch {
    return null; // no such storage here (a private window): made again
  }
}
async function keep(a: Asset, what: "strip" | "peaks", about: object, body: BodyInit) {
  try {
    const c = await cache();
    await c.put(keyOf(a, what), new Response(body, { headers: { "x-about": JSON.stringify(about) } }));
    for (const old of (await c.keys()).slice(0, -KEPT)) await c.delete(old);
  } catch {
    // Kept for this session only.
  }
}

/** A strip as one picture: its thumbnails in rows of COLUMNS, then the poster. */
interface Sheet { step: number; aspect: number; width: number; count: number; missing: number[]; times: number[]; posterAt: number }
const COLUMNS = 12;
const cellOf = (i: number, width: number) => [(i % COLUMNS) * width, Math.floor(i / COLUMNS) * THUMB_H] as const;

async function keepStrip(asset: Asset, strip: Filmstrip, width: number, poster: ImageBitmap, posterAt: number) {
  const count = strip.frames.length, c = new OffscreenCanvas(COLUMNS * width, (Math.floor(count / COLUMNS) + 1) * THUMB_H), g = c.getContext("2d")!;
  [...strip.frames, poster].forEach((f, i) => f && g.drawImage(f, ...cellOf(i, width)));
  const sheet: Sheet = { step: strip.step, aspect: strip.aspect, width, count, missing: strip.frames.flatMap((f, i) => (f ? [] : [i])), times: strip.times, posterAt };
  await keep(asset, "strip", sheet, await c.convertToBlob({ type: "image/jpeg", quality: 0.8 }));
}

/** One in how many of a file's thumbnails to hold, so every file has a strip. */
const strideFor = (count: number, width: number) =>
  oneIn(count, width * THUMB_H * 4, store.get().project.assets.filter((a) => a.kind === "video").length, STRIPS);

/** The strip kept for a file, put back; false when there is none. */
async function keptStrip(asset: Asset, src: string, signal: AbortSignal): Promise<boolean> {
  const had = await kept<Sheet>(asset, "strip");
  if (!had) return false;
  const { step, aspect, width, count, missing, times, posterAt } = had.about;
  // One kept before the frames' own times were (ADR-183) is made again.
  if (!times) return false;
  const sheet = await createImageBitmap(await had.body.blob()).catch(() => null);
  if (!sheet) return false;
  const cell = (i: number) => createImageBitmap(sheet, ...cellOf(i, width), width, THUMB_H);
  const poster = await cell(count), k = strideFor(count, width);
  await setPoster(asset.src, poster, posterAt, signal);
  poster.close();
  const frames = await Promise.all(Array.from({ length: Math.ceil(count / k) }, (_, i) => (missing.includes(i * k) ? undefined : cell(i * k))));
  sheet.close();
  if (signal.aborted) { frames.forEach((f) => f?.close()); return true; }
  strips.set(src, { step: step * k, aspect, frames, times: times.filter((_, i) => i % k === 0) }, frames.length * width * THUMB_H * 4);
  bump();
  return true;
}

/** Start generating everything an asset needs. Idempotent. */
export function prepare(asset: Asset) {
  const src = sourceForPurpose(asset, "thumbnail");
  if (started.has(src)) return;
  started.add(src);
  const signal = session.signal;
  if (asset.kind === "image") {
    enqueue(async () => {
      signal.throwIfAborted();
      const h = THUMB_H;
      const w = Math.max(1, Math.min(512, Math.round(((asset.width ?? 1) / (asset.height ?? 1)) * h)));
      const times: number[] = [], small = await smallImage(asset, 0, w, h, signal, times);
      const frames = [small];
      let published = false;
      try {
        const step = asset.animated ? asset.duration / 20 : Infinity;
        if (asset.animated) for (let i = 1; i < 20; i++) frames.push(await smallImage(asset, i * step, w, h, signal, times));
        if (signal.aborted) return;
        await setPoster(asset.src, small, 0, signal);
        if (signal.aborted) return;
        strips.set(src, { step, frames, times, aspect: w / h }, frames.length * w * h * 4);
        published = true;
        bump();
      } finally { if (!published) frames.forEach(f => f.close()); }
    });
    return;
  }
  if (asset.hasVideo && asset.kind === "video") enqueue(() => makeStrip(asset, src, signal));
  if (asset.hasAudio) enqueue(() => makePeaks(asset, asset.proxy ?? asset.src, signal), true);
}

async function smallImage(asset: Asset, time: number, width: number, height: number, signal: AbortSignal, times: number[]) {
  const borrowed = await borrowImage(asset, time);
  times.push(borrowed.at);
  try { signal.throwIfAborted(); return await createImageBitmap(borrowed.value, { resizeHeight: height, resizeWidth: width, resizeQuality: "medium" }); }
  finally { borrowed.release(); }
}

async function setPoster(src: string, bmp: ImageBitmap | HTMLImageElement, at: number, signal: AbortSignal, cover?: Cover): Promise<void> {
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d")!;
  g.drawImage(bmp, 0, 0);
  fillCovers(g, 0, 0, c.width, c.height, cover);
  const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  if (!signal.aborted) posters.set(src, { url: URL.createObjectURL(blob), at }, blob.size);
}

async function makeStrip(asset: Asset, src: string, signal: AbortSignal) {
  signal.throwIfAborted();
  if (await keptStrip(asset, src, signal)) return;
  await quiet(signal);
  const input = new Input({ source: await platform.sourceFor(src), formats: ALL_FORMATS });
  const abort = () => input.dispose();
  signal.addEventListener("abort", abort, { once: true });
  let poster: ImageBitmap | null = null, posterAt = 0;
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return;
    const start = await mediaOrigin(track, await input.getPrimaryAudioTrack());
    const duration = asset.duration || (await input.computeDuration());
    const aspect = (await track.getDisplayWidth()) / (await track.getDisplayHeight());
    // At most ~120 thumbnails per file; the timeline picks the nearest.
    const step = Math.max(0.5, duration / 120);
    const count = Math.max(1, Math.ceil(duration / step));
    const strip: Filmstrip = { step, frames: new Array(count), times: Array.from({ length: count }, (_, i) => i * step), aspect };
    signal.throwIfAborted();
    const width = Math.min(512, Math.max(1, Math.round(THUMB_H * aspect)));
    const k = strideFor(count, width);
    strips.set(src, strip, Math.ceil(count / k) * width * THUMB_H * 4);
    const sink = new CanvasSink(track, { width, height: THUMB_H, fit: "contain", poolSize: 1 });
    // Poster first so the media card fills in immediately.
    const first = await sink.getCanvas(start + Math.min(duration * 0.1, 1));
    if (first) {
      poster = await createImageBitmap(first.canvas);
      posterAt = first.timestamp - start;
      await setPoster(asset.src, poster, posterAt, signal);
      bump();
    }
    // A key frame decodes alone, any other needs every frame since its key: ten
    // minutes of 4K took a minute. So the nearest key frames fill the strip
    // first, and pictures over an eighth of a step off are then decoded again:
    // more, and a thumbnail beside a cut shows the wrong shot.
    const keys = new EncodedPacketSink(track), off: number[] = [];
    let lastBump = performance.now();
    const fill = async (which: number[], near?: (t: number) => Promise<number>) => {
      let n = 0;
      for await (const wrapped of sink.canvasesAtTimestamps(whenQuiet(which.map((i) => start + i * step), signal, near))) {
        signal.throwIfAborted();
        if (strips.peek(src) !== strip) return;
        const i = which[n++];
        if (wrapped) {
          const bitmap = await createImageBitmap(wrapped.canvas);
          if (signal.aborted || strips.peek(src) !== strip) { bitmap.close(); return; }
          strip.frames[i]?.close();
          strip.frames[i] = bitmap;
          strip.times[i] = wrapped.timestamp - start;
        }
        if (performance.now() - lastBump > 250) {
          lastBump = performance.now();
          bump();
        }
      }
    };
    await fill([...strip.frames.keys()], async (t) => {
      const key = await keys.getKeyPacket(t, { metadataOnly: true });
      const next = key && (await keys.getNextKeyPacket(key, { metadataOnly: true }));
      const at = !key ? t : next && next.timestamp - t < t - key.timestamp ? next.timestamp : key.timestamp;
      if (Math.abs(at - t) > step / 8) off.push(Math.round((t - start) / step));
      return at;
    });
    await fill(off);
    if (strips.peek(src) !== strip) return;
    if (poster) await keepStrip(asset, strip, width, poster, posterAt);
    if (strips.peek(src) !== strip) return;
    strip.frames.forEach((f, i) => { if (i % k) f?.close(); });
    strip.frames = strip.frames.filter((_, i) => i % k === 0);
    strip.times = strip.times.filter((_, i) => i % k === 0);
    strip.step *= k;
    bump();
  } finally {
    poster?.close();
    signal.removeEventListener("abort", abort);
    input.dispose();
  }
}

async function makePeaks(asset: Asset, src: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const had = await kept<{ rate: number }>(asset, "peaks");
  if (had) {
    const data = new Float32Array(await had.body.arrayBuffer());
    if (signal.aborted) return;
    peaks.set(src, { data, rate: had.about.rate }, data.byteLength);
    return bump();
  }
  const input = new Input({ source: await platform.sourceFor(src), formats: ALL_FORMATS });
  const abort = () => input.dispose();
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) return;
    const start = await soundOrigin(input, src);
    const duration = asset.duration || (await input.computeDuration());
    // A multi-hour source keeps at most 1 MiB of peaks; timeline drawing
    // already samples the nearest bucket, so the rate may be lower.
    const rate = Math.min(PEAK_RATE, (MiB / 4 - 1) / Math.max(1, duration));
    const data = new Float32Array(Math.ceil(duration * rate) + 1);
    signal.throwIfAborted();
    peaks.set(src, { data, rate }, data.byteLength);
    const sink = new AudioSampleSink(track);
    let lastBump = performance.now();
    let buf = new Float32Array(0);
    for await (const sample of sink.samples()) {
      try {
        signal.throwIfAborted();
        if (peaks.peek(src)?.data !== data) return;
        const n = sample.numberOfFrames;
        if (buf.length < n) buf = new Float32Array(n);
        const t0 = sample.timestamp - start;
        for (let ch = 0; ch < sample.numberOfChannels; ch++) {
          sample.copyTo(buf, { planeIndex: ch, format: "f32-planar" });
          for (let j = 0; j < n; j++) {
            const b = Math.floor((t0 + j / sample.sampleRate) * rate);
            const v = Math.abs(buf[j]);
            if (b >= 0 && b < data.length && v > data[b]) data[b] = v;
          }
        }
      } finally { sample.close(); }
      if (performance.now() - lastBump > 300) {
        lastBump = performance.now();
        bump();
      }
    }
    bump();
    await keep(asset, "peaks", { rate }, data);
  } finally {
    signal.removeEventListener("abort", abort);
    input.dispose();
  }
}
