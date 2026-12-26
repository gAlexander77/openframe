// Optical flow (ADR-163): the picture between two frames, drawn by moving
// pixels along the motion measured between them, on the GPU. The motion of a
// pair is measured once and kept while the pair is on screen; each moment
// between them is then one short set of passes. The same motions line a frame
// up with those around it, to average their noise away (ADR-185).
import type { Cover } from "../lib/hideFaces";
import { FLOW_PROGRAMS } from "./flowShaders";

/** 8-bit RGBA, half-float RGBA, or a source picture's upload. */
type Kind = "rgba8" | "half" | "upload";
interface Tex { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; kind: Kind; mips: boolean; idle: number }
type Loc = (name: string) => WebGLUniformLocation | null;

/** Longest side of the pictures motion is measured on, and of the smallest
 * ones it starts from. */
const MEASURE_SIDE = 960, SMALLEST_SIDE = 24;
/** Draws after which a texture nothing took is deleted. */
const KEEP_IDLE = 120;

/** Two frames of a clip. `a` and `b` stand for them (their samples): the
 * same two objects mean the same two pictures. */
export interface FlowFrames {
  a: object;
  b: object;
  images: [TexImageSource, TexImageSource];
  /** The faces hidden in them (ADR-183), which lie `turns` quarter turns
   * before the picture: painted before any motion is measured. */
  covers?: [Cover | undefined, Cover | undefined];
  turns?: 0 | 1 | 2 | 3;
  /** Their noise is taken out first. */
  noisy?: [Noisy, Noisy];
  /** Their background mattes, moved with the picture. */
  mattes?: [TexImageSource, TexImageSource];
}

/** The two motions between a pair, a to b and b to a: xy the motion in
 * pixels of the measured size (w0 x h0), z whether it is seen in the other
 * frame, w whether it is hidden there (1) or in front (-1). fa, fb: the
 * pictures they came from. doubt: the regions that cannot be followed. */
interface Motion { ab: Tex; ba: Tex; fa: Tex; fb: Tex; doubt: Tex; w0: number; h0: number }

/** A frame of a file: the same object is the same picture. `light` is
 * deflicker's gain. */
export interface Pic { image: ImageBitmap; light: number; cover?: Cover }
/** A frame between the two before and the two after it in the file (null: there
 * is none), and how strong the noise is: its deviation, 0 to 1. */
export interface Noisy { frames: (Pic | null)[]; strength: number }
interface Seen { tex: Tex; features: Tex[]; cover?: string; used: number }
interface Step { a: object; b: object; ab: Tex; ba: Tex; used: number }
interface Clean { image: ImageBitmap; how: string; out: Tex; used: number }
/** What a cleaned picture depends on besides its frame. */
const howOf = ({ frames, strength }: Noisy) => [strength, ...frames.map((f) => `${f?.light ?? 0}${f?.cover?.key ?? ""}`)].join();

interface Pair { a: object; b: object; clean?: string; covers: string; pics: [Tex, Tex]; mattes?: [Tex, Tex]; motion: Motion; w?: number; out: Tex[]; used: number }

const sizeOf = (i: TexImageSource): [number, number] =>
  typeof VideoFrame !== "undefined" && i instanceof VideoFrame ? [i.displayWidth, i.displayHeight] : [(i as ImageBitmap).width, (i as ImageBitmap).height];

export class FrameFlow {
  private quad: WebGLVertexArrayObject;
  private none: WebGLVertexArrayObject;
  private depth: { rb: WebGLRenderbuffer; w: number; h: number } | null = null;
  private all = new Set<Tex>();
  private idle: Tex[] = [];
  private pairs: Pair[] = [];
  /** Noise reduction's frames, the motions between them, and its pictures. */
  private seen = new Map<object, Seen>();
  private steps: Step[] = [];
  private cleaned: Clean[] = [];
  private tick = 0;

  /** Whether this context can hold motions at all (half-float targets). */
  static works(gl: WebGL2RenderingContext) {
    return !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
  }

  /** `quadBuffer` holds the unit quad as a strip; `use` makes one of
   * FLOW_PROGRAMS current and looks its uniforms up. Drawing leaves this
   * class's vertex array and framebuffer bound. `cover` paints hidden faces
   * onto a frame just uploaded. */
  constructor(private gl: WebGL2RenderingContext, quadBuffer: WebGLBuffer, private use: (program: keyof typeof FLOW_PROGRAMS) => Loc, private cover: (tex: WebGLTexture, image: TexImageSource, cover: Cover, turns: 0 | 1 | 2 | 3) => void) {
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.none = gl.createVertexArray()!;
  }

