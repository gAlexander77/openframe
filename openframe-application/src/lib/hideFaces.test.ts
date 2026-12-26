import { expect, it } from "vitest";
import type { Face } from "./analysis/faces";
import { personFindings } from "./checkFindings";
import { runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { coversShown, facesIn } from "./facesShown";
import { addLooks, cleanHiding, coverAt, facePaths, facesAt, fileHolds, hidingAt, ovalAt, paintCells, shareHiding, strays, SURE, unseen, withHiding, type FaceLook } from "./hideFaces";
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
const looks = [...at(1, 7, (t) => [...(t >= 3 && t < 6 ? [face(path(t))] : []), ...(t >= 4 && t < 5 ? [face(0.8)] : [])]), ...at(7, 11, () => [face(0.85, 0.5, 0.2)])];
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
  expect(facePaths(at(0, 2, () => [face(0.3)]), [1]).map((o) => [+o.from.toFixed(1), +o.to.toFixed(1)])).toEqual([[-0.4, 1.2], [0.8, 2.3]]);
  expect(facePaths([{ t: 0, faces: [face(0.3)] }, { t: 0.1, faces: [face(0.3, 0.4, 0.4)] }], [])).toHaveLength(2);
  expect(facePaths([{ t: 0, faces: [face(0.3)] }, { t: 2, faces: [face(0.3)] }], [])).toHaveLength(2);
  expect(facePaths([{ t: 0, faces: [face(0.3, 0.4, 0.1, 0.45)] }, { t: 0.1, faces: [face(0.3, 0.4, 0.1, 0.7)] }], [])[0].best).toBeGreaterThan(SURE);
});

/** Whether a face lies under the covers of second t. */
const under = (h: FaceHiding, t: number, f: Face) => !!coverAt(h, t)?.ovals.some((o) => [[f.left, f.top + 0.1], [f.right, f.bottom - 0.1], [(f.left + f.right) / 2, f.bottom]].every(([x, y]) => Math.hypot((x - o.x) / o.rx, (y - o.y) / o.ry) <= 1));

it("covers all the way of a face too fast to be followed", () => {
  // 4 widths from one look to the next, looked at in every frame between as well.
  const go = (t: number) => face(0.05 + t * 2, 0.4, 0.05), every = Array.from({ length: 13 }, (_, i) => ({ t: i / 30, faces: [go(i / 30)] }));
  expect(strays([go(0)], [go(0.1)])).toBe(true);
  expect(strays([go(0)], [go(0.02)])).toBe(false);
  const h = addLooks({ style: "blur", looked: [], faces: [] }, 0, 1, facePaths(every, []));
  for (const { t, faces } of every) expect(under(h, t, faces[0]), `${t}`).toBe(true);
  // Found at no frame between: it may be anywhere on the way.
  const lost = every.map((l, i) => (i % 6 ? { ...l, faces: [] } : l)), g = addLooks({ style: "blur", looked: [], faces: [] }, 0, 1, facePaths(lost, []));
  for (const { t, faces } of every) expect(under(g, t, faces[0]), `${t}`).toBe(true);
});

it("taking a cover off bares one person, also where two pass each other", () => {
  // Slowly, and as fast as people walk: the last ones change places from one look to the next.
  for (const lift of [0, 0.03]) for (const speed of [0.1, 0.2, 0.35, 0.5, 0.7, 0.95]) for (const late of [0, 0.02, 0.05, 0.08]) {
    const name = `${lift} ${speed} ${late}`, d = 0.45 / speed, people = [(t: number) => face(0.5 + (t - d - late) * speed, 0.4), (t: number) => face(0.5 - (t - d - late) * speed, 0.4 + lift)];
    // The finds of a look come in no order, and one hides the other as they pass.
    const seen = (t: number) => (Math.abs(t - d - late) * speed < 0.015 ? [people[0](t)] : t < d ? people.map((p) => p(t)) : people.map((p) => p(t)).reverse());
    const looks = at(0, d * 2, seen), h = addLooks({ style: "blur", looked: [], faces: [] }, 0, d * 2, facePaths(looks, []));
    for (const f of h.faces) {
      const off = { ...h, faces: h.faces.map((x) => (x === f ? { ...x, off: true as const } : x)) };
      const bare = people.map((p) => looks.map((l) => l.t).filter((t) => !under(off, t, p(t))));
      // One cover may hold both, while they are as good as one: a face and a half apart.
      if (bare.every((x) => x.length)) expect(Math.max(...bare.flat().map((t) => Math.abs(t - d - late) * speed * 2)), `${name} ${f.id}`).toBeLessThan(0.15);
    }
    for (const { t } of looks) for (const p of people) expect(under(h, t, p(t)), `${name} ${t}`).toBe(true);
  }
});

