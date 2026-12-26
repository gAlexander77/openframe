import { afterEach, expect, it, vi } from "vitest";
import { convertHdr, KNEE, PEAK, rollOff, toSdr } from "./hdr";

afterEach(() => vi.unstubAllGlobals());

it("leaves what is no brighter than a face alone, and folds the highlights in below white", () => {
  for (const x of [0, 0.1, 0.5, KNEE]) expect(rollOff(x)).toBe(x);
  // As steep on both sides of the knee, or a gradient shows a line there.
  expect((rollOff(KNEE + 1e-4) - KNEE) / 1e-4).toBeCloseTo(1, 2);
  let before = KNEE;
  for (let x = KNEE + 0.05; x <= PEAK; x += 0.05) {
    expect(rollOff(x)).toBeGreaterThan(before);
    before = rollOff(x);
  }
  expect(rollOff(PEAK)).toBeCloseTo(1, 6);
  expect(rollOff(50)).toBe(1);
  // SDR white, as a code value: bright, with room above it.
  expect(Math.round(255 * rollOff(1) ** (1 / 2.4))).toBe(239);
});

it("gives the frame as recorded when the GPU goes away under it, and closes its own", () => {
  const gl = new Proxy({}, { get: (_, k) => (k === "isContextLost" ? () => false : k === "getProgramParameter" ? () => true : /^[A-Z]/.test(String(k)) ? 1 : () => ({})) });
  vi.stubGlobal("OffscreenCanvas", class { getContext() { return gl; } });
  vi.stubGlobal("VideoFrame", class { constructor() { throw new DOMException("lost"); } });
  const copy = {}, closed = vi.fn(), frame = { codedWidth: 4, codedHeight: 4, clone: () => copy, close: closed } as unknown as VideoFrame;
  expect(toSdr(frame, "hlg")).toBe(copy);
  expect(closed).toHaveBeenCalledOnce();
});

it("has the decoder leave HDR frames as recorded, and touches no other video", () => {
  const configured: VideoDecoderConfig[] = [];
  let give: (f: unknown) => void = () => {};
  class Fake {
    static isConfigSupported = async () => ({ supported: true });
    constructor(init: { output: (f: unknown) => void }) { give = init.output; }
    configure(c: VideoDecoderConfig) { configured.push(c); }
  }
  vi.stubGlobal("VideoDecoder", Fake);
  // No WebGL here: a frame that cannot be converted is shown as it is.
  vi.stubGlobal("OffscreenCanvas", class { getContext() { return null; } });
  convertHdr();
  const wrapped = globalThis.VideoDecoder;
  convertHdr();
  expect(globalThis.VideoDecoder).toBe(wrapped);
  const got: unknown[] = [];
  const decoder = new VideoDecoder({ output: (f) => got.push(f), error: () => {} });
  const sdr = { codec: "avc1.640028", colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } } as VideoDecoderConfig;
  const hlg = { codec: "hvc1.2.4.L153.B0", colorSpace: { primaries: "bt2020", transfer: "hlg", matrix: "bt2020-ncl", fullRange: false } } as unknown as VideoDecoderConfig;
  decoder.configure(sdr);
  decoder.configure(hlg);
  expect(configured[0]).toBe(sdr);
  expect(configured[1]).toEqual({ ...hlg, colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt2020-ncl", fullRange: false } });
  // Tagged in the stream alone, a software decoder's frame is left to the browser.
  decoder.configure(sdr);
  const frames = [{ colorSpace: {}, format: null }, { colorSpace: { transfer: "hlg" }, format: "I420P10" }];
  frames.forEach(give);
  expect(got).toEqual(frames);
});
