// The buttons that give a person what only an agent's command did (ADR-156):
// Remove silences leaves its pieces selected and offers the punch-in; Cut
// clips to beat and Add beat hits on the Beat markers card; Angle switch;
// Counter, Credits and Progress bar cards; a slideshow from ticked pictures;
// J and L cuts in the clip menu; highlighted caption words; a frame as JPEG.
// Each is one undo step.
async (page) => {
  const details = {};
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  const lib = page.getByRole("region", { name: "Library" });
  const tab = (name) => lib.getByRole("tab", { name, exact: true }).click();
  const card = (name) => lib.getByRole("region", { name, exact: true });
  const state = () => page.evaluate(() => ({ undo: window.videoEditor.state().undoLabel, selection: window.videoEditor.state().selection, clips: window.videoEditor.project().tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.name, main: !!t.main }))) }));
  const undo = () => page.getByRole("button", { name: /^Undo / }).click();
  const fresh = async (names, build) => {
    await page.reload();
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").first().click();
    await page.locator(".timeline-panel").waitFor();
    return page.evaluate(async ([names, src]) => {
      const v = window.videoEditor, o = location.origin + "/fixtures/media/";
      const got = await v.import(names.map((name) => ({ name, src: o + name })));
      return (0, eval)(src)(v, got.map((a) => a.id));
    }, [names, `(${build})`]);
  };

  // Silences, then the punch-in from the toast.
  await fresh(["talk-gaps.mp4"], `(v, [a]) => { v.exec("add_media_clip", { asset_id: a, start: 0 }); v.select([v.project().tracks.flatMap((t) => t.clips)[0].id]); }`);
  await tab("AI tools");
  const titles = await lib.locator(".ai-card h3").allTextContents();
  details.order = { ok: titles[0] === "Remove silences" && titles[1] === "Punch-in cuts" && titles.indexOf("Angle switch") === titles.indexOf("Sync audio") + 1 && titles.some((t) => /highlights/i.test(t)) && !/highlights/i.test(titles.slice(0, 5).join()), titles };
  await card("Remove silences").getByRole("button", { name: "Remove", exact: true }).click();
  const offer = page.locator(".toast").getByRole("button", { name: "Punch in on the cuts" });
  await offer.waitFor({ timeout: 30000 });
  const cut = await state();
  const pieces = cut.clips.filter((c) => c.main);
  details.piecesSelected = { ok: pieces.length > 2 && pieces.every((c) => cut.selection.includes(c.id)), pieces: pieces.length };
  await offer.click();
  const punched = await state();
  details.punch = { ok: punched.undo === "Punch in on the cuts" && punched.clips.filter((c) => c.punch).length === Math.floor(pieces.length / 2) };
  await undo();
  details.punchUndo = { ok: (await state()).clips.every((c) => !c.punch) };
  // J and L cuts, from the clip menu.
  const menuItem = (text) => page.locator(".menu .menu-item", { hasText: text });
  const jl = async (kind) => {
    await page.locator(".clip").first().click({ button: "right" });
    await menuItem(`${kind} cut into next clip`).click();
    const s = await state();
    const sound = s.clips.filter((c) => c.type === "audio").sort((x, y) => x.start - y.start);
    const edge = s.clips.filter((c) => c.main)[1].start;
    await undo();
    return { undo: s.undo, by: sound[1] ? sound[1].start - edge : null, after: (await state()).clips.filter((c) => c.type === "audio").length };
  };
  const L = await jl("L"), J = await jl("J");
  details.splitEdits = { ok: L.undo === "L cut" && L.by > 0 && J.undo === "J cut" && J.by < 0 && L.after === 0 && J.after === 0, L, J };

  // A montage: beats marked, clips cut to them, hits on them.
  await fresh(["beat-128.m4a", "photo.jpg", "photo.png", "color-bars.png"], `(v, [song]) => { v.exec("add_media_clip", { asset_id: song, start: 0 }); v.select([v.project().tracks.flatMap((t) => t.clips)[0].id]); }`);
  await lib.locator(".media-card").first().waitFor();
  const boxes = lib.locator(".media-proxy-select");
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  const atRest = await boxes.first().evaluate((el) => getComputedStyle(el).opacity);
  for (const name of ["photo.jpg", "photo.png", "color-bars.png"]) {
    await lib.locator(".media-card", { hasText: name }).hover();
    await lib.getByRole("checkbox", { name: `Select ${name}` }).check();
  }
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  details.tickBoxes = { ok: atRest === "0" && (await boxes.first().evaluate((el) => getComputedStyle(el).opacity)) === "1" && (await lib.locator(".media-filters").count()) === 0, atRest };
  await lib.locator(".media-card", { hasText: "photo.jpg" }).click({ button: "right" });
  await menuItem("Make a slideshow (3)").click();
  const show = await state();
  details.slideshow = { ok: show.undo === "Slideshow" && show.clips.filter((c) => c.type === "image").length === 3, undo: show.undo };
  await undo();
  await tab("AI tools");
  const beats = card("Beat markers");
  const waiting = await beats.getByRole("button", { name: "Cut clips to beat" }).isDisabled();
  await beats.getByRole("button", { name: "Mark", exact: true }).click();
  await page.waitForFunction(() => window.videoEditor.project().markers.length > 8, null, { timeout: 40000 });
  await beats.getByRole("button", { name: "Cut clips to beat" }).click();
  const montage = await state();
  const marks = await page.evaluate(() => window.videoEditor.project().markers.filter((m) => m.label === "Beat").map((m) => m.frame));
  const shots = montage.clips.filter((c) => c.type === "image");
  details.montage = { ok: waiting && montage.undo === "Cut clips to beat" && shots.length === 3 && shots.every((c) => marks.includes(c.start + c.duration) && montage.selection.includes(c.id)), waiting, shots: shots.map((c) => [c.start, c.duration]), marks: marks.slice(0, 8) };
  await beats.getByRole("button", { name: "Add beat hits" }).click();
  const hits = await state();
  details.hits = { ok: hits.undo === "Add beat hits" && hits.clips.filter((c) => c.track.startsWith("Hits")).length > 2, n: hits.clips.filter((c) => c.track.startsWith("Hits")).length };

  // Text cards made by commands, words highlighted in captions, a JPEG.
  await tab("Text");
  const added = {};
  for (const name of ["Counter", "Credits", "Progress bar"]) {
    const was = (await state()).clips.length;
    await page.locator(".card", { has: page.getByRole("button", { name: `Add ${name}`, exact: true }) }).hover();
    await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
    const s = await state();
    added[name] = s.clips.length > was && s.undo === `Add ${name.toLowerCase()}`;
    if (name === "Counter") {
      const to = page.getByLabel("Count to");
      await to.fill("2500");
      await to.press("Enter");
      added.counts = (await state()).clips.find((c) => c.counter)?.counter.to === 2500;
    }
    await page.screenshot({ path: `__REPO__/scratch/ui-flow/after-text-${name.replace(" ", "-")}.png` });
  }
  details.textCards = { ok: Object.values(added).every(Boolean), added };
  await tab("Captions");
  await page.getByRole("button", { name: "Boxed captions" }).click();
  const chosen = await page.getByRole("button", { name: "Boxed captions" }).getAttribute("aria-pressed");
  await page.evaluate(() => window.videoEditor.exec("add_captions", { captions: [{ start: 0, end: 2, text: "this one is free today" }] }));
  await page.getByLabel("Highlight words").fill("free, today");
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  const said = (await state());
  details.captions = { ok: chosen === "true" && said.undo === "Highlight words" && said.clips.find((c) => c.caption)?.style.runs?.length > 0, chosen, runs: said.clips.find((c) => c.caption)?.style.runs };
  await page.evaluate(() => localStorage.removeItem("ve.captionLook"));
  await page.evaluate(() => {
    window.__saved = [];
    window.showSaveFilePicker = async (o) => ({ name: o.suggestedName, createWritable: async () => { const parts = []; return { write: async (c) => parts.push(c.data ?? c), close: async () => window.__saved.push({ name: o.suggestedName, jpeg: parts[0][0] === 0xff && parts[0][1] === 0xd8 }) }; } });
  });
  await page.getByRole("button", { name: "Save frame", exact: true }).click();
  await menuItem("Save frame as JPEG").click();
  await page.waitForFunction(() => window.__saved.length === 1, null, { timeout: 15000 });
  const [still] = await page.evaluate(() => window.__saved);
  details.jpeg = { ok: still.jpeg && /\.jpg$/.test(still.name), still };

  // Two cameras: synced from the card, then switched.
  await fresh(["sync-camera.mp4", "sync-camera-b.mp4"], `(v, [a, b]) => {
    v.exec("add_media_clip", { asset_id: a, start: 0 });
    v.exec("add_track", { kind: "video" });
    const over = v.project().tracks.find((t) => t.kind === "video" && !t.main).id;
    v.exec("add_media_clip", { asset_id: b, start: 1, track_id: over });
    v.select(v.project().tracks.flatMap((t) => t.clips).filter((c) => c.type === "video").map((c) => c.id));
  }`);
  await tab("AI tools");
  await card("Sync audio").getByRole("button", { name: "Sync", exact: true }).click();
  const switchTo = page.locator(".toast").getByRole("button", { name: "Switch angles" });
  await switchTo.waitFor({ timeout: 40000 });
  await switchTo.click();
  const angles = card("Angle switch").locator(".ai-angle");
  await page.evaluate(() => window.videoEditor.seek(90));
  await angles.first().waitFor();
  const other = angles.and(page.locator('[aria-pressed="false"]')).first();
  const name = await other.textContent();
  await other.click();
  const switched = await state();
  details.angles = { ok: (await angles.count()) === 2 && switched.undo === `Switch to ${name}` && (await angles.and(page.locator('[aria-pressed="true"]')).textContent()) === name && switched.clips.some((c) => c.keyframes?.opacity?.some((k) => k.ease === "hold")), name, undo: switched.undo };
  await card("Angle switch").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "__REPO__/scratch/ui-flow/after-angles.png" });
  return { ok: Object.values(details).every((d) => d.ok), details };
};
