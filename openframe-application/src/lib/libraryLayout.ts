// The library panel at its size (the splitter, the window, the docked
// assistant all change it). Its tabs are CapCut's: one row of icons over
// labels, always. Fifteen of them as bare icons took two rows at 1280 x 720
// and said nothing (ADR-156), so the row holds the main tabs that fit, in
// their order, and a More menu names every other one.

/** Below this panel width a category list (Effects, Stickers) moves from a
 * side column to wrapped chips above the cards, which then keep two
 * columns instead of one. */
export const NARROW = 300;

export interface LibraryLayout {
  /** How many main tabs, from the first, the row shows. The menu lists
   * every one after them, so a tab is always in one or the other. */
  fits: number;
  /** The tabs in the row: those, and the open one when it is in More (it
   * may push the last of them into the menu, so the row always shows where
   * you are). */
  row: number[];
  /** Category lists above the content rather than beside it. */
  narrow: boolean;
}

/** `widths`: every tab's, the `main` ones first; `more`: the More button's;
 * `room`: what the row has; `open`: the open tab. */
export function libraryLayout(widths: number[], main: number, more: number, room: number, open: number): LibraryLayout {
  const fitting = (left: number) => {
    let n = 0;
    while (n < main && (left -= widths[n]) >= 0) n++;
    return n;
  };
  const all = fitting(room - more), inRow = open < all;
  const fits = inRow ? all : fitting(room - more - widths[open]);
  return { fits, row: [...widths.slice(0, fits).map((_, i) => i), ...(inRow ? [] : [open])], narrow: room < NARROW };
}