// The player's transport with the sound engine and the canvas faked: how
// many soundtracks are alive after quick presses and edits. Each one started
// while the audio device woke went on playing, and Pause stopped the last
// alone (ADR-152).
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ live: 0, resume: [] as (() => void)[] }));
vi.mock("./audio", () => ({
  audioContext: () => ({ currentTime: 0, resume: () => new Promise<void>((r) => h.resume.push(r)) }),
  audibleTime: () => 0,
  masterBus: () => ({ input: {} }),
  setMonitorMuted: () => {},
  scheduleAudio: () => {
    h.live++;
    let on = true;
    return { stop() { if (on) h.live--; on = false; }, done: Promise.resolve() };
  },
}));
vi.mock("./compositor", () => ({ Compositor: class {} }));
vi.mock("./text", () => ({ rasterizeText: () => null }));
vi.mock("./luts", () => ({ loadPlanLuts: async () => {} }));
vi.mock("./media", () => ({ borrowImage: async () => null, mediaForSrc: async () => null, mediaFor: async () => null }));
vi.stubGlobal("requestAnimationFrame", () => 0);
vi.stubGlobal("cancelAnimationFrame", () => {});

const { player } = await import("./player");
const { store } = await import("../state/store");
const { runCommand } = await import("../lib/commands");
const { createProject } = await import("../lib/project/defaults");

/** The audio device wakes. */
const wake = async () => {
  h.resume.splice(0).forEach((r) => r());
  await new Promise((r) => setTimeout(r, 5));
};
const louder = () => store.set({ project: { ...store.get().project, masterVolume: 0.5 } } as never);

beforeEach(async () => {
  player.pause();
  await wake();
  h.live = 0;
  const p = createProject();
  p.assets = [{ id: "v", kind: "video", name: "v.mp4", src: "v.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true }];
  store.set({ project: runCommand(p, "add_media_clip", { asset_id: "v", start: 0, duration: 10 }), playhead: 0, loop: false } as never);
});

it("starts one soundtrack for play, pause, play while the audio device wakes", async () => {
  void player.play(1);
  player.pause();
  void player.play(1);
  await wake();
  expect(h.live).toBe(1);
});

it("starts one after an edit while it wakes, and pause silences it", async () => {
  void player.play(1);
  louder();
  await wake();
  expect(h.live).toBe(1);
  player.pause();
  expect(h.live).toBe(0);
});

it("starts none when paused before it woke", async () => {
  void player.play(1);
  player.pause();
  await wake();
  expect(h.live).toBe(0);
});
