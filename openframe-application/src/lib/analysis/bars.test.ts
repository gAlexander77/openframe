import { expect, it } from "vitest";
import { pictureInsideBars } from "./bars";

const W = 96, H = 54;
/** A frame lit by `light` where `inside` says, black (with a little noise) elsewhere. */
const frame = (inside: (x: number, y: number) => boolean, light = 120) => {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.fill(inside(x, y) ? light : (x * 7 + y * 3) % 17, (y * W + x) * 4, (y * W + x) * 4 + 4);
  return px;
};

it("finds a scope picture inside a 16:9 file, one line in from its edges", () => {
  const scope = (_: number, y: number) => y >= 6 && y < 48;
  expect(pictureInsideBars([frame(scope), frame(scope, 200), frame(scope), frame(() => false), frame(scope)], W, H)).toEqual({ x: 0, y: +(7 / 54).toFixed(4), w: 1, h: +(40 / 54).toFixed(4) });
});

it("finds bars at the sides", () => {
  const tall = (x: number) => x >= 30 && x < 66;
  expect(pictureInsideBars(Array.from({ length: 4 }, () => frame(tall)), W, H)).toEqual({ x: +(31 / 96).toFixed(4), y: 0, w: +(34 / 96).toFixed(4), h: 1 });
});

it("takes no dark sky, lone dark edge or black frame for a bar", () => {
  const all = () => true, ground = (_: number, y: number) => y >= 20;
  // Dark above in every shot, lit to the bottom: a night sky.
  expect(pictureInsideBars(Array.from({ length: 6 }, () => frame(ground)), W, H)).toBeNull();
  // Dark top and bottom, but one shot lights them.
  const scope = (_: number, y: number) => y >= 6 && y < 48;
  expect(pictureInsideBars([frame(scope), frame(scope), frame(scope), frame(all)], W, H)).toBeNull();
  expect(pictureInsideBars(Array.from({ length: 6 }, () => frame(() => false)), W, H)).toBeNull();
  // Three frames are too few to say.
  expect(pictureInsideBars([frame(scope), frame(scope), frame(scope)], W, H)).toBeNull();
});