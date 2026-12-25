// GLSL for optical flow (flow.ts). Flows are in pixels of the largest
// measured picture (level 0), so one number means one distance at every level.

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_uv;
out vec4 o;
`;

const FLOW_VS = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() { v_uv = a_pos; gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0); }`;

/** Luma, less most of the light around it (so a flicker or a fade does not
 * read as motion), and two color differences. */
const FEATURE_FS = `${HEAD}
uniform sampler2D u_tex;
uniform float u_lod;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  const vec3 Y = vec3(0.299, 0.587, 0.114);
  float y = dot(c, Y), around = 0.0;
  for (int i = 0; i < 4; i++) around += 0.25 * dot(textureLod(u_tex, v_uv + (vec2(i & 1, i >> 1) - 0.5) * exp2(u_lod) / vec2(textureSize(u_tex, 0)), u_lod).rgb, Y);
  o = vec4(y - 0.7 * (around - 0.5), (c.b - y) * 0.5 + 0.5, (c.r - y) * 0.6 + 0.5, 1.0);
}`;

/** Half the size. The samples furthest from their mean weigh most, so a
 * thin line is still there on the small levels. */
const HALF_FS = `${HEAD}
uniform sampler2D u_tex;
uniform vec2 u_px;
void main() {
  vec4 m = texture(u_tex, v_uv) * 0.4;
  m += (texture(u_tex, v_uv + u_px * vec2(1.2, 0.0)) + texture(u_tex, v_uv - u_px * vec2(1.2, 0.0))
      + texture(u_tex, v_uv + u_px * vec2(0.0, 1.2)) + texture(u_tex, v_uv - u_px * vec2(0.0, 1.2))) * 0.15;
  vec4 s = vec4(0.0);
  float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = texture(u_tex, v_uv + u_px * (vec2(i & 1, i >> 1) - 0.5) * 1.6);
    float w = 0.05 + distance(c.rgb, m.rgb);
    s += w * c; ws += w;
  }
  o = s / ws;
}`;
const COST = `
uniform sampler2D u_a, u_b;
uniform vec2 u_size, u_inv0;
uniform float u_k;
const int N = 13;
const vec2 P[13] = vec2[](vec2(0.0), vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
  vec2(1.0), vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(-1.0), vec2(2.0, 0.0), vec2(-2.0, 0.0), vec2(0.0, 2.0), vec2(0.0, -2.0));
vec3 pa[13];
float pw[13], pws;
float diff(vec3 a, vec3 b) { vec3 d = abs(a - b); return d.x + d.y + d.z; }
void loadPatch() {
  pws = 0.0;
  for (int i = 0; i < N; i++) {
    pa[i] = textureLod(u_a, v_uv + P[i] / u_size, 0.0).rgb;
    pw[i] = 0.25 + exp(-diff(pa[i], pa[0]) * 12.0);
    pws += pw[i];
  }
}
float data(vec2 f) {
  vec2 c = v_uv + f * u_inv0;
  float s = 0.0;
  for (int i = 0; i < N; i++) s += pw[i] * min(diff(pa[i], textureLod(u_b, c + P[i] / u_size, 0.0).rgb), 0.25);
  vec2 out2 = max(vec2(0.0), abs(c - 0.5) - 0.5) * u_size;
  return s / pws + min(0.1, 0.03 * (out2.x + out2.y));
}
`;

/** Pick each pixel's motion from the coarser level's around it, then walk
 * downhill from the best.
 * The matching passes keep to one loop each, its length known only at run
 * time (the `u_first` start here, `u_tries` in the others): the Direct3D
 * compiler otherwise writes every turn out, and took 8 seconds over them. */
const MATCH_FS = `${HEAD}${COST}
uniform sampler2D u_prev;
uniform bool u_first;
uniform vec2 u_prevPx;
void main() {
  loadPatch();
  vec2 best = vec2(0.0), at = best;
  float e = 1e9, r = 1.0, lam = 0.003 / u_k;
  vec2 pred = u_first ? best : textureLod(u_prev, v_uv, 0.0).xy;
  for (int i = u_first ? 9 : 0; i < 50; i++) {
    int j = (i - 10) % 8;
    if (i > 9 && j == 0) { if (i > 10 && best == at) r *= 0.5; at = best; }
    vec2 f = i < 9 ? textureLod(u_prev, v_uv + vec2(i % 3 - 1, i / 3 - 1) * u_prevPx, 0.0).xy : i == 9 ? vec2(0.0) : at + P[j + 1] * r * u_k;
    float c = data(f) + lam * min(length(f - pred), 8.0 * u_k);
    if (c < e) { e = c; best = f; }
  }
  o = vec4(best, e, 1.0);
}`;

