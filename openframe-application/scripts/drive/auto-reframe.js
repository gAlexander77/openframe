// Auto reframe (CapCut's and Premiere's). First the card, on a 16:9 shot of
// person-pan.mp4 where the photo slides right one source pixel a frame: with
// no box the person is found, the canvas becomes 1080 x 1920 (short side
// kept) and a few keys keep them in the middle of it. Then a whole timeline
// in one MCP call: a talking head off to one side, a clip with hard cuts
// inside and one framed by hand, which is left alone. Then the inspector's
// Frame > Subject on that one, and Tracking > Keep subject centered from a
// box (ADR-054, ADR-164).
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  const id = await page.evaluate(async () => {
    const api = window.videoEditor;
    const [v] = await api.import([{ name: "person-pan.mp4", src: location.origin + "/fixtures/media/person-pan.mp4" }]);
    api.exec("add_media_clip", { asset_id: v.id, start: 0, duration: 6 });
    return api.project().tracks.flatMap((t) => t.clips).find((x) => x.type === "video").id;
  });
  // The part of the picture the canvas shows, by the clip's own values.
  const shown = (id, frames) => page.evaluate(({ id, frames }) => {
    const api = window.videoEditor, p = api.project(), c = p.tracks.flatMap((t) => t.clips).find((x) => x.id === id), a = p.assets.find((x) => x.id === c.assetId);
    return frames.map((f) => {
      const w = Math.min(p.width / a.width, p.height / a.height) * a.width * api.paramAt(id, "transform.scale", f);
      return { x: 0.5 - (api.paramAt(id, "transform.x", f) * p.width) / w, size: p.width / w };
    });
  }, { id, frames });
  const clip = (id) => page.evaluate((id) => window.videoEditor.project().tracks.flatMap((t) => t.clips).find((x) => x.id === id), id);

  // Nothing selected: the card takes the main track.
  await page.evaluate(() => window.videoEditor.select([]));
  const lib = page.getByRole("region", { name: "Library" });
  await lib.getByRole("tab", { name: "AI tools", exact: true }).click();
  const card = page.getByRole("region", { name: "Auto reframe" });
  await card.scrollIntoViewIfNeeded();
  details.scope = { ok: (await card.innerText()).includes("1 clip on the main track"), text: await card.innerText() };
  await card.getByRole("button", { name: "Reframe", exact: true }).click();
  await page.waitForFunction(() => window.videoEditor.state().undoLabel === "Auto reframe", null, { timeout: 60000 });
  await page.screenshot({ path: "__REPO__/scratch/auto-reframe.png" });
  const size = await page.evaluate(() => [window.videoEditor.project().width, window.videoEditor.project().height]);
  const person = await clip(id), keys = person.keyframes?.["transform.x"]?.length ?? 0;
  details.canvas = { ok: size[0] === 1080 && size[1] === 1920 && Math.abs(person.transform.scale - 1920 / 607.5) < 0.01, size, scale: person.transform.scale };
  // The face is 0.44 of the way across on frame 0 and moves 1 of 960 pixels a frame.
  const at = [0, 60, 120, 179], seen = await shown(id, at);
  const off = seen.map((s, i) => Math.abs(s.x - (0.44 + at[i] / 960)) / s.size);
  details.follows = { ok: off.every((o) => o < 0.3), off };
  details.fewKeys = { ok: keys >= 2 && keys <= 6, keys };

  // A whole timeline, in one call.
  await page.keyboard.press("Control+z");
  const made = await page.evaluate(async () => {
    const api = window.videoEditor;
    const files = ["nasa-climate-expert.mp4", "three-shots.mp4", "interview-a.mp4"];
    const got = await api.import(files.map((name) => ({ name, src: `${location.origin}/fixtures/media/${name}` })));
    let start = 6;
    for (const [i, a] of got.entries()) {
      const duration = i === 0 ? 3 : Math.min(4, a.duration);
      api.exec("add_media_clip", { asset_id: a.id, start, duration, ...(i === 0 ? { in: 70 } : {}) });
      start += duration;
    }
    const clips = api.project().tracks.find((t) => t.main).clips;
    const by = Object.fromEntries(got.map((a, i) => [["talk", "shots", "hand"][i], clips.find((c) => c.assetId === a.id).id]));
    api.exec("set_param", { clip_ids: [by.hand], path: "transform.x", value: 0.12 });
    const t = performance.now();
    const r = await api.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "auto_reframe", arguments: { ratio: "9:16" } } });
    return { by, ms: Math.round(performance.now() - t), answer: JSON.parse(r.result.content.find((c) => c.type === "text").text), error: r.result.isError };
  });
  const a = made.answer;
  const talk = a.clips?.find((c) => c.clip_id === made.by.talk);
  details.timeline = { ok: !made.error && a.width === 1080 && a.clips.length === 3 && talk?.sure === "high", ms: made.ms, answer: a };
  details.handLeftAlone = { ok: a.skipped.length === 1 && a.skipped[0].clip_id === made.by.hand && (await clip(made.by.hand)).transform.x === 0.12, skipped: a.skipped };
  // Hard cuts: every change of framing lands on one frame, held on both sides.
  const cuts = await page.evaluate((id) => (window.videoEditor.project().tracks.flatMap((t) => t.clips).find((x) => x.id === id).keyframes?.["transform.x"] ?? []).map((k) => [k.f, k.v, k.ease]), made.by.shots);
  details.cuts = { ok: cuts.length === 0 || cuts.slice(0, -1).every((k) => k[2] === "hold"), cuts };
  const now = () => page.evaluate(() => ({ label: window.videoEditor.state().undoLabel, size: [window.videoEditor.project().width, window.videoEditor.project().height] }));
  const { label } = await now();
  await page.keyboard.press("Control+z");
  const before = (await now()).size;
  await page.keyboard.press("Control+Shift+z");
  details.oneUndo = { ok: label === "Auto reframe" && before[0] > before[1] && (await now()).size[0] === 1080, label, before };

  // The inspector, on the clip framed by hand: asked for there, so it gives way.
  await page.evaluate((id) => {
    const api = window.videoEditor, c = api.project().tracks.flatMap((t) => t.clips).find((x) => x.id === id);
    api.select([id]);
    api.seek(c.start + 5);
  }, made.by.hand);
  const insp = page.getByRole("region", { name: "Inspector" });
  await insp.getByRole("button", { name: "Subject to canvas" }).click();
  await page.waitForFunction((id) => !!window.videoEditor.project().tracks.flatMap((t) => t.clips).find((x) => x.id === id).framed, made.by.hand, { timeout: 60000 });
  await page.waitForTimeout(300);
  details.inspectorSubject = { ok: (await insp.getByRole("button", { name: "Subject to canvas" }).getAttribute("aria-pressed")) === "true" && (await clip(made.by.hand)).transform.scale > 3 };
  await page.screenshot({ path: "__REPO__/scratch/auto-reframe-inspector.png" });

  // The inspector's other way, from a box on the viewer.
  await page.evaluate((id) => {
    window.videoEditor.select([id]);
    window.videoEditor.seek(0);
  }, id);
  await insp.getByRole("tab", { name: "Animation", exact: true }).click();
  await page.getByRole("button", { name: "Keep subject centered" }).click();
  await page.getByLabel("Subject to track").waitFor();
  await page.locator(".insp-section", { hasText: "Tracking" }).getByRole("button", { name: "Reframe", exact: true }).click();
  await page.waitForFunction(() => window.videoEditor.state().undoLabel === "Reframe", null, { timeout: 60000 });
  const boxed = (await clip(id)).keyframes?.["transform.x"]?.length ?? 0;
  details.inspectorBox = { ok: boxed >= 2, keys: boxed };
  return { ok: Object.values(details).every((d) => d.ok), details };
};