// The playhead after an edit that shortens the timeline, and undo with a
// drag still open: both need the store's own state, not only the document.

import { beforeEach, expect, it } from "vitest";
import { createProject, createTextClip } from "../lib/project/defaults";
import { updateClip } from "../lib/project/ops";
import type { Project } from "../lib/project/types";
import { store } from "./store";

let id: string;
const length = (duration: number) => (p: Project) => updateClip(p, id, (c) => ({ ...c, duration }));
const duration = () => store.get().project.tracks[0].clips[0].duration;

beforeEach(() => {
  const p = createProject();
  const clip = createTextClip("Shot", 0, 100);
  id = clip.id;
  p.tracks[0].clips.push(clip);
  store.load(p);
});

it("an edit, an undo or a redo that shortens the timeline takes the playhead to its end", () => {
  store.seek(90);
  store.edit("Trim", length(50));
  expect(store.get().playhead).toBe(50);
  store.undo();
  store.seek(90);
  store.redo();
  expect(store.get().playhead).toBe(50);
  store.edit("Longer", length(80));
  store.seek(70);
  store.undo();
  expect(store.get().playhead).toBe(50);
});

it("a drag moves the playhead only when it ends", () => {
  store.seek(90);
  store.beginGesture();
  store.previewGesture(length(50));
  expect(store.get().playhead).toBe(90);
  store.previewGesture(length(95));
  store.endGesture("Trim");
  expect(store.get().playhead).toBe(90);
});

it("undo during a drag cancels the drag, and keeps the step before it and redo", () => {
  store.edit("First", length(90));
  store.edit("Second", length(80));
  store.undo();
  store.beginGesture();
  store.previewGesture(length(40), "Trim");
  store.undo();
  expect(duration()).toBe(90);
  expect(store.gesturing()).toBe(false);
  // The pointer is still down: its next moves change nothing.
  store.previewGesture(length(30), "Trim");
  store.endGesture("Trim");
  expect(duration()).toBe(90);
  expect(store.history()).toMatchObject({ undo: ["First"], redo: ["Second"] });
});
