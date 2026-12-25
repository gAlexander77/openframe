// Desktop only (run.mjs --cdp): a collected project brings its imported fonts
// to a computer without them. A font is imported and used, the project is
// collected, the font is removed from the app, and the collected file opened:
// the title must be drawn as before, not in the fallback face.
async (page) => {
  const fs = await import("node:fs"), path = await import("node:path");
  const out = "__REPO__/scratch/collect-fonts";
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const font = `${out}/Drive_Face.woff2`;
  fs.copyFileSync("__REPO__/public/fonts/Anton.woff2", font);

  const details = {};
  const start = async () => {
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").waitFor();
  };
  const call = (name, args) => page.evaluate(async ([name, args]) => {
    const r = await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, "full");
    if (r.error || r.result.isError) throw new Error(`${name}: ${r.error?.message ?? r.result.content[0].text}`);
    return r.result.content.map((c) => c.text).join("\n");
  }, [name, args]);
  // How wide the title's words are, in the face the app draws them in.
  const width = () => page.evaluate(() => {
    const g = new OffscreenCanvas(8, 8).getContext("2d");
    const of = (f) => ((g.font = `72px ${f}`), g.measureText("COLLECTED TITLE").width);
    return { title: of('"Drive Face", serif'), fallback: of("serif") };
  });

  await page.reload();
  await start();
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await call("import_media", { files: [{ name: "Drive_Face.woff2", src: font }] });
  await page.evaluate(() => {
    window.videoEditor.exec("set_project", { name: "Fonts travel", width: 1280, height: 720 });
    window.videoEditor.exec("add_text", { text: "COLLECTED TITLE", start: 0, duration: 2, style: { font: "Drive Face" } });
  });
  const here = await width();
  details.fontIsUsed = { ok: here.title !== here.fallback, ...here };

  const file = (await call("collect_project", { folder: out })).replace(/^"|"$/g, "").replace(/\\\\/g, "\\");
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  const copy = saved.fonts?.[0] && path.join(path.dirname(file), saved.fonts[0].src);
  details.fontIsInTheFolder = { ok: saved.fonts?.length === 1 && saved.fonts[0].name === "Drive Face.woff2" && fs.readFileSync(copy).equals(fs.readFileSync(font)), fonts: saved.fonts };

  // The other computer: the font has never been there.
  await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("fonts", { recursive: true }));
  await page.reload();
  await start();
  const without = await width();
  details.fontIsGone = { ok: without.title === without.fallback, ...without };
  await page.evaluate((path) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "open_project_file", arguments: { path } } }, "full"), file);
  await page.locator(".timeline-panel").waitFor();
  const there = await width();
  details.fontCameAlong = { ok: Math.abs(there.title - here.title) < 0.01, ...there };
  const project = await page.evaluate(() => window.videoEditor.project());
  details.projectIsClean = { ok: !("fonts" in project) && project.name === "Fonts travel" };
  await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("fonts", { recursive: true }));
  return { ok: Object.values(details).every((d) => d.ok), details };
}
