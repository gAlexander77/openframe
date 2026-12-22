import { describe, expect, it } from "vitest";
import { musicStructure } from "../analysis/beats";
import { planMusic } from "./arrange";
import { monoAt } from "./measure";
import { renderMusic } from "./render";

describe("what analyze_music hears", { timeout: 60000 }, () => {
  it("finds the tempo, the drop and the sections the plan wrote", () => {
    const p = planMusic({ style: "launch", seed: 4, sections: [{ name: "intro", bars: 4 }, { name: "build", bars: 4 }, { name: "drop", bars: 8 }, { name: "outro", bars: 2 }] });
    const r = renderMusic(p, { rate: 22050 });
    const m = musicStructure(monoAt(r.mix[0], r.mix[1], r.rate, 22050), 22050);
    expect(Math.abs(m.bpm - p.bpm)).toBeLessThan(1);
    expect(m.drops.length).toBe(1);
    expect(Math.abs(m.drops[0] - p.drops[0])).toBeLessThanOrEqual(p.bar);
    // (A ring-out outro has no onsets for the beat tracker: analyze_music
    // hears it as the end of the drop before it.)
    for (const s of p.sections.slice(1, -1)) expect(m.sections.some((x) => Math.abs(x.start - s.start) <= p.bar), `${s.name} at ${s.start}`).toBe(true);
  });
});
