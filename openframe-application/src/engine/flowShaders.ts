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

/** The motion most of the picture around here shares (a camera's, or none):
 * the ground's. Its mips hold sums of xy * z over z. Taken again with less
 * said by motions far from the last answer, it leaves out what moves by
 * itself. */
const GROUND_FS = `${HEAD}
uniform sampler2D u_flow, u_last;
uniform bool u_first;
void main() {
  vec4 f = texture(u_flow, v_uv), d = textureLod(u_last, v_uv, 6.0);
  float w = f.z + 0.001;
  if (!u_first) { vec2 g = (f.xy - d.xy / max(d.z, 1e-6)) / 6.0; w /= 1.0 + dot(g, g); }
  o = vec4(f.xy * w, w, 1.0);
}`;
/** Read it near p, from as small a part of the picture as has enough of it. */
const GROUND = `
uniform sampler2D u_ground;
vec2 ground(vec2 p) {
  vec3 s;
  for (float l = 3.0; l < 7.0; l++) { s = textureLod(u_ground, p, l).xyz; if (s.z > 0.15) break; }
  return s.xy / max(s.z, 1e-6);
}
`;

/** What passes in front of what. A pixel seen in both frames that moves over
 * the ground is in front (w down to -1) when the ground it goes to and the
 * ground it leaves are each seen in one frame only. One not seen in the other
 * frame moves with the ground, and is hidden there (w = 1) where something
 * in front covers it. */
const HIDDEN_FS = `${HEAD}${GROUND}
uniform sampler2D u_flow, u_back;
uniform vec2 u_inv0;
void main() {
  vec4 f = texture(u_flow, v_uv);
  vec2 d = ground(v_uv), q = v_uv + d * u_inv0;
  vec4 c = texture(u_back, q);
  bool out2 = any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)));
  if (f.z > 0.5) f.w = -smoothstep(3.0, 8.0, length(f.xy - d)) * min(1.0, 2.0 - texture(u_flow, v_uv + (f.xy - d) * u_inv0).z - c.z);
  else if (out2 || c.z * smoothstep(3.0, 8.0, length(c.xy + d)) > 0.5) f = vec4(d, f.z, 1.0);
  else f.w = 0.0;
  o = f;
}`;

/** x: how much the picture here changes that the ground's motion does not
 * explain; y: how much of that the measured motions here do not either. */
const CHANGE_FS = `${HEAD}${GROUND}
uniform sampler2D u_a, u_b, u_flow, u_back;
uniform vec2 u_inv0;
float diff(vec3 a, vec3 b) { vec3 d = abs(a - b); return d.x + d.y + d.z; }
void main() {
  vec4 f = texture(u_flow, v_uv);
  vec2 d = ground(v_uv), q = v_uv + d * u_inv0, px = 1.0 / vec2(textureSize(u_a, 0));
  vec3 a = texture(u_a, v_uv).rgb;
  float c = 1.0;
  for (int i = 0; i < 5; i++) c = min(c, diff(a, texture(u_b, q + (i == 4 ? vec2(0.0) : vec2(i & 1, i >> 1) - 0.5) * 2.0 * px).rgb));
  c = clamp(c - 0.05, 0.0, 0.25);
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) c = 0.0;
  float r = f.z > 0.5 || f.w > 0.5 ? 0.0 : c;
  // Inside one flat color the way there and back ends elsewhere on it, and is
  // right all the same, as long as that is near by.
  vec2 p = v_uv + f.xy * u_inv0, there = f.xy + texture(u_back, p).xy;
  float s = diff(a, texture(u_b, p).rgb);
  for (int i = 1; i < 5; i++) s = max(s, diff(a, texture(u_a, v_uv + there * float(i) * 0.25 * u_inv0).rgb));
  r = min(r, max(0.0, s - 0.015) * 4.0 + 0.25 * smoothstep(12.0, 24.0, length(there)));
  // Folds: neighbors that both move over the ground, and not together, are
  // patches of a torn picture, each of them sure of itself.
  float fold = 0.0;
  for (int i = 0; i < 8; i++) {
    int k = i < 4 ? i : i + 1;
    vec4 g = texelFetch(u_flow, clamp(ivec2(gl_FragCoord.xy) + ivec2(k % 3 - 1, k / 3 - 1) * 3, ivec2(0), textureSize(u_flow, 0) - 1), 0);
    s = 0.0;
    for (int j = 0; j < 4; j++) {
      vec2 n = v_uv + (vec2(j & 1, j >> 1) - 0.5) * 2.0 * px;
      s += 0.25 * diff(texture(u_a, n).rgb, texture(u_b, n + g.xy * u_inv0).rgb);
    }
    if (f.z > 0.5 && g.z > 0.5) fold = max(fold, smoothstep(5.0, 10.0, length(f.xy - g.xy)) * smoothstep(3.0, 8.0, min(length(f.xy - d), length(g.xy - d))));
    if (g.z > 0.5) r = min(r, max(0.0, max(s, diff(a, texture(u_b, v_uv + g.xy * u_inv0).rgb)) - 0.05));
  }
  o = vec4(c, max(r, c * fold * 2.0), 0.0, 1.0);
}`;

