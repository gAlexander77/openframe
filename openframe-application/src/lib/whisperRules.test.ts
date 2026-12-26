import { expect, it } from "vitest";
import { whisperRules } from "./whisperRules";

const T = 1000, at = (i: number) => T + i, times = (n: number, ...phrase: number[]) => Array.from({ length: n }, () => phrase).flat();

it("times never go back, and a segment has a length", () => {
  expect(whisperRules([], T).earliest).toBe(0);
  // Opened at 0.00: it cannot close there.
  expect(whisperRules([at(0)], T).earliest).toBe(1);
  expect(whisperRules([at(0), 5, 6], T).earliest).toBe(1);
  // Closed at 50: the next may open at 50, and close from 51.
  expect(whisperRules([at(0), 5, 6, at(50)], T).earliest).toBe(50);
  expect(whisperRules([at(0), 5, 6, at(50), at(50)], T).earliest).toBe(51);
});

it("ends a word or phrase said over and over, also with times between", () => {
  expect(whisperRules([at(0), 1, 2, ...times(8, 7)], T).end).toBe(true);
  expect(whisperRules([at(0), ...times(8, 7, 8, 9)], T).end).toBe(true);
  expect(whisperRules([at(0), ...Array.from({ length: 8 }, (_, i) => [7, 8, at(i + 1), at(i + 1)]).flat()], T).end).toBe(true);
});

it("leaves speech alone", () => {
  expect(whisperRules([at(0), ...times(7, 7)], T).end).toBe(false);
  expect(whisperRules([at(0), ...times(12, 7), 3], T).end).toBe(false);
  expect(whisperRules([at(0), ...Array.from({ length: 200 }, (_, i) => (i * 37) % 101)], T).end).toBe(false);
});