/** Try the neighbors' motions and small steps from the best, now with a
 * price on disagreeing with the neighbors that look alike. */
const REFINE_FS = `${HEAD}${COST}
uniform sampler2D u_flow;
uniform float u_reach, u_step;
uniform int u_tries;
void main() {
  loadPatch();
  vec2 nf[9];
  float nw[9];
  float ws = 0.0001;
  nf[0] = textureLod(u_flow, v_uv, 0.0).xy;
  for (int i = 1; i < 9; i++) {
    vec2 q = v_uv + P[i] * u_reach / u_size;
    nf[i] = textureLod(u_flow, q, 0.0).xy;
    nw[i] = 0.05 + exp(-diff(textureLod(u_a, q, 0.0).rgb, pa[0]) * 15.0);
    ws += nw[i];
  }
  vec2 best = nf[0], at = best;
  float e = 1e9, fit = 0.0;
  for (int i = 0; i < u_tries; i++) {
    if (i == 9) at = best;
    vec2 f = i < 9 ? nf[i] : at + P[i - 8] * u_step * u_k;
    float d = data(f), s = 0.0;
    for (int j = 1; j < 9; j++) s += nw[j] * min(length(f - nf[j]) / u_k, 3.0);
    float c = d + 0.04 * s / ws;
    if (c < e) { e = c; best = f; fit = d; }
  }
  o = vec4(best, fit, 1.0);
}`;
/** The neighbor whose motion is nearest all the others', weighted by how
 * alike they look. */
const MEDIAN_FS = `${HEAD}
uniform sampler2D u_flow, u_a;
uniform int u_tries;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(u_flow, 0) - 1;
  vec3 f[9]; float w[9];
  vec3 c0 = texelFetch(u_a, p, 0).rgb;
  for (int i = 0; i < 9; i++) {
    ivec2 q = clamp(p + ivec2(i % 3, i / 3) - 1, ivec2(0), top);
    f[i] = texelFetch(u_flow, q, 0).xyz;
    vec3 d = abs(texelFetch(u_a, q, 0).rgb - c0);
    w[i] = 0.1 + exp(-(d.x + d.y + d.z) * 15.0);
  }
  float e = 1e9; vec3 best = f[4];
  for (int i = 0; i < u_tries; i++) {
    float s = 0.0;
    for (int j = 0; j < 9; j++) s += w[j] * length(f[i].xy - f[j].xy);
    if (i == 4) s *= 0.95;
    if (s < e) { e = s; best = f[i]; }
  }
  o = vec4(best, 1.0);
}`;

/** (motion, seen in the other frame 0..1, picture mismatch). */
const CHECK_FS = `${HEAD}
uniform sampler2D u_flow, u_back;
uniform vec2 u_inv0;
void main() {
  vec4 f = texture(u_flow, v_uv);
  vec2 q = v_uv + f.xy * u_inv0;
  vec2 back = texture(u_back, q).xy;
  float gap = length(f.xy + back);
  float ok = 1.0 - smoothstep(1.5, 4.0, gap - 0.05 * length(f.xy));
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) ok = 0.0;
  o = vec4(f.xy, ok * (1.0 - smoothstep(0.12, 0.19, f.z)), f.z);
}`;

/** The second look: a pixel with no match in the other frame is hidden there
 * when what covers it has a match of its own, and lost when it has none. */
const HIDDEN_FS = `${HEAD}
uniform sampler2D u_flow, u_back;
uniform vec2 u_inv0;
void main() {
  vec4 f = texture(u_flow, v_uv);
  vec2 q = v_uv + f.xy * u_inv0;
  bool out2 = any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)));
  o = vec4(f.xy, f.z, out2 ? 1.0 : texture(u_back, q).z * (1.0 - f.z));
}`;

