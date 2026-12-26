import { memoryOwners } from "./memory";
import type { SourcePurpose } from "../lib/proxyPolicy";
import { sourceForPurpose, checkPlaybackProxy, originalFingerprint, missingPlaybackProxy, proxyHealth } from "./playbackProxies";
import { prefsStore } from "../state/prefs";
// The preview player: turns store state into pictures and sound.
//
// - Paused: any change to the project, playhead, hover frame (preview
//   axis) or preview size renders that one frame. Requests coalesce, latest
//   wins, so a fast scrub never queues stale decodes.
// - Playing: the audio clock is master (ADR-002). Each animation frame
//   derives the timeline frame from audible time and renders it; video that
//   is late is dropped, never waited for.
// - Shuttle (J/K/L): forward rates play with sound at 1x and speed up as
//   silent frame playback at 2x/4x/8x; reverse is silent frame playback.

import { beforePlan } from "../lib/viewerCompare";
import { projectWork } from "../state/projectWork";
import type { VideoSample } from "mediabunny";
import { lightAt } from "../lib/analysis/flicker";
import { cropClips, NO_CROP } from "../lib/crop";
import { exportRange } from "../lib/export";
import { frameGrid } from "../lib/frameGrid";
import { MOTION_SAMPLES } from "../lib/motionBlur";
import { getAsset, projectDuration } from "../lib/project/ops";
import type { Id, Project, VisualClip } from "../lib/project/types";
import { planFrame, planLayers, type Layer, type PlanItem } from "../lib/render/plan";
import { choose, DEFAULT_DECODE_RATE, entryTargets, heldBytes, leadFor, MAX_LEAD, nextDecodeRate, upcomingEntries, workFor, type Candidate, type Target } from "../lib/render/preroll";
import { frameAt, framesToSeconds } from "../lib/time";
import { provide } from "../state/actions";
import { store, type EditorState } from "../state/store";
import { audibleTime, audioContext, masterBus, setMonitorMuted, scheduleAudio, type Schedule } from "./audio";
import { Compositor, type SourceImage } from "./compositor";
import { ReverseCursor, VideoCursor, type HeldFrame, type ReverseOptions } from "./cursor";
import { HeldFrames } from "./heldFrames";
import { loadPlanLuts } from "./luts";
import { loadSoundLevels, soundPending } from "./soundLevels";
import { coverAt, hidingName, type Cover } from "../lib/hideFaces";
import { borrowImage, mediaForSrc, type MediaFile } from "./media";
import { rasterizeText } from "./text";

interface CursorEntry {
  cursor: Promise<VideoCursor | ReverseCursor | null>;
  used: number;
  resolved?: VideoCursor | ReverseCursor | null;
}

/** Resolved pixels for one plan, ready for a synchronous compositor pass.
 * `matte` is the clip's background matte frame (Remove BG, ADR-033): a
 * borrowed sample, or a held frame for a reversed clip. */
export type Resolved = Map<Id, { sample?: VideoSample; frame?: HeldFrame; cover?: Cover; matte?: VideoSample | HeldFrame; bitmap?: ImageBitmap; key?: string; next?: { picture: VideoSample | HeldFrame; w: number; cover?: Cover; flow?: true; matte?: VideoSample | HeldFrame; around?: Around }; around?: Around }>;

/** For noise reduction: the two frames before one in its file, itself, and
 * the two after it, each with deflicker's gain. */
type Around = ({ picture: HeldFrame; light: number; cover?: Cover } | null)[];

/** Bytes one window of a reversed clip's second cursor may hold: half the
 * first's, since it runs a frame or a held picture beside it. */
const SECOND_BUDGET = 96 * 2 ** 20;

/** Decode cursors keyed by clip, shared shape for preview and export.
 * Reversed clips get a ReverseCursor; `reverse` sets the size it holds
 * frames at (default: full size, exact frames for export). */
const livePools = new Set<CursorPool>();
memoryOwners.register("decoder_cursors", () => ({ bytes: [...livePools].reduce((n, p) => n + p.memoryBytes, 0), count: [...livePools].reduce((n, p) => n + p.size, 0), estimated: true, detail: "Held frames only; native decoder queues are additional. Preroll admission remains 512 MiB." }), () => { for (const pool of livePools) if (!pool.exporting) pool.clear(); });
export class CursorPool {
  get size() { return this.map.size; }
  get memoryBytes() { return [...this.map.values()].reduce((n, e) => n + (e.resolved?.memoryBytes ?? 0), 0); }
  private map = new Map<string, CursorEntry>();
  private held = new Map<string, HeldFrames>();
  private imageReleases: (() => void)[] = [];
  private imageGeneration = 0;
  private generation = 0;
  /** An export goes on when its project is closed (a queued one, ADR-168),
   * and clears its cursors itself. */
  exporting = false;
  releaseImages() { this.imageGeneration++; this.imageReleases.splice(0).forEach(release => release()); }
  async image(asset: import("../lib/project/types").Asset, time: number) {
    const generation = this.imageGeneration;
    const borrowed = await borrowImage(asset, time);
    if (generation !== this.imageGeneration) { borrowed.release(); return null; }
    this.imageReleases.push(borrowed.release); livePools.add(this);
    return borrowed;
  }