  get memoryBytes() {
    let n = 0;
    for (const t of this.all) n += t.w * t.h * (t.kind === "half" ? 8 : 4) * (t.mips ? 4 / 3 : 1);
    return n;
  }

  /** The picture `w` (0..1) of the way from a to b, and its matte. The
   * textures are this class's own and hold until the next draw of the pair. */
  draw(f: FlowFrames, w: number): { picture: WebGLTexture; matte?: WebGLTexture } {
    const pictures = f.noisy?.map((n) => this.clean(n, f.turns)) as [Tex, Tex] | undefined;
    // Motion is measured on their mipmaps.
    for (const t of pictures ?? []) this.shrink(t, "blurred");
    const clean = f.noisy?.map(howOf).join();
    const covers = (f.covers ?? []).map((c) => c?.key).join();
    let p = this.pairs.find((x) => x.a === f.a && x.b === f.b && x.clean === clean && x.covers === covers && !!x.mattes === !!f.mattes);
    if (!p) {
      const pics: [Tex, Tex] = pictures ?? [this.upload(f.images[0], f.covers?.[0], f.turns), this.upload(f.images[1], f.covers?.[1], f.turns)];
      const mattes: [Tex, Tex] | undefined = f.mattes && [this.upload(f.mattes[0]), this.upload(f.mattes[1])];
      this.pairs.push((p = { a: f.a, b: f.b, clean, covers, pics, mattes, motion: this.measure(...pics), out: [], used: 0 }));
    }
    p.used = this.tick;
    if (p.w !== w) {
      this.free(...p.out);
      p.out = this.between(p, w);
      p.w = w;
    }
    return { picture: p.out[0].tex, matte: p.out[1]?.tex };
  }

  /** The middle frame with its noise averaged away: each neighbor is moved onto
   * it along its motion, and counts where it then shows the same. Held until
   * a frame is drawn without it. */
  clean(noisy: Noisy, turns: 0 | 1 | 2 | 3 = 0): Tex {
    const { frames, strength } = noisy, gl = this.gl, mid = frames[2]!, how = howOf(noisy);
    // The same sample twice (past the file's end) is one frame.
    const once = (f: Pic, i: number) => i === 2 || (f.image !== mid.image && frames.findIndex((g) => g?.image === f.image) === i);
    const pics = frames.map((f, i) => (f && once(f, i) ? this.look(f, turns) : null));
    // A stream may change its size midway: frames of two sizes are not compared.
    const alike = (a: Seen | null, b: Seen | null) => !!a && !!b && a.tex.w === b.tex.w && a.tex.h === b.tex.h;
    const step = (i: number) => (alike(pics[i], pics[i + 1]) ? this.step(frames[i]!.image, frames[i + 1]!.image, pics[i]!, pics[i + 1]!) : null);
    const steps = [0, 1, 2, 3].map(step);
    let c = this.cleaned.find((x) => x.image === mid.image && x.how === how);
    if (!c) {
      gl.bindVertexArray(this.quad);
      gl.disable(gl.BLEND);
      const u_0 = pics[2]!.tex, [full, half = full] = pics[2]!.features, { w: w0, h: h0 } = full;
      const has = [!!steps[2], !!steps[1], !!(steps[2] && steps[3]), !!(steps[1] && steps[0])];
      const [u_1, u_2, u_3, u_4] = [3, 1, 4, 0].map((i, k) => (has[k] ? pics[i]!.tex : u_0));
      const none = half; // any texture: what it moves is not counted
      const [u_fa, u_fb, u_ga, u_gb] = [steps[2]?.ab, steps[1]?.ba, steps[3]?.ab, steps[0]?.ba].map((t) => t ?? none);
      const noise = (u: Loc) => {
        gl.uniform1f(u("u_var"), strength * strength);
        gl.uniform4fv(u("u_light"), [3, 1, 4, 0].map((i) => (frames[i]?.light ?? 1) / mid.light));
      };
      const align = (a: Tex, b: Tex, chain: boolean) => this.pass("align", half.w, half.h, "half", { u_0, u_1: a, u_2: b, u_fa, u_fb, u_ga, u_gb }, (u) => {
        noise(u);
        gl.uniform1i(u("u_chain"), chain ? 1 : 0);
        gl.uniform2f(u("u_inv0"), 1 / w0, 1 / h0);
        gl.uniform1f(u("u_lod"), Math.max(1, Math.log2(Math.max(u_0.w, u_0.h) / MEASURE_SIDE)));
        gl.uniform1i(u("u_tries"), 98);
      });
      const u_near = align(u_1, u_2, false), u_far = align(u_3, u_4, true), all = { u_0, u_1, u_2, u_3, u_4, u_near, u_far };
      const u_w = this.pass("alike", Math.ceil(u_0.w / 2), Math.ceil(u_0.h / 2), "rgba8", all, (u) => {
        noise(u);
        gl.uniform4fv(u("u_has"), has.map(Number));
        gl.uniform1i(u("u_tries"), 9);
      });
      const u_sum = this.pass("gather", u_0.w, u_0.h, "half", { ...all, u_w }, noise);
      const out = this.pass("finish", u_0.w, u_0.h, "half", { u_0, u_sum }, (u) => { noise(u); gl.uniform1i(u("u_tries"), 25); }, true);
      this.free(u_near, u_far, u_w, u_sum);
      this.cleaned.push((c = { image: mid.image, how, out, used: 0 }));
    }
    c.used = this.tick;
    this.shrink(c.out, "plain");
    return c.out;
  }