it("a file overwritten by another is one nobody looked at", () => {
  const p = hidden({}, { ...hiding, file: "one" }), q = (h: FaceHiding | null) => shareHiding(hidden({}, h)).assets[0].hideFaces;
  expect(shareHiding(p)).toBe(p);
  fileHolds("A.mp4", "one");
  expect(shareHiding(p)).toBe(p);
  // The same picture at another place, for a tool that reads it by its address.
  expect(hidingAt(p, "elsewhere/copy.mp4", "one")).toEqual({ ...hiding, file: "one" });
  expect(hidingAt(p, "elsewhere/copy.mp4", "two")).toBeUndefined();
  fileHolds("a.mp4", "two");
  try {
    expect(coverAt(q({ ...hiding, file: "one" }), 4)).toMatchObject({ whole: true });
    expect(facesIn(p)).toMatchObject({ hidden: 0, not_looked_at: [{ clip_id: "v", seconds: [[1, 9]] }] });
    // Records from before this was written down are taken at their word.
    expect(q(hiding)).toEqual(hiding);
  } finally {
    fileHolds("a.mp4", "one");
  }
});

it("hides the faces of a photo and of an animated picture", () => {
  const still = { ...asset, id: "s", kind: "image", name: "s.png", src: "s.png", duration: 0, fps: 0 } as Asset, moving = { ...still, id: "g", name: "g.gif", src: "g.gif", duration: 1, animated: true } as Asset;
  const looked = (a: Asset, end: number) => ({ ...a, hideFaces: addLooks({ style: "blur", looked: [], faces: [] }, 0, end, facePaths(at(0, end, () => [face(0.3)]), [])) });
  const put = (...assets: Asset[]) => assets.reduce<Project>((p, a, i) => addClip(p, mainTrack(p).id, { ...clipForAsset(a, i * 90, p.fps), id: a.id, duration: 90 }), { ...createProject({ width: 1920, height: 1080 }), assets });
  const p = put(looked(still, 0.1), looked(moving, 1));
  expect(facesIn(p)).toEqual({ hidden: 2, taken_off: 0, not_looked_at: [], not_run_on: [] });
  expect(coversShown(p, p.assets[0], p.assets[0].hideFaces!)).toMatchObject({ covers: [{ from: 0, to: 3 }], open: [] });
  // One it has not run on is named, and a sticker of the library is not.
  expect(facesIn(put(looked(still, 0.1), moving))!.not_run_on).toEqual(["g.gif"]);
  expect(facesIn(put(looked(still, 0.1), { ...moving, sticker: "x" } as unknown as Asset))!.not_run_on).toEqual([]);
});

