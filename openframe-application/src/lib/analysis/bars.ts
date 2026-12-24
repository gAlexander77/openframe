// Black bars burned into a file (a scope picture delivered inside a 16:9
// frame): filling a tall canvas with such a file shows its bars, and
// nothing said the file had any (ADR-159).

/** The darkest a bar's pixels get read back as: video black, with the
 * noise a compressed file leaves in it. */
const BLACK = 24;

/**
 * The part of the picture inside its burned-in bars, in fractions of the
 * frame, from frames spread over the file (RGBA, one size); null when there
 * are none. A bar is black in every frame and the same on both sides, so a
 * night shot's dark sky is not one; four frames with a picture are needed
 * to say so.
 */
export function pictureInsideBars(frames: ArrayLike<number>[], width: number, height: number): { x: number; y: number; w: number; h: number } | null {
  const rows = new Uint8Array(height), cols = new Uint8Array(width);
  let seen = 0;
  for (const px of frames) {
    const row = new Uint32Array(height), col = new Uint32Array(width);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (Math.max(px[i], px[i + 1], px[i + 2]) > BLACK) {
          row[y]++;
          col[x]++;
        }
      }
    if (!row.some(Boolean)) continue; // a black frame tells nothing
    seen++;
    // A stray speck of noise is not a picture.
    row.forEach((n, y) => n > width * 0.02 && (rows[y] = 1));
    col.forEach((n, x) => n > height * 0.02 && (cols[x] = 1));
  }
  if (seen < 4) return null;
  const inside = (lit: Uint8Array): [number, number] | null => {
    const n = lit.length, a = lit.indexOf(1), b = n - 1 - lit.lastIndexOf(1);
    // One line more each side: the bar's edge is blended into the picture.
    return a >= n * 0.025 && b >= n * 0.025 && Math.abs(a - b) <= Math.max(2, n * 0.02) ? [(a + 1) / n, (n - a - b - 2) / n] : null;
  };
  const v = inside(rows), h = inside(cols);
  if (!v && !h) return null;
  const f = (x: number) => +x.toFixed(4);
  return { x: f(h?.[0] ?? 0), y: f(v?.[0] ?? 0), w: f(h?.[1] ?? 1), h: f(v?.[1] ?? 1) };
}