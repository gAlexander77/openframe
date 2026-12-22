// The player's transport with the sound engine and the canvas faked: how
// many soundtracks are alive after quick presses and edits. Each one started
// while the audio device woke went on playing, and Pause stopped the last
// alone (ADR-152).
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ live: 0, resume: [] as (() => void)[], frames: [] as (() => void)[], now: 0 }));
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
vi.stubGlobal("requestAnimationFrame", (f: () => void) => h.frames.push(f));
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

/** The screen draws a frame `ms` later. */
const frame = (ms: number) => {
  h.now += ms;
  h.frames.splice(0).slice(-1).forEach((f) => f());
};
vi.spyOn(performance, "now").mockImplementation(() => h.now);

beforeEach(async () => {
  player.pause();
  await wake();
  h.frames.length = 0;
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

it("stops where somebody goes while it plays: the clock wrote over the click", async () => {
  void player.play(1, { silent: true });
  frame(1000);
  expect(store.get()).toMatchObject({ playing: true, playhead: 30 });
  store.seek(90);
  frame(100);
  expect(store.get()).toMatchObject({ playing: false, playhead: 90 });
});

it("goes back after a title's preview, also when it was undone meanwhile", () => {
  store.seek(45);
  player.preview(60, 90);
  frame(200);
  louder();
  frame(200);
  expect(store.get().playing).toBe(true);
  frame(2000);
  expect(store.get()).toMatchObject({ playing: false, playhead: 45 });
});