/** Each measured motion moves to where its pixel is at this moment. */
const SPLAT_VS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_flow;
uniform vec2 u_inv0;
uniform float u_t;
flat out vec4 v_f;
void main() {
  ivec2 n = textureSize(u_flow, 0);
  ivec2 p = ivec2(gl_VertexID % n.x, gl_VertexID / n.x);
  vec4 f = texelFetch(u_flow, p, 0);
  vec2 uv = (vec2(p) + 0.5) / vec2(n) + f.xy * u_inv0 * u_t;
  v_f = f;
  float rank = clamp(1.0 - f.z - 0.5 * f.w, 0.0, 0.98);
  gl_Position = vec4(uv * 2.0 - 1.0, rank * 2.0 - 1.0, 1.0);
  gl_PointSize = 2.0;
}`;
const SPLAT_FS = `#version 300 es
precision highp float;
flat in vec4 v_f;
out vec4 o;
void main() { o = vec4(v_f.xy, 1.0 + v_f.z, v_f.w); }`;

const MOMENT = `
uniform sampler2D u_a, u_b;
uniform vec2 u_size, u_inv0;
uniform float u_t;
/** The price of a motion seen in one frame only: 1 hidden in the other, 2 lost. */
float one(float z) { return 0.14 + (abs(z) > 1.5 ? 0.1 : 0.0); }
const vec2 P[9] = vec2[](vec2(0.0), vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(1.0), vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(-1.0));
/** How unlike the two pictures are that motion f brings here. */
float mismatch(vec2 f) {
  vec2 pa = v_uv - u_t * f * u_inv0, pb = v_uv + (1.0 - u_t) * f * u_inv0;
  float s = 0.0;
  for (int i = 0; i < 9; i++) {
    vec3 d = abs(textureLod(u_a, pa + P[i] / u_size, 0.0).rgb - textureLod(u_b, pb + P[i] / u_size, 0.0).rgb);
    s += min(d.x + d.y + d.z, 0.3) * (i == 0 ? 2.0 : 1.0);
  }
  vec2 gone = max(max(abs(pa - 0.5), abs(pb - 0.5)) - 0.5, 0.0) * u_size;
  return s / 10.0 + min(gone.x + gone.y, 1.0);
}
`;

/** The motion through each point at this moment: of those that landed
 * near it, the one whose two pictures agree best. z: 0 seen in both frames,
 * -1 only in a, 1 only in b. */
const CHOOSE_FS = `${HEAD}${MOMENT}
uniform sampler2D u_sa, u_sb, u_ab, u_ba;
uniform int u_tries;
const vec2 Q[21] = vec2[](vec2(0.0), vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(1.0), vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(-1.0),
  vec2(3.0, 0.0), vec2(-3.0, 0.0), vec2(0.0, 3.0), vec2(0.0, -3.0), vec2(2.0), vec2(-2.0, 2.0), vec2(2.0, -2.0), vec2(-2.0),
  vec2(5.0, 1.0), vec2(-5.0, -1.0), vec2(-1.0, 5.0), vec2(1.0, -5.0));