  constructor(private reverse: ReverseOptions = {}, private purpose: SourcePurpose | (() => SourcePurpose) = "export", private playbackOn: () => boolean = () => true) {}

  /** `lane` 1 is a clip's second cursor, for frame blending's and optical
   * flow's next frame: one cursor holds one sample, so two frames need two. */
  get(p: Project, clipId: Id, assetId: Id, lane = 0): Promise<VideoCursor | null> {
    return this.forAsset(p, clipId, assetId, false, lane) as Promise<VideoCursor | null>;
  }

  getReverse(p: Project, clipId: Id, assetId: Id, lane = 0): Promise<ReverseCursor | null> {
    return this.forAsset(p, clipId, assetId, true, lane) as Promise<ReverseCursor | null>;
  }

  /** The frames optical flow draws between at a plan's source: its own two,
   * or the pictures either side of a held one. */
  async pair(p: Project, src: { assetId: Id; time: number; reverse?: true }, next: { time: number; w: number }) {
    const asset = getAsset(p, src.assetId);
    const grid = asset && frameGrid(asset);
    if (!grid) return { from: src.time, to: next.time, w: next.w };
    let held = this.held.get(asset.src);
    if (!held) this.held.set(asset.src, (held = new HeldFrames(asset)));
    livePools.add(this);
    return held.pair(Math.floor(grid.at(src.time)) + next.w, !!src.reverse);
  }

  /** The cursor over a clip's background matte, read backward for a
   * reversed clip; a matte made again (a new file) gets a new cursor. */
  matte(clipId: Id, src: string, reverse: boolean, lane = 0): Promise<VideoCursor | ReverseCursor | null> {
    return this.open(JSON.stringify([clipId, "matte", src, reverse, lane]), () => mediaForSrc(src), reverse, lane);
  }

  private async forAsset(p: Project, clipId: Id, assetId: Id, reverse: boolean, lane: number) {
    const generation = this.generation;
    const asset = getAsset(p, assetId);
    if (asset) await checkPlaybackProxy(asset);
    if (generation !== this.generation) return null;
    // Relinking and undo can change a clip's source without changing its ID.
    const purpose = typeof this.purpose === "function" ? this.purpose() : this.purpose;
    const src = asset ? sourceForPurpose(asset, purpose, this.playbackOn()) : undefined;
    const fingerprint = asset && src === asset.src ? originalFingerprint(asset) : undefined;
    return this.open(JSON.stringify([clipId, src, fingerprint, reverse, lane]), () => asset && src ? mediaForSrc(src, fingerprint).catch((e) => {
      if (generation !== this.generation || src !== asset.playbackProxy?.src) throw e;
      missingPlaybackProxy(asset);
      return mediaForSrc(asset.proxy ?? asset.src, asset.proxy ? undefined : originalFingerprint(asset));
    }) : null, reverse, lane);
  }

  private open(key: string, media: () => Promise<MediaFile> | null, reverse: boolean, lane: number) {
    let e = this.map.get(key);
    if (!e) {
      const m = media();
      const cursor = m
        ? m.then((f) => {
            if (!f.videoSink || !f.keySink) { f.release(); return null; }
            if (!reverse) return new VideoCursor(f.videoSink, f.keySink, f.videoStart, f.release);
            return new ReverseCursor(f.videoSink, f.keySink, f.videoStart, { width: f.width, height: f.height }, lane ? { ...this.reverse, budget: SECOND_BUDGET } : this.reverse, f.release);
          })
        : Promise.resolve(null);
      e = { cursor: cursor.catch(() => null), used: 0 };
      const entry = e;
      void e.cursor.then(c => { entry.resolved = c; });
      this.map.set(key, e);
      livePools.add(this);
    }
    e.used = performance.now();
    return e.cursor;
  }

  /** Dispose cursors idle for longer than `ms`. */
  sweep(ms: number) {
    const now = performance.now();
    for (const [id, e] of this.map) {
      if (now - e.used > ms) {
        this.map.delete(id);
        void e.cursor.then((c) => c?.dispose());
      }
    }
    if (!this.map.size && !this.imageReleases.length) livePools.delete(this);
  }

  clear() {
    this.generation++;
    livePools.delete(this);
    this.releaseImages();
    for (const e of this.map.values()) void e.cursor.then((c) => c?.dispose());
    this.map.clear();
    for (const h of this.held.values()) h.dispose();
    this.held.clear();
  }
}

