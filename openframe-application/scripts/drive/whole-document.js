// Three of the 2026-12 audit's defects as a person meets them (ADR-152):
// - a blurred canvas fill stays on screen through a transition: the bands
//   above and below a wide shot on a tall canvas went black for its length;
// - play, pause, play pressed while the audio device wakes starts one
//   soundtrack, and Pause leaves none running;
// - an edit of a locked track's clips changes nothing and says which track
//   is locked, once, without a tool's name.
async (page) => {
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    const live = (window.__sources = new Set());
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...a) {
      live.add(this);
      this.addEventListener("ended", () => live.delete(this));
      return start.apply(this, a);
    };
    AudioBufferSourceNode.prototype.stop = function (...a) {
      // The engine also sets each chunk's end ahead, as it starts it.
      if (!a.length) live.delete(this);
      return stop.apply(this, a);
    };
  });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").first().click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  const check = (name, ok, extra = {}) => (details[name] = { ok: !!ok, ...extra });

  const fill = await page.evaluate(async () => {
    const ve = window.videoEditor;
    const [a, b] = await ve.import(["interview-a.mp4", "interview-b.mp4"].map((name) => ({ name, src: `${location.origin}/fixtures/media/${name}` })));
    ve.exec("set_project", { width: 1080, height: 1920 });
    ve.exec("add_media_clip", { asset_id: a.id, start: 0, duration: 2, fit: "blur" });
    ve.exec("add_media_clip", { asset_id: b.id, start: 2, duration: 2, fit: "blur" });
    const clips = ve.project().tracks.find((t) => t.main).clips;
    ve.exec("set_transition", { clip_id: clips[0].id, type: "dissolve", duration: 1 });
    /** Mean brightness of the band above the picture. */
    const band = async (frame) => {
      ve.seek(frame);
      await ve.rendered();
      const { width, height, data } = ve.pixels();
      let sum = 0, n = 0;
      for (let y = Math.floor(height * 0.05); y < height * 0.2; y += 4) for (let x = 0; x < width; x += 4, n++) sum += data[(y * width + x) * 4] + data[(y * width + x) * 4 + 1] + data[(y * width + x) * 4 + 2];
      return +(sum / n / 3).toFixed(1);
    };
    const fps = ve.project().fps.num / ve.project().fps.den;
    const out = [];
    for (const s of [1, 1.7, 2, 2.3, 3]) out.push(await band(Math.round(s * fps)));
    ve.seek(Math.round(2 * fps));
    await ve.rendered();
    return out;
  });
  const [before, , , , after] = fill;
  check("the fill stays through the transition", fill.slice(1, 4).every((v) => v > Math.min(before, after) * 0.7) && before > 5, { fill });
  await page.screenshot({ path: "scripts/drive/shots/whole-document-fill.png" });

  await page.evaluate(() => window.videoEditor.seek(0));
  // Play, pause, play, faster than the audio device answers.
  await page.evaluate(() => {
    document.activeElement?.blur();
    for (let i = 0; i < 3; i++) document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(900);
  const playing = await page.evaluate(() => ({ live: window.__sources.size, frame: window.videoEditor.state().playhead }));
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  const paused = await page.evaluate(() => window.__sources.size);
  await page.waitForTimeout(700);
  check("pause leaves no soundtrack running", playing.live > 0 && paused === 0 && (await page.evaluate(() => window.__sources.size)) === 0, { playing, paused });

  const locked = await page.evaluate(() => {
    const ve = window.videoEditor;
    ve.exec("add_captions", { captions: [{ start: 0, end: 2, text: "a big sale" }] });
    const t = ve.project().tracks.find((t) => t.clips.some((c) => c.caption));
    ve.exec("update_track", { track_id: t.id, name: "Words", locked: true });
    return { id: t.id, was: JSON.stringify(t.clips) };
  });
  await page.getByRole("tab", { name: "Captions" }).click();
  for (let i = 0; i < 2; i++) await page.locator(".cap-look").nth(1 + i).click();
  const told = page.locator(".toasts").getByText("Words is locked. Unlock it to change its clips.");
  await told.first().waitFor();
  const same = await page.evaluate(({ id, was }) => JSON.stringify(window.videoEditor.project().tracks.find((t) => t.id === id).clips) === was, locked);
  check("a locked track is left alone and named, once", same && (await told.count()) === 1, { same, toasts: await page.locator(".toasts").allInnerTexts() });
  await page.screenshot({ path: "scripts/drive/shots/whole-document-locked.png" });
  return { ok: Object.values(details).every((d) => d.ok), details };
}