it("a cut that may be none leaves no face bare", () => {
  const there = (looks: FaceLook[], cuts: number[]) => {
    const h = addLooks({ style: "blur", looked: [], faces: [] }, 0, 4, facePaths(looks, cuts));
    return Array.from({ length: 120 }, (_, f) => (coverAt(h, f / 30)?.ovals.length ? 1 : 0)).join("");
  };
  // A flash is two cuts, and no face is found on the lit frame between them.
  expect(there(at(0, 4, (t) => (Math.abs(t - 1.5) < 0.01 ? [] : [face(0.3)])), [1.5, 1.533])).not.toContain("0");
  // A face lost from 1 s to 2.2 s is covered all the while, cut or none.
  const lost = at(0, 4, (t) => (t > 1.05 && t < 2.15 ? [] : [face(0.3)]));
  expect(there(lost, [1.5])).toBe(there(lost, []));
  // Over a true cut each side's covers go on for a fifth of a second, no more.
  const cut = facePaths(at(0, 4, (t) => [face(t < 1.95 ? 0.2 : 0.8)]), [2]), h = addLooks({ style: "blur", looked: [], faces: [] }, 0, 4, cut);
  expect([1.7, 1.9, 2.1, 2.3].map((t) => coverAt(h, t)!.ovals.length)).toEqual([1, 2, 2, 1]);
});

it("covers all of each face while it is there, and nothing once it is gone", () => {
  expect(hiding.faces.map((f) => f.id)).toEqual(["f1", "f2", "f3"]);
  for (let t = 3; t < 5.9; t += 1 / 30) {
    const [o] = coverAt(hiding, t)!.ovals, f = face(path(t));
    for (const [x, y] of [[f.left, 0.4], [f.right, 0.4], [path(t), f.top], [path(t), f.bottom]]) expect(Math.hypot((x - o.x) / o.rx, (y - o.y) / o.ry), `${t}`).toBeLessThan(0.75);
  }
  expect([2.5, 2.7, 4.5, 6.2, 6.5, 6.7, 6.9, 7].map((t) => coverAt(hiding, t)?.ovals.length ?? 0)).toEqual([0, 1, 2, 1, 0, 0, 1, 1]);
  // Few rows: a straight way needs its ends, the room around its ends a few more.
  expect(hiding.faces[0].path.length / 5).toBeLessThan(12);
});

it("covers the whole picture where nobody has looked", () => {
  for (const t of [0, 0.9, 11.1, 15]) expect(coverAt(hiding, t)).toMatchObject({ whole: true, ovals: [{ x: 0.5, y: 0.5 }] });
  expect(coverAt(undefined, 3)).toBeUndefined();
  expect(unseen(hiding, 0, 12)).toEqual([[0, 1], [11, 12]]);
  // Looked at beside it, the two join, and what was found stays.
  const more = addLooks(hiding, 11, 14, facePaths(at(11, 14, () => [face(0.85, 0.5, 0.2)]), []));
  expect(more.looked).toEqual([[1, 14]]);
  expect(more.faces.map((f) => f.id)).toEqual(["f1", "f2", "f3", "f4"]);
  expect(coverAt(more, 13)!.ovals).toHaveLength(1);
});

it("a cover taken off stays off, and is still told of", () => {
  const h = { ...hiding, faces: hiding.faces.map((f) => (f.id === "f2" ? { ...f, off: true as const } : f)) }, p = hidden({}, h);
  expect(coverAt(h, 4.5)!.ovals).toHaveLength(1);
  expect(coversShown(p, p.assets[0], h).covers.map((c) => [c.face, c.from, c.to, !!c.off])).toEqual([["f1", 1.6, 5.3, false], ["f2", 2.6, 4.3, true], ["f3", 5.8, 9, false]]);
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
  expect(inside).toMatchObject({ hidden: 3, not_looked_at: [{ clip_id: "v", compound_clip_id: expect.any(String), seconds: [[10, 11]] }] });
  // Another file, in a project that hides faces.
  const two = hidden(), other = { ...asset, id: "b", src: "b.mp4", name: "b.mp4" };
  expect(facesIn(addClip({ ...two, assets: [...two.assets, other] }, mainTrack(two).id, { ...(clipForAsset(other, 300, two.fps) as VideoClip) }))!.not_run_on).toEqual(["b.mp4"]);
  for (const f of personFindings(long, rules(long))) expect(JSON.stringify(f)).not.toMatch(/hide_faces|clip_id/);
});