  /** A frame on the GPU, and the pictures its motion is measured on. */
  private look({ image, cover }: Pic, turns: 0 | 1 | 2 | 3): Seen {
    let s = this.seen.get(image);
    // Its faces were hidden, or shown, while it is on screen.
    if (s && s.cover !== cover?.key) {
      this.free(s.tex, ...s.features);
      s = undefined;
    }
    if (!s) {
      const tex = this.upload(image, cover, turns);
      this.gl.bindVertexArray(this.quad);
      this.gl.disable(this.gl.BLEND);
      this.seen.set(image, (s = { tex, features: this.features(tex), cover: cover?.key, used: 0 }));
    }
    s.used = this.tick;
    return s;
  }

  /** The motions between two frames in a row, both ways, on quarter size: with
   * align's correction they line frames up as well as the finest, in a third
   * of the time. */
  private step(a: object, b: object, from: Seen, to: Seen): Step {
    let s = this.steps.find((x) => x.a === a && x.b === b);
    if (!s) {
      const l = Math.min(2, from.features.length - 1);
      this.steps.push((s = { a, b, ab: this.oneWay(from.features, to.features, l), ba: this.oneWay(to.features, from.features, l), used: 0 }));
    }
    s.used = this.tick;
    return s;
  }

  /** After a frame is drawn: let go of pairs it did not show, and of
   * textures nothing has taken for a while. */
  sweep() {
    this.pairs = this.pairs.filter((p) => {
      if (p.used === this.tick) return true;
      this.free(...(p.clean === undefined ? p.pics : []), ...(p.mattes ?? []), p.motion.ab, p.motion.ba, p.motion.fa, p.motion.fb, p.motion.doubt, ...p.out);
      return false;
    });
    this.cleaned = this.cleaned.filter((c) => c.used === this.tick || (this.free(c.out), false));
    this.steps = this.steps.filter((s) => s.used === this.tick || (this.free(s.ab, s.ba), false));
    for (const [id, s] of this.seen) if (s.used !== this.tick) {
      this.free(s.tex, ...s.features);
      this.seen.delete(id);
    }
    this.tick++;
    this.idle = this.idle.filter((t) => this.tick - t.idle < KEEP_IDLE || (this.drop(t), false));
  }

  dispose() {
    const gl = this.gl;
    for (const t of this.all) this.drop(t);
    this.pairs = this.idle = [];
    this.steps = this.cleaned = [];
    this.seen.clear();
    if (this.depth) gl.deleteRenderbuffer(this.depth.rb);
    this.depth = null;
    gl.deleteVertexArray(this.quad);
    gl.deleteVertexArray(this.none);
  }

  // ---- GL plumbing ---------------------------------------------------------------

  /** How a texture with mipmaps is read where it is drawn smaller: from them, or
   * as the compositor reads any picture, so a clip is as sharp with its noise
   * taken out as without. */
  private shrink(t: Tex, how: "blurred" | "plain") {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, how === "plain" ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
  }

