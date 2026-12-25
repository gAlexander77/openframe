import { expect, it } from "vitest";
import { toI420A } from "./yuv";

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
