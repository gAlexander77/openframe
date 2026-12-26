import { expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("../platform", () => ({ platform: { head: async (src: string, bytes: number, at = 0) => disk.get(src)!.slice(at, at + bytes) } }));
import { fingerprint } from "./heardFiles";

const file = (src: string, bytes: Uint8Array) => { disk.set(src, bytes); return { src, size: bytes.length, duration: 60 }; };

it("knows a file by its name and what is in it, wherever it lies", async () => {
  const sound = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 7919) % 251);
  const other = sound.slice(); other.fill(0, 80_000, 120_000);
  const known = await fingerprint(file("D:/card/REC1.wav", sound));
  expect(await fingerprint(file("E:/moved/REC1.wav", sound))).toBe(known);
  // Two speakers' tracks, both silent wherever they are looked at.
  expect(await fingerprint(file("Guest.wav", new Uint8Array(200_000)))).not.toBe(await fingerprint(file("Host.wav", new Uint8Array(200_000))));
  // The web gives each import a prefix of its own.
  expect(await fingerprint(file("a5969f29-REC1.wav", sound))).toBe(await fingerprint(file("bb56af2e-REC1.wav", sound)));
  // A recorder's next card: the same name, the same length, something else said.
  expect(await fingerprint(file("F:/card/REC1.wav", other))).not.toBe(known);
  expect(await fingerprint(file("short.wav", sound.slice(0, 500)))).not.toBe(known);
});
