import { describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { beatHits, hasBeats, montage, shotsOf } from "./montage";
import { clipForAsset, createProject, createTrack } from "./project/defaults";
import { mainTrack } from "./project/ops";
import type { Asset, Project, VideoClip } from "./project/types";

const video = (id: string): Asset => ({ id, kind: "video", name: `${id}.mp4`, src: id, duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true });

/** Three 4 s clips end to end, and a beat every half second for `beats`. */
function film(beats: number): Project {
  let p: Project = { ...createProject({ fps: { num: 30, den: 1 } }), assets: [video("a"), video("b"), video("c")] };
  ["a", "b", "c"].forEach((asset_id, i) => (p = runCommand(p, "add_media_clip", { asset_id, start: i * 4, duration: 4, in: 2 })));
  return runCommand(p, "add_markers", { times: Array.from({ length: beats }, (_, i) => i / 2), label: "Beat" });
}
const ids = (p: Project) => mainTrack(p).clips.map((c) => c.id);

describe("montage", () => {
  it("retimes the selected clips to the beat, keeping their ids, looks and in-points", () => {
    let p = film(40);
    const [a, b, c] = ids(p);
    p = runCommand(p, "set_param", { clip_ids: [b], path: "transform.scale", value: 1.5 });
    const m = montage(p, { clips: [a, b, c] }, 2);
    expect(m).toMatchObject({ ids: [a, b, c], left: 0 });
    const clips = mainTrack(m.project).clips as VideoClip[];
    expect(clips.map((x) => [x.id, x.start, x.duration, x.in, x.muted])).toEqual([[a, 0, 30, 2, true], [b, 30, 30, 2, true], [c, 60, 30, 2, true]]);
    expect(clips[1].transform.scale).toBe(1.5);
  });

  it("starts where the first selected clip does, and leaves the others alone", () => {
    const p = film(40);
    const [a, b, c] = ids(p);
    const clips = mainTrack(montage(p, { clips: [c, b] }, 1).project).clips;
    expect(clips.map((x) => [x.id, x.start, x.duration])).toEqual([[a, 0, 120], [b, 120, 15], [c, 135, 15]]);
  });

  it("keeps the shots the beats ran out before: on the main track after the last, on another where they were", () => {
    let p = film(3); // two shots' worth
    const [a, b, c] = ids(p);
    const m = montage(p, { clips: [a, b, c] }, 1);
    expect(m).toMatchObject({ ids: [a, b], left: 1 });
    expect(ids(m.project)).toEqual([a, b, c]);
    const kept = mainTrack(m.project).clips;
    expect(kept.at(-1)!.duration).toBe(120);
    expect(kept.at(-1)!.start).toBe(kept.at(-2)!.start + kept.at(-2)!.duration);
    const over = { ...clipForAsset(video("a"), 270, p.fps), id: "over", duration: 60 };
    p = { ...p, tracks: [{ ...createTrack("video", "Over"), clips: [over] }, ...p.tracks] };
    const q = montage(p, { clips: [a, b, c, over.id] }, 1).project;
    expect(q.tracks.filter((t) => !t.main).flatMap((t) => t.clips)).toEqual([over]);
  });

  it("lands each clip's first impact on the beat in its middle, where the file reaches far enough", () => {
    const p = film(40), [a, b, c] = ids(p);
    // a and b play 2 to 6 s of their files: one impact before it, one in it.
    const m = montage(p, { clips: [a, b, c] }, 2, new Map([["a", [1, 3.2, 5]], ["b", [1.5]]]));
    expect((mainTrack(m.project).clips as VideoClip[]).map((x) => [x.start, x.in])).toEqual([[0, 2.7], [30, 2], [60, 2]]);
    // From the library the whole file counts: 0.1 s in is too early to land.
    const n = montage(film(60), { assets: ["a", "b"] }, 2, new Map([["a", [0.1, 7]], ["b", [19.9]]]));
    expect((mainTrack(n.project).clips.slice(3) as VideoClip[]).map((x) => [x.start, x.in])).toEqual([[360, 6.5], [390, 0]]);
  });

  it("lays the cuts anyway where no impact can land: a last shot the beats cut short, a lead before the first beat", () => {
    const empty = (...times: number[]) => runCommand({ ...film(0), tracks: createProject().tracks }, "add_markers", { times, label: "Beat" });
    // Four beats, two a shot: the second shot has one beat left, and its impact lands on its cut.
    const short = montage(empty(0, 0.5, 1, 1.5), { assets: ["a", "b", "c"] }, 2, new Map([["a", [8]], ["b", [8]], ["c", [8]]]));
    expect((mainTrack(short.project).clips as VideoClip[]).map((x) => [x.start, x.duration, x.in])).toEqual([[0, 30, 7.5], [30, 15, 8]]);
    // Three seconds come before the first beat: an impact 2 s in cannot wait that long.
    const lead = (...at: number[]) => (mainTrack(montage(empty(3, 3.5, 4), { assets: ["a"] }, 1, new Map([["a", at]])).project).clips as VideoClip[]).map((x) => [x.start, x.in]);
    expect(lead(2)).toEqual([[0, 0]]);
    expect(lead(2, 17.5)).toEqual([[0, 14.5]]);
  });

  it("lays library media after what is there, and says what the beats ran out before", () => {
    const m = montage(film(26), { assets: ["a", "b", "c"] }, 1);
    // Beats run to 12.5 s; the main track ends at 12 s: one shot fits.
    expect(m.left).toBe(2);
    expect(mainTrack(m.project).clips).toHaveLength(4);
  });

  it("puts one hit on each beat under the picture, and a second press changes them", () => {
    const p = film(40);
    const hits = (q: Project) => q.tracks.filter((t) => t.name.startsWith("Hits")).flatMap((t) => t.clips);
    const zoom = beatHits(p, "zoom");
    expect(hits(zoom)).toHaveLength(24); // beats at 0 to 11.5 s, over 12 s of picture
    const shake = beatHits(zoom, "shake");
    expect(hits(shake)).toHaveLength(24);
    expect(JSON.stringify(hits(shake))).toContain("shake");
    expect(shake.tracks).toHaveLength(zoom.tracks.length);
  });

  it("takes videos and pictures only, and knows when there is no beat", () => {
    const p = runCommand(film(4), "add_text", { text: "Hi", start: 0, duration: 1 });
    expect(shotsOf(p, p.tracks.flatMap((t) => t.clips.map((c) => c.id)))).toHaveLength(3);
    expect(hasBeats(p)).toBe(true);
    expect(hasBeats(createProject())).toBe(false);
  });
});