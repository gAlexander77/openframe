// The flow of the four panels (ADR-156): the library's one labeled row with
// the rest behind More, at three window sizes; a title and a sticker that
// keep clear of each other on 9:16; Fit, Fill and Blur first in the
// inspector with Tilt and Anchor folded away; the tab the inspector
// remembers; an added effect opened; sound that leaves the playhead alone;
// and the export and check defaults of a 9:16 project, with the viewer's own
// choice kept.
async (page) => {
  const details = {};
  const fresh = async () => {
    await page.reload();
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
  };
  await page.evaluate(() => ["export.settings", "export.settings.9x16", "ve.checkKinds"].forEach((k) => localStorage.removeItem(k)));
  const lib = page.getByRole("region", { name: "Library" });
  const row = lib.locator(".lib-tabs");
  const clips = (type) => page.evaluate((t) => window.videoEditor.project().tracks.flatMap((x) => x.clips).filter((c) => c.type === t), type);
  const undoLabel = () => page.evaluate(() => window.videoEditor.state().undoLabel);

  // 1. One row of named tabs; the rest in More, and the one open joins the row.
  for (const [width, height] of [[1600, 950], [1280, 720], [1100, 680]]) {
    await page.setViewportSize({ width, height });
    await fresh();
    const at = await row.evaluate((nav) => {
      const tabs = [...nav.querySelectorAll(".lib-tab")];
      return { tops: new Set(tabs.map((t) => Math.round(t.getBoundingClientRect().top))).size, cut: tabs.filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent), over: nav.scrollWidth > nav.clientWidth + 1, names: tabs.map((t) => t.textContent) };
    });
    await row.getByRole("button", { name: "More" }).click();
    const more = await page.locator(".menu .menu-item").allTextContents();
    await page.getByRole("menuitem", { name: "Check" }).or(page.locator(".menu-item", { hasText: "Check" })).first().click();
    const check = await lib.getByRole("tab", { name: "Check", exact: true }).getAttribute("aria-selected");
    details[`tabs-${width}`] = { ok: at.tops === 1 && !at.cut.length && !at.over && ["Media", "Audio", "Text", "Captions", "AI tools"].every((n) => at.names.includes(n)) && check === "true" && !more.some((x) => /Shot log/.test(x)), at, more, check };
  }

  // 2. A new project opens on Media, and a 9:16 title and sticker stay apart.
  await page.setViewportSize({ width: 1600, height: 950 });
  await fresh();
  details.opensOnMedia = { ok: (await lib.getByRole("tab", { name: "Media", exact: true }).getAttribute("aria-selected")) === "true" };
  const ids = await page.evaluate(async () => {
    const v = window.videoEditor, o = location.origin + "/fixtures/media/";
    const got = await v.import(["talk-gaps.mp4", "photo.jpg", "music-30s.mp3"].map((name) => ({ name, src: o + name })));
    v.exec("set_project", { width: 1080, height: 1920 });
    v.exec("add_media_clip", { asset_id: got[0].id, start: 0, duration: 6 });
    v.exec("add_media_clip", { asset_id: got[0].id, start: 6, duration: 4 });
    v.seek(30);
    return got.map((a) => a.id);
  });
  const toastText = await page.locator(".toast", { hasText: "Imported" }).allTextContents();
  details.importWords = { ok: toastText.length > 0 && !toastText.some((t) => /bpm|confidence|%|dB/i.test(t)), toastText };
  await lib.getByRole("tab", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: "Add Title", exact: true }).click();
  await lib.getByRole("tab", { name: "Stickers", exact: true }).click();
  await page.locator(".sticker-card .card-add").first().click();
  await page.waitForFunction(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).some((c) => c.type === "image"));
  const boxes = await page.evaluate(() => {
    const p = window.videoEditor.project(), all = p.tracks.flatMap((t) => t.clips);
    const title = all.find((c) => c.type === "text"), sticker = all.find((c) => c.type === "image");
    return { title: title.transform.y, size: title.style.size, sticker: sticker.transform, half: (sticker.transform.scale * p.width) / p.height / 2 };
  });
  details.titleSpot = { ok: boxes.title < -0.15 && boxes.size < 100 && boxes.sticker.y - boxes.half > boxes.title + 0.03, boxes };

  // 3. The inspector: framing first, Tilt folded away, the tab remembered.
  const insp = page.getByRole("region", { name: "Inspector" });
  const [first, second] = (await clips("video")).map((c) => c.id);
  const select = (id) => page.evaluate((x) => window.videoEditor.select([x]), id);
  await select(first);
  details.advanced = { ok: (await insp.getByText("Tilt X").count()) === 0 && (await insp.getByRole("button", { name: "Advanced" }).count()) === 1 };
  await insp.getByRole("button", { name: "Blur behind" }).click();
  const blurred = (await clips("video"))[0];
  await insp.getByRole("button", { name: "Fill to canvas" }).click();
  const filled = (await clips("video"))[0];
  details.framing = { ok: blurred.canvas?.type === "blur" && blurred.transform.scale === 1 && !filled.canvas && filled.transform.scale > 3 && (await insp.getByRole("button", { name: "Fill to canvas" }).getAttribute("aria-pressed")) === "true" && (await undoLabel()) === "Fill", blurred: blurred.canvas, scale: filled.transform.scale };
  await insp.getByRole("tab", { name: "Speed" }).click();
  await select(second);
  details.tabKept = { ok: (await insp.getByRole("tab", { name: "Speed" }).getAttribute("aria-selected")) === "true" };
  await insp.getByRole("tab", { name: "Adjust" }).click();
  const order = await insp.evaluate((el) => { const at = (t) => [...el.querySelectorAll("button, span")].findIndex((x) => x.textContent.trim() === t); return { auto: at("Auto adjust"), match: at("Match color") }; });
  details.adjustOrder = { ok: order.auto >= 0 && order.match > order.auto, order };
  await lib.getByRole("tab", { name: "Effects", exact: true }).click();
  await page.locator(".card-add").first().click();
  details.effectOpens = { ok: (await insp.getByRole("tab", { name: /Effects/ }).getAttribute("aria-selected")) === "true" && (await insp.locator(".fx-card").isVisible()) };

  // 4. Sound leaves the playhead where it was.
  await page.evaluate(() => window.videoEditor.seek(45));
  await lib.getByRole("tab", { name: "Audio", exact: true }).click();
  await page.locator(".media-card .card-add, .media-card .media-add").first().click();
  await page.waitForFunction(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).some((c) => c.type === "audio"));
  await page.locator('.card-add[aria-label="Add Whoosh"], .lib-section .card-add').first().click();
  await page.waitForFunction(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).filter((c) => c.type === "audio").length === 2);
  details.playheadStays = { ok: (await page.evaluate(() => window.videoEditor.state().playhead)) === 45, at: await page.evaluate(() => window.videoEditor.state().playhead) };

  // 5. 9:16 exports as a phone video and is checked as one, until told otherwise.
  const preset = async () => {
    await page.locator(".export-btn").click();
    const v = await page.locator("#export-preset").evaluate((s) => s.selectedOptions[0].textContent);
    return v;
  };
  const before = await preset();
  await page.locator("#export-preset").selectOption("small");
  await page.keyboard.press("Escape");
  const after = await preset();
  await page.keyboard.press("Escape");
  details.exportDefault = { ok: /TikTok/.test(before) && /Small/.test(after), before, after };
  await row.getByRole("button", { name: "More" }).click();
  await page.locator(".menu-item", { hasText: "Check" }).click();
  const kind = page.getByLabel("What you are making");
  const short = await kind.inputValue();
  await kind.selectOption("ad");
  await page.evaluate(() => window.videoEditor.exec("set_project", { width: 1920, height: 1080 }));
  const wide = await kind.inputValue();
  await page.evaluate(() => window.videoEditor.exec("set_project", { width: 1080, height: 1920 }));
  details.checkDefault = { ok: short === "social_short" && wide === "any" && (await kind.inputValue()) === "ad", short, wide };
  await page.evaluate(() => ["export.settings", "export.settings.9x16", "ve.checkKinds"].forEach((k) => localStorage.removeItem(k)));
  void ids;
  return { ok: Object.values(details).every((d) => d.ok), details };
};