it("tells of the covers inside a compound clip, in the time and place they are seen", () => {
  const p = hidden(), flat = coversShown(p, p.assets[0], hiding);
  let q = runCommand(p, "create_compound_clip", { clip_ids: ["v"] });
  const shell = q.tracks.flatMap((t) => t.clips)[0].id, inside = (r: Project) => coversShown(r, r.assets[0], hiding);
  expect(inside(q)).toEqual({ ...flat, covers: flat.covers.map((c) => ({ ...c, compound_clip_id: shell })) });
  // Twice as fast, half as large, and in a second compound clip.
  q = runCommand(runCommand(q, "set_speed", { clip_id: shell, speed: 2 }), "set_param", { clip_ids: [shell], path: "transform.scale", value: 0.5 });
  const once = inside(q), twice = inside(runCommand(q, "create_compound_clip", { clip_ids: [shell] }));
  for (const r of [once, twice]) {
    expect(r.covers.map((c) => c.face)).toEqual(["f1", "f2", "f3"]);
    r.covers.forEach((c, i) => {
      expect(c.from).toBeCloseTo(1 + (flat.covers[i].from - 1) / 2, 1);
      expect(c.to).toBeCloseTo(1 + (flat.covers[i].to - 1) / 2, 1);
      expect(c.x).toBeCloseTo(0.5 + (flat.covers[i].x - 0.5) / 2, 1);
    });
    expect(r.open.length).toBe(flat.open.length);
  }
});

it("an hour with thousands of faces is told of in no time", () => {
  const h: FaceHiding = { style: "blur", looked: [[0, 3600]], faces: Array.from({ length: 3000 }, (_, i) => ({ id: `f${i + 1}`, path: Array.from({ length: 30 }, (_, k) => [i * 1.19 + k / 10, 0.5, 0.5, 0.1, 0.1]).flat() })) };
  const p = hidden({ in: 0, duration: 108000 }, h), long = { ...p, assets: [{ ...p.assets[0], duration: 3600 }] }, began = performance.now();
  expect(coversShown(long, long.assets[0], h).covers).toHaveLength(3000);
  expect(facesIn(long)!.hidden).toBe(3000);
  // It took 10 s and more; a busy computer gets five times what this one needs.
  expect(performance.now() - began).toBeLessThan(3000);
  for (const t of [0, 1.19, 7.33, 1800, 3571.9]) expect(facesAt(h, t).map((f) => f.face.id)).toEqual(h.faces.filter((f) => ovalAt(f, t)).map((f) => f.id));
}, 30000);

it("goes wherever the file goes", () => {
  const p = hidden(), a = p.assets[0];
  // Any edit, version, split or copy leaves the file's record alone.
  for (const q of [versionProject(p, { ratio: "9:16", fit: "blur" }), runCommand(p, "split", { clip_ids: ["v"], at: 4 }), runCommand(p, "set_speed", { clip_id: "v", speed: 0.5 })]) expect(q.assets[0].hideFaces).toEqual(hiding);
  expect(normalizeProject(JSON.parse(JSON.stringify(p))).assets[0].hideFaces).toEqual(hiding);
  // The same file imported twice is hidden in both, also once the first is gone.
  const twice = shareHiding({ ...p, assets: [a, { ...asset, id: "b" }] });
  expect(twice.assets.map((x) => x.hideFaces)).toEqual([hiding, hiding]);
  expect(shareHiding(twice)).toBe(twice);
  expect(normalizeProject(JSON.parse(JSON.stringify({ ...p, assets: [{ ...asset, id: "b" }, a] }))).assets.map((x) => x.hideFaces)).toEqual([hiding, hiding]);
  expect(removeMedia(twice, ["a"], true).assets).toEqual([{ ...asset, id: "b", hideFaces: hiding }]);
  // Pasted into a project that has the file bare, from either import of it.
  const clips = p.tracks.flatMap((t) => t.clips), bare = hidden({}, null);
  expect(bringSources(bare, p, clips).assets[0].hideFaces).toEqual(hiding);
  const other = clips.map((c) => ({ ...c, assetId: "b" }) as VideoClip);
  expect(bringSources(bare, { ...p, assets: [a, { ...asset, id: "b" }] }, other).assets.map((x) => x.hideFaces)).toEqual([hiding, hiding]);
  // An earlier version of a project, put back.
  expect(withHiding(bare, p.assets).assets[0].hideFaces).toEqual(hiding);
  expect(withHiding(p, bare.assets)).toBe(p);
  // A paste where it was copied changes nothing: the covers may be off since.
  expect(bringSources({ ...bare, id: p.id }, p, clips).assets[0].hideFaces).toBeUndefined();
  // Another file under the same name: nobody has looked at that.
  expect(relinkAsset(p, "a", { ...asset, src: "c.mp4" }).assets[0].hideFaces).toEqual(hiding);
  expect(coverAt(relinkAsset(p, "a", { ...asset, src: "c.mp4", size: 6 }).assets[0].hideFaces, 4)).toMatchObject({ whole: true });
});

