import { expect, it } from "vitest";
import type { Face } from "./analysis/faces";
import { personFindings } from "./checkFindings";
import { runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { coversShown, facesIn } from "./facesShown";
import { addLooks, cleanHiding, coverAt, facePaths, hidingOf, ovalAt, paintCells, SURE, unseen, type FaceLook } from "./hideFaces";
import { timelineWarnings } from "./interchange/warnings";
import { bringSources } from "./project/copy";
import { clipForAsset, createProject, normalizeProject } from "./project/defaults";
import { removeMedia } from "./project/mediaOrganization";
import { addClip, mainTrack } from "./project/ops";
import { relinkAsset } from "./project/relink";
import type { Asset, FaceHiding, Project, VideoClip } from "./project/types";
import { versionProject } from "./versions";

const asset = { id: "a", kind: "video", name: "a.mp4", src: "a.mp4", duration: 20, fps: 30, width: 1920, height: 1080, hasVideo: true, hasAudio: false, size: 5 } as Asset;
const face = (x: number, y = 0.4, w = 0.1, score = 0.9): Face => ({ left: x - w / 2, right: x + w / 2, top: y - w, bottom: y + w, score });
const at = (from: number, to: number, faces: (t: number) => Face[]): FaceLook[] => Array.from({ length: Math.round((to - from) * 10) }, (_, i) => ({ t: from + i / 10, faces: faces(from + i / 10) }));

/** One face going right from 3 s to 6 s, a second one from 4 s to 5 s, a cut at
 * 7 s and a third face after it. Looked at from 1 s to 11 s. */
const path = (t: number) => 0.2 + (t - 3) * 0.1;
const looks = [...at(1, 7, (t) => [...(t >= 3 && t < 6 ? [face(path(t))] : []), ...(t >= 4 && t < 5 ? [face(0.8)] : [])]), ...at(7, 11, () => [face(0.5, 0.5, 0.2)])];
const hiding = addLooks({ style: "blur", looked: [], faces: [] }, 1, 11, facePaths(looks, [7]));
/** The file's 2nd to 10th second, from second 1 of the timeline. */
function hidden(more: Partial<VideoClip> = {}, h: FaceHiding | null = hiding): Project {
  const p = { ...createProject({ width: 1920, height: 1080 }), assets: [{ ...asset, ...(h ? { hideFaces: h } : {}) }] };
  return addClip(p, mainTrack(p).id, { ...(clipForAsset(asset, 30, p.fps) as VideoClip), id: "v", in: 2, duration: 240, ...more });
}
const rules = (p: Project) => checkProject(p).findings.filter((f) => f.rule.startsWith("faces_"));

it("links the finds of one shot into a path a face, over the looks that missed it", () => {
  const paths = facePaths(at(0, 4, (t) => (t < 2 ? [face(0.3 + t / 20), face(0.7)] : t < 3 ? [face(0.7)] : [face(0.7), face(0.42)])), []);
  expect(paths).toHaveLength(2);
  expect(paths.map((o) => [+o.from.toFixed(1), +o.to.toFixed(1)])).toEqual([[-0.4, 4.3], [-0.4, 4.3]]);
  // Not across a cut, nor to one much larger, nor after too long out of sight.
  expect(facePaths(at(0, 2, () => [face(0.3)]), [1]).map((o) => [+o.from.toFixed(1), +o.to.toFixed(1)])).toEqual([[-0.4, 1], [1, 2.3]]);
  expect(facePaths([{ t: 0, faces: [face(0.3)] }, { t: 0.1, faces: [face(0.3, 0.4, 0.4)] }], [])).toHaveLength(2);
  expect(facePaths([{ t: 0, faces: [face(0.3)] }, { t: 2, faces: [face(0.3)] }], [])).toHaveLength(2);
  expect(facePaths([{ t: 0, faces: [face(0.3, 0.4, 0.1, 0.45)] }, { t: 0.1, faces: [face(0.3, 0.4, 0.1, 0.7)] }], [])[0].best).toBeGreaterThan(SURE);
});

it("covers all of each face while it is there, and nothing once it is gone", () => {
  expect(hiding.faces.map((f) => f.id)).toEqual(["f1", "f2", "f3"]);
  for (let t = 3; t < 5.9; t += 1 / 30) {
    const [o] = coverAt(hiding, t)!.ovals, f = face(path(t));
    for (const [x, y] of [[f.left, 0.4], [f.right, 0.4], [path(t), f.top], [path(t), f.bottom]]) expect(Math.hypot((x - o.x) / o.rx, (y - o.y) / o.ry), `${t}`).toBeLessThan(0.75);
  }
  expect([2.5, 2.7, 4.5, 6.2, 6.5, 6.99, 7].map((t) => coverAt(hiding, t)?.ovals.length ?? 0)).toEqual([0, 1, 2, 1, 0, 0, 1]);
  // Few rows: a straight way needs its ends, the room around its ends a few more.
  expect(hiding.faces[0].path.length / 5).toBeLessThan(12);
});

it("covers the whole picture where nobody has looked", () => {
  for (const t of [0, 0.9, 11.1, 15]) expect(coverAt(hiding, t)).toMatchObject({ whole: true, ovals: [{ x: 0.5, y: 0.5 }] });
  expect(coverAt(undefined, 3)).toBeUndefined();
  expect(unseen(hiding, 0, 12)).toEqual([[0, 1], [11, 12]]);
  // Looked at beside it, the two join, and what was found stays.
  const more = addLooks(hiding, 11, 14, facePaths(at(11, 14, () => [face(0.5, 0.5, 0.2)]), []));
  expect(more.looked).toEqual([[1, 14]]);
  expect(more.faces.map((f) => f.id)).toEqual(["f1", "f2", "f3", "f4"]);
  expect(coverAt(more, 13)!.ovals).toHaveLength(1);
});

it("a cover taken off stays off, and is still told of", () => {
  const h = { ...hiding, faces: hiding.faces.map((f) => (f.id === "f2" ? { ...f, off: true as const } : f)) }, p = hidden({}, h);
  expect(coverAt(h, 4.5)!.ovals).toHaveLength(1);
  expect(coversShown(p, p.assets[0], h).covers.map((c) => [c.face, c.from, c.to, !!c.off])).toEqual([["f1", 1.6, 5.3, false], ["f2", 2.6, 4.3, true], ["f3", 6, 9, false]]);
  expect(facesIn(p)).toMatchObject({ hidden: 2, taken_off: 1 });
});

it("says what is hidden, and what a clip shows that nobody looked at", () => {
  expect(facesIn(hidden({}, null))).toBeUndefined();
  expect(facesIn(hidden())).toEqual({ hidden: 3, taken_off: 0, not_looked_at: [], not_run_on: [] });
  expect(rules(hidden()).map((f) => [f.rule, f.level])).toEqual([["faces_hidden", "tip"]]);
  // Let out by 2 s, 1 s more than was looked at, and slowed inside a compound clip.
  const long = hidden({ duration: 300 });
  expect(facesIn(long)!.not_looked_at).toEqual([{ clip_id: "v", seconds: [[10, 11]] }]);
  expect(rules(long).map((f) => [f.rule, f.level])).toEqual([["faces_not_looked_at", "error"], ["faces_hidden", "tip"]]);
  const inside = facesIn(runCommand(long, "create_compound_clip", { clip_ids: ["v"] }))!;
  expect(inside.hidden).toBe(3);
  expect(inside.not_looked_at).toMatchObject([{ clip_id: "v", compound_clip_id: expect.any(String) }]);
  // Another file, in a project that hides faces.
  const two = hidden(), other = { ...asset, id: "b", src: "b.mp4", name: "b.mp4" };
  expect(facesIn(addClip({ ...two, assets: [...two.assets, other] }, mainTrack(two).id, { ...(clipForAsset(other, 300, two.fps) as VideoClip) }))!.not_run_on).toEqual(["b.mp4"]);
  for (const f of personFindings(long, rules(long))) expect(JSON.stringify(f)).not.toMatch(/hide_faces|clip_id/);
});

it("goes wherever the file goes", () => {
  const p = hidden(), a = p.assets[0];
  // Any edit, version, split or copy leaves the file's record alone.
  for (const q of [versionProject(p, { ratio: "9:16", fit: "blur" }), runCommand(p, "split", { clip_ids: ["v"], at: 4 }), runCommand(p, "set_speed", { clip_id: "v", speed: 0.5 })]) expect(q.assets[0].hideFaces).toEqual(hiding);
  expect(normalizeProject(JSON.parse(JSON.stringify(p))).assets[0].hideFaces).toEqual(hiding);
  // The same file imported twice is hidden in both, also once the first is gone.
  const twice = { ...p, assets: [a, { ...asset, id: "b" }] };
  expect(hidingOf(twice, twice.assets[1])).toBe(hiding);
  expect(removeMedia(twice, ["a"], true).assets).toEqual([{ ...asset, id: "b", hideFaces: hiding }]);
  // Pasted into a project that has the file bare.
  const bare = hidden({}, null), pasted = bringSources(bare, p, p.tracks.flatMap((t) => t.clips));
  expect(hidingOf(pasted, pasted.assets[0])).toEqual(hiding);
  // Another file under the same name: nobody has looked at that.
  expect(relinkAsset(p, "a", { ...asset, src: "c.mp4" }).assets[0].hideFaces).toEqual(hiding);
  expect(coverAt(relinkAsset(p, "a", { ...asset, src: "c.mp4", size: 6 }).assets[0].hideFaces, 4)).toMatchObject({ whole: true });
});

it("a record that is broken covers everything", () => {
  expect(cleanHiding(undefined)).toBeUndefined();
  expect(cleanHiding(hiding)).toEqual(hiding);
  expect(cleanHiding({ ...hiding, faces: [...hiding.faces, { id: "f9", path: [1, 2] }] })!.looked).toEqual([]);
  expect(cleanHiding("yes")).toEqual({ style: "blur", looked: [], faces: [] });
});

it("every cell is the average of all its pixels", () => {
  // Black and white by turns, and one line in ten all white: a cell that took one pixel would show.
  const w = 200, h = 200, px = new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : ((i >> 2) + Math.floor(i / 4 / w)) % 2 || Math.floor(i / 4 / w) % 10 === 0 ? 255 : 0));
  const was = px.slice(), c = coverAt({ style: "blur", looked: [[0, 1]], faces: [{ id: "f1", path: [0, 0.5, 0.5, 0.4, 0.4, 1, 0.5, 0.5, 0.4, 0.4] }] }, 0.5)!;
  paintCells(px, w, h, c);
  const seen = new Set<number>();
  for (let y = 30; y < 170; y++) for (let x = 60; x < 140; x++) seen.add(px[(y * w + x) * 4]);
  expect(Math.min(...seen)).toBeGreaterThan(125);
  expect(Math.max(...seen)).toBeLessThan(155);
  // Outside the oval nothing changes.
  expect(px.slice(0, 40)).toEqual(was.slice(0, 40));
  expect(ovalAt({ id: "f1", path: [0, 0.5, 0.5, 0.4, 0.4, 1, 0.7, 0.5, 0.4, 0.4] }, 0.5)).toEqual({ x: 0.6, y: 0.5, rx: 0.4, ry: 0.4 });
});

it("a file for another editor says that it shows the faces", () => {
  for (const format of ["otio", "fcpxml", "edl"] as const) {
    expect(timelineWarnings(hidden(), format).join(" ")).toMatch(/point\w* at the original/);
    expect(timelineWarnings(hidden({}, null), format).join(" ")).not.toMatch(/faces/i);
  }
});
