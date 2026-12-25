// Stabilize drive. shaky.mp4 (a photo behind a window jittering 40 x 30 px
// every frame; node scripts/make-fixtures.mjs shaky) is measured frame to
// frame in the rendered viewer before and after Stabilize from the
// inspector: after, neighboring frames barely move; the inspector reports
// the zoom; Undo removes it.
// Then a clip made here (ffmpeg on PATH) whose camera shifts, rolls and
// zooms while it pans (ADR-170): the roll and the zoom go too, the pan
// stays; exported over black and over white, the edges of every frame are
// the same, so none is ever uncovered; and shrunk and cropped, the clip's own edges
// stand still.
async (page) => {
  const fs = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const dir = "__REPO__/scratch/stabilize";
  fs.mkdirSync(dir, { recursive: true });
  // The part of the photo each frame shows: 2/3 of it, moving 1.5 px a
  // frame, shaken by up to 24 px, 2 degrees and 2%.
  const cx = "(890+1.5*on+24*sin(on*0.9))", cy = "(540+18*cos(on*0.7))", a = "(0.035*sin(on*1.1))", z = "(1+0.02*cos(on*0.8))";
  const corner = (i, j) => [`${cx}+${z}*(${i * 640}*cos${a}-(${j * 360})*sin${a})`, `${cy}+${z}*(${i * 640}*sin${a}+(${j * 360})*cos${a})`];
  const at = [[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([i, j], k) => corner(i, j).map((v, n) => `${"xy"[n]}${k}='${v}'`)).join(":");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-r", "30", "-i", "__REPO__/fixtures/media/photo.jpg", "-vf", `scale=1920:1080,perspective=${at}:interpolation=cubic:eval=frame,scale=1280:720:flags=area,format=yuv420p`, "-t", "3", "-c:v", "libx264", "-crf", "16", "-g", "30", `${dir}/shaken.mp4`], { timeout: 120000 });

  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const add = (name, src, track) =>
    page.evaluate(async ([name, src, track]) => {
      const api = window.videoEditor;
      const [a] = await api.import([{ name, src: location.origin + src }]);
      const before = new Set(api.describe().tracks.flatMap((t) => t.clips).map((c) => c.id));
      api.exec("add_media_clip", { asset_id: a.id, start: 0, ...(track ? { track_id: track } : {}) });
      const c = api.describe().tracks.flatMap((t) => t.clips).find((c) => !before.has(c.id));
      api.select([c.id]);
      return c.id;
    }, [name, src, track]);
  // How the rendered picture moves from frame to frame over frames 20-40, on
  // average: pixels (of 512) and degrees, and as a share of the size.
  const motion = () =>
    page.evaluate(async () => {
      const url = performance.getEntriesByType("resource").map((e) => e.name).find((n) => /\/src\/lib\/analysis\/camera\.ts/.test(n)) ?? "/src/lib/analysis/camera.ts";
      const cam = await import(url);
      const api = window.videoEditor;
      const { w, h } = cam.cameraSize(1920, 1080);
      const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
      let prev = null;
      const moves = [];
      for (let f = 20; f <= 40; f++) {
        api.seek(f);
        await api.rendered();
        const px = api.pixels(640);
        const big = new OffscreenCanvas(px.width, px.height);
        big.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
        ctx.drawImage(big, 0, 0, w, h);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const view = cam.viewOf(Uint8Array.from({ length: w * h }, (_, i) => (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8), w, h);
        if (prev) moves.push(cam.cameraMove(prev, view));
        prev = view;
      }
      if (moves.includes(null)) return { lost: moves.filter((m) => !m).length };
      const mean = (f) => moves.reduce((s, m) => s + f(m), 0) / moves.length;
      const pan = [mean((m) => m.dx), mean((m) => m.dy)];
      return {
        pan: pan.map((v) => +v.toFixed(2)),
        px: +mean((m) => Math.hypot(m.dx - pan[0], m.dy - pan[1])).toFixed(2),
        degrees: +mean((m) => Math.abs((m.roll * 180) / Math.PI)).toFixed(3),
        zoom: +mean((m) => Math.abs(m.scale - 1)).toFixed(5),
      };
    });
  const stabilizeOf = (id) => page.evaluate((id) => window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id).stabilize ?? null, id);
  const section = page.locator(".insp-section", { has: page.getByText("Stabilize", { exact: true }) });
  const turnOn = async (id) => {
    await page.getByRole("tab", { name: "Video" }).click().catch(() => {});
    await section.getByRole("switch", { name: "Stabilize" }).click();
    await page.waitForFunction((id) => !!window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id).stabilize, id, { timeout: 60000 });
  };

  const details = {};
  const id = await add("shaky.mp4", "/fixtures/media/shaky.mp4");
  const before = await motion();
  await turnOn(id);
  const after = await motion();
  const s = await stabilizeOf(id);
  details.stored = { ok: s.x.length === 120 && [s.y, s.rotation, s.scale].every((v) => v.length === 120) && !s.times, zoom: s.zoom, rate: s.rate, from: s.from, maxRoll: Math.max(...s.rotation.map(Math.abs)) };
  details.steadier = { ok: before.px > 5 && after.px < before.px * 0.1, before, after };
  const hint = await section.locator(".insp-hint").innerText();
  details.reportsZoom = { ok: /Zoomed \d+%/.test(hint), hint };
  await page.screenshot({ path: "scratch/stabilize.png" });
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.undo = { ok: !(await stabilizeOf(id)) };

  // ---- shift, roll and zoom under a pan, over black ---------------------------
  const top = await page.evaluate((id) => {
    const api = window.videoEditor, tracks = () => api.project().tracks.map((t) => t.id);
    api.exec("delete_clips", { clip_ids: [id] });
    api.exec("add_color_clip", { color: "#000000", start: 0, duration: 3 });
    const before = tracks();
    api.exec("add_track", { kind: "video" });
    return tracks().find((t) => !before.includes(t));
  }, id);
  const all = await add("shaken.mp4", "/scratch/stabilize/shaken.mp4", top);
  const loose = await motion();
  await turnOn(all);
  const held = await motion();
  details.rollAndZoom = {
    ok: loose.degrees > 1 && held.degrees < loose.degrees * 0.05 && held.zoom < loose.zoom * 0.1 && held.px < loose.px * 0.1,
    before: loose, after: held, crop: (await stabilizeOf(all)).zoom,
  };
  // The photo's 1.5 px a frame, at the viewer's size, still goes by.
  details.keepsThePan = { ok: Math.abs(held.pan[0] + (1.5 * 1.5 * 512) / 1920) < 0.25 && Math.abs(held.pan[1]) < 0.25, pan: held.pan };

  // Every pixel each frame's corners read is inside the picture.
  details.covered = await page.evaluate(async (id) => {
    const st = await import(performance.getEntriesByType("resource").map((e) => e.name).find((n) => /\/src\/lib\/analysis\/stabilize\.ts/.test(n)));
    const s = window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id).stabilize;
    let past = -1;
    for (let i = 0; i < s.x.length; i++) {
      const [a, b, c, d, e, f] = st.steadyAt(s, (i + 0.25) / 30, 1280, 720);
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const v of [a * x + b * y + e, c * x + d * y + f]) past = Math.max(past, -v, v - 1);
    }
    return { ok: s.x.length === 90 && past <= 0, frames: s.x.length, past };
  }, all);

  const render = async (name) => {
    const b64 = await page.evaluate(async () => {
      const r = await window.videoEditor.render({ start: 0, end: 3 });
      const buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
      URL.revokeObjectURL(r.url);
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    });
    fs.writeFileSync(`${dir}/${name}`, Buffer.from(b64, "base64"));
    return `${dir}/${name}`;
  };
  /** The brightness of every frame's two outermost rows, or columns. */
  const SIDES = [[1920, 2, 0, 0], [1920, 2, 0, 1078], [2, 1080, 0, 0], [2, 1080, 1918, 0]];
  const edges = (file) => SIDES.map((c) => execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `format=gray,crop=${c.join(":")}:exact=1`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 }));
  const overBlack = edges(await render("over-black.mp4"));
  await page.evaluate(() => {
    const api = window.videoEditor;
    // Written over the black one, on its own track.
    const under = api.project().tracks.find((t) => t.clips.some((c) => c.type === "color"));
    api.exec("add_color_clip", { color: "#ffffff", start: 0, duration: 3, track_id: under.id });
  });
  const overWhite = edges(await render("over-white.mp4"));
  // Two encodings of one picture differ by a few levels; a hole by 235.
  const differ = overBlack.map((px, k) => px.reduce((m, v, i) => Math.max(m, Math.abs(v - overWhite[k][i])), 0));
  const counts = [...overBlack, ...overWhite].map((px, k) => px.length / (SIDES[k % 4][0] * SIDES[k % 4][1]));
  details.exportCovered = { ok: counts.every((n) => n === 90) && Math.max(...differ) < 12, frames: counts[0], differ };

  // Shrunk and cropped: the picture steadies inside the clip, whose own
  // edges stay where they were put on every frame.
  await page.evaluate((id) => {
    const api = window.videoEditor;
    api.exec("set_param", { clip_ids: [id], path: "transform.scale", value: 0.5 });
    api.exec("set_param", { clip_ids: [id], path: "transform.x", value: 0.1 });
    api.exec("set_crop", { clip_ids: [id], left: 0.2 });
  }, all);
  const small = execFileSync("ffmpeg", ["-v", "error", "-i", await render("small.mp4"), "-vf", "scale=960:540:flags=neighbor", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
  const white = (i) => Math.min(small[i], small[i + 1], small[i + 2]) > 225;
  const boxes = new Set();
  for (let f = 0; f < 90; f++) {
    const p = f * 960 * 540 * 3, row = [], col = [];
    for (let x = 0; x < 960; x++) if (!white(p + (270 * 960 + x) * 3)) row.push(x);
    for (let y = 0; y < 540; y++) if (!white(p + (y * 960 + 600) * 3)) col.push(y);
    boxes.add([row[0], row.at(-1), col[0], col.at(-1)].join(" "));
  }
  // Of 960 x 540: half the size, a tenth right of center, its left fifth gone.
  details.ownEdgesStill = { ok: boxes.size === 1 && boxes.has("432 815 135 404"), boxes: [...boxes] };
  await page.screenshot({ path: "scratch/stabilize-small.png" });
  return { ok: Object.values(details).every((d) => d.ok), details };
};