/** Fetch every source a plan needs. Video samples are borrowed from their
 * cursors and stay valid until the next call on the same cursor. With
 * `later` (the viewer), sound still being measured for an audio visualizer
 * is not waited for: `later` is called once it can be drawn. */
export async function resolveSources(p: Project, plan: PlanItem[], pool: CursorPool, later?: () => void): Promise<Resolved> {
  pool.releaseImages();
  const out: Resolved = new Map();
  await Promise.all([
    loadPlanLuts(plan),
    loadSoundLevels(p, plan, later),
    // Compound clips' nested layers too: their sources draw first (ADR-037).
    ...planLayers(plan).map(async (l) => {
      const src = l.source;
      if (src.kind === "video") {
        const m = l.matte;
        const reverse = !!src.reverse;
        const hiding = getAsset(p, src.assetId)?.hideFaces;
        // By the frame's own time, not the time asked for: a frame can stay on
        // screen for long, and is held past the file's end.
        const covered = <F extends VideoSample | HeldFrame>(picture: F, offset: number) => ({ picture, cover: coverAt(hiding, ("image" in picture ? picture.ts : picture.timestamp) - offset) });
        const flow = src.next?.flow;
        const n = !src.next ? null : flow ? await pool.pair(p, src, src.next) : { from: src.time, to: src.next.time, w: src.next.w };
        type Frame = VideoSample | HeldFrame | null;
        const frame = (time: number, lane: number) =>
          (reverse ? pool.getReverse(p, l.clipId, src.assetId, lane) : pool.get(p, l.clipId, src.assetId, lane)).then(async (c) => {
            const picture: Frame = (await c?.frameAt(time)) ?? null;
            return picture && covered(picture, c!.offset);
          });
        // Matte frames lie at their picture's time less where the matte starts.
        const matteAt = (time: number, lane: number) =>
          m ? pool.matte(l.clipId, m.src, reverse, lane).then((c): Promise<Frame> | null => c?.frameAt(m.time + time - src.time) ?? null) : null;
        const from = n?.from ?? src.time;
        /** With noise reduction, the frames around both pictures, from one cursor. */
        const around = async ({ step, flicker }: NonNullable<typeof src.noise>): Promise<Around[]> => {
          const rows = [from, ...(n ? [n.to] : [])].map((t) => [-2, -1, 0, 1, 2].map((k) => t + k * step));
          const ts = [...new Set(rows.flat())].filter((t) => t >= 0).sort((a, b) => (reverse ? b - a : a - b));
          const c = await (reverse ? pool.getReverse(p, l.clipId, src.assetId) : pool.get(p, l.clipId, src.assetId));
          const got = c ? await c.framesAt(ts) : [];
          return rows.map((row) => row.map((t) => {
            const picture = got[ts.indexOf(t)];
            return picture ? { ...covered(picture, c!.offset), light: flicker ? lightAt(flicker, t) : 1 } : null;
          }));
        };
        const near = src.noise ? around(src.noise) : null;
        const [shown, matte, next, nextMatte, own, after] = await Promise.all([
          near ? near.then((a) => a[0][2]) : frame(from, 0),
          matteAt(from, 0),
          !n ? null : near ? near.then((a) => a[1][2]) : frame(n.to, 1),
          n && flow ? matteAt(n.to, 1) : null,
          near?.then((a) => a[0]),
          near?.then((a) => a[1]),
        ]);
        if (shown)
          out.set(l.clipId, {
            ...("image" in shown.picture ? { frame: shown.picture } : { sample: shown.picture }),
            cover: shown.cover,
            matte: matte ?? undefined,
            around: own,
            ...(next && n ? { next: { ...next, w: n.w, around: after, ...(flow ? { flow, matte: nextMatte ?? undefined } : {}) } } : {}),
          });
      } else if (src.kind === "image") {
        const asset = getAsset(p, src.assetId);
        if (asset) {
          const got = await pool.image(asset, src.time ?? 0).catch(() => null);
          if (!got) return;
          const cover = coverAt(asset.hideFaces, got.at);
          out.set(l.clipId, { bitmap: got.value, cover, key: `img:${asset.src}:${got.at}:${cover?.key ?? ""}` });
        }
      }
    }),
  ]);
  // Again, for tables a closing project dropped while the rest were read (an
  // export goes on): at once when they are all here.
  await loadPlanLuts(plan);
  return out;
}

/** Turn resolved sources into what the compositor uploads. Must run inside
 * the synchronous render: a sample's canvas image may close next microtask. */
