// Optical flow (ADR-163): the picture between two frames, drawn by moving
// pixels along the motion measured between them, on the GPU. The motion of a
// pair is measured once and kept while the pair is on screen; each moment
// between them is then one short set of passes.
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
  /** Their background mattes, moved with the picture. */
  mattes?: [TexImageSource, TexImageSource];
}

/** The two motions between a pair, a to b and b to a: xy the motion in
 * pixels of the measured size (w0 x h0), z whether it is seen in the other
 * frame, w whether it is hidden there (1) or in front (-1). fa, fb: the
 * pictures they came from. doubt: the regions that cannot be followed. */
interface Motion { ab: Tex; ba: Tex; fa: Tex; fb: Tex; doubt: Tex; w0: number; h0: number }
interface Pair { a: object; b: object; pics: [Tex, Tex]; mattes?: [Tex, Tex]; motion: Motion; w?: number; out: Tex[]; used: number }

const sizeOf = (i: TexImageSource): [number, number] =>
  typeof VideoFrame !== "undefined" && i instanceof VideoFrame ? [i.displayWidth, i.displayHeight] : [(i as ImageBitmap).width, (i as ImageBitmap).height];

export class FrameFlow {
  private quad: WebGLVertexArrayObject;
  private none: WebGLVertexArrayObject;
  private depth: { rb: WebGLRenderbuffer; w: number; h: number } | null = null;
  private all = new Set<Tex>();
  private idle: Tex[] = [];
  private pairs: Pair[] = [];
  private tick = 0;

  /** Whether this context can hold motions at all (half-float targets). */
  static works(gl: WebGL2RenderingContext) {
    return !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
  }

  /** `quadBuffer` holds the unit quad as a strip; `use` makes one of
   * FLOW_PROGRAMS current and looks its uniforms up. Drawing leaves this
   * class's vertex array and framebuffer bound. */
  constructor(private gl: WebGL2RenderingContext, quadBuffer: WebGLBuffer, private use: (program: keyof typeof FLOW_PROGRAMS) => Loc) {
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
    let p = this.pairs.find((x) => x.a === f.a && x.b === f.b && !!x.mattes === !!f.mattes);
    if (!p) {
      const pics: [Tex, Tex] = [this.upload(f.images[0]), this.upload(f.images[1])];
      const mattes: [Tex, Tex] | undefined = f.mattes && [this.upload(f.mattes[0]), this.upload(f.mattes[1])];
      this.pairs.push((p = { a: f.a, b: f.b, pics, mattes, motion: this.measure(...pics), out: [], used: 0 }));
    }
    p.used = this.tick;
    if (p.w !== w) {
      this.free(...p.out);
      p.out = this.between(p, w);
      p.w = w;
    }
    return { picture: p.out[0].tex, matte: p.out[1]?.tex };
  }

  /** After a frame is drawn: let go of pairs it did not show, and of
   * textures nothing has taken for a while. */
  sweep() {
    this.pairs = this.pairs.filter((p) => {
      if (p.used === this.tick) return true;
      this.free(...p.pics, ...(p.mattes ?? []), p.motion.ab, p.motion.ba, p.motion.fa, p.motion.fb, p.motion.doubt, ...p.out);
      return false;
    });
    this.tick++;
    this.idle = this.idle.filter((t) => this.tick - t.idle < KEEP_IDLE || (this.drop(t), false));
  }

  dispose() {
    const gl = this.gl;
    for (const t of this.all) this.drop(t);
    this.pairs = this.idle = [];
    if (this.depth) gl.deleteRenderbuffer(this.depth.rb);
    this.depth = null;
    gl.deleteVertexArray(this.quad);
    gl.deleteVertexArray(this.none);
  }

  // ---- GL plumbing ---------------------------------------------------------------

  private make(w: number, h: number, kind: Kind, mips = false): Tex {
    const gl = this.gl;
    const i = this.idle.findIndex((t) => t.w === w && t.h === h && t.kind === kind && t.mips === mips);
    if (i >= 0) return this.idle.splice(i, 1)[0];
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

  private upload(image: TexImageSource): Tex {
    const gl = this.gl, [w, h] = sizeOf(image), t = this.make(w, h, "upload", true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  // ---- passes ---------------------------------------------------------------------

  /** The picture motion is measured on, and its halves down to the smallest. */
  private features(src: Tex): Tex[] {
    const gl = this.gl, side = Math.max(src.w, src.h), k = Math.min(1, MEASURE_SIDE / side);
    const half = (n: number) => Math.max(2, Math.round(n));
    const out = [this.pass("feature", half(src.w * k), half(src.h * k), "rgba8", { u_tex: src }, (u) => gl.uniform1f(u("u_lod"), Math.max(0, Math.log2(side / 30))))];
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
    const fa = this.features(a), fb = this.features(b);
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