import { describe, expect, it } from "vitest";
import { balance } from "./measure";
import { renderMusic } from "./render";
import { RATE, short } from "./shortPlan";
import { STYLE_IDS } from "./styles";

describe("balance", { timeout: 90000 }, () => {
  it("measures each style's spectrum in a plausible range", () => {
    for (const style of STYLE_IDS) {
      const r = renderMusic(short(style), { rate: RATE });
      const b = balance(r.mix[0], r.mix[1], r.rate);
      expect(b.low + b.mid + b.high).toBeCloseTo(1, 3);
      expect(b.low, style).toBeGreaterThan(0.25);
      expect(b.mid, style).toBeGreaterThan(0.03);
      expect(b.slope, style).toBeLessThan(1);
      expect(b.slope, style).toBeGreaterThan(-8);
    }
  });
});
