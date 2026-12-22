// Every transition and effect of ADR-154 in the engine: each transition at
// a cut between two stills, sampled across it, and each effect on footage,
// the viewer's frame against the exported still of the same frame (mean
// difference under 3 of 255, beyond the footage's own resampling); each does something, none leaves the frame
// at rest changed; stepTime holds a frame for as long as it says, under an
// adjustment clip too, with the cuts on time.
// Screenshots: scratch/looks-*.png.
async (page) => {
  const fs = await import("node:fs");
  fs.mkdirSync("__REPO__/scratch", { recursive: true });
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  const r = await page.evaluate(async () => {
    const v = window.videoEditor, base = location.origin, out = {};
    const [photo, bars, motion] = await v.import([{ name: "photo.jpg", src: `${base}/fixtures/media/photo.jpg` }, { name: "color-bars.png", src: `${base}/fixtures/media/color-bars.png` }, { name: "nasa.mp4", src: `${base}/fixtures/media/nasa-climate-expert.mp4` }]);
    v.exec("set_project", { width: 1280, height: 720 });
    v.exec("add_media_clip", { asset_id: photo.id, start: 0, duration: 2 });
    v.exec("add_media_clip", { asset_id: bars.id, start: 2, duration: 2 });
    const first = v.project().tracks.flatMap((t) => t.clips).find((c) => c.start === 0);
    const view = async (f) => {
      v.seek(f);
      await new Promise((r) => setTimeout(r, 50));
      await v.rendered();
      const p = v.pixels(320);
      return { width: p.width, height: p.height, data: Uint8ClampedArray.from(p.data) };
    };
    const exported = async (f, w, h) => {
      const s = await v.still(f, "720p"), bmp = await createImageBitmap(await (await fetch(s.url)).blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" });
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, w, h).data;
    };
    const mean = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return +(s / (a.length * 0.75)).toFixed(2); };
    const png = async (frames) => {
      const { width: w, height: h } = frames[0], c = new OffscreenCanvas(w * frames.length, h), g = c.getContext("2d");
      frames.forEach((f, i) => g.putImageData(new ImageData(f.data, w, h), i * w, 0));
      const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      let s = "";
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const rest = await view(5);
    for (const type of ["whipUp", "whipDown", "flip3d", "lumaFade", "filmBurn", "paperTear", "flashCut"]) {
      v.exec("set_transition", { clip_id: first.id, type, ...(type === "flashCut" ? {} : { duration: 0.6 }) });
      const t = v.project().tracks.flatMap((x) => x.clips).find((c) => c.id === first.id).transitionOut;
      const half = Math.floor(t.duration / 2), at = type === "flashCut" ? [57, 59, 60, 61, 63] : [51, 55, 58, 60, 62, 65, 69];
      const frames = [];
      for (const f of at) frames.push(await view(f));
      const mid = frames[Math.floor(frames.length / 2)], still = await exported(at[Math.floor(at.length / 2)], mid.width, mid.height);
      const plain = await view(5);
      out[type] = { duration: t.duration, half, diff: mean(mid.data, still), acts: mean(mid.data, frames[0].data), rest: mean(plain.data, rest.data), png: await png(frames) };
    }
    v.exec("set_transition", { clip_id: first.id, type: "none" });

    v.exec("add_media_clip", { asset_id: motion.id, start: 4, duration: 6, in: 20 });
    const clip = v.project().tracks.flatMap((t) => t.clips).find((c) => c.start === 120);
    const plain = [await view(150), await view(165)], base150 = mean(plain[0].data, await exported(150, plain[0].width, plain[0].height));
    for (const type of ["camcorder", "dust"]) {
      v.exec("add_effect", { clip_id: clip.id, type });
      const frames = [plain[0], await view(150), await view(165)], still = await exported(150, frames[1].width, frames[1].height);
      out[type] = { diff: +(mean(frames[1].data, still) - base150).toFixed(2), acts: mean(frames[1].data, plain[0].data), moves: mean(frames[1].data, frames[2].data), png: await png(frames) };
      v.action("undo");
    }
    // stepTime: at 8 a second a frame is held 3 or 4 of 30.
    const holds = async (from) => { let last = await view(from), held = []; for (let f = from + 1; f < from + 24; f++) { const now = await view(f); held.push(mean(now.data, last.data) < 0.05 ? "=" : "x"); last = now; } return held.join(""); };
    const free = await holds(150);
    v.exec("add_effect", { clip_id: clip.id, type: "stepTime", params: { rate: 8 } });
    const stepped = await holds(150), f = await view(158), s = await exported(158, f.width, f.height);
    v.action("undo");
    v.exec("add_adjustment_clip", { start: 4, duration: 6 });
    const adj = v.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "adjustment");
    v.exec("add_effect", { clip_id: adj.id, type: "stepTime", params: { rate: 8 } });
    const under = await holds(150), cut = [await view(119), await view(120)];
    out.stepTime = { free, stepped, under, diff: mean(f.data, s), cut: mean(cut[0].data, cut[1].data) };
    return out;
  });
  for (const [k, d] of Object.entries(r)) {
    if (d.png) fs.writeFileSync(`__REPO__/scratch/looks-${k}.png`, Buffer.from(d.png, "base64"));
    delete d.png;
    details[k] = { ok: d.diff < 3 && (d.acts === undefined || d.acts > (k === "dust" ? 0.1 : 1)) && (d.rest ?? 0) < 0.5, ...d };
  }
  const steps = (s) => (s.match(/x/g) ?? []).length;
  details.stepTime.ok &&= steps(r.stepTime.free) >= 18 && steps(r.stepTime.stepped) <= 7 && steps(r.stepTime.under) <= 7 && r.stepTime.cut > 5;
  details.flashCut.ok &&= r.flashCut.duration <= 6;
  details.noErrors = { ok: !errors.length, errors };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