export function sourceImages(resolved: Resolved, width: number, height: number) {
  return (l: Layer): SourceImage | null => {
    if (l.source.kind === "text") return rasterizeText(l.source.clip, width, height, l.source.word, l.source.kinetic, l.source.move);
    const r = resolved.get(l.clipId);
    if (!r) return null;
    if (r.bitmap) return { image: r.bitmap, width: r.bitmap.width, height: r.bitmap.height, rotation: 0, key: r.key, cover: r.cover };
    const pixels = (f: VideoSample | HeldFrame) => ("image" in f ? f.image : f.toCanvasImageSource());
    const matte = r.matte && pixels(r.matte);
    const strength = l.source.kind === "video" ? l.source.noise?.strength : undefined;
    const noisy = (around?: Around) => around && strength ? { noisy: { strength, frames: around.map((f) => f && { image: f.picture.image, light: f.light, cover: f.cover }) } } : {};
    const n = r.next;
    // The two frames themselves name the pair: a cursor hands out the same
    // one for as long as it shows.
    const next = { ...noisy(r.around), cover: r.cover, ...(n && { next: { image: pixels(n.picture), w: n.w, cover: n.cover, ...noisy(n.around), ...(n.flow ? { flow: [r.frame?.image ?? r.sample!, "image" in n.picture ? n.picture.image : n.picture] as [object, object], matte: n.matte && pixels(n.matte) } : {}) } }) };
    if (r.frame) return { image: r.frame.image, width: r.frame.width, height: r.frame.height, rotation: r.frame.rotation, matte, ...next };
    const s = r.sample!;
    const image = s.toCanvasImageSource();
    // A raw VideoFrame is in coded orientation: rotate it in the quad. A
    // canvas from mediabunny already has rotation applied.
    const raw = typeof VideoFrame !== "undefined" && image instanceof VideoFrame;
    const turns = raw ? (((s.rotation / 90) % 4) as 0 | 1 | 2 | 3) : 0;
    return { image, width: s.displayWidth, height: s.displayHeight, rotation: turns, matte, ...next };
  };
}

interface Prep {
  clipId: Id;
  at: number;
  targets: Target[];
  /** Pixels to decode before the first frame: undefined until looked up,
   * null while looking. */
  work?: number | null;
  /** The longest catch-up in frames. */
  frames?: number;
  state: "waiting" | "running" | "ready";
}

export interface PrepRecord {
  clipId: Id;
  /** The first frame the clip was needed on. */
  at: number;
  gapFrames: number | null;
  leadMs: number | null;
  startedAheadMs: number;
  decodeMs: number;
}

interface PlayOptions {
  until?: number;
  silent?: boolean;
  once?: boolean;
  returnTo?: number;
}

/** Names the covers of a project's hidden faces. */
const covers = (p?: Project) => p?.assets.map((a) => hidingName(a.hideFaces)).filter(Boolean).join();

export class Player {
  private compositor: Compositor | null = null;
  private reference: ImageBitmap | null = null;
  private capture = 0;
  private captureNext: { take: (canvas: HTMLCanvasElement | OffscreenCanvas) => void; cancel: () => void } | null = null;
  private referenceAbort: (() => void) | null = null;

  private clearReference() {
    this.capture++;
    this.captureNext?.cancel();
    this.captureNext = null;
    this.referenceAbort?.();
    this.referenceAbort = null;
    this.reference?.close();
    this.reference = null;
    this.compositor?.clearCompare();
  }

  async showReference() {
    if (this.reference) store.set({ compare: { ...store.get().compare, mode: "reference" } });
    else await this.captureReference();
  }

  async captureReference() {
    if (!this.compositor) throw new Error("The viewer is not available");
    const session = projectWork.signal();
    session.throwIfAborted();
    this.captureNext?.cancel();
    const token = ++this.capture;
    // Snapshot immediately after the live presentation, before the wipe is
    // drawn. This is the viewer's actual raster, including its crop mode
    // and playback quality; it never captures the comparison itself.
    await new Promise<void>((resolve, reject) => {
      const abort = () => { if (token === this.capture) this.clearReference(); resolve(); };
      session.addEventListener("abort", abort, { once: true });
      const done = () => { session.removeEventListener("abort", abort); resolve(); };
      this.captureNext = {
        cancel: done,
        take: canvas => {
          void createImageBitmap(canvas).then(bitmap => {
            if (token !== this.capture || session.aborted) { bitmap.close(); done(); return; }
            this.clearReference();
            this.reference = bitmap;
            const clear = () => this.clearReference();
            session.addEventListener("abort", clear, { once: true });
            this.referenceAbort = () => session.removeEventListener("abort", clear);
            store.set({ compare: { ...store.get().compare, mode: "reference" } });
            this.request();
            done();
          }, e => { session.removeEventListener("abort", abort); reject(e); });
        },
      };
      this.request();
    });
  }
  // Reversed clips hold their decoded windows at about screen size.
  private pool = new CursorPool({ maxSide: 1280 }, () => store.get().scopes ? "scopes" : "preview", () => prefsStore.get().proxyPlayback);
  private wanted: number | null = null;
  private rendering = false;
  private unsub: () => void;
  private unsubPrefs: () => void;
  private unsubProxies: () => void;
  private last: Partial<EditorState> = {};
  /** Display size of the canvas in device pixels. */
  private displayW = 0;
  private displayH = 0;

