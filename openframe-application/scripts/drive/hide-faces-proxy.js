// Desktop only (run.mjs --cdp): hidden faces stay hidden on a proxy the app made
// itself, before the faces were hidden or after (ADR-183).
async (page) => {
  await page.reload(); await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click(); await page.locator(".timeline-panel").waitFor();
  const out = await page.evaluate(async () => {
    const api = window.videoEditor, mod = (s) => import(performance.getEntriesByType("resource").find((e) => e.name.includes(s)).name);
    const send = (n, a) => api.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: n, arguments: a } });
    const call = async (n, a) => { const r = await send(n, a); if (r.result.isError) return { error: r.result.content[0].text }; let x = JSON.parse(r.result.content[0].text); const job = x.job_id; while (x.state === "running") x = JSON.parse((await send("job_status", { job_id: job, wait: 20 })).result.content[0].text); return x.result ?? x; };
    const { store } = await mod("/src/state/store.ts"), { platform } = await mod("/src/platform/index.ts");
    const [a] = await api.import([{ name: "person-pan.mp4", src: "__REPO__/fixtures/media/person-pan.mp4" }]);
    const c = api.exec("add_media_clip", { asset_id: a.id, start: 0 });
    const faces = await import("/src/engine/faces.ts");
    const see = async () => {
      const found = [];
      for (let f = 3; f < 170; f += 12) {
        api.seek(f); await api.rendered();
        const px = api.pixels(960), got = await faces.findFaces(px.data, px.width, px.height, 0.5);
        if (got.length) found.push([f, +got[0].score.toFixed(2)]);
      }
      return found.length;
    };
    const st = () => api.describe().assets.find((x) => x.id === a.id).proxy;
    const res = { desktop: !!platform.playbackProxyInfo, bare: await see() };
    res.made = await call("create_proxies", { asset_ids: [a.id], size: "half" });
    res.stateBefore = st(); res.bareOnProxy = await see();
    res.hid = await call("hide_faces", { clip_id: api.project().tracks.flatMap((t) => t.clips)[0].id });
    res.stateHidden = st(); res.coveredOnProxy = await see();
    res.deleted = await call("delete_proxies", { asset_ids: [a.id] });
    res.coveredOnOriginal = await see();
    res.again = await call("create_proxies", { asset_ids: [a.id], size: "quarter" });
    res.stateAgain = st(); res.coveredOnNewProxy = await see();
    return res;
  });
  return { ok: out.bare > 8 && out.bareOnProxy > 8 && out.stateBefore === "ready" && out.stateAgain === "ready" && out.coveredOnProxy === 0 && out.coveredOnOriginal === 0 && out.coveredOnNewProxy === 0, details: out };
}