it("one file has one record, whatever each import of it says", () => {
  // Another import looked at 5 s to 16 s, with a face at 12 s; a third spells the path another way.
  const other = addLooks({ style: "pixelate", looked: [], faces: [] }, 5, 16, facePaths(at(12, 14, () => [face(0.2)]), []));
  const p = shareHiding({ ...createProject(), assets: [{ ...asset, src: "C:\\Media\\a.mp4", hideFaces: hiding }, { ...asset, id: "b", src: "C:\\Media\\a.mp4", hideFaces: other }, { ...asset, id: "c", src: "c:/media/A.mp4" }, { ...asset, id: "d", src: "d.mp4" }] });
  const [h, , , none] = p.assets.map((a) => a.hideFaces);
  expect(p.assets.map((a) => a.hideFaces === h)).toEqual([true, true, true, false]);
  expect(none).toBeUndefined();
  // In the browser each import is a copy, under its own digits.
  const web = (src: string, size: number, h?: FaceHiding) => ({ ...asset, id: src, src, size, ...(h ? { hideFaces: h } : {}) });
  const copies = shareHiding({ ...createProject(), assets: [web("0a1b2c3d-a.mp4", 5, hiding), web("99887766-a.mp4", 5), web("99887766-a.mp4", 6), web("99887766-b.mp4", 5)] });
  expect(copies.assets.map((a) => a.hideFaces === hiding)).toEqual([true, true, false, false]);
  expect(h).toEqual({ style: "blur", looked: [[1, 16]], faces: [...hiding.faces, { ...other.faces[0], id: "f4" }] });
});

it("a record that is broken covers everything", () => {
  expect(cleanHiding(undefined)).toBeUndefined();
  expect(cleanHiding(hiding)).toEqual(hiding);
  const [f] = hiding.faces, rows = (change: (row: number[], i: number) => number[]) => ({ ...hiding, faces: [{ ...f, path: Array.from({ length: f.path.length / 5 }, (_, i) => change(f.path.slice(i * 5, i * 5 + 5), i)).flat() }] });
  for (const broken of [
    { ...hiding, faces: [...hiding.faces, { id: "f9", path: [1, 2] }] }, { ...hiding, faces: undefined }, { ...hiding, faces: null }, { ...hiding, faces: { f } }, { ...hiding, faces: "f1" },
    rows(([t, ...at]) => [-t, ...at]), rows(([t, x, y]) => [t, x, y, 0, 0]), rows(([t, x, y, w, h]) => [t, x, y, -w, h]), rows(([t, ...at]) => [t * 1e9, ...at]), null, 0, false, "yes", [],
  ]) expect(coverAt(cleanHiding(broken), 4), JSON.stringify(broken)).toMatchObject({ whole: true });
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
