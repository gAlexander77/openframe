import { expect, it } from "vitest";
import { missingFontNote } from "./fontNote";

it("names the font a file was added under when the family inside it was asked for", () => {
  expect(missingFontNote("Quill Narrow", ["Other Face", "QuillNarrow-SemiBold"])).toBe('No font named "Quill Narrow" is here, so its text draws in a fallback face. Did you mean "QuillNarrow-SemiBold"? A font from a file goes by its file\'s name; import_media adds one.');
  expect(missingFontNote("Nowhere", ["Other Face"])).toContain('(added here: "Other Face")');
  expect(missingFontNote("Nowhere", [])).toBe('No font named "Nowhere" is here, so its text draws in a fallback face. A font from a file goes by its file\'s name; import_media adds one.');
});