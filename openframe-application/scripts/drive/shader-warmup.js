// Opening the editor without KHR_parallel_shader_compile (Firefox): shaders
// are compiled one at a time in the background. Asking after one waits for
// every one started, and sixty at once held the page for 10 to 19 s. The
// extension is hidden here, so any browser shows the rule.
async (page) => {
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, started = new WeakMap(), of = new WeakMap();
    window.__warm = { linked: 0, most: 0 };
    const ext = P.getExtension, link = P.linkProgram, ask = P.getShaderParameter, attach = P.attachShader;
    P.getExtension = function (name) { return name === "KHR_parallel_shader_compile" ? null : ext.call(this, name); };
    P.attachShader = function (prog, sh) { of.set(sh, prog); return attach.call(this, prog, sh); };
    P.linkProgram = function (prog) {
      const open = started.get(this) ?? new Set();
      started.set(this, open.add(prog));
      window.__warm.linked++;
      window.__warm.most = Math.max(window.__warm.most, open.size);
      return link.call(this, prog);
    };
    P.getShaderParameter = function (sh, what) { started.get(this)?.delete(of.get(sh)); return ask.call(this, sh, what); };
  });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  let linked = -1;
  for (;;) {
    const now = await page.evaluate(() => window.__warm.linked);
    if (now === linked) break;
    linked = now;
    await page.waitForTimeout(3000);
  }
  const most = await page.evaluate(() => window.__warm.most);
  // Two viewers mount in development, and a first draw may need one of its own.
  const details = { oneAtATime: { ok: most <= 3, waitingAtMost: most }, allWarm: { ok: linked >= 40, programs: linked } };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
