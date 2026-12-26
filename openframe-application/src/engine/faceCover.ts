// Hide faces (ADR-183) on the GPU: the covers of one frame painted onto the
// frame itself, right after it is uploaded and before anything reads it. The
// cells are averages of every pixel under them, made in two passes into a few
// texels, and the frame is then drawn over from those: nothing of a face is
// left in the texture for a zoom, an effect or optical flow to find.

import { cellsOf, SOFT, type Cover } from "../lib/hideFaces";
import { FULLSCREEN_VS, READ_BACK } from "./shaders";

/** One direction of the averages: how much of each cell every texel of a line
 * is. A cell counts the pixels around it too, less the farther they are (a
 * Gaussian of one cell, REACH cells to either side). It has to: a face that
 * moves under cells with hard edges, or under a kernel three cells wide, can be
 * worked out again from a hundred frames of them (ADR-183). */
const REACH = 3;
const AVERAGE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_tex;
uniform bool u_down;      // along the columns, over the first pass's result
uniform float u_from, u_size;   // where the first cell starts and a cell's length, texels
uniform int u_line;       // the first line read
out vec4 outColor;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(u_tex, 0);
  int cell = u_down ? at.y : at.x, line = u_down ? at.x : at.y + u_line, end = u_down ? size.y : size.x;
  float c = u_from + (float(cell) + 0.5) * u_size, reach = max(${REACH.toFixed(1)} * u_size, 0.5);
  vec4 sum = vec4(0.0);
  float n = 0.0;
  int last = min(end, int(ceil(c + reach)));
  for (int i = max(0, int(floor(c - reach))); i < last; i++) {
    float d = (float(i) + 0.5 - c) / u_size, w = exp(-0.5 * d * d);
    vec4 p = texelFetch(u_tex, u_down ? ivec2(line, i) : ivec2(i, line), 0);
    if (!u_down) p.rgb *= p.a;
    sum += p * w;
    n += w;
  }
  outColor = n > 0.0 ? sum / n : vec4(0.0);
}`;

const PAINT_FS = `#version 300 es
precision highp float;
uniform sampler2D u_cells;
uniform vec4 u_box;       // the cells' box on the frame, texels: corner, size
uniform bool u_blocks, u_whole;
out vec4 outColor;
${READ_BACK}
void main() {
  vec2 uv = (gl_FragCoord.xy - u_box.xy) / u_box.zw, count = vec2(textureSize(u_cells, 0));
  vec4 c = u_blocks ? texelFetch(u_cells, ivec2(clamp(uv, 0.0, 0.9999) * count), 0) : bspline(u_cells, uv, count);
  float d = length(uv * 2.0 - 1.0) * ${SOFT.toFixed(2)};
  outColor = vec4(c.rgb / max(c.a, 0.004), u_whole ? 1.0 : 1.0 - smoothstep(1.0, ${SOFT.toFixed(2)}, d));
}`;

/** How large the frame's texture is, two bytes a side. */
const SIZE_FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_tex;
out vec4 outColor;
void main() {
  ivec2 s = textureSize(u_tex, 0);
  outColor = vec4(s.x >> 8, s.x & 255, s.y >> 8, s.y & 255) / 255.0;
}`;

export const COVER_PROGRAMS = { average: [FULLSCREEN_VS, AVERAGE_FS], paint: [FULLSCREEN_VS, PAINT_FS], size: [FULLSCREEN_VS, SIZE_FS] } as const;
type Loc = (name: string) => WebGLUniformLocation | null;
interface Small { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }

export class FaceCover {
  private quad: WebGLVertexArrayObject;
  private lines: Small;
  private cells: Small;
  /** The frame, as something to draw into. */
  private onto: WebGLFramebuffer;
  /** Texture sizes, by what the frame says of its own. */
  private sizes = new Map<string, [number, number]>();

  /** `quadBuffer` holds the unit quad as a strip; `use` makes one of
   * COVER_PROGRAMS current and looks its uniforms up. */
  constructor(private gl: WebGL2RenderingContext, quadBuffer: WebGLBuffer, private use: (program: keyof typeof COVER_PROGRAMS) => Loc) {
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.lines = this.small();
    this.cells = this.small();
    this.onto = gl.createFramebuffer()!;
  }

  private small(): Small {
    const gl = this.gl, tex = gl.createTexture()!, fb = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { tex, fb, w: 0, h: 0 };
  }

