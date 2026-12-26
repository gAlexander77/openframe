import { expect, it } from "vitest";
import { clipForAsset, createColorClip, createProject, createTextClip, createTrack } from "../project/defaults";
import { timelineWarnings } from "./warnings";
it("film 5: names processing and graphics losses, including OTIO metadata", () => {
  const p = createProject(), t = createTrack("video", "Titles");
  t.clips.push(createTextClip("Why we explore", 0, 120)); p.tracks.unshift(t);
  expect(timelineWarnings(p, "fcpxml").join(" ")).toMatch(/native Basic Titles/);
  expect(timelineWarnings(p, "otio").join(" ")).toMatch(/other editors may show gaps/);
});

it("names clip and track processing that a colleague cannot hear in either format", () => {
  const p = createProject(), t = createTrack("audio", "Dialog");
  const a = { id: "a", kind: "audio" as const, name: "Voice", src: "v.wav", hasAudio: true, hasVideo: false, duration: 10 };
  p.assets.push(a);
  const c = clipForAsset(a, 0, p.fps);
  if (c.type !== "audio") throw Error("audio");
  t.clips.push({ ...c, eq: { low: -2 } });
  p.tracks.push(t);
  for (const format of ["otio", "fcpxml"] as const) expect(timelineWarnings(p, format).join(" ")).toMatch(/Dialogue cleanup.*final WAV mix/);
});

it("says a key is lost, on and off (ADR-167)", () => {
  const p = createProject(), c = createColorClip("#fff", 0, 30);
  const says = (x: object, format: "fcpxml" | "otio" = "fcpxml") => timelineWarnings({ ...p, tracks: [{ ...p.tracks[0], clips: [{ ...c, ...x }] }] }, format).join(" ");
  expect(says({ type: "video" })).not.toMatch(/not reproduced/);
  for (const x of [{ lens: { amount: 50, fill: true } }, { denoise: { amount: 50 } }, { deflicker: { from: 0, rate: 30, gain: [1] } }, { stabilize: {} }, { adjust: { curves: { hueSat: [[0, 0], [0.5, 0.5]] } } }])
    for (const format of ["fcpxml", "otio"] as const) expect(says({ type: "video", ...x }, format), JSON.stringify(x)).toMatch(/lens correction, noise reduction and deflicker are not reproduced/);
  const lumaKey = { enabled: true, threshold: 0.1, softness: 0.2 };
  expect(says({ lumaKey })).toMatch(/keys.*not reproduced/);
  expect(says({ lumaKey: { ...lumaKey, enabled: false } })).not.toMatch(/keys.*not reproduced/);
});
