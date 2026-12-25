/** How a finished frame leaves the GPU: I420 for the page's own encoders,
 * the rest for FFmpeg. */
export type FrameLayout = "I420" | "RGBA" | "RGB24" | "V210";

/** The target of four-byte pixels a layout is packed into, and the bytes of
 * it the frame takes. v210's rows are padded to 48 pixels, 128 bytes. */
export function frameLayout(as: FrameLayout, width: number, height: number): { row: number; rows: number; bytes: number } {
  if (as === "V210") {
    const row = Math.ceil(width / 48) * 32;
    return { row, rows: height, bytes: row * height * 4 };
  }
  const bytes = width * height * { I420: 1.5, RGB24: 3, RGBA: 4 }[as], row = as === "I420" ? Math.ceil(width / 4) : width;
  return { row, rows: Math.ceil(bytes / 4 / row), bytes };
}

/** RGBA rows to I420A, what an encoder with alpha takes: BT.709 at video
 * levels, chroma averaged over two by two pixels, alpha as it is. By hand
 * because handing over RGBA leaves the levels to each encoder, and they
 * differ: VP9 on a GPU wrote full range and tagged it as video range. */
export function toI420A(rgba: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const cw = (width + 1) >> 1, ch = (height + 1) >> 1;
  const size = width * height, u0 = size, v0 = u0 + cw * ch, a0 = v0 + cw * ch;
  const out = new Uint8Array(a0 + size);
  const kr = 0.2126, kb = 0.0722, kg = 1 - kr - kb, luma = 219 / 255, chroma = 224 / 255;
  for (let i = 0, p = 0; i < size; i++, p += 4) {
    out[i] = 16.5 + luma * (kr * rgba[p] + kg * rgba[p + 1] + kb * rgba[p + 2]);
    out[a0 + i] = rgba[p + 3];
  }
  const cu = chroma / (2 * (1 - kb)), cv = chroma / (2 * (1 - kr));
  for (let y = 0, c = 0; y < height; y += 2) {
    // The last row or column of an odd size counts twice.
    const down = y + 1 < height ? width * 4 : 0;
    for (let x = 0; x < width; x += 2, c++) {
      const p = (y * width + x) * 4, q = x + 1 < width ? p + 4 : p;
      const r = (rgba[p] + rgba[q] + rgba[p + down] + rgba[q + down]) / 4;
      const g = (rgba[p + 1] + rgba[q + 1] + rgba[p + down + 1] + rgba[q + down + 1]) / 4;
      const b = (rgba[p + 2] + rgba[q + 2] + rgba[p + down + 2] + rgba[q + down + 2]) / 4;
      const l = kr * r + kg * g + kb * b;
      out[u0 + c] = 128.5 + (b - l) * cu;
      out[v0 + c] = 128.5 + (r - l) * cv;
    }
  }
  return out;
}