  /** Bind `t` to be drawn into at w x h. */
  private into(t: Small, w: number, h: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    if (t.w !== w || t.h !== h) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, (t.w = w), (t.h = h), 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    }
    gl.viewport(0, 0, w, h);
  }

  /** The size `image` became as `tex`. Asked of the graphics, once for each
   * kind of frame: of one with pixels that are not square, Chromium uploads the
   * stored size and not the shown one, and nothing says that others do too. */
  private sizeOf(tex: WebGLTexture, image: TexImageSource): [number, number] {
    const f = image as Partial<VideoFrame> & { width?: number; height?: number }, r = f.visibleRect;
    const key = [f.width, f.height, f.codedWidth, f.codedHeight, f.displayWidth, f.displayHeight, r?.width, r?.height].join();
    const known = this.sizes.get(key);
    if (known) return known;
    const gl = this.gl, px = new Uint8Array(4);
    this.into(this.cells, 1, 1);
    gl.disable(gl.BLEND);
    const u = this.use("size");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u("u_tex"), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const size: [number, number] = [px[0] * 256 + px[1], px[2] * 256 + px[3]];
    // 1 x 1 is what a texture answers that cannot be read.
    if (size[0] > 1 && size[1] > 1) this.sizes.set(key, size);
    else if (!gl.isContextLost()) throw new Error("This computer's graphics can't cover faces");
    return size;
  }

  /** Paint `cover` onto `tex`, made of `image`, a frame that lies `turns` quarter
   * turns before the picture. Leaves `tex` bound to unit 0, and this class's
   * vertex array and framebuffer. */
  paint(tex: WebGLTexture, image: TexImageSource, cover: Cover, turns: 0 | 1 | 2 | 3 = 0) {
    const gl = this.gl;
    gl.bindVertexArray(this.quad);
    gl.activeTexture(gl.TEXTURE0);
    const [w, h] = this.sizeOf(tex, image);
    for (const o of cover.ovals) {
      const g = cellsOf(cover, turned(o, turns), w, h), [sx, sy] = [g.w / g.nx, g.h / g.ny];
      const past = (REACH - 0.5) * sy, top = Math.max(0, Math.floor(g.y - past)), rows = Math.min(h, Math.ceil(g.y + g.h + past)) - top;
      const [x0, y0, x1, y1] = [Math.max(0, Math.floor(g.x)), Math.max(0, Math.floor(g.y)), Math.min(w, Math.ceil(g.x + g.w)), Math.min(h, Math.ceil(g.y + g.h))];
      if (rows < 1 || x1 <= x0 || y1 <= y0) continue;
      gl.disable(gl.BLEND);
      const average = (from: WebGLTexture, to: Small, tw: number, th: number, down: boolean, start: number, size: number, line: number) => {
        this.into(to, tw, th);
        const u = this.use("average");
        gl.bindTexture(gl.TEXTURE_2D, from);
        gl.uniform1i(u("u_tex"), 0);
        gl.uniform1i(u("u_down"), down ? 1 : 0);
        gl.uniform1f(u("u_from"), start);
        gl.uniform1f(u("u_size"), size);
        gl.uniform1i(u("u_line"), line);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      average(tex, this.lines, g.nx, rows, false, g.x, sx, top);
      average(this.lines.tex, this.cells, g.nx, g.ny, true, g.y - top, sy, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.onto);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      // A cover that cannot be painted must not pass for one that was.
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("This computer's graphics can't cover faces");
      gl.viewport(x0, y0, x1 - x0, y1 - y0);
      const u = this.use("paint");
      gl.bindTexture(gl.TEXTURE_2D, this.cells.tex);
      gl.uniform1i(u("u_cells"), 0);
      gl.uniform4f(u("u_box"), g.x, g.y, g.w, g.h);
      gl.uniform1i(u("u_blocks"), cover.style === "pixelate" ? 1 : 0);
      gl.uniform1i(u("u_whole"), cover.whole ? 1 : 0);
      // The color goes, and what the picture hides itself (its alpha) stays.
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  dispose() {
    const gl = this.gl;
    for (const t of [this.lines, this.cells]) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
    gl.deleteFramebuffer(this.onto);
    gl.deleteVertexArray(this.quad);
  }
}

/** An oval on the upright picture, on the frame as it is stored: `turns`
 * quarter turns clockwise bring that upright (compositor.ts uvMatrix). */
function turned(o: Cover["ovals"][number], turns: 0 | 1 | 2 | 3): Cover["ovals"][number] {
  if (turns === 1) return { x: o.y, y: 1 - o.x, rx: o.ry, ry: o.rx };
  if (turns === 2) return { x: 1 - o.x, y: 1 - o.y, rx: o.rx, ry: o.ry };
  if (turns === 3) return { x: 1 - o.y, y: o.x, rx: o.ry, ry: o.rx };
  return o;
}