  private make(w: number, h: number, kind: Kind, mips = false): Tex {
    const gl = this.gl;
    const i = this.idle.findIndex((t) => t.w === w && t.h === h && t.kind === kind && t.mips === mips);
    if (i >= 0) {
      const [t] = this.idle.splice(i, 1);
      if (mips) this.shrink(t, "blurred");
      return t;
    }
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    if (kind !== "upload") {
      gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, kind === "half" ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    const t = { tex, fb, w, h, kind, mips, idle: 0 };
    this.all.add(t);
    return t;
  }

  private free(...ts: Tex[]) {
    for (const t of ts) {
      t.idle = this.tick;
      this.idle.push(t);
    }
  }

  private drop(t: Tex) {
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
    this.all.delete(t);
  }

  private bind(unit: number, t: Tex, loc: WebGLUniformLocation | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(loc, unit);
  }

  private mips(t: Tex) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** One pass into a new texture, its samplers bound in order. */
  private pass(program: keyof typeof FLOW_PROGRAMS, w: number, h: number, kind: Kind, textures: Record<string, Tex>, set?: (u: Loc) => void, mips = false): Tex {
    const gl = this.gl, out = this.make(w, h, kind, mips);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, w, h);
    const u = this.use(program);
    Object.entries(textures).forEach(([name, t], i) => this.bind(i, t, u(name)));
    set?.(u);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (mips) this.mips(out);
    return out;
  }

