import { describe, expect, it } from "vitest";
import { renderMusic } from "./render";
import { stats } from "./measure";
import { TruePeakMeter, toDbtp } from "../analysis/truePeak";
import { renderEvent, VOICED } from "./instruments";
import { RATE, short } from "./shortPlan";
import { STEM_OF, STEMS, type Part } from "./styles";

// Renders are seconds of work each: these stay short. The headless drive
// (scripts/drive/generate-music.js) renders every style at full length.

describe("rendering", { timeout: 60000 }, () => {
  it("masters to -14 LUFS under -1 dBTP, clean: no clipping, no DC, silent at the end", () => {
    const r = renderMusic(short("launch"), { rate: RATE, stems: true });
    expect(Math.abs(r.master.lufs + 14)).toBeLessThan(0.3);
    expect(r.master.true_peak_dbtp).toBeLessThanOrEqual(-0.95);
    const s = stats(r.mix[0], r.mix[1]);
    expect(s.clipped).toBe(0);
    expect(Math.abs(s.dc[0])).toBeLessThan(1e-4);
    expect(Math.abs(s.dc[1])).toBeLessThan(1e-4);
    const n = r.mix[0].length;
    expect(r.mix[0][n - 1]).toBe(0);
    expect(r.mix[1][n - 1]).toBe(0);
    // Starts without a click: the first samples rise from silence.
    expect(Math.abs(r.mix[0][0])).toBeLessThan(1e-3);
  });

  it("adds the stems up to the mix exactly", () => {
    const r = renderMusic(short("corporate"), { rate: RATE, stems: true });
    let worst = 0;
    for (let i = 0; i < r.mix[0].length; i++) {
      for (const c of [0, 1] as const) {
        const sum = STEMS.reduce((a, s) => a + r.stems![s][c][i], 0);
        worst = Math.max(worst, Math.abs(sum - r.mix[c][i]));
      }
    }
    expect(worst).toBeLessThan(1e-5);
  });

  it("is the same sample for sample for the same seed", () => {
    const p = short("lofi");
    const [a, b] = [renderMusic(p, { rate: RATE }), renderMusic(p, { rate: RATE })];
    expect(a.mix[0]).toEqual(b.mix[0]);
    expect(a.mix[1]).toEqual(b.mix[1]);
  });

  it("meets another loudness target, true peak held", () => {
    const r = renderMusic(short("ambient"), { rate: RATE, loudness: -18 });
    expect(Math.abs(r.master.lufs + 18)).toBeLessThan(0.3);
    const tp = new TruePeakMeter(2);
    tp.push(r.mix, r.mix[0].length);
    expect(toDbtp(tp.peak)).toBeLessThanOrEqual(-0.95);
  });

  it("voices every part with no click at either end of a note", () => {
    const n = RATE * 4;
    for (const part of VOICED as Part[]) {
      const out = { L: new Float32Array(n), R: new Float32Array(n), send: new Float32Array(n) };
      const style = part === "taiko" || part === "braam" || part === "ostinato" ? "cinematic" : part === "keys" || part === "vinyl" ? "lofi" : "launch";
      renderEvent({ part, t: 0.5, dur: 1, pitch: STEM_OF[part] === "bass" ? 40 : 64, vel: 0.8, bar: 0, step: 0, section: 0 }, { rate: RATE, style, beat: 0.5, out, gain: 1, send: 0.2, pan: 0, cutoffAt: () => 3000, seed: 1 }, new Map());
      const peak = out.L.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, part).toBeGreaterThan(1e-3);
      expect(Number.isFinite(peak), part).toBe(true);
      // Silent before the note, and back to silence at the buffer's end.
      expect(Math.abs(out.L[Math.round(0.5 * RATE) - 1]), part).toBe(0);
      expect(Math.abs(out.L[n - 1]), part).toBeLessThan(1e-3 * peak + 1e-6);
      // No step bigger than the note's own peak at its first sample.
      expect(Math.abs(out.L[Math.round(0.5 * RATE)]), part).toBeLessThan(0.6 * peak + 1e-6);
    }
  });
});
