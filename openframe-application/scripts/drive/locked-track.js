// A locked track's clips do not change (ADR-152), whichever control is used:
// the inspector's slider and toggle, a drag in the viewer and the Delete key
// each leave the clip as it was and say that the track is locked.
async (page) => {
  page.setDefaultTimeout(60000);
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const id = await page.evaluate(() => {
    const ve = window.videoEditor;
    ve.exec("add_color_clip", { color: "#3060c0", start: 0, duration: 4 });
    const c = ve.project().tracks.flatMap((t) => t.clips)[0];
    ve.exec("set_param", { clip_ids: [c.id], path: "transform.scale", value: 0.5 });
    ve.seek(30);
    return c.id;
  });
  await page.locator(".clip").first().click();
  const clip = () => page.evaluate((id) => JSON.stringify(window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id)), id);
  const before = await clip();
  await page.locator(".tl-tog-lock").nth(await page.evaluate((id) => window.videoEditor.project().tracks.findIndex((t) => t.clips.some((c) => c.id === id)), id)).click();
  // A click does not select a locked clip; Select all does.
  await page.evaluate((id) => window.videoEditor.select([id]), id);
  const said = async () => {
    const text = await page.locator(".toast", { hasText: "is locked" }).first().textContent({ timeout: 4000 }).catch(() => null);
    await page.waitForFunction(() => ![...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("is locked")), null, { timeout: 15000 }).catch(() => {});
    return text;
  };
  const details = {};
  const check = async (name, act) => {
    await act();
    const toast = await said();
    details[name] = { ok: (await clip()) === before && !!toast, toast };
  };
  await check("slider", async () => {
    const box = await page.locator(".insp-slider[aria-label=Scale]").boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
  });
  await check("toggle", () => page.getByRole("switch", { name: "Uniform scale" }).click());
  await check("viewer", async () => {
    const box = await page.locator(".player-panel canvas").first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 5 });
    await page.mouse.up();
  });
  await check("key", () => page.keyboard.press("Delete"));
  await page.locator(".tl-tog-lock.on").click();
  await page.evaluate((id) => window.videoEditor.select([id]), id);
  await page.getByRole("switch", { name: "Uniform scale" }).click();
  details.unlocked = { ok: (await clip()) !== before };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