  // playback
  private schedule: Schedule | null = null;
  private rate = 0;
  private t0 = 0;
  private ctxAt = 0;
  private wallAt = 0;
  private raf = 0;
  /** Where Loop starts over, while looping. */
  private loopFrom: number | null = null;
  /** A bounded, silent run (preview): stop on this frame. */
  private until: number | null = null;
  private silent = false;
  /** Last frame actually drawn, for the dropped-frame counter. */
  drawn = { frame: -1, dropped: 0 };
  // Preparing decoders ahead of cuts (preroll, ADR-074).
  private preps = new Map<string, Prep>();
  private prepFor: Project | null = null;
  private prepTargets = new Map<string, Target[]>();
  /** Measured decode speed, pixels a second. */
  decodeRate = DEFAULT_DECODE_RATE;
  /** The cuts prepared lately: how far ahead each started and how long its
   * catch-up took (playback drives read it). */
  prepared: PrepRecord[] = [];

  constructor() {
    this.unsub = store.subscribe(() => this.onStore());
    const refresh = () => { this.preps.clear(); this.prepFor = null; this.request(); };
    this.unsubPrefs = prefsStore.subscribe(refresh);
    this.unsubProxies = proxyHealth.subscribe(refresh);
    provide({
      mutePlayback: () => {
        const muted = !store.get().monitorMuted;
        setMonitorMuted(muted);
        store.set({ monitorMuted: muted });
      },
      playPause: () => (this.rate ? this.pause() : this.play(1)),
      shuttleForward: () => this.play(this.rate <= 0 ? 1 : Math.min(this.rate * 2, 8)),
      shuttleBack: () => this.play(this.rate >= 0 ? -1 : Math.max(this.rate * 2, -8)),
      shuttleStop: () => this.pause(),
      // Premiere's Play In to Out: the range once, or round with Loop on.
      playInToOut: () => {
        const { project, inPoint, outPoint } = store.get();
        const r = exportRange(project, "inout", inPoint, outPoint);
        if (r.to <= r.from) return;
        store.seek(r.from);
        void this.play(1, { until: r.to });
      },
    });
  }

  /** Attach the preview canvas (or detach with null). */
  attach(canvas: HTMLCanvasElement | null) {
    this.compositor?.dispose();
    this.compositor = canvas ? new Compositor(canvas) : null;
    this.pool.clear();
    if (!canvas) { this.clearReference(); return; }
    // Opening the sound device takes Windows up to 0.6 s: not at the first press of play.
    setTimeout(audioContext, 1000);
    this.request();
    // Compile every pass's program in the background: a transition's first
    // use otherwise compiled inside a playback frame (about 0.4 s on
    // ANGLE/D3D11), long enough to skip a short transition at its cut.
    const comp = this.compositor!;
    void comp.warm(true).catch((e) => console.warn("viewer shaders:", e));
  }

  /** The canvas's on-screen size changed (device pixels). */
  setDisplaySize(w: number, h: number) {
    this.displayW = w;
    this.displayH = h;
    this.request();
  }

  get playing() {
    return this.rate !== 0;
  }

  /** Whether this machine can draw optical flow (true until a viewer says). */
  get drawsFlow() {
    return this.compositor?.drawsFlow ?? true;
  }

  /** Resolves when no frame is pending or drawing. */
  async idle(): Promise<void> {
    while (this.rendering || this.wanted !== null || soundPending()) await new Promise((r) => setTimeout(r, 16));
  }

  private shown: string | undefined = "";
  /** Whether the viewer has drawn the hidden faces covered as they are now. */
  get covered() { return this.shown === covers(store.get().project); }

  /** What the viewer shows, as { width, height, data } (RGBA, top row
   * first); with `maxWidth`, scaled down on the GPU first (scopes). */
  pixels(maxWidth?: number) {
    const c = this.compositor;
    if (!c || c.lost) return null;
    const px = maxWidth ? c.readPixelsScaled(maxWidth) : { width: c.canvas.width, height: c.canvas.height, data: c.readPixels() };
    // Nothing drawn since the last project's targets were released.
    return px.data.length ? px : null;
  }

  private frameListeners = new Set<(frame: number) => void>();
  /** Called after every frame the viewer draws, paused or playing, with
   * the timeline frame drawn. */
  onFrame(fn: (frame: number) => void): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  /** The raster target, also used by the canvas text editor's layout. */
  renderSize(p: Project, scale: number) {
    // Never render more pixels than the screen shows or the project has.
    const maxW = Math.min(p.width * scale, this.displayW || p.width);
    const maxH = Math.min(p.height * scale, this.displayH || p.height);
    const k = Math.min(maxW / p.width, maxH / p.height);
    return { w: Math.max(2, Math.round(p.width * k)), h: Math.max(2, Math.round(p.height * k)) };
  }

