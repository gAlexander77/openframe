import { expect, it } from "vitest";
import { cleanLumaKey, LUMA_DEFAULT } from "./lumaKey";

it("reads a luma key from a file: numbers in range, defaults for the rest, nothing for what is none", () => {
  expect(cleanLumaKey({ enabled: false, threshold: 0.3, softness: 0.4, invert: true })).toEqual({ enabled: false, threshold: 0.3, softness: 0.4, invert: true });
  expect(cleanLumaKey({ threshold: 7, softness: "soft" })).toEqual({ enabled: true, threshold: 1, softness: LUMA_DEFAULT.softness });
  for (const none of [undefined, null, 3, "on", []]) expect(cleanLumaKey(none)).toBeUndefined();
});
