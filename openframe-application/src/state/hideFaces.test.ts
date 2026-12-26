import { beforeEach, expect, it, vi } from "vitest";
import type { Face } from "../lib/analysis/faces";
import { runCommand } from "../lib/commands";
import { coverAt } from "../lib/hideFaces";
import { clipForAsset, createProject } from "../lib/project/defaults";
import { addClip, mainTrack } from "../lib/project/ops";
import type { Asset, Project } from "../lib/project/types";

// Hide faces as an edit: which file it changes, and what it answers. Every file
// has one face all through, on the left.
const seen: Face = { left: 0.1, right: 0.3, top: 0.2, bottom: 0.6, score: 0.9 };
vi.mock("../platform", () => ({ platform: { kind: "web" } }));
vi.mock("./toast", () => ({ toast: () => "toast", updateToast: () => {}, dismiss: () => {} }));
vi.mock("../engine/thumbs", () => ({ notifyThumbs: () => {} }));
vi.mock("../engine/faces", () => ({
  scanFaces: vi.fn(async (_: Asset, from: number, to: number) => ({ looks: Array.from({ length: Math.floor((to - from) * 10) }, (_, i) => ({ t: from + i / 10, faces: [seen] })), cuts: [] })),
}));

import { run } from "./actions";
import { coversHere, hideFaces, targetFor, toggleCover } from "./ai";
import { store } from "./store";

const file = (id: string, src = `${id}.mp4`): Asset => ({ id, kind: "video", name: src, src, duration: 4, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false, size: 5 });
/** A project with a clip `c-<id>` of each asset, one after the other, four seconds each. */
function film(...assets: Asset[]): Project {
  return assets.reduce<Project>((p, a, i) => addClip(p, mainTrack(p).id, { ...clipForAsset(a, i * 120, p.fps), id: `c-${a.id}` }), { ...createProject(), assets });
}
const covers = (id: string, t = 1) => { const c = coverAt(store.document().assets.find((a) => a.id === id)!.hideFaces, t); return !c ? "bare" : c.whole ? "whole" : c.ovals.length; };
beforeEach(() => store.load(film(file("a"), file("b"))));

it("uncovers the face the button was made for, whichever clip was selected first", async () => {
  await hideFaces("c-a");
  await hideFaces("c-b");
  store.select(["c-a", "c-b"]);
  store.seek(150);
  const [button, ...more] = coversHere();
  expect([button.asset.id, more.length]).toEqual(["b", 0]);
  toggleCover(button.asset, button.face);
  expect([covers("a"), covers("b")]).toEqual([1, "bare"]);
  expect(coversHere()).toMatchObject([{ off: true }]);
});

it("takes a photo and a GIF as well", async () => {
  store.load(film({ ...file("s", "s.png"), kind: "image", duration: 0 }, { ...file("g", "g.gif"), kind: "image", duration: 2, animated: true }));
  store.select(["c-s"]);
  expect(targetFor("faces")).toMatchObject({ clip: { id: "c-s" } });
  expect(targetFor("cutout")).toMatch(/video/);
  expect(await hideFaces("c-s")).toMatchObject({ faces: 1, none_found: [] });
  expect(await hideFaces("c-g")).toMatchObject({ faces: 1, none_found: [] });
  store.seek(store.document().tracks.flatMap((t) => t.clips)[0].start);
  toggleCover(coversHere()[0].asset, coversHere()[0].face);
  expect([covers("s", 0), covers("g")]).toEqual(["bare", 1]);
});

it("keeps one record for a file imported twice", async () => {
  store.load(film(file("a"), file("a2", "a.mp4")));
  const { covers: [{ face }], faces } = await hideFaces("c-a2");
  expect([faces, covers("a"), covers("a2")]).toEqual([1, 1, 1]);
  await hideFaces("c-a", { uncover: [face] });
  expect([covers("a"), covers("a2")]).toEqual(["bare", "bare"]);
  await hideFaces("c-a2", { off: true });
  expect(store.document().assets.map((a) => a.hideFaces)).toEqual([undefined, undefined]);
  store.undo();
  expect(store.document().assets[0].hideFaces!.faces[0].off).toBe(true);
  // A third import, by any edit.
  store.edit("Import", (p) => ({ ...p, assets: [...p.assets, file("a3", "a.mp4")] }));
  expect(store.document().assets[2].hideFaces).toBe(store.document().assets[0].hideFaces);
});

it("pastes the covers a file has now, not those of the copy", async () => {
  store.select(["c-a"]);
  run("copy");
  await hideFaces("c-a");
  store.load(film(file("other", "a.mp4")));
  run("paste");
  expect(store.document().tracks.flatMap((t) => t.clips)).toHaveLength(2);
  expect(store.document().assets.map((a) => covers(a.id))).toEqual([1, 1]);
});

it("counts the faces inside a compound clip, open or not", async () => {
  const p = film(file("a"), file("b"));
  store.load(runCommand(p, "create_compound_clip", { clip_ids: ["c-a"] }));
  const shell = store.document().tracks.flatMap((t) => t.clips)[0].id;
  expect(await hideFaces("c-a")).toMatchObject({ faces: 1, covers: [{ from: 0, to: 4, compound_clip_id: shell }], none_found: [] });
  store.openCompound(shell);
  expect(await hideFaces("c-a", { uncover: [] })).toMatchObject({ faces: 1, covers: [{ from: 0, to: 4 }] });
});