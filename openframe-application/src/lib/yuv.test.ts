import { expect, it } from "vitest";
import { frameLayout, toI420A } from "./yuv";

const frame = (w: number, h: number, at: (x: number, y: number) => number[]) =>
  new Uint8Array(Array.from({ length: h * w }, (_, i) => at(i % w, Math.floor(i / w))).flat());

it("writes BT.709 video levels with the alpha as it is", () => {
  // ffmpeg's values for these colors (scale=out_color_matrix=bt709:out_range=tv).
  for (const [rgb, yuv] of [[[255, 255, 255], [235, 128, 128]], [[0, 0, 0], [16, 128, 128]], [[255, 0, 0], [63, 102, 240]], [[0, 0, 255], [32, 240, 118]], [[255, 224, 0], [200, 26, 151]]]) {
    const out = toI420A(frame(2, 2, () => [...rgb, 77]), 2, 2);
    expect([...out]).toEqual([yuv[0], yuv[0], yuv[0], yuv[0], yuv[1], yuv[2], 77, 77, 77, 77]);
  }
});

it("averages chroma over two by two, and holds the edge of an odd size", () => {
  const out = toI420A(frame(3, 3, (x) => (x === 2 ? [0, 0, 255, 255] : [255, 0, 0, 0])), 3, 3);
  expect(out.length).toBe(9 + 4 + 4 + 9);
  expect([...out.slice(9, 13)]).toEqual([102, 240, 102, 240]);
  expect([...out.slice(17)]).toEqual([0, 0, 255, 0, 0, 255, 0, 0, 255]);
});

it("sizes what a frame is packed into", () => {
  expect(frameLayout("I420", 1080, 1920)).toEqual({ row: 270, rows: 2880, bytes: 3_110_400 });
  expect(frameLayout("RGBA", 1080, 1920)).toEqual({ row: 1080, rows: 1920, bytes: 8_294_400 });
  expect(frameLayout("RGB24", 1080, 1920)).toEqual({ row: 1080, rows: 1440, bytes: 6_220_800 });
  // Six pixels in 16 bytes, rows padded to 128: what FFmpeg expects of v210.
  expect(frameLayout("V210", 1920, 1080)).toEqual({ row: 1280, rows: 1080, bytes: 5120 * 1080 });
  expect(frameLayout("V210", 1080, 1920)).toEqual({ row: 736, rows: 1920, bytes: 2944 * 1920 });
  // Sizes that end inside a group still fit.
  for (const as of ["I420", "RGBA", "RGB24", "V210"] as const) for (const [w, h] of [[854, 480], [1082, 64], [606, 1078]]) {
    const { row, rows, bytes } = frameLayout(as, w, h);
    expect(row * rows * 4).toBeGreaterThanOrEqual(bytes);
    expect(Number.isInteger(bytes)).toBe(true);
  }
});
