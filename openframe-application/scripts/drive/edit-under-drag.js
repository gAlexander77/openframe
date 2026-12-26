// Work that finishes while somebody drags or types (a scan, an agent's edit)
// stays: it goes under the open drag, which goes on from it.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload(); await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click(); await page.locator(".timeline-panel").waitFor();
  const details = {};
  const state = () => page.evaluate(() => {
    const p = window.videoEditor.project(), clips = p.tracks.flatMap((t) => t.clips);
    return { texts: clips.filter((c) => c.type === "text").map((c) => [c.text, c.start]), markers: (p.markers ?? []).length, undo: window.videoEditor.state().undoLabel };
  });
  const land = (t) => page.evaluate((t) => { window.videoEditor.exec("add_marker", { at: t }); }, t);
  await page.evaluate(() => window.videoEditor.exec("add_text", { text: "Title", start: 0, duration: 3 }));

  // Dragging the clip along the timeline.
  const box = await page.locator(".timeline-panel .clip").first().boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await land(1);
  const during = await state();
  await page.mouse.move(x + 140, y, { steps: 5 });
  await land(2);
  await page.mouse.move(x + 180, y, { steps: 3 });
  await page.mouse.up();
  const dragged = await state();
  details.drag = { ok: during.markers === 1 && during.texts[0][1] > 0 && dragged.markers === 2 && dragged.texts[0][1] > during.texts[0][1], during, dragged };
  await page.evaluate(() => window.videoEditor.action("undo"));
  const undone = await state();
  details.undoTakesTheDragAlone = { ok: undone.markers === 2 && undone.texts[0][1] === 0, undone };

  // A drag that is given up keeps what landed meanwhile.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await land(2.5);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  const given = await state();
  details.canceled = { ok: given.markers === 3 && given.texts[0][1] === 0, given };

  // Typing on the canvas is one long drag to the store.
  await page.evaluate(() => { const v = window.videoEditor; v.select([v.project().tracks.flatMap((t) => t.clips)[0].id]); v.seek(30); });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.videoEditor.action("editText"));
  await page.waitForTimeout(400);
  await page.keyboard.type("Hello", { delay: 30 });
  await land(0.5);
  await page.keyboard.type(" there", { delay: 30 });
  const typing = await state();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  const typed = await state();
  details.typing = { ok: typing.markers === 4 && typed.markers === 4 && typed.texts[0][0].endsWith("Hello there"), typing, typed };
  return { ok: Object.values(details).every((d) => d.ok), details };
}