  private upload(image: TexImageSource, cover?: Cover, turns: 0 | 1 | 2 | 3 = 0): Tex {
    const gl = this.gl, [w, h] = sizeOf(image), t = this.make(w, h, "upload", true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (cover) {
      // Without its mipmaps a texture read by them has no size and no picture.
      this.shrink(t, "plain");
      this.cover(t.tex, image, cover, turns);
      this.shrink(t, "blurred");
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  // ---- passes ---------------------------------------------------------------------

  /** The picture motion is measured on, and its halves down to the smallest; at
   * the size of `like`, which it is compared with. */
  private features(src: Tex, like = src): Tex[] {
    const gl = this.gl, side = Math.max(src.w, src.h), k = Math.min(1, MEASURE_SIDE / Math.max(like.w, like.h));
    const half = (n: number) => Math.max(2, Math.round(n));
    const out = [this.pass("feature", half(like.w * k), half(like.h * k), "rgba8", { u_tex: src }, (u) => gl.uniform1f(u("u_lod"), Math.max(0, Math.log2(side / 30))))];
    while (Math.max(out[0].w, out[0].h) / 2 ** out.length >= SMALLEST_SIDE) {
      const from = out[out.length - 1];
      out.push(this.pass("half", half(from.w / 2), half(from.h / 2), "rgba8", { u_tex: from }, (u) => gl.uniform2f(u("u_px"), 1 / from.w, 1 / from.h)));
    }
    return out;
  }

  /** The motion from a to b, coarse to fine. */
  private oneWay(a: Tex[], b: Tex[], finest: number): Tex {
    const gl = this.gl;
    let flow: Tex | null = null;
    for (let l = a.length - 1; l >= finest; l--) {
      const { w, h } = a[l], from: Tex | null = flow;
      const set = (u: Loc) => {
        gl.uniform2f(u("u_size"), w, h);
        gl.uniform2f(u("u_inv0"), 1 / a[0].w, 1 / a[0].h);
        gl.uniform1f(u("u_k"), a[0].w / w);
      };
      let now: Tex = this.pass("match", w, h, "half", { u_a: a[l], u_b: b[l], u_prev: from ?? a[l] }, (u) => {
        set(u);
        gl.uniform1i(u("u_first"), from ? 0 : 1);
        if (from) gl.uniform2f(u("u_prevPx"), 1 / from.w, 1 / from.h);
      });
      if (from) this.free(from);
      const step = (next: Tex) => { this.free(now); now = next; };
      for (let i = 0; i < 3; i++) {
        step(this.pass("refine", w, h, "half", { u_a: a[l], u_b: b[l], u_flow: now }, (u) => {
          set(u);
          gl.uniform1i(u("u_tries"), 17);
          gl.uniform1f(u("u_reach"), i % 2 ? 1 : 2);
          gl.uniform1f(u("u_step"), i ? 0.25 : 0.5);
        }));
      }
      step(this.pass("median", w, h, "half", { u_flow: now, u_a: a[l] }, (u) => gl.uniform1i(u("u_tries"), 9)));
      flow = now;
    }
    return flow!;
  }

  /** The motions between a and b, checked against each other. */
  private measure(a: Tex, b: Tex): Motion {
    const gl = this.gl;
    gl.bindVertexArray(this.quad);
    gl.disable(gl.BLEND);
    const fa = this.features(a), fb = this.features(b, a);
    // Motions one level under the largest: finer ones measured no better.
    const l = Math.min(1, fa.length - 1), { w, h } = fa[l];
    const inv = (u: Loc) => gl.uniform2f(u("u_inv0"), 1 / fa[0].w, 1 / fa[0].h);
    const ab = this.oneWay(fa, fb, l), ba = this.oneWay(fb, fa, l);
    const ca = this.pass("check", w, h, "half", { u_flow: ab, u_back: ba }, inv, true);
    const cb = this.pass("check", w, h, "half", { u_flow: ba, u_back: ab }, inv, true);
    const ground = (flow: Tex) => {
      let g: Tex = this.pass("ground", w, h, "half", { u_flow: flow, u_last: flow }, (u) => gl.uniform1i(u("u_first"), 1), true);
      for (let i = 0; i < 2; i++) {
        const next = this.pass("ground", w, h, "half", { u_flow: flow, u_last: g }, (u) => gl.uniform1i(u("u_first"), 0), true);
        this.free(g);
        g = next;
      }
      return g;
    };
    const ga = ground(ca), gb = ground(cb);
    const abh = this.pass("hidden", w, h, "half", { u_flow: ca, u_back: cb, u_ground: ga }, inv);
    const bah = this.pass("hidden", w, h, "half", { u_flow: cb, u_back: ca, u_ground: gb }, inv);
    const xa = this.pass("change", w, h, "half", { u_a: fa[l], u_b: fb[l], u_flow: abh, u_back: cb, u_ground: ga }, inv, true);
    const xb = this.pass("change", w, h, "half", { u_a: fb[l], u_b: fa[l], u_flow: bah, u_back: ca, u_ground: gb }, inv, true);
    this.free(ga, gb);
    const hard = this.pass("doubt", Math.ceil(w / 8), Math.ceil(h / 8), "half", { u_ca: xa, u_cb: xb });
    const doubt = this.pass("soft", hard.w, hard.h, "half", { u_doubt: hard, u_ab: ca, u_ba: cb });
    this.free(xa, xb, hard);
    const out = { ab: abh, ba: bah, fa: fa[l], fb: fb[l], doubt, w0: fa[0].w, h0: fa[0].h };
    this.free(...[...fa, ...fb].filter((t) => t !== out.fa && t !== out.fb), ab, ba, ca, cb);
    return out;
  }

  /** Every motion of `f`, moved `t` of its own way. */
  private splat(f: Tex, t: number, m: Motion): Tex {
    const gl = this.gl, out = this.make(f.w, f.h, "half");
    if (this.depth?.w !== f.w || this.depth.h !== f.h) {
      this.depth ??= { rb: gl.createRenderbuffer()!, w: 0, h: 0 };
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, (this.depth.w = f.w), (this.depth.h = f.h));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
    gl.viewport(0, 0, f.w, f.h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth.rb);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(this.none);
    const u = this.use("splat");
    this.bind(0, f, u("u_flow"));
    gl.uniform2f(u("u_inv0"), 1 / m.w0, 1 / m.h0);
    gl.uniform1f(u("u_t"), t);
    gl.drawArrays(gl.POINTS, 0, f.w * f.h);
    gl.disable(gl.DEPTH_TEST);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
    return out;
  }

  /** The picture (and matte) at `w` of the way from a to b. */
  private between({ pics, mattes, motion: m }: Pair, w: number): Tex[] {
    const gl = this.gl, { w: fw, h: fh } = m.ab;
    gl.disable(gl.BLEND);
    const sa = this.splat(m.ab, w, m), sb = this.splat(m.ba, 1 - w, m);
    gl.bindVertexArray(this.quad);
    const set = (u: Loc) => {
      gl.uniform2f(u("u_size"), fw, fh);
      gl.uniform2f(u("u_inv0"), 1 / m.w0, 1 / m.h0);
      gl.uniform1f(u("u_t"), w);
    };
    const { ab: u_ab, ba: u_ba, fa: u_a, fb: u_b } = m;
    let f = this.pass("choose", fw, fh, "half", { u_a, u_b, u_sa: sa, u_sb: sb, u_ab, u_ba }, (u) => { set(u); gl.uniform1i(u("u_tries"), 44); });
    for (let i = 0; i < 3; i++) {
      const next = this.pass("settle", fw, fh, "half", { u_a, u_b, u_flow: f }, (u) => {
        set(u);
        gl.uniform1i(u("u_tries"), 9);
        gl.uniform1f(u("u_reach"), i % 2 ? 2 : 1);
      });
      this.free(f);
      f = next;
    }
    const out = [pics, ...(mattes ? [mattes] : [])].map(([a, b]) => this.pass("warp", a.w, a.h, "rgba8", { u_a: a, u_b: b, u_f: f, u_doubt: m.doubt }, set));
    this.free(sa, sb, f);
    return out;
  }
}