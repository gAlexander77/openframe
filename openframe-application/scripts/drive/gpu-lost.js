// The graphics driver stops and comes back (ADR-178), as a reset, an update or
// a full graphics memory makes it: the browser's GPU process is ended for real,
// and everything drawn is on the screen again by itself. The viewer used to
// stay black until the app was restarted, and then titles, the timeline's
// pictures and its ruler stayed away. (WEBGL_lose_context shows none of that:
// it takes one canvas's context and leaves the pictures alone.)
async (page) => {
  page.setDefaultTimeout(60000);
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const photo = await page.evaluate(async () => {
    const ve = window.videoEditor;
    const call = async (name, args) => JSON.parse((await ve.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).result.content[0].text);
    const [film, photo] = await call("import_media", { files: ["person-pan.mp4", "photo.jpg"].map((f) => ({ src: `http://localhost:1420/fixtures/media/${f}`, name: f })) });
    await call("add_media_clip", { asset_id: film.id, start: 0 });
    await call("add_text", { text: "A TITLE", start: 0, duration: 4, style: { size: 160 } });
    return (await call("add_media_clip", { asset_id: photo.id, start: 6 })).added_clips[0].id;
  });
  // A compound's strip is drawn by the app, where a file's is decoded.
  await page.evaluate((id) => window.videoEditor.exec("create_compound_clip", { clip_ids: [id] }), photo);
  await page.evaluate(() => window.videoEditor.seek(30));
  await page.locator(".player-scopes").click();

  /** The part of the screen this is on, small. */
  const look = async (locator) => {
    const png = (await locator.screenshot()).toString("base64");
    return page.evaluate(async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(Math.min(img.width, 400), Math.min(img.height, 200)).getContext("2d");
      c.drawImage(img, 0, 0, c.canvas.width, c.canvas.height);
      return [...c.getImageData(0, 0, c.canvas.width, c.canvas.height).data];
    }, png);
  };
  /** Mean difference in levels. */
  const far = (a, b) => +(a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length).toFixed(2);
  const browser = await page.context().browser().newBrowserCDPSession();
  const details = {};
  const crash = async (places) => {
    await page.waitForTimeout(3000);
    const before = {};
    for (const [name, at] of Object.entries(places)) before[name] = await look(at);
    await browser.send("Browser.crashGpuProcess");
    await page.waitForTimeout(5000);
    for (const [name, at] of Object.entries(places)) {
      const colors = before[name].filter((_, i) => i % 4 < 3), spread = colors.reduce((a, b) => Math.max(a, b)) - colors.reduce((a, b) => Math.min(a, b)), off = far(before[name], await look(at));
      // Made again from the JPEG kept on disk, a file's strip is not the same
      // to the bit; a title gone from the viewer is about 1.
      details[name] = { ok: spread > 20 && off < (name === "strip" ? 8 : 0.5), spread, off };
    }
  };
  await crash({
    viewer: page.locator(".player-canvas"),
    ruler: page.locator(".tl-ruler"),
    strip: page.locator(".clip-strip").first(),
    otherStrip: page.locator(".clip-strip").last(),
    meter: page.locator(".meter"),
    scope: page.locator(".scope canvas").first(),
  });
  // It goes on following the playhead.
  const still = await look(page.locator(".player-canvas"));
  await page.evaluate(() => window.videoEditor.seek(200));
  await page.waitForTimeout(1500);
  const moved = far(still, await look(page.locator(".player-canvas")));
  details.follows = { ok: moved > 10, moved };

  await page.locator(".scopes-close").click();
  await page.locator('[aria-label="Preview person-pan.mp4"]').click();
  await crash({ sourceMonitor: page.locator(".source-monitor canvas") });
  return { ok: Object.values(details).every((d) => d.ok), details };
};
