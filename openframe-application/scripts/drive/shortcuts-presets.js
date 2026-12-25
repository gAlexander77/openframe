// Keys of other editors (ADR-172): pick Premiere Pro's in the shortcuts
// panel. V then picks the selection tool and C the blade, the menus and
// tooltips print the new keys, a row that differs shows OpenFrame's, the
// person's own change stays on top of each preset, and all of it survives a
// reload. The keys themselves are unit-tested (keymap.test.ts).
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.evaluate(() => { localStorage.removeItem("ve.keymap"); localStorage.removeItem("ve.keymapPreset"); });
  await page.reload();
  const open = async () => {
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
  };
  await open();
  const details = {};
  const tool = () => page.evaluate(() => window.videoEditor.state().tool);
  const press = async (key) => { await page.keyboard.press(key); return tool(); };
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  const show = async () => {
    await page.locator(".menubar-item > button", { hasText: "Help" }).click();
    await page.getByRole("menuitem", { name: /^Keyboard shortcuts/ }).click();
    await dialog.waitFor();
  };
  const hide = async () => { await page.keyboard.press("Escape"); await dialog.waitFor({ state: "hidden" }); await page.locator(".tl-ruler").click({ position: { x: 400, y: 10 } }); };
  const choose = (label) => dialog.getByLabel("Keys of").selectOption({ label });
  const tips = () => page.evaluate(() => [...document.querySelectorAll("[data-tip]")].map((e) => e.dataset.tip));

  const tipsBefore = await tips();
  await show();
  const nothingDiffers = (await dialog.getByText("differ").count()) === 0;
  // The person's own change, made on OpenFrame's keys: F freezes.
  await dialog.getByRole("button", { name: "Change shortcut for Freeze frame" }).click();
  await page.keyboard.press("G");
  await choose("Premiere Pro");
  const said = await dialog.getByRole("status").innerText();
  details.says = { ok: nothingDiffers && /^\d+ shortcuts differ from OpenFrame's\. Your own change stays on top\.$/.test(said), said };
  await dialog.getByLabel("Show only these").check();
  const rows = await dialog.locator(".shortcuts-row").count();
  details.onlyDiffering = { ok: rows === parseInt(said) && (await dialog.locator(".shortcuts-row small").count()) === rows, rows };
  const row = dialog.locator(".shortcuts-row", { hasText: "Selection tool" });
  details.showsBoth = { ok: (await row.locator("kbd").innerText()) === "V" && (await row.locator("small").innerText()) === "OpenFrame: A" };
  await page.screenshot({ path: "scratch/shortcuts-presets.png" });
  await hide();

  details.keysWork = { ok: (await press("c")) === "blade" && (await press("v")) === "select" && (await press("n")) === "roll" && (await press("v")) === "select" };
  const tipsAfter = await tips();
  const split = (all) => all.find((t) => /^Split \(/.test(t));
  details.tooltips = { ok: split(tipsBefore) === "Split (Ctrl+B)" && split(tipsAfter) === "Split (Ctrl+K)" && tipsAfter.includes("Export (Ctrl+M)"), split: split(tipsAfter) };
  await page.locator(".menubar-item > button", { hasText: "Edit" }).click();
  const menu = await page.getByRole("menu").innerText();
  details.menu = { ok: menu.includes("Ctrl+Shift+/") && !menu.includes("Ctrl+D"), menu };
  await page.keyboard.press("Escape");

  // Survives a reload, with the change on top; then VEGAS takes G back for
  // Group only if the person says so: it stays theirs.
  await page.reload();
  await open();
  details.persists = { ok: (await press("c")) === "blade" && (await press("v")) === "select" };
  await show();
  await choose("VEGAS Pro");
  const chords = (label) => dialog.locator(".shortcuts-row").filter({ has: page.getByRole("button", { name: `Change shortcut for ${label}`, exact: true }) }).locator("kbd").allInnerTexts();
  details.ownOnTop = { ok: (await chords("Freeze frame")).join() === "G" && (await chords("Group clips")).join() === "", group: await chords("Group clips") };
  await dialog.getByRole("button", { name: "Undo all my changes" }).click();
  details.undone = { ok: (await chords("Group clips")).join() === "G" && (await chords("Freeze frame")).join() === "Alt,F" };
  await page.setViewportSize({ width: 480, height: 700 });
  await page.screenshot({ path: "scratch/shortcuts-presets-narrow.png" });
  await page.setViewportSize({ width: 1600, height: 950 });
  await choose("OpenFrame");
  await hide();
  details.back = { ok: (await press("b")) === "blade" && (await press("a")) === "select" && split(await tips()) === "Split (Ctrl+B)" };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
