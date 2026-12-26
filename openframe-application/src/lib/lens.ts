// Lens correction (ADR-185): straightens the bend a wide lens gives lines near
// the edges (barrel), or puts one back (pincushion). The model is a fisheye's
// with one number, its half angle: a point at the angle t from the lens's axis
// lies t from the picture's middle, where a straight picture has it at tan(t).
// It works on the picture inside the clip's frame, under its crop and masks, as
// stabilization does. The layer shader (engine/shaders.ts, bend) does the same.

/** `amount` -100 to 100: above 0 straightens a wide lens, below 0 the
 * opposite. `fill`: zoomed until no empty edge shows, else all of the
 * picture is shown. */
export interface Lens { amount: number; fill: boolean }

/** The half angle to a corner at 100, in radians: 143 degrees across, past
 * the widest action camera's. */
const WIDEST = 1.25;

/** Half the picture's width and height, in half diagonals; the bend: its half
 * angle, negative for the opposite; and the zoom of what is asked about. */
export type LensShape = [hx: number, hy: number, bend: number, zoom: number];

export function lensShape({ amount, fill }: Lens, aspect: number): LensShape {
  const hy = 1 / Math.hypot(aspect, 1), hx = hy * aspect, a = Math.min(100, Math.max(-100, amount));
  const bend = Math.sign(a) * WIDEST * Math.sqrt(Math.abs(a) / 100);
  if (!bend) return [hx, hy, 0, 1];
  // The corners stay where they are; the middle of the longer edges (nearest
  // the center) is what then lies furthest out of place.
  const near = Math.min(hx, hy), zoom = straight(near, bend) / near;
  return [hx, hy, bend, fill ? Math.min(1, zoom) : Math.max(1, zoom)];
}

/** How far from the middle a point `r` away in the straight picture is in the
 * filmed one; a corner's is 1 in both. */
const filmed = (r: number, bend: number) => (bend > 0 ? Math.atan(r * Math.tan(bend)) / bend : Math.tan(Math.min(-r * bend, 1.5)) / Math.tan(-bend));
const straight = (r: number, bend: number) => (bend > 0 ? Math.tan(Math.min(r * bend, 1.5)) / Math.tan(bend) : Math.atan(r * Math.tan(-bend)) / -bend);

const moved = ([hx, hy, bend]: LensShape, u: number, v: number, before: number, after: number, how: typeof filmed) => {
  if (!bend) return { u, v };
  const x = (u - 0.5) * 2 * hx * before, y = (v - 0.5) * 2 * hy * before, r = Math.max(1e-6, Math.hypot(x, y)), k = (how(r, bend) / r) * after;
  return { u: 0.5 + (x * k) / (2 * hx), v: 0.5 + (y * k) / (2 * hy) };
};

/** The point of the filmed picture shown at (u, v) of the straight one, both 0
 * to 1 across it. */
export const toFilmed = (s: LensShape, u: number, v: number) => moved(s, u, v, s[3], 1, filmed);
/** The other way: where the filmed point (u, v) is shown. */
export const toStraight = (s: LensShape, u: number, v: number) => moved(s, u, v, 1, 1 / s[3], straight);

/** A clip's lens correction from untrusted JSON; undefined when there is none. */
export function cleanLens(raw: unknown): Lens | undefined {
  const l = raw as Partial<Lens> | null | undefined;
  return l && typeof l === "object" && Number.isFinite(l.amount) ? { amount: Math.min(100, Math.max(-100, l.amount!)), fill: l.fill !== false } : undefined;
}
