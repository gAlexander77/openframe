import { expect, it } from "vitest";
import { hearingOf, nobodySpeaks, TRANSCRIPT_MODEL, writtenIn } from "./speechLanguage";

it("English has its own model, which is never told a language", () => {
  for (const language of ["en", "English", "english"]) expect(hearingOf({ language })).toEqual({ model: TRANSCRIPT_MODEL, language: null });
  expect(hearingOf({ model: TRANSCRIPT_MODEL })).toEqual({ model: TRANSCRIPT_MODEL, language: null });
});

it("any other language, or one to be told by ear, gets a model that knows it", () => {
  expect(hearingOf({ language: "es" })).toEqual({ model: expect.not.stringContaining(".en_"), language: "es" });
  for (const language of ["", "auto", null]) expect(hearingOf({ language })).toEqual({ model: expect.not.stringContaining(".en_"), language: null });
  expect(() => hearingOf({ model: TRANSCRIPT_MODEL, language: "es" })).toThrow(/only English/);
  expect(() => hearingOf({ model: TRANSCRIPT_MODEL, language: "auto" })).toThrow(/only English/);
});

it("only a long stretch can be told to hold no speech", () => {
  expect(nobodySpeaks({ silent: 0.6 }, 24)).toBe(true);
  expect(nobodySpeaks({ silent: 0.45 }, 24)).toBe(false); // the highest that speech under music got
  expect(nobodySpeaks({ silent: 0.92 }, 1.5)).toBe(false); // and speech of 1.5 s
});

it("a stretch too short to tell keeps the language last heard for sure", () => {
  expect(writtenIn({ language: "de", sure: 0.53 }, "nl")).toBe("nl");
  expect(writtenIn({ language: "de", sure: 0.9 }, "nl")).toBe("de");
  expect(writtenIn({ language: "de", sure: 0.3 })).toBe("de");
});
