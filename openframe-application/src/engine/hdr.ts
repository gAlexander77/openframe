// HDR video in a standard-range editor (ADR-182). Phones record HLG and
// cameras PQ, both in BT.2020. The browser hands such frames over in three
// ways: to WebGL raw from a hardware decoder and converted from a software
// one, and to a 2D canvas converted at half the brightness. So each is
// converted once, as it leaves the decoder, and all that reads video (the
// viewer, exports, thumbnails, tracking, cutouts) sees the same picture.

/** As linear light with SDR white at 1 (203 nits, BT.2408): what is brighter
 * is folded into the last bit below white. Straight up to 0.7, which is code
 * value 220, so faces and midtones are left exactly as they are. */
export const KNEE = 0.7;
export const PEAK = 1000 / 203;

/** The curve for the brightest channel of a pixel, 0 to PEAK onto 0 to 1.
 * The other channels go by the same factor, which keeps the hue. */
export function rollOff(x: number): number {
  if (x <= KNEE) return x;
  const [a, b, k] = CURVE;
  return Math.min(1, (k * (x + a)) / (x + b));
}

// Möbius: as steep as the straight part where it leaves it, and 1 at PEAK.
const CURVE = (() => {
  const j = KNEE, a = (-j * j * (PEAK - 1)) / (j * j - 2 * j + PEAK), b = (j * j - 2 * j * PEAK + PEAK) / (PEAK - 1);
  return [a, b, (b * b + 2 * b * j + j * j) / (b - a)];
})();

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform bool u_pq;
in vec2 uv;
out vec4 color;
// BT.2100, to nits on a 1000 nit screen.
vec3 fromPq(vec3 v) {
  vec3 p = pow(v, vec3(1.0 / 78.84375));
  return 10000.0 * pow(max(p - 0.8359375, 0.0) / (18.8515625 - 18.6875 * p), vec3(1.0 / 0.1593017578125));
}
vec3 fromHlg(vec3 v) {
  vec3 scene = mix(v * v / 3.0, (exp((v - 0.55991073) / 0.17883277) + 0.28466892) / 12.0, step(0.5, v));
  float y = dot(scene, vec3(0.2627, 0.6780, 0.0593));
  return 1000.0 * pow(max(y, 1e-6), 0.2) * scene;
}
void main() {
  vec3 v = clamp(texture(u_tex, uv).rgb, 0.0, 1.0);
  vec3 nits = u_pq ? fromPq(v) : fromHlg(v);
  // BT.2020 to BT.709 (BT.2087); what BT.709 has no color for is clipped.
  vec3 c = max(vec3(0.0), mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * nits / 203.0);
  float m = max(c.r, max(c.g, c.b));
  if (m > ${KNEE.toFixed(4)}) c *= min(1.0, ${CURVE[2].toFixed(8)} * (m + ${`(${CURVE[0].toFixed(8)})`}) / (m + ${`(${CURVE[1].toFixed(8)})`})) / m;
  color = vec4(pow(c, vec3(1.0 / 2.4)), 1.0);
}`;

let shared: { canvas: OffscreenCanvas; gl: WebGL2RenderingContext; pq: WebGLUniformLocation | null } | null = null;

function converter() {
  if (shared && !shared.gl.isContextLost()) return shared;
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return (shared = { canvas, gl, pq: gl.getUniformLocation(program, "u_pq") });
}

// The DOM types have no names for these yet.
type Space = { transfer?: string | null; primaries?: string | null; matrix?: string | null; fullRange?: boolean | null };
export const isHdr = (space: Space | null | undefined) => space?.transfer === "hlg" || space?.transfer === "pq";
/** Tags a frame as if it were SDR, so nothing converts it on the way here. */
const asSdr = (space: Space) => ({ ...space, primaries: "bt709", transfer: "bt709" }) as VideoColorSpaceInit;

/** The frame in standard range; the one given is closed. `transfer` is what
 * its file says, as the frame itself may have been tagged as SDR. */
export function toSdr(frame: VideoFrame, transfer: string): VideoFrame {
  const c = converter();
  if (!c) return frame;
  const { gl, canvas } = c, { width, height } = frame.visibleRect ?? { width: frame.codedWidth, height: frame.codedHeight };
  try {
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    // Ten bits in, so that dark gradients do not band.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, frame);
    gl.uniform1i(c.pq, transfer === "pq" ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (gl.isContextLost()) return frame.clone();
    return new VideoFrame(canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined, displayWidth: frame.displayWidth, displayHeight: frame.displayHeight });
  } catch {
    // The GPU went away in between. A washed-out frame beats one missing,
    // which would give each one after it the time of the one before.
    return frame.clone();
  } finally {
    frame.close();
  }
}

/** Have every VideoDecoder of this page give HDR video in standard range.
 * mediabunny makes the decoders, and a decoder of our own there would lose the
 * care it takes of each codec's quirks. */
export function convertHdr() {
  const Native = globalThis.VideoDecoder;
  if (!Native || "convertsHdr" in Native) return;
  globalThis.VideoDecoder = class extends Native {
    static convertsHdr = true;
    #transfer: string | null = null;
    constructor(init: VideoDecoderInit) {
      super({
        ...init,
        output: (frame) => {
          // Tagged in its stream alone: raw from a hardware decoder (no format),
          // while a software one's frame is converted as it is drawn.
          const own = frame.colorSpace as Space, transfer = this.#transfer ?? (isHdr(own) && !frame.format ? own.transfer! : null);
          init.output(transfer ? toSdr(frame, transfer) : frame);
        },
      });
    }
    configure(config: VideoDecoderConfig) {
      const space = config.colorSpace as Space | undefined;
      this.#transfer = isHdr(space) ? space!.transfer! : null;
      super.configure(this.#transfer ? { ...config, colorSpace: asSdr(space!) } : config);
    }
  };
}

convertHdr();
