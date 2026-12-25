// The graphics driver stops and comes back (ADR-177), as a reset, an update or
// a full graphics memory makes it: the viewer shows the picture again and goes
// on following the playhead. It used to stay black until the app was restarted.
async (page) => {
  page.setDefaultTimeout(60000);
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await page.evaluate(() => {
    const ve = window.videoEditor;
    ve.exec("add_color_clip", { color: "#30c060", start: 0, duration: 2 });
    ve.exec("add_color_clip", { color: "#c03060", start: 2, duration: 2 });
  });
  /** The color in the middle of the viewer, as it is on the screen, after a
   * seek when a frame is given. */
  const middle = async (frame) => {
    if (frame !== undefined) await page.evaluate((f) => window.videoEditor.seek(f), frame);
    await page.waitForTimeout(800);
    const png = await page.locator(".player-canvas").screenshot();
    return page.evaluate(async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      return [...c.getImageData(img.width >> 1, img.height >> 1, 1, 1).data].slice(0, 3);
    }, png.toString("base64"));
  };
  // Against the same screen before the loss: a window's colors go through the
  // monitor's profile, so the clips' own values are not what is shown.
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 4);
  const details = {};
  const red = await middle(75), green = await middle(10);
  details.before = { ok: green[1] > green[0] + 40 && red[0] > red[1] + 40, green, red };
  await page.evaluate(() => {
    const gl = document.querySelector(".player-canvas").getContext("webgl2");
    window.__lose = gl.getExtension("WEBGL_lose_context");
    window.__lose.loseContext();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForTimeout(1500);
  // Without a seek first: the picture comes back by itself.
  const after = await middle(), moved = await middle(75);
  details.after = { ok: near(after, green), after };
  details.follows = { ok: near(moved, red), moved };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