/** Which regions cannot be followed: those where the measured motions leave
 * unexplained much of what changes. (A thing followed is explained, and so is
 * the ground it covers and uncovers.) Judged pixel by pixel, a picture tears
 * between two answers; a region holds the whole of a thin line. */
const DOUBT_FS = `${HEAD}
uniform sampler2D u_ca, u_cb;
void main() {
  vec2 s = vec2(0.0), px = 8.0 / vec2(textureSize(u_ca, 0));
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 q = v_uv + vec2(x, y) * px;
    s += exp(-0.35 * float(x * x + y * y)) * (textureLod(u_ca, q, 3.0).xy + textureLod(u_cb, q, 3.0).xy);
  }
  o = vec4(smoothstep(0.2, 0.4, s.y / (s.x + 0.05)), 0.0, 0.0, 1.0);
}`;

/** x: the same with a wide, soft border. y: the share of the whole picture
 * seen in the other frame, the lower of the two ways. */
const SOFT_FS = `${HEAD}
uniform sampler2D u_doubt, u_ab, u_ba;
void main() {
  float s = 0.0, n = 0.0;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    float w = exp(-0.2 * float(x * x + y * y));
    s += w * texture(u_doubt, v_uv + vec2(x, y) / vec2(textureSize(u_doubt, 0))).x; n += w;
  }
  vec2 mid = vec2(0.5);
  o = vec4(smoothstep(0.1, 0.6, s / n), min(textureLod(u_ab, mid, 20.0).z, textureLod(u_ba, mid, 20.0).z), 0.0, 1.0);
}`;

