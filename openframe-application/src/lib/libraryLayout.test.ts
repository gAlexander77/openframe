import { describe, expect, it } from "vitest";
import { libraryLayout } from "./libraryLayout";

// Ten main tabs and four that live in More, 50 px each; More is 40.
const widths = Array.from({ length: 14 }, () => 50);
const at = (room: number, open = 0) => libraryLayout(widths, 10, 40, room, open);

describe("libraryLayout", () => {
  it("shows every main tab when they fit, and never one of More's", () => {
    expect(at(540).row).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(at(2000).fits).toBe(10);
  });

  it("drops main tabs from the end, for the More menu to list", () => {
    expect(at(539).fits).toBe(9);
    expect(at(319)).toEqual({ fits: 5, row: [0, 1, 2, 3, 4], narrow: false });
    expect(at(240)).toEqual({ fits: 4, row: [0, 1, 2, 3], narrow: true });
  });

  it("brings the open tab into the row when it is in More, the one it pushes out going to the menu", () => {
    expect(at(319, 7)).toEqual({ fits: 4, row: [0, 1, 2, 3, 7], narrow: false });
    expect(at(2000, 12).row).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);
  });

  it("never asks for more room than the row has", () => {
    for (let room = 140; room <= 1200; room += 7)
      for (let open = 0; open < widths.length; open++) {
        const { row, fits } = at(room, open);
        expect(row).toContain(open);
        // The menu lists main tabs from `fits` on: every tab is in one or the other.
        for (let i = 0; i < 10; i++) expect(row.includes(i) || i >= fits).toBe(true);
        expect(row.length * 50 + 40).toBeLessThanOrEqual(room);
      }
  });
});