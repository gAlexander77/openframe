// The playhead after an edit that shortens the timeline, and undo with a
// drag still open: both need the store's own state, not only the document.

import { beforeEach, expect, it, vi } from "vitest";
import { createProject, createTextClip } from "../lib/project/defaults";
import { updateClip } from "../lib/project/ops";
import type { Project } from "../lib/project/types";
import { store } from "./store";
import { toast } from "./toast";

vi.mock("./toast", () => ({ toast: vi.fn() }));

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

it("no control changes a locked track's clips: the edit is refused and says why, once a drag", () => {
  store.edit("Lock", (p) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, locked: true })) }));
  vi.mocked(toast).mockClear();
  // A color picker's drag is an edit at every step.
  store.edit("Trim", length(50));
  store.edit("Trim", length(45));
  store.beginGesture();
  store.previewGesture(length(40));
  store.previewGesture(length(30));
  store.endGesture("Trim");
  expect(duration()).toBe(100);
  expect(store.history().undo).toEqual(["Lock"]);
  expect(vi.mocked(toast).mock.calls.map(([m]) => m)).toEqual(Array(2).fill(expect.stringContaining("is locked. Unlock it")));
  // What is not on the track still changes, and so does unlocking it.
  store.edit("Rename", (p) => ({ ...p, name: "Cut 2" }));
  store.edit("Unlock", (p) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, locked: false })) }));
  store.edit("Trim", length(50));
  expect([store.get().project.name, duration()]).toEqual(["Cut 2", 50]);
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

it("an edit that lands during a drag goes under it, and each is undone by itself", () => {
  const rename = (name: string) => store.edit("Rename", (p) => ({ ...p, name }));
  store.beginGesture();
  store.previewGesture(length(50));
  rename("Found");
  expect([store.get().project.name, duration()]).toEqual(["Found", 50]);
  store.previewGesture(length(40));
  store.editDocument("Rename", (p) => ({ ...p, name: `${p.name} twice` }));
  store.previewGesture(length(30));
  store.endGesture("Trim");
  expect([store.get().project.name, duration()]).toEqual(["Found twice", 30]);
  expect(store.history().undo.slice(0, 3)).toEqual(["Trim", "Rename", "Rename"]);
  store.undo();
  expect([store.get().project.name, duration()]).toEqual(["Found twice", 100]);
  store.undo();
  expect([store.get().project.name, duration()]).toEqual(["Found", 100]);
  store.redo();
  store.redo();
  expect([store.get().project.name, duration()]).toEqual(["Found twice", 30]);
});

it("an edit that lands during a drag stays when the drag is canceled, or never moved", () => {
  const rename = (name: string) => store.edit("Rename", (p) => ({ ...p, name }));
  const steps = store.history().undo.length;
  store.beginGesture();
  store.previewGesture(length(50));
  rename("Kept");
  store.cancelGesture();
  expect([store.get().project.name, duration()]).toEqual(["Kept", 100]);
  store.beginGesture();
  rename("Kept too");
  store.endGesture("Trim");
  expect([store.get().project.name, duration()]).toEqual(["Kept too", 100]);
  expect(store.history().undo.length).toBe(steps + 2);
});

it("a drag lets go when an edit takes away what it drags", () => {
  const gone = (p: Project) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, clips: [] })) });
  store.beginGesture();
  const step = (p: Project) => { if (!p.tracks.some((t) => t.clips.length)) throw new Error("No such clip"); return length(50)(p); };
  store.previewGesture(step);
  store.edit("Delete", gone);
  expect(store.gesturing()).toBe(false);
  expect(() => store.previewGesture(step, "Trim")).not.toThrow();
  store.endGesture("Trim");
  expect(store.history().undo[0]).toBe("Delete");
  expect(store.get().project.tracks.flatMap((t) => t.clips)).toEqual([]);
});
