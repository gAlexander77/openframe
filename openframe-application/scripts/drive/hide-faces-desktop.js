// Desktop only (run.mjs --cdp), what the web build cannot show of Hide faces
// (ADR-183): a proxy the app made itself, before the faces were hidden or after;
// the frames FFmpeg gives the shot log, also from a file that holds one for
// seconds; a file looked at by its path, however that is written, or by a copy of
// it; and one overwritten by another at the same path, which is covered whole.
// Needs ffmpeg on PATH.
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const { copyFileSync, mkdirSync } = await import("node:fs");
  const dir = "__REPO__/scratch/hide-faces-desktop", film = "__REPO__/fixtures/media/person-pan.mp4";
  mkdirSync(dir, { recursive: true });
  const h264 = ["-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-g", "30"];
  const ff = (args) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args]);
  ff(["-i", film, "-vf", "select='lt(n,61)+gte(n,120)'", "-fps_mode", "vfr", ...h264, `${dir}/held.mp4`]);
  ff(["-i", film, "-vf", "hflip", ...h264, `${dir}/other.mp4`]);
  copyFileSync(film, `${dir}/over.mp4`);
  // Not the film itself: its copies are covered as soon as it is.
  ff(["-i", film, "-t", "4", ...h264, `${dir}/path.mp4`]);
  copyFileSync(`${dir}/path.mp4`, `${dir}/copy.mp4`);
  await page.reload(); await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click(); await page.locator(".timeline-panel").waitFor();
  const details = {};

  await page.evaluate(async () => {
    const api = window.videoEditor, mod = (s) => import(performance.getEntriesByType("resource").find((e) => e.name.includes(s))?.name ?? s);
    const send = (n, a) => api.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: n, arguments: a } });
    const call = async (n, a) => {
      const r = await send(n, a);
      if (r.result.isError) throw new Error(r.result.content[0].text);
      let x = JSON.parse(r.result.content[0].text);
      const job = x.job_id;
      while (x.state === "running") x = JSON.parse((await send("job_status", { job_id: job, wait: 20 })).result.content[0].text);
      return x.result ?? x;
    };
    const { findFaces } = await mod("/src/engine/faces.ts");
    const inPicture = async (c) => (await findFaces(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height, 0.5)).length;
    /** The file alone on the timeline. */
    const place = async (src) => {
      for (const c of api.project().tracks.flatMap((t) => t.clips)) api.exec("delete_clips", { clip_ids: [c.id] });
      const [a] = await api.import([{ name: src.split("/").at(-1), src }]);
      api.exec("add_media_clip", { asset_id: a.id, start: 0 });
      return { a, clip: api.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === a.id).id };
    };
    /** How many of the viewer's frames show a face. */
    const see = async () => {
      let n = 0;
      for (let f = 3; f < 170; f += 12) {
        api.seek(f); await api.rendered();
        const px = api.pixels(960);
        if ((await findFaces(px.data, px.width, px.height, 0.5)).length) n++;
      }
      return n;
    };
    window.desk = { api, mod, call, place, see, inPicture };
  });

  details.proxy = await page.evaluate(async (film) => {
    const { api, call, place, see } = window.desk, { a, clip } = await place(film), state = () => api.describe().assets.find((x) => x.id === a.id).proxy;
    const out = { bare: await see() };
    await call("create_proxies", { asset_ids: [a.id], size: "half" });
    Object.assign(out, { made: state(), bareOnProxy: await see() });
    await call("hide_faces", { clip_id: clip });
    out.onProxy = await see();
    await call("delete_proxies", { asset_ids: [a.id] });
    out.onOriginal = await see();
    await call("create_proxies", { asset_ids: [a.id], size: "quarter" });
    Object.assign(out, { madeAgain: state(), onNewProxy: await see() });
    return { ok: out.bare > 8 && out.bareOnProxy > 8 && out.made === "ready" && out.madeAgain === "ready" && !out.onProxy && !out.onOriginal && !out.onNewProxy, ...out };
  }, film);

  details.shotLog = await page.evaluate(async (src) => {
    const { mod, call, place, inPicture } = window.desk, { a, clip } = await place(src), { borrowShotThumbnail } = await mod("/src/state/shotlog.ts"), { platform } = await mod("/src/platform/index.ts");
    const faces = async () => {
      const out = [];
      for (const t of [0.5, 2.5, 3.4, 4.5, 5.5]) {
        const got = await borrowShotThumbnail(a.id, t), img = new Image();
        img.src = typeof got === "string" ? got : got.src;
        await img.decode();
        const c = new OffscreenCanvas(480, Math.round((480 * img.naturalHeight) / img.naturalWidth));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        out.push(await inPicture(c));
        got.release?.();
      }
      return out;
    };
    const times = (await platform.shotlog.frames(a.src ?? src, [0.5, 2.5], 160)).map(([, at]) => +at.toFixed(2)), bare = await faces();
    await call("hide_faces", { clip_id: clip });
    const covered = await faces();
    return { ok: bare.filter(Boolean).length >= 4 && covered.every((n) => !n) && times[0] === 0.5 && times[1] === 4, times, bare, covered };
  }, `${dir}/held.mp4`);

  details.byPath = await page.evaluate(async (dir) => {
    const { api, call, place, inPicture } = window.desk, { clip } = await place(`${dir}/path.mp4`);
    const see = async (file) => {
      const r = await api.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "preview_media", arguments: { file, times: [2], tile_width: 640, columns: 1 } } }), img = r.result.content.find((c) => c.type === "image");
      if (!img) return r.result.content[0].text.slice(0, 200);
      const b = await createImageBitmap(await (await fetch(`data:${img.mimeType};base64,${img.data}`)).blob()), c = new OffscreenCanvas(b.width, b.height);
      c.getContext("2d").drawImage(b, 0, 0);
      return inPicture(c);
    };
    const bare = await see(`${dir}/path.mp4`), left = {};
    await call("hide_faces", { clip_id: clip });
    const back = `${dir}/path.mp4`.replaceAll("/", "\\");
    const ways = { itself: `${dir}/path.mp4`, backslashes: back, capitals: back.toUpperCase(), address: `file:///${dir}/path.mp4`, around: `${dir}/../hide-faces-desktop/path.mp4`, copy: `${dir}/copy.mp4` };
    for (const way in ways) left[way] = await see(ways[way]);
    // An address the app refuses shows nothing either.
    return { ok: bare > 0 && Object.entries(left).every(([way, n]) => n === 0 || (way === "address" && /could not be read/.test(n))), bare, left };
  }, dir);

  details.hiddenThere = await page.evaluate(async (src) => {
    const { call, place, see } = window.desk, { clip } = await place(src);
    await call("hide_faces", { clip_id: clip });
    const rules = (await call("check_project", {})).findings.filter((f) => f.rule.startsWith("face")).map((f) => `${f.level} ${f.rule}`);
    return { ok: await see() === 0, rules };
  }, `${dir}/over.mp4`);
  copyFileSync(`${dir}/other.mp4`, `${dir}/over.mp4`);
  details.overwritten = await page.evaluate(async () => {
    const { api, call, see, mod } = window.desk;
    const found = (await call("check_project", {})).findings.filter((f) => f.rule.startsWith("face"));
    const mb = await mod("/mediabunny.js"), r = await api.render({ audio: false, resolution: "480p" }), got = await (await fetch(r.url)).blob();
    URL.revokeObjectURL(r.url);
    const { findFaces } = await mod("/src/engine/faces.ts");
    let faces = 0, n = 0;
    for await (const { canvas } of new mb.CanvasSink(await new mb.Input({ source: new mb.BlobSource(got), formats: mb.ALL_FORMATS }).getPrimaryVideoTrack()).canvases()) {
      if (n++ % 12) continue;
      const c = new OffscreenCanvas(canvas.width, canvas.height);
      c.getContext("2d").drawImage(canvas, 0, 0);
      faces += (await findFaces(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height, 0.5)).length;
    }
    return { ok: !faces && n > 100 && found.some((f) => /again/i.test(JSON.stringify(f))), faces, frames: n, inViewer: await see(), found: found.map((f) => `${f.level} ${f.rule}: ${f.message ?? f.text ?? ""}`.slice(0, 200)) };
  });
  return { ok: Object.values(details).every((d) => d.ok), details };
}