float e = 1e9;
vec3 best = vec3(0.0);
void offer(vec4 s, float dir, float far) {
  if (s.z <= 0.0) return;
  vec2 f = s.xy * dir;
  float seen = s.z - 1.0;
  float c = mismatch(f) + far * 0.002 + (1.0 - seen) * 0.05;
  if (c < e) { e = c; best = vec3(f, 0.0); }
  c = one(s.w > 0.5 ? 1.0 : 2.0) + far * 0.002;
  if (seen < 0.5 && c < e) { e = c; best = vec3(f, s.w > 0.5 ? -dir : -2.0 * dir); }
}
void main() {
  for (int i = 0; i < u_tries; i++) {
    int k = i / 2;
    bool a = i % 2 == 0;
    vec4 f;
    if (k < 21) f = a ? textureLod(u_sa, v_uv + Q[k] / u_size, 0.0) : textureLod(u_sb, v_uv + Q[k] / u_size, 0.0);
    else { f = a ? textureLod(u_ab, v_uv, 0.0) : textureLod(u_ba, v_uv, 0.0); f = vec4(f.xy, 1.0 + f.z, 0.0); }
    offer(f, a ? 1.0 : -1.0, k < 21 ? length(Q[k]) : 4.0);
  }
  o = vec4(best, e);
}`;

/** Choose again, now with a price on differing from the neighbors, so an
 * edge moves as one. */
const SETTLE_FS = `${HEAD}${MOMENT}
uniform sampler2D u_flow;
uniform float u_reach;
uniform int u_tries;
void main() {
  vec4 n[9];
  for (int i = 0; i < 9; i++) n[i] = textureLod(u_flow, v_uv + P[i] * u_reach / u_size, 0.0);
  vec4 best = n[0];
  float e = 1e9;
  for (int i = 0; i < u_tries; i++) {
    vec4 f = n[i];
    float own = f.z == 0.0 ? mismatch(f.xy) : one(f.z), s = 0.0;
    for (int j = 1; j < 9; j++) s += min(length(f.xy - n[j].xy) * 0.25, 2.0) + 0.5 * abs(clamp(f.z, -1.0, 1.0) - clamp(n[j].z, -1.0, 1.0));
    float c = own + 0.02 * s;
    if (c < e) { e = c; best = vec4(f.xyz, own); }
  }
  o = best;
}`;
/** 1 where what stands here in one frame went missing: the picture at this
 * moment does not move by its motion where that would have put it. Its mips
 * tell a missing arm from a missing speck. */
const LOST_FS = `${HEAD}
uniform sampler2D u_f, u_ab, u_ba;
uniform vec2 u_inv0;
uniform float u_t;
float lost(sampler2D m, float t, float dir) {
  vec4 f = textureLod(m, v_uv, 0.0);
  vec2 g = textureLod(u_f, v_uv + t * f.xy * u_inv0, 0.0).xy;
  return (1.0 - f.w) * smoothstep(10.0, 20.0, length(g - dir * f.xy));
}
void main() { o = vec4(max(lost(u_ab, u_t, 1.0), lost(u_ba, 1.0 - u_t, -1.0)), 0.0, 0.0, 1.0); }`;

/** Full size: the motions around this pixel vote with the pictures they
 * bring from both frames. Where none agrees, or something went missing, the
 * two frames mix as frame blending does. A pair that hardly matches at all
 * is a cut or a flash: the first frame stands until the second's time. */
const WARP_FS = `${HEAD}
uniform sampler2D u_a, u_b, u_f, u_ab, u_ba, u_gone;
uniform vec2 u_inv0;
uniform float u_t;
vec4 at(sampler2D s, vec2 p) { vec4 c = textureLod(s, p, 0.0); return vec4(c.rgb * c.a, c.a); }
void main() {
  vec4 a = at(u_a, v_uv), c = a;
  if (min(textureLod(u_ab, vec2(0.5), 20.0).z, textureLod(u_ba, vec2(0.5), 20.0).z) >= 0.2) {
    ivec2 n = textureSize(u_f, 0);
    vec2 g = v_uv * vec2(n) - 0.5;
    ivec2 b = ivec2(floor(g));
    vec4 col = vec4(0.0);
    float sum = 0.0;
    for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
      vec4 f = texelFetch(u_f, clamp(b + ivec2(x, y), ivec2(0), n - 1), 0);
      vec2 d = 1.0 - abs(g - vec2(b + ivec2(x, y)));
      vec4 ca = at(u_a, v_uv - u_t * f.xy * u_inv0), cb = at(u_b, v_uv + (1.0 - u_t) * f.xy * u_inv0);
      vec4 k = abs(ca - cb);
      float w = d.x * d.y + 0.01;
      if (f.z == 0.0) { w *= exp(-(k.x + k.y + k.z) * 6.0) + 0.01; col += w * mix(ca, cb, u_t); }
      else { w *= 0.3; col += w * (f.z < 0.0 ? ca : cb); }
      sum += w;
    }
    float bad = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) bad += smoothstep(0.1, 0.22, texture(u_f, v_uv + vec2(x, y) * 1.5 / vec2(n)).w);
    bad = max(bad / 6.0, smoothstep(0.42, 0.72, textureLod(u_gone, v_uv, 3.0).x));
    // Neither frame finds the other's picture around here (a panel wiping
    // in): whatever was chosen tears, patch by patch.
    bad = max(bad, smoothstep(0.55, 0.85, (1.0 - textureLod(u_ab, v_uv, 4.0).z) * (1.0 - textureLod(u_ba, v_uv, 4.0).z)));
    // The change-over takes the middle of the way, so two ghosts stand briefly.
    c = mix(col / sum, mix(a, at(u_b, v_uv), smoothstep(0.25, 0.75, u_t)), min(bad, 1.0));
  }
  o = vec4(c.rgb / max(c.a, 0.001), c.a);
}`;

/** Every program: name, vertex and fragment shader. */
export const FLOW_PROGRAMS = {
  feature: [FLOW_VS, FEATURE_FS], half: [FLOW_VS, HALF_FS], match: [FLOW_VS, MATCH_FS], refine: [FLOW_VS, REFINE_FS], median: [FLOW_VS, MEDIAN_FS],
  check: [FLOW_VS, CHECK_FS], hidden: [FLOW_VS, HIDDEN_FS], splat: [SPLAT_VS, SPLAT_FS], choose: [FLOW_VS, CHOOSE_FS], settle: [FLOW_VS, SETTLE_FS],
  lost: [FLOW_VS, LOST_FS], warp: [FLOW_VS, WARP_FS],
} as const;