/** Each measured motion moves to where its pixel is at this moment: what is
 * in front on top, what only one frame shows at the bottom. */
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
  float rank = f.z > 0.5 ? 0.25 + 0.25 * f.w : 0.95 - 0.35 * f.w;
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
float one(float z) { return abs(z) > 1.5 ? 0.24 : 0.06; }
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
 * near it, the one whose two pictures agree best. What jumps further than its
 * own width leaves two that agree, itself and the ground behind it: what is in
 * front wins. z: 0 seen in both frames (to 0.4 in front), -1 only in a, 1 only
 * in b, -2 and 2 the same without knowing why. */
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
  float front = far < 1.5 ? max(0.0, -s.w) : 0.0, c = mismatch(f) + far * 0.002 + (1.0 - seen) * 0.05 - front * 0.15;
  if (c < e) { e = c; best = vec3(f, front * 0.4); }
  c = one(s.w > 0.5 ? 1.0 : 2.0) + far * 0.002;
  if (seen < 0.5 && s.w >= 0.0 && c < e) { e = c; best = vec3(f, s.w > 0.5 ? -dir : -2.0 * dir); }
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
    float own = abs(f.z) < 0.5 ? mismatch(f.xy) : one(f.z), s = i == 0 && f.z > 0.0 && f.z < 0.5 ? -f.z * 18.75 : 0.0;
    for (int j = 1; j < 9; j++) s += min(length(f.xy - n[j].xy) * 0.25, 2.0) + 0.5 * abs(clamp(round(f.z), -1.0, 1.0) - clamp(round(n[j].z), -1.0, 1.0));
    float c = own + 0.02 * s;
    if (c < e) { e = c; best = vec4(f.xyz, abs(abs(f.z) - 1.0) < 0.3 ? 0.0 : own); }
  }
  o = best;
}`;

/** Full size: the motions around this pixel vote with the pictures they
 * bring from both frames. Where none agrees, and in a region that cannot be
 * followed, the two frames mix as frame blending does. A pair that hardly
 * matches at all is a cut or a flash: the first frame stands until the
 * second's time. */
const WARP_FS = `${HEAD}
uniform sampler2D u_a, u_b, u_f, u_doubt;
uniform vec2 u_inv0;
uniform float u_t;
vec4 at(sampler2D s, vec2 p) { vec4 c = textureLod(s, p, 0.0); return vec4(c.rgb * c.a, c.a); }
void main() {
  vec4 a = at(u_a, v_uv), c = a;
  if (texture(u_doubt, v_uv).y >= 0.1) {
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
      if (abs(f.z) < 0.5) { w *= exp(-(k.x + k.y + k.z) * 6.0) + 0.01; col += w * mix(ca, cb, u_t); }
      else { w *= 0.3; col += w * (f.z < 0.0 ? ca : cb); }
      sum += w;
    }
    float bad = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) bad += smoothstep(0.1, 0.22, texture(u_f, v_uv + vec2(x, y) * 1.5 / vec2(n)).w);
    bad = max(bad / 6.0, texture(u_doubt, v_uv).x);
    c = mix(col / sum, mix(a, at(u_b, v_uv), u_t), min(bad, 1.0));
  }
  o = vec4(c.rgb / max(c.a, 0.001), c.a);
}`;

// ---- noise reduction (ADR-185) -----------------------------------------------------
// A frame is averaged with the two before and the two after it, each read along
// its motion. u_0: the frame; u_1 to u_4: the next, the last, the one after next
// and the one before last; u_near, u_far: where the first two and the other two
// went, in pixels of the picture. u_var: the noise's variance. u_light: what
// brings those four to the frame's own light (deflicker's gains).

const AROUND = `
uniform sampler2D u_0, u_1, u_2, u_3, u_4, u_near, u_far;
uniform float u_var;
uniform vec4 u_light;
`;

/** Where two neighbors went, to a fraction of a pixel: the measured motions
 * (two in a chain for the further pair), put right twice by the slope of the
 * picture (Lucas and Kanade), where there is more slope than noise. */
const ALIGN_FS = `${HEAD}${AROUND}
uniform sampler2D u_fa, u_fb, u_ga, u_gb;
uniform bool u_chain;
uniform vec2 u_inv0;
uniform float u_lod;
uniform int u_tries;
void main() {
  vec2 size = vec2(textureSize(u_0, 0));
  vec4 m = vec4(texture(u_fa, v_uv).xy, texture(u_fb, v_uv).xy) * u_inv0.xyxy;
  if (u_chain) m += vec4(texture(u_ga, v_uv + m.xy).xy, texture(u_gb, v_uv + m.zw).xy) * u_inv0.xyxy;
  vec2 light = u_chain ? u_light.zw : u_light.xy;
  vec3 h = vec3(0.0);
  vec4 r = vec4(0.0);
  for (int i = 0; i < u_tries; i++) {
    int j = i % 49;
    float l = i < 49 ? u_lod : 1.0;
    vec2 px = exp2(l) / size, q = v_uv + (vec2(j % 7, j / 7) - 3.0) * px;
    vec3 c = textureLod(u_0, q, l).rgb;
    vec3 gx = 0.5 * (textureLod(u_0, q + vec2(px.x, 0.0), l).rgb - textureLod(u_0, q - vec2(px.x, 0.0), l).rgb);
    vec3 gy = 0.5 * (textureLod(u_0, q + vec2(0.0, px.y), l).rgb - textureLod(u_0, q - vec2(0.0, px.y), l).rgb);
    vec3 a = c - light.x * textureLod(u_1, q + m.xy, l).rgb, b = c - light.y * textureLod(u_2, q + m.zw, l).rgb;
    h += vec3(dot(gx, gx), dot(gx, gy), dot(gy, gy));
    r += vec4(dot(gx, a), dot(gy, a), dot(gx, b), dot(gy, b));
    if (j == 48) {
      h.xz += 73.0 * u_var;
      m += clamp(vec4(h.z * r.x - h.y * r.y, h.x * r.y - h.y * r.x, h.z * r.z - h.y * r.w, h.x * r.w - h.y * r.z) / (h.x * h.z - h.y * h.y), -1.0, 1.0) * px.xyxy;
      h = vec3(0.0);
      r = vec4(0.0);
    }
  }
  o = m * size.xyxy;
}`;

/** How far each neighbor is the same picture here (1) or not (0): by the
 * difference of a patch, against what the noise alone makes. */
const ALIKE_FS = `${HEAD}${AROUND}
uniform vec4 u_has;
uniform int u_tries;
void main() {
  vec2 size = vec2(textureSize(u_0, 0));
  vec4 n = texture(u_near, v_uv) / size.xyxy, f = texture(u_far, v_uv) / size.xyxy, d = vec4(0.0);
  for (int i = 0; i < u_tries; i++) {
    vec2 q = v_uv + (vec2(i % 3, i / 3) - 1.0) * 3.0 / size;
    vec3 c = textureLod(u_0, q, 1.0).rgb;
    vec3 a = u_light.x * textureLod(u_1, q + n.xy, 1.0).rgb - c, b = u_light.y * textureLod(u_2, q + n.zw, 1.0).rgb - c;
    vec3 e = u_light.z * textureLod(u_3, q + f.xy, 1.0).rgb - c, g = u_light.w * textureLod(u_4, q + f.zw, 1.0).rgb - c;
    d += vec4(dot(a, a), dot(b, b), dot(e, e), dot(g, g));
  }
  vec4 x = abs(v_uv.x + vec4(n.xz, f.xz) - 0.5), y = abs(v_uv.y + vec4(n.yw, f.yw) - 0.5);
  o = (1.0 - smoothstep(0.7 * u_var, 2.2 * u_var, d / 27.0)) * step(max(x, y), vec4(0.5)) * u_has;
}`;

/** The average. Alpha: the share of the noise's variance that is left. */
const GATHER_FS = `${HEAD}${AROUND}
uniform sampler2D u_w;
void main() {
  vec2 size = vec2(textureSize(u_0, 0));
  vec4 w = texture(u_w, v_uv), l = w * u_light, n = texture(u_near, v_uv) / size.xyxy, f = texture(u_far, v_uv) / size.xyxy;
  vec3 s = texture(u_0, v_uv).rgb
    + l.x * textureLod(u_1, v_uv + n.xy, 0.0).rgb + l.y * textureLod(u_2, v_uv + n.zw, 0.0).rgb
    + l.z * textureLod(u_3, v_uv + f.xy, 0.0).rgb + l.w * textureLod(u_4, v_uv + f.zw, 0.0).rgb;
  float k = 1.0 / (1.0 + dot(w, vec4(1.0)));
  o = vec4(s * k, k);
}`;

/** What noise is left goes inside the frame, among pixels no further apart
 * than it makes them: little where five frames met, more where the picture
 * was seen once. */
const FINISH_FS = `${HEAD}
uniform sampler2D u_0, u_sum;
uniform float u_var;
uniform int u_tries;
void main() {
  vec4 c = texture(u_sum, v_uv), s = vec4(0.0);
  vec2 px = 1.5 / vec2(textureSize(u_0, 0));
  for (int i = 0; i < u_tries; i++) {
    vec2 p = vec2(i % 5, i / 5) - 2.0;
    vec3 q = textureLod(u_sum, v_uv + p * px, 0.0).rgb, d = q - c.rgb;
    s += vec4(q, 1.0) * exp(-dot(p, p) / 5.0 - dot(d, d) / (9.0 * u_var * c.a));
  }
  o = vec4(s.rgb / s.a, texture(u_0, v_uv).a);
}`;

/** Every program: name, vertex and fragment shader. */
export const FLOW_PROGRAMS = {
  feature: [FLOW_VS, FEATURE_FS], half: [FLOW_VS, HALF_FS], match: [FLOW_VS, MATCH_FS], refine: [FLOW_VS, REFINE_FS], median: [FLOW_VS, MEDIAN_FS],
  check: [FLOW_VS, CHECK_FS], hidden: [FLOW_VS, HIDDEN_FS], splat: [SPLAT_VS, SPLAT_FS], choose: [FLOW_VS, CHOOSE_FS], settle: [FLOW_VS, SETTLE_FS],
  ground: [FLOW_VS, GROUND_FS], change: [FLOW_VS, CHANGE_FS], doubt: [FLOW_VS, DOUBT_FS], soft: [FLOW_VS, SOFT_FS], warp: [FLOW_VS, WARP_FS],
  align: [FLOW_VS, ALIGN_FS], alike: [FLOW_VS, ALIKE_FS], gather: [FLOW_VS, GATHER_FS], finish: [FLOW_VS, FINISH_FS],
} as const;