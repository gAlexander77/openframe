import { describe, expect, it } from "vitest";
import { flowReach, HELD_H, HELD_W, inBetween, samePicture } from "./inBetween";

/** Frames of a file by the picture each shows, as `changed` sees them. */
const film = (shown: string) => (n: number) => n > 0 && n < shown.length && shown[n] !== shown[n - 1];

describe("the two frames an in-between picture is made from", () => {
  it("are the neighbors when every frame moves", () => {
    expect(inBetween(3.25, 4, film("abcdefgh"))).toEqual({ from: 3, to: 4, w: 0.25 });
    expect(inBetween(3, 4, film("abcdefgh"))).toEqual({ from: 3, to: 4, w: 0 });
  });

  it("span a held picture, so motion runs evenly from it to the next", () => {
    const f = film("aaabbbccc");
    const path = [3, 3.5, 4, 4.5, 5, 5.5].map((p) => inBetween(p, 4, f));
    for (const p of path) expect(p).toMatchObject({ from: 3, to: 6 });
    path.forEach((p, i) => expect(p.w).toBeCloseTo(i / 6, 6));
    expect(inBetween(6, 4, f)).toMatchObject({ from: 6, w: 0 });
  });

  it("repeats dropped into film move on with it", () => {
    // Every fifth frame a repeat: b b, then on.
    expect(inBetween(1.5, 5, film("abbcde"))).toEqual({ from: 1, to: 3, w: 0.25 });
    expect(inBetween(3.5, 5, film("abbcde"))).toEqual({ from: 3, to: 4, w: 0.5 });
  });

  it("a long hold stands still and moves over the last frames in reach", () => {
    const f = film("aaaaaaaaaaaab");
    // Neighbors inside a hold: the same picture.
    expect(inBetween(2.5, 4, f)).toEqual({ from: 2, to: 3, w: 0.5 });
    expect(inBetween(8, 4, f)).toEqual({ from: 8, to: 12, w: 0 });
    expect(inBetween(10, 4, f)).toEqual({ from: 8, to: 12, w: 0.5 });
  });

  it("never reaches before the first frame, and a hold at the end stays", () => {
    expect(inBetween(0.5, 4, film("aab"))).toEqual({ from: 0, to: 2, w: 0.25 });
    expect(inBetween(7.5, 4, film("abbbbbbbbb"))).toEqual({ from: 7, to: 8, w: 0.5 });
  });

  it("gives the same picture whichever way it is reached, never going back", () => {
    const f = film("aabbbcddddddde");
    let last = -1;
    for (let p = 0; p < 13; p += 0.25) {
      const { from, to, w } = inBetween(p, 4, f);
      const at = from + w * (to - from);
      expect(at).toBeCloseTo(p, 6);
      expect(at).toBeGreaterThan(last);
      last = at;
    }
  });

  it("a sixth of a second, whatever the file's rate", () => {
    expect([12, 24, 30, 60].map(flowReach)).toEqual([2, 4, 5, 10]);
  });
});

describe("the same picture twice", () => {
  const flat = () => new Uint8Array(HELD_W * HELD_H).fill(120);
  it("survives a compressor's noise", () => {
    const b = flat().map((v, i) => v + ((i * 7) % 9) - 4);
    expect(samePicture(flat(), b)).toBe(true);
  });
  it("a small mouth opening is a new one", () => {
    const b = flat();
    for (const at of [5000, 5001, 5160, 5161]) b[at] = 90;
    expect(samePicture(flat(), b)).toBe(false);
  });
});