  private onStore() {
    const s = store.get();
    const prev = this.last;
    this.last = s;
    // A still from before faces were hidden shows them bare (ADR-183).
    if (prev.project !== s.project && covers(prev.project) !== covers(s.project)) {
      this.clearReference();
      if (s.compare.mode === "reference") store.set({ compare: { ...s.compare, mode: "off" } });
    }
    if (s.compare.mode === "off" && (this.reference || prev.compare?.mode !== "off")) this.clearReference();
    if (prev.scopes !== s.scopes) { this.preps.clear(); this.prepFor = null; this.request(); }
    if (prev.compare !== s.compare || (s.compare.mode === "beforeAfter" && prev.selection !== s.selection)) this.request();
    if (this.rate !== 0) {
      // An edit during playback restarts it from the current frame so sound
      // matches what is now on the timeline.
      if (prev.project && prev.project !== s.project) void this.play(this.rate, this.opts);
      // Somebody went elsewhere (a finding, a word, Home): the clock wrote
      // over it on the next frame, and the click did nothing.
      else if (prev.playhead !== s.playhead && s.playhead !== this.clocked) this.pause();
      return;
    }
    if (prev.project !== s.project || prev.playhead !== s.playhead || prev.hoverFrame !== s.hoverFrame || prev.previewScale !== s.previewScale || prev.cropEdit?.id !== s.cropEdit?.id) {
      this.request();
    }
  }

  /** Render the frame the UI is showing (hover frame wins while hovering). */
  request(frame?: number) {
    const s = store.get();
    this.wanted = frame ?? s.hoverFrame ?? s.playhead;
    if (!this.rendering) void this.drain();
  }

  private async drain() {
    this.rendering = true;
    try {
      while (this.wanted !== null && this.compositor) {
        const f = this.wanted;
        this.wanted = null;
        // One that could not be read does not keep the next from being drawn.
        await this.renderFrame(f).catch((e) => console.error("render failed", e));
      }
    } finally {
      this.rendering = false;
    }
  }

  private async renderFrame(f: number) {
    const comp = this.compositor;
    if (!comp) return;
    const s = store.get();
    // The crop mode shows its clip whole, the crop drawn over it (ADR-048).
    const p = s.cropEdit ? cropClips(s.project, [s.cropEdit.id], NO_CROP) : s.project;
    // At the end of the timeline (one past the last frame) hold the last
    // frame, as CapCut does: playback stops there and adding a clip parks
    // the playhead there, and a black viewer reads as a failed import.
    const end = projectDuration(p);
    // Motion blur at full quality paused (what preview_frame and export
    // show), with a few samples while playing (ADR-058).
    const plan = planFrame(p, end > 0 ? Math.min(f, end - 1) : f, { motionSamples: this.rate !== 0 ? MOTION_SAMPLES.playing : MOTION_SAMPLES.full });
    const session = projectWork.signal();
    if (session.aborted) return;
    const resolved = await resolveSources(p, plan, this.pool, () => this.request());
    if (comp !== this.compositor || session.aborted) return;
    // Above 1080p, play back at half resolution and show full on pause, as
    // Resolve and Premiere do: the biggest single playback lever.
    const scale = this.rate !== 0 && p.height > 1080 ? Math.min(s.previewScale, 0.5) : s.previewScale;
    const { w, h } = this.renderSize(p, scale);
    comp.resize(w, h);
    try {
      const sources = sourceImages(resolved, w, h);
      comp.render(plan, sources, p.background);
      this.shown = covers(p);
      if (this.covered) {
        const capture = this.captureNext;
        this.captureNext = null;
        capture?.take(comp.canvas);
      }
      if (s.compare.mode !== "off") comp.compare(s.compare.mode === "beforeAfter" ? beforePlan(plan, s.selection) : null,
        s.compare.mode === "reference" ? this.reference : null, sources, p.background, s.compare.split, s.compare.orientation === "horizontal");
    } catch (e) {
      console.error("render failed", e);
    }
    for (const fn of this.frameListeners) fn(f);
    if (this.drawn.frame >= 0 && this.rate > 0 && f > this.drawn.frame + 1) this.drawn.dropped += f - this.drawn.frame - 1;
    this.drawn.frame = f;
    this.pool.sweep(4000);
    if (this.rate > 0) this.preroll(p, f);
  }

  /** Prepare the decoders of clips that enter the picture soon, so the
   * first frame after a cut is waiting rather than late (ADR-074). Each
   * starts as far ahead as its catch-up from the key frame takes at the
   * measured decode speed (at least 0.75 s, at most 5 s), soonest first,
   * within a memory budget. A clip brought in by a transition is prepared
   * for the transition's first frame, which shows it before its cut.
   * ponytail: cuts inside a compound clip that is already playing are not
   * prepared; plan ahead through it if playback shows them late. */
  private preroll(p: Project, f: number) {
    const fps = p.fps.num / p.fps.den;
    if (p !== this.prepFor) {
      this.prepFor = p;
      this.prepTargets.clear();
    }
    const seen = new Set<string>();
    const cands: (Candidate & { prep: Prep })[] = [];
    for (const e of upcomingEntries(p, f, Math.round(MAX_LEAD * fps))) {
      const ek = `${e.clip.id}@${e.at}`;
      let targets = this.prepTargets.get(ek);
      if (!targets) this.prepTargets.set(ek, (targets = entryTargets(p, e)));
      if (!targets.length) continue;
      const key = JSON.stringify([e.at, targets.map((t) => [t.clipId, t.assetId, t.kind, t.lane, t.src, t.reverse, t.time])]);
      seen.add(key);
      let prep = this.preps.get(key);
      if (!prep) this.preps.set(key, (prep = { clipId: e.clip.id, at: e.at, targets, state: "waiting" }));
      if (prep.work === undefined) this.measureWork(p, prep);
      cands.push({ at: e.at, lead: prep.work == null ? null : leadFor(prep.work, this.decodeRate), bytes: heldBytes(targets), active: prep.state !== "waiting", prep });
    }
    for (const k of this.preps.keys()) if (!seen.has(k)) this.preps.delete(k);
    // One catch-up at a time, soonest cut first: the clip playing now
    // shares the machine with one extra decoder, not several, and the
    // nearest deadline gets the whole of it.
    let busy = [...this.preps.values()].some((x) => x.state === "running");
    for (const c of choose(cands, f, fps)) {
      for (const t of c.prep.targets) void this.cursorFor(p, t); // not idle: no sweep
      if (busy || c.prep.state !== "waiting") continue;
      busy = true;
      this.prepare(p, c.prep, (c.at - f) / fps, c.lead);
    }
  }

  private cursorFor(p: Project, t: Target): Promise<VideoCursor | ReverseCursor | null> {
    if (t.kind === "matte") return this.pool.matte(t.clipId, t.src!, t.reverse, t.lane);
    return t.reverse ? this.pool.getReverse(p, t.clipId, t.assetId, t.lane) : this.pool.get(p, t.clipId, t.assetId, t.lane);
  }

  /** Look up how far each target's first frame is from its key frame. */
  private measureWork(p: Project, prep: Prep) {
    prep.work = null;
    void Promise.all(prep.targets.map(async (t) => {
      const c = t.reverse ? null : await this.cursorFor(p, t);
      return c instanceof VideoCursor ? c.keyGap(t.time) : 0;
    })).then(
      (gaps) => {
        prep.work = workFor(prep.targets, gaps);
        prep.frames = Math.round(Math.max(0, ...gaps.map((g, i) => g * prep.targets[i].fps)));
      },
      () => (prep.work = 0),
    );
  }

  /** Decode each target of an entry up to its first frame, together. */
  private prepare(p: Project, prep: Prep, ahead: number, lead: number | null) {
    const cursors = prep.targets.map((t) => this.cursorFor(p, t));
    prep.state = "running";
    const t0 = performance.now();
    // Optical flow may start at another frame than the plan's: the picture held there.
    const timeOf = async (t: Target) => {
      if (!t.flow) return t.time;
      const { from, to } = await this.pool.pair(p, { assetId: t.assetId, time: t.flow.time, ...(t.reverse ? { reverse: true as const } : {}) }, t.flow.next);
      return t.time + (t.lane ? to - t.flow.next.time : from - t.flow.time);
    };
    void Promise.all(cursors.map(async (c, i) => {
      const [cur, time] = await Promise.all([c, timeOf(prep.targets[i])]);
      await cur?.frameAt(time);
    })).then(
      () => {
        prep.state = "ready";
        const ms = performance.now() - t0;
        if (prep.work) this.decodeRate = nextDecodeRate(this.decodeRate, prep.work, ms, prep.frames ?? 0);
        this.prepared.push({ clipId: prep.clipId, at: prep.at, gapFrames: prep.frames ?? null, leadMs: lead === null ? null : Math.round(lead * 1000), startedAheadMs: Math.round(ahead * 1000), decodeMs: Math.round(ms) });
        if (this.prepared.length > 50) this.prepared.shift();
      },
      () => (prep.state = "ready"),
    );
  }

  // ---- transport ---------------------------------------------------------------

