// The luma key, the four non-separable blend modes and several masks on one
// clip (ADR-167), measured on the picture the export draws.
//
// - The key: grays on black (and on white paper, inverted) come out as the
//   shader's formula says over a colored background, black and paper gone.
// - The blends: a grid of color pairs against the W3C compositing formulas
//   computed here and against the browser's own canvas, which has them too.
// - The masks: white on black, so a pixel is the mask. Each combination is
//   checked against renders of its masks alone, on a turned and scaled
//   picture, on an adjustment layer and on a compound clip.
// - The Mask tab lists them, and the viewer's handles move the picked one.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  page.setDefaultTimeout(60000);
  const shot = (name) => page.screenshot({ path: `__REPO__/scratch/keys-and-masks-${name}.png` });
  const details = {};

  // ---- helpers in the page ---------------------------------------------------
  await page.evaluate(async () => {
    const v = window.videoEditor;
    const { adoptAndImport } = await import("/src/state/media.ts");
    v.exec("set_project", { width: 1920, height: 1080, background: "#000000" });
    const T = (window.__t = {});
    T.clips = () => v.project().tracks.flatMap((t) => t.clips);
    T.clip = (id) => T.clips().find((c) => c.id === id);
    const seen = new Set();
    T.made = (name, args) => { v.exec(name, args); const c = T.clips().find((x) => !seen.has(x.id)); T.clips().forEach((x) => seen.add(x.id)); return c.id; };
    T.clear = () => { if (T.clips().length) v.exec("delete_clips", { clip_ids: T.clips().map((c) => c.id) }); };
    T.asset = async (name, w, h, draw) => {
      const c = new OffscreenCanvas(w, h);
      draw(c.getContext("2d"), w, h);
      const [a] = await adoptAndImport([new File([await c.convertToBlob()], name, { type: "image/png" })]);
      return a.id;
    };
    T.still = async (frame = 15, size = "1080p") => {
      const s = await v.still(frame, size);
      const bmp = await createImageBitmap(await (await fetch(s.url)).blob());
      URL.revokeObjectURL(s.url);
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    };
    T.at = (img, x, y) => { const i = (Math.floor(y) * img.width + Math.floor(x)) * 4; return [...img.data.slice(i, i + 3)]; };
    T.far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  });

  // ---- the luma key ----------------------------------------------------------
  details.lumaKey = await page.evaluate(async () => {
    const v = window.videoEditor, T = window.__t;
    // 24 grays, black to white, and the same mixed into white paper.
    const grays = Array.from({ length: 24 }, (_, i) => Math.round((i / 23) * 255));
    const strip = await T.asset("grays.png", 1920, 1080, (g, w, h) => grays.forEach((n, i) => { g.fillStyle = `rgb(${n},${n},${n})`; g.fillRect((i * w) / 24, 0, w / 24, h); }));
    const bg = [32, 96, 160];
    v.exec("set_project", { background: "#2060a0" });
    let id = T.made("add_media_clip", { asset_id: strip, start: 0, duration: 1 });
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const out = {};
    for (const [name, key] of Object.entries({ dark: {}, wide: { threshold: 0.05, softness: 0.7 }, bright: { invert: true, threshold: 0.2, softness: 0.4 } })) {
      v.exec("set_luma_key", { clip_ids: [id], threshold: 0.1, softness: 0.2, invert: false, ...key });
      const { threshold: t, softness: s, invert } = T.clip(id).lumaKey;
      const img = await T.still();
      let worst = 0;
      grays.forEach((n, i) => {
        const m = invert ? 1 - n / 255 : n / 255, k = smooth(t, t + s + 0.001, m), full = m / Math.max(k, m, 1e-4), c = invert ? 1 - full : full;
        worst = Math.max(worst, T.far(T.at(img, (i + 0.5) * 80, 540), bg.map((b) => 255 * c * k + b * (1 - k))));
      });
      // What it was filmed on is gone to the last level, the far end is whole.
      const ends = [T.at(img, 40, 540), T.at(img, 1880, 540)];
      const [gone, whole] = invert ? [ends[1], ends[0]] : ends;
      out[name] = { ok: worst <= 2 && T.far(gone, bg) === 0 && T.far(whole, invert ? [0, 0, 0] : [255, 255, 255]) <= 1, worst };
    }
    // A soft glow over a bright picture, as a new key has it: its dim parts
    // brighten what is under them and never leave a gray ring.
    v.exec("set_project", { background: "#f0c850" });
    const glow = await T.asset("glow.png", 1920, 1080, (g, w, h) => { const r = g.createRadialGradient(960, 540, 0, 960, 540, 480); r.addColorStop(0, "#ffd9a0"); r.addColorStop(1, "#000"); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    T.clear();
    const lit = T.made("add_media_clip", { asset_id: glow, start: 0, duration: 1 });
    v.exec("set_luma_key", { clip_ids: [lit] });
    const ring = await T.still(), light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b, under = light(T.at(ring, 5, 5));
    const darkest = Math.min(...Array.from({ length: 480 }, (_, i) => light(T.at(ring, 960 + i, 540))));
    out.noRing = { ok: Math.abs(under - 200) < 2 && darkest > under - 6, under, darkest };
    T.clear();
    v.exec("set_project", { background: "#2060a0" });
    id = T.made("add_media_clip", { asset_id: strip, start: 0, duration: 1 });
    // Keyed: gone at the start, there at the end.
    v.exec("set_luma_key", { clip_ids: [id], invert: false, softness: 0 });
    v.exec("set_keyframes", { clip_ids: [id], path: "lumaKey.threshold", keys: [{ at: 0, value: 1 }, { at: 1, value: 0 }] });
    const x = 12.5 * 80, early = T.at(await T.still(3), x, 540), late = T.at(await T.still(27), x, 540);
    out.keyframes = { ok: T.far(early, bg) === 0 && T.far(late, [grays[12], grays[12], grays[12]]) <= 1, early, late };
    return { ok: Object.values(out).every((o) => o.ok), ...out };
  });

  // Smoke, sparks and a drawing, to look at.
  await page.evaluate(async () => {
    const v = window.videoEditor, T = window.__t;
    T.clear();
    const rand = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    const smoke = await T.asset("smoke.png", 960, 1080, (g, w, h) => {
      g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "screen";
      for (let i = 0; i < 130; i++) {
        const y = h * rand(), x = w / 2 + (rand() - 0.5) * w * 0.7 * (1 - y / h) + Math.sin(y / 90) * 60, r = 40 + rand() * 120;
        const p = g.createRadialGradient(x, y, 0, x, y, r);
        p.addColorStop(0, `rgba(190,200,215,${0.1 + rand() * 0.16})`); p.addColorStop(1, "rgba(190,200,215,0)");
        g.fillStyle = p; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,${120 + rand() * 120},40,${0.5 + rand() / 2})`; g.beginPath(); g.arc(w * rand(), h * rand(), 1 + rand() * 4, 0, 7); g.fill(); }
    });
    const drawing = await T.asset("drawing.png", 960, 1080, (g, w, h) => {
      g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, w, h);
      g.lineWidth = 9; g.lineCap = "round"; g.strokeStyle = "#1b1b22";
      for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(w / 2, h / 2, 60 + i * 38, 90 + i * 45, i * 0.4, 0, 5.2); g.stroke(); }
      g.strokeStyle = "#c02838"; g.beginPath(); g.moveTo(120, 900); g.quadraticCurveTo(480, 1040, 840, 860); g.stroke();
    });
    const bars = (await v.import([{ name: "photo.jpg", src: location.origin + "/fixtures/media/photo.jpg" }]))[0].id;
    const back = T.made("add_media_clip", { asset_id: bars, start: 0, duration: 1 });
    v.exec("align_clips", { clip_ids: [back], frame: "fill" });
    for (const [asset_id, x, key] of [[smoke, -0.25, {}], [drawing, 0.25, { invert: true }]]) {
      const id = T.made("add_media_clip", { asset_id, start: 0, duration: 1 });
      v.exec("set_param", { clip_ids: [id], path: "transform.x", value: x });
      v.exec("set_luma_key", { clip_ids: [id], ...key });
    }
  });
  const save = async (name) => {
    const b64 = await page.evaluate(async () => {
      const s = await window.videoEditor.still(15);
      const bytes = new Uint8Array(await (await fetch(s.url)).arrayBuffer());
      URL.revokeObjectURL(s.url);
      let t = "";
      for (let i = 0; i < bytes.length; i += 8192) t += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(t);
    });
    // A page of its own would be a second browser window; the picture is shown over the app and cut out.
    const box = await page.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; i.id = "drive-still"; i.style.cssText = "position:fixed;left:0;top:0;width:1600px;z-index:99999"; await i.decode(); document.body.append(i); return true; }, b64);
    await page.screenshot({ path: `__REPO__/scratch/keys-and-masks-${name}.png`, clip: { x: 0, y: 0, width: 1600, height: 900 } });
    await page.evaluate(() => document.getElementById("drive-still").remove());
    return box;
  };
  await save("luma-still");

  // ---- the blend modes -------------------------------------------------------
  details.blends = await page.evaluate(async () => {
    const v = window.videoEditor, T = window.__t;
    T.clear();
    const N = 24, M = 12, W = 1920, H = 1080;
    let a = 11;
    const rnd = () => { a = (a * 16807) % 2147483647; return Math.round((a / 2147483647) * 255); };
    // Grays, pure colors and random pairs.
    const special = [[0, 0, 0], [255, 255, 255], [128, 128, 128], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [90, 20, 200]];
    const cells = (off) => Array.from({ length: N * M }, (_, i) => (i < 64 ? special[off ? i % 8 : i >> 3] : [rnd(), rnd(), rnd()]));
    const back = cells(0), src = cells(1);
    const paint = (list) => (g) => list.forEach(([r, gr, b], i) => { g.fillStyle = `rgb(${r},${gr},${b})`; g.fillRect((i % N) * (W / N), Math.floor(i / N) * (H / M), W / N, H / M); });
    T.made("add_media_clip", { asset_id: await T.asset("back.png", W, H, paint(back)), start: 0, duration: 1 });
    const id = T.made("add_media_clip", { asset_id: await T.asset("src.png", W, H, paint(src)), start: 0, duration: 1 });
    // The specification's own functions, compositing-1 section 9.2.
    const Lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    const Sat = (c) => Math.max(...c) - Math.min(...c);
    const SetLum = (c, l) => {
      const d = l - Lum(c), C = c.map((x) => x + d), L = Lum(C), n = Math.min(...C), x = Math.max(...C);
      return n < 0 ? C.map((k) => L + ((k - L) * L) / (L - n)) : x > 1 ? C.map((k) => L + ((k - L) * (1 - L)) / (x - L)) : C;
    };
    const SetSat = (c, s) => {
      const o = [0, 1, 2].sort((i, j) => c[i] - c[j]), r = [0, 0, 0];
      if (c[o[2]] > c[o[0]]) { r[o[1]] = ((c[o[1]] - c[o[0]]) * s) / (c[o[2]] - c[o[0]]); r[o[2]] = s; }
      return r;
    };
    const spec = {
      hue: (b, s) => SetLum(SetSat(s, Sat(b)), Lum(b)),
      saturation: (b, s) => SetLum(SetSat(b, Sat(s)), Lum(b)),
      color: (b, s) => SetLum(s, Lum(b)),
      luminosity: (b, s) => SetLum(b, Lum(s)),
    };
    const out = {};
    for (const [mode, f] of Object.entries(spec)) for (const opacity of [1, 0.6]) {
      v.exec("set_blend", { clip_ids: [id], mode });
      v.exec("set_param", { clip_ids: [id], path: "opacity", value: opacity });
      const img = await T.still();
      const c = new OffscreenCanvas(N, M), g = c.getContext("2d");
      const dot = (list) => { const d = new ImageData(N, M); list.forEach((p, i) => d.data.set([...p, 255], i * 4)); const k = new OffscreenCanvas(N, M); k.getContext("2d").putImageData(d, 0, 0); return k; };
      g.drawImage(dot(back), 0, 0);
      g.globalCompositeOperation = mode; g.globalAlpha = opacity;
      g.drawImage(dot(src), 0, 0);
      const theirs = g.getImageData(0, 0, N, M).data;
      let bySpec = 0, byCanvas = 0;
      back.forEach((b, i) => {
        const got = T.at(img, ((i % N) + 0.5) * (W / N), (Math.floor(i / N) + 0.5) * (H / M));
        // A see-through layer is held in 8 bits, times its opacity: a nearly
        // gray one keeps a rounded hue, and so differs from the canvas's.
        const held = src[i].map((x) => Math.round(x * opacity) / opacity / 255);
        const mixed = f(b.map((x) => x / 255), held).map((x, k) => 255 * x * opacity + b[k] * (1 - opacity));
        bySpec = Math.max(bySpec, T.far(got, mixed));
        byCanvas = Math.max(byCanvas, T.far(got, [...theirs.slice(i * 4, i * 4 + 3)]));
      });
      out[`${mode}@${opacity}`] = { ok: bySpec <= 1.5 && byCanvas <= (opacity === 1 ? 2 : 6), bySpec: +bySpec.toFixed(2), byCanvas };
    }
    return { ok: Object.values(out).every((o) => o.ok), ...out };
  });
  // A glow over nothing is brighter than its alpha: past white, not to black.
  details.blendGlow = await page.evaluate(async () => {
    const v = window.videoEditor, T = window.__t, out = {};
    T.clear();
    v.exec("set_project", { background: "#ffffff" });
    const glow = T.made("add_text", { text: "Glow", start: 0, duration: 1, style: { size: 300, color: "#ffffff" } });
    v.exec("add_effect", { clip_id: glow, type: "glow", params: { threshold: 0, intensity: 1, radius: 1 } });
    const over = T.made("add_shape", { kind: "rectangle", start: 0, duration: 1, width: 1, height: 1, color: "#ff2060" });
    for (const mode of ["hue", "saturation", "color", "luminosity"]) {
      v.exec("set_blend", { clip_ids: [over], mode });
      const { data } = await T.still();
      let black = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 24) black++;
      out[mode] = { ok: black === 0, black };
    }
    v.exec("set_project", { background: "#000000" });
    return { ok: Object.values(out).every((o) => o.ok), ...out };
  });
  await page.evaluate(() => { const T = window.__t; T.clear(); T.made("add_shape", { kind: "rectangle", start: 0, duration: 1 }); });
  details.blendList = { ok: (await page.evaluate(() => { const v = window.videoEditor; v.select([window.__t.clips().at(-1).id]); }), await page.getByRole("tab", { name: "Video", exact: true }).click(), await page.locator("select.field option", { hasText: "Luminosity" }).count()) === 1 };

  // ---- several masks ---------------------------------------------------------
  details.masks = await page.evaluate(async () => {
    const v = window.videoEditor, T = window.__t;
    v.exec("set_project", { background: "#000000" });
    const A = { shape: "circle", width: 0.5, aspect: 1, x: -0.1, feather: 0.2 }, B = { shape: "star", rotation: 20, x: 0.1, y: 0.05, feather: 0.1 }, C = { shape: "rectangle", radius: 0.3, width: 0.9, height: 0.35, rotation: -15, feather: 0 };
    const pen = { shape: "path", points: [{ x: -0.35, y: -0.3 }, { x: 0.3, y: -0.35, out: [0.15, 0.2] }, { x: 0.05, y: 0.4 }], feather: 0.1 };
    const sets = {
      add: [A, B], subtract: [A, { ...B, mode: "subtract" }], intersect: [A, { ...C, mode: "intersect" }],
      three: [A, { ...C, mode: "subtract", opacity: 0.5 }, { ...B, opacity: 0.7 }], opacity: [{ ...A, opacity: 0.4 }],
      cutFromWhole: [{ ...B, mode: "subtract" }], inverted: [{ ...A, invert: true }, { ...C, mode: "intersect", invert: true }], pens: [pen, { ...pen, x: 0.2, rotation: 90, mode: "subtract" }],
    };
    // White where the mask shows, black where not: a turned, scaled and
    // cropped picture; a compound; and the other way around, an adjustment that inverts white.
    const white = await T.asset("white.png", 1600, 900, (g, w, h) => { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); });
    const holders = {
      picture: () => { const id = T.made("add_media_clip", { asset_id: white, start: 0, duration: 1 }); v.exec("set_param", { clip_ids: [id], path: "transform.rotation", value: 12 }); v.exec("set_param", { clip_ids: [id], path: "transform.scale", value: 0.8 }); v.exec("set_crop", { clip_ids: [id], left: 0.1, bottom: 0.05 }); return id; },
      adjustment: () => { T.made("add_media_clip", { asset_id: white, start: 0, duration: 1 }); const id = T.made("add_adjustment_clip", { start: 0, duration: 1 }); v.exec("add_effect", { clip_id: id, type: "invert" }); return id; },
      compound: () => { const id = T.made("add_color_clip", { color: "#ffffff", start: 0, duration: 1 }); v.exec("edit_compound", { action: "create", clip_ids: [id] }); return T.clips()[0].id; },
    };
    const out = {};
    for (const [holder, make] of Object.entries(holders)) {
      T.clear();
      const id = make();
      const render = async (list) => {
        v.exec("set_mask", { clip_ids: [id], shape: "none" });
        list.forEach((m, i) => v.exec("set_mask", { clip_ids: [id], mask: i + 1, ...m }));
        return (await T.still(15, "480p")).data;
      };
      // What no mask and an empty one show: the scale a pixel is read on.
      const full = await render([]), none = await render([{ shape: "rectangle", width: 0.01, height: 0.01, x: 1, y: 1 }]);
      for (const [name, list] of Object.entries(sets)) {
        const alone = [];
        for (const { mode: _, opacity: __, ...m } of list) alone.push(await render([m]));
        const got = await render(list);
        let worst = 0, shown = 0, n = 0, off = 0;
        for (let i = 0; i < got.length; i += 4 * 31) {
          const span = full[i] - none[i];
          if (Math.abs(span) < 200) continue;
          const cover = (d) => (d[i] - none[i]) / span;
          let r = (list[0].mode ?? "add") === "add" ? 0 : 1;
          list.forEach((m, j) => { const a = cover(alone[j]) * (m.opacity ?? 1); r = m.mode === "subtract" ? r * (1 - a) : m.mode === "intersect" ? r * a : r + a - r * a; });
          const far = Math.abs(cover(got) - r) * 255;
          worst = Math.max(worst, far);
          if (far > 3) off++;
          shown += cover(got); n++;
        }
        // A turned picture samples the joined masks between texels, so only a
        // hard edge's one-pixel ramp may differ: under one pixel in a hundred.
        out[`${holder}-${name}`] = { ok: n > 4000 && shown / n > 0.02 && shown / n < 0.98 && off / n <= (holder === "picture" ? 0.01 : 0), worst: +worst.toFixed(1), off: +(off / n).toFixed(4), shown: +(shown / n).toFixed(3) };
      }
    }
    return { ok: Object.values(out).every((o) => o.ok), ...out };
  });
  await page.evaluate(() => {
    const v = window.videoEditor, T = window.__t;
    T.clear();
    const photo = v.project().assets.find((a) => a.name === "photo.jpg").id;
    v.exec("set_project", { background: "#dfe3ea" });
    const id = T.made("add_media_clip", { asset_id: photo, start: 0, duration: 2 });
    v.exec("align_clips", { clip_ids: [id], frame: "fill" });
    v.exec("set_mask", { clip_ids: [id], shape: "circle", width: 0.4, aspect: 1, x: -0.12, feather: 0.05 });
    v.exec("set_mask", { clip_ids: [id], mask: 2, shape: "rectangle", radius: 0.3, width: 0.45, height: 0.5, x: 0.15, rotation: 10, feather: 0 });
    v.exec("set_mask", { clip_ids: [id], mask: 3, shape: "star", width: 0.2, aspect: 1, x: 0.02, mode: "subtract", feather: 0.02 });
    v.select([id]); v.seek(15);
    window.__id = id;
  });
  await save("masks-still");

  // ---- the Mask tab ----------------------------------------------------------
  const clip = () => page.evaluate(() => window.__t.clip(window.__id));
  await page.getByRole("radio", { name: "Mask", exact: true }).click();
  const list = page.getByRole("group", { name: "Masks" });
  const before = await clip();
  details.list = { ok: (await list.locator(".mask-pick").allInnerTexts()).join("|") === "1 Circle|2 Rectangle|3 Star" && (await page.locator(".mask-frame").getAttribute("data-shape")) === "circle" };
  await list.getByRole("button", { name: "2 Rectangle" }).click();
  await page.locator('.mask-frame[data-shape="rectangle"]').waitFor({ state: "attached" });
  await shot("tab");
  const body = await page.locator(".mask-body").boundingBox();
  await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2);
  await page.mouse.down();
  await page.mouse.move(body.x + body.width / 2 + 40, body.y + body.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  const moved = await clip();
  details.handles = { ok: moved.moreMasks[0].x > before.moreMasks[0].x + 0.02 && moved.moreMasks[0].y > before.moreMasks[0].y + 0.02 && JSON.stringify([moved.mask, moved.moreMasks[1]]) === JSON.stringify([before.mask, before.moreMasks[1]]), was: before.moreMasks[0], now: moved.moreMasks[0] };
  await page.getByRole("radio", { name: "Intersect", exact: true }).click();
  await page.getByRole("switch", { name: "Invert mask" }).click();
  await page.getByLabel("Opacity value").fill("50");
  await page.keyboard.press("Enter");
  details.settings = { ok: await clip().then((c) => c.moreMasks[0].mode === "intersect" && c.moreMasks[0].invert && c.moreMasks[0].opacity === 0.5 && !c.mask.invert && c.mask.opacity === undefined) };
  await list.getByRole("button", { name: "Add mask" }).click();
  details.adds = { ok: await clip().then((c) => c.moreMasks.length === 3 && c.moreMasks[2].shape === "circle") && (await list.getByRole("button", { name: "4 Circle" }).getAttribute("aria-pressed")) === "true" };
  await page.getByRole("button", { name: "Heart", exact: true }).click();
  await list.getByRole("button", { name: "Remove mask" }).click();
  await list.getByRole("button", { name: "Remove mask" }).click();
  // The heart went, then the first: the second took its place.
  details.removes = { ok: await clip().then((c) => c.moreMasks.length === 1 && c.mask.shape === "rectangle" && c.moreMasks[0].shape === "star") };

  // ---- the luma key's control -------------------------------------------------
  await page.getByRole("radio", { name: "Remove BG", exact: true }).click();
  await page.getByRole("switch", { name: "Luma key" }).click();
  await page.getByRole("radio", { name: "Bright", exact: true }).click();
  await page.locator(".insp-section", { hasText: "Luma key" }).scrollIntoViewIfNeeded();
  await shot("luma-control");
  details.lumaControl = { ok: await clip().then((c) => JSON.stringify(c.lumaKey) === JSON.stringify({ enabled: true, threshold: 0.05, softness: 1, invert: true })) };
  await page.getByRole("switch", { name: "Luma key" }).click();
  details.lumaOff = { ok: await clip().then((c) => c.lumaKey.enabled === false && c.lumaKey.invert) };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