  /** Play from the playhead at `rate`. `until` stops on that frame, and
   * `silent` leaves the sound off: preview() uses both. */
  async play(rate: number, opts: PlayOptions = {}) {
    this.stopClock();
    this.opts = opts;
    const turn = this.turn;
    this.until = opts.until ?? null;
    this.silent = !!opts.silent;
    const s = store.get();
    const p = s.project;
    const end = projectDuration(p);
    if (end === 0) return;
    let start = s.playhead;
    // Loop: forward, audible playback goes round the in/out range when it
    // holds the playhead, else the whole timeline (a voiceover take and the
    // silent title preview play once).
    this.loopFrom = null;
    if (s.loop && rate > 0 && !this.silent && !opts.once) {
      const r = exportRange(p, "inout", s.inPoint, s.outPoint);
      const ranged = (s.inPoint !== null || s.outPoint !== null) && r.to > r.from && start >= r.from && start < r.to;
      this.loopFrom = ranged ? r.from : 0;
      this.until = ranged ? r.to : (this.until ?? end);
    }
    if (rate > 0 && start >= end - 1) start = this.loopFrom ?? 0;
    this.clocked = start;
    if (start !== s.playhead) store.set({ playhead: start });
    this.rate = rate;
    this.t0 = framesToSeconds(start, p.fps);
    this.wallAt = performance.now();
    store.set({ playing: true, hoverFrame: null });
    if (rate === 1 && !this.silent) {
      const ctx = audioContext();
      await ctx.resume();
      if (turn !== this.turn) return; // paused, or played again, while resuming
      this.ctxAt = ctx.currentTime + 0.12; // lead time for the first chunks
      this.schedule = scheduleAudio(ctx, masterBus().input, p, this.t0, framesToSeconds(end, p.fps), this.ctxAt);
    }
    this.drawn = { frame: -1, dropped: 0 };
    // Cursors move while paused (scrubbing): prepare every cut again.
    this.preps.clear();
    const tick = () => {
      if (this.rate === 0) return;
      const proj = store.get().project;
      let t: number;
      if (this.schedule) t = this.t0 + Math.max(0, audibleTime(audioContext()) - this.ctxAt);
      else t = this.t0 + ((performance.now() - this.wallAt) / 1000) * this.rate;
      const f = frameAt(t, proj.fps);
      const last = projectDuration(proj);
      if (this.loopFrom !== null && f >= Math.min(this.until ?? last, last)) {
        this.clocked = this.loopFrom;
        store.set({ playhead: this.loopFrom });
        void this.play(rate, opts);
        return;
      }
      if (this.until !== null && f >= this.until) {
        const stop = opts.returnTo ?? this.until;
        this.pause();
        store.seek(stop);
        return;
      }
      if (f >= last || f < 0) {
        this.pause();
        store.seek(f < 0 ? 0 : last);
        return;
      }
      this.clocked = f;
      if (f !== store.get().playhead) store.set({ playhead: f });
      this.request(f);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** While playing with sound: timeline seconds `t0` sound at audio-clock
   * time `ctxAt` (a voiceover take is placed with it). */
  clock(): { t0: number; ctxAt: number } | null {
    return this.schedule ? { t0: this.t0, ctxAt: this.ctxAt } : null;
  }

  /** Which play() is the one running: every play and pause ends the last. */
  private turn = 0;
  /** What it was asked, for a restart after an edit. */
  private opts: PlayOptions = {};
  /** The frame the clock last put the playhead on. */
  private clocked = -1;

  private stopClock() {
    this.turn++;
    cancelAnimationFrame(this.raf);
    this.schedule?.stop();
    this.schedule = null;
  }

  /** Play [from, to) once without sound then return to the original playhead. `to` is where
   * a new title's In animation has settled (UX-15). Any transport command
   * takes over, as it does from playback. */
  preview(from: number, to: number) {
    const returnTo = store.get().playhead;
    store.seek(from);
    void this.play(1, { until: to, silent: true, returnTo });
  }

  pause() {
    if (this.rate === 0) return;
    this.stopClock();
    this.rate = 0;
    this.until = null;
    this.silent = false;
    store.set({ playing: false });
    this.request();
  }

  releaseSession() {
    if (this.rate !== 0 || this.schedule) this.stopClock();
    this.rate = 0; this.wanted = null; this.until = this.loopFrom = null;
    this.preps.clear(); this.prepTargets.clear(); this.prepFor = null;
    this.prepared.length = 0; this.clearReference(); this.pool.clear();
  }

  dispose() {
    this.pause();
    this.unsub();
    this.unsubPrefs();
    this.unsubProxies();
    this.clearReference();
    this.pool.clear();
    this.compositor?.dispose();
  }
}

/** Visible clip under the playhead with the highest track, for click-to-
 * select in the viewer. */
export function topClipAt(p: Project, f: number): VisualClip | null {
  for (const t of p.tracks) {
    if (t.kind !== "video" || t.hidden) continue;
    const c = t.clips.find((x) => x.start <= f && f < x.start + x.duration);
    if (c && c.type !== "adjustment" && c.type !== "audio") return c;
  }
  return null;
}

export const player = new Player();
memoryOwners.register("player_session", () => ({ bytes: 0, count: 0 }), () => player.releaseSession());
