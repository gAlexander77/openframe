// The captions of 2026's shorts (ADR-153): the bundled fonts and the looks
// made with them. The font files arrive 1.5 s late, and the first title
// the viewer draws in each, and the exported frame, are still as wide as
// that font is (measured under a name of its own) and not as the fallback;
// a title whose font is imported later is drawn again when it comes.
// Then a 9:16 clip of a person speaking, captioned in each look: three
// frames inside one word's change go on a contact sheet
// (scratch/caption-shorts.png), the words beside the spoken one stay where
// they are, nothing touches the raster's edge, and the exported file shows
// the frame the viewer shows.
async (page) => {
  page.setDefaultTimeout(60000);
  const fs = await import("node:fs");
  await page.route("**/fonts/*.woff2", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const { sheets, ...details } = await page.evaluate(async () => {
    const v = window.videoEditor;
    const details = {}, sheets = {};
    const { rasterizeText } = await import("/src/engine/text.ts");
    const { BUNDLED_FONTS } = await import("/src/lib/catalog.ts");
    const { CAPTION_LOOKS } = await import("/src/lib/captionLooks.ts");
    const { planLayers, planFrame } = await import("/src/lib/render/plan.ts");
    const bitmap = async (url) => createImageBitmap(await (await fetch(url)).blob());
    const read = (src, w = src.width, h = src.height) => {
      const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
      g.drawImage(src, 0, 0, w, h);
      return g.getImageData(0, 0, w, h);
    };
    /** First and last column with light in it, as a share of the width. */
    const inkWidth = ({ data, width, height }) => {
      let a = width, b = -1;
      for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) if (data[(y * width + x) * 4] > 110) { a = Math.min(a, x); b = x; break; }
      return (b - a + 1) / width;
    };

    // ---- the first draw in each font, before anything else asks for it
    const WORDS = "Wavy fjord 0123";
    v.exec("add_color_clip", { color: "#000000", start: 0, duration: 20 });
    const first = {};
    const faces = [...BUNDLED_FONTS.map((f) => [f, false]), ["Instrument Serif", true]];
    for (const [i, [font, italic]] of faces.entries()) v.exec("add_text", { text: WORDS, start: i * 2, duration: 2, style: { font, italic, bold: false, size: 120, maxWidth: 1 } });
    for (const [i, [font, italic]] of faces.entries()) {
      v.seek(i * 60 + 5);
      await v.rendered();
      const viewer = inkWidth(v.pixels(1920));
      const file = inkWidth(read(await bitmap((await v.still(i * 60 + 5, "1080p")).url)));
      // The same file under a name nothing else uses, and the fallback.
      const css = [...document.fonts].find((f) => f.family.replace(/"/g, "") === font && (f.style === "italic") === italic);
      const rule = [...document.styleSheets].flatMap((s) => [...s.cssRules]).find((r) => r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/"/g, "") === font && (r.style.getPropertyValue("font-style") === "italic") === italic);
      const alias = new FontFace(`probe${i}`, rule.style.getPropertyValue("src"), { weight: "100 900", style: italic ? "italic" : "normal" });
      document.fonts.add(await alias.load());
      const g = new OffscreenCanvas(1920, 200).getContext("2d", { willReadFrequently: true });
      const drawn = (family) => {
        g.fillStyle = "#000";
        g.fillRect(0, 0, 1920, 200);
        g.fillStyle = "#fff";
        g.font = `${italic ? "italic " : ""}400 120px ${family}`;
        g.fillText(WORDS, 40, 140);
        return inkWidth(g.getImageData(0, 0, 1920, 200));
      };
      const real = drawn(`probe${i}`), fallback = drawn("sans-serif");
      document.fonts.delete(alias);
      first[`${font}${italic ? " italic" : ""}`] = { ok: css?.status === "loaded" && Math.abs(viewer - real) < 0.006 && Math.abs(file - real) < 0.003 && Math.abs(real - fallback) > 0.01, viewer: +viewer.toFixed(4), file: +file.toFixed(4), real: +real.toFixed(4), fallback: +fallback.toFixed(4) };
    }
    details.firstDraw = { ok: Object.values(first).every((f) => f.ok), first };

    // A title in a font that is not here yet is drawn again when it comes.
    const { importFonts } = await import("/src/state/fonts.ts");
    v.exec("add_text", { text: WORDS, start: 16, duration: 2, style: { font: "Late face", bold: false, size: 120, maxWidth: 1 } });
    v.seek(485);
    await v.rendered();
    const early = inkWidth(v.pixels(1920));
    await importFonts([new File([await (await fetch("/fonts/Anton.woff2")).arrayBuffer()], "Late face.woff2")]);
    await v.rendered();
    const late = inkWidth(v.pixels(1920));
    details.lateFont = { ok: Math.abs(late - first.Anton.real) < 0.006 && Math.abs(early - late) > 0.02, early: +early.toFixed(4), late: +late.toFixed(4) };

    // ---- the looks, on a person speaking
    const clear = () => v.exec("delete_clips", { clip_ids: v.project().tracks.flatMap((t) => t.clips).map((c) => c.id) });
    clear();
    v.exec("set_project", { width: 1080, height: 1920 });
    const [asset] = await v.import([{ src: `${location.origin}/fixtures/media/nasa-climate-expert.mp4` }]);
    v.exec("add_media_clip", { asset_id: asset.id, start: 0 });
    const shot = v.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === asset.id);
    v.exec("trim_clip", { clip_id: shot.id, edge: "end", to: 9 });
    v.exec("set_param", { clip_ids: [shot.id], path: "transform.scale", value: 3.17 });
    // What she says and when, in frames, as Whisper hears it. "own" follows
    // "their" at 224: a pill sets out at 222, a pop on the word itself.
    const LINE = "They each have their own meanings,";
    const said = [199, 205, 210, 217, 224, 233, 243], words = said.slice(0, -1).map((f) => f / 30);
    const line = { start: words[0], end: said.at(-1) / 30, text: LINE, words };
    const FRAMES = [["before", 221], ["moving", 224], ["settled", 230]], MID = 224;
    v.exec("set_param", { clip_ids: [shot.id], path: "transform.x", value: -0.12 });
    const crop = { x: 100, y: 700, w: 800, h: 560 }, cell = { w: 400, h: 280 };
    const looks = ["boldPunch", "pill", "serifAccent", "quiet", "stack", "clean", "marker"];
    const sheet = new OffscreenCanvas(cell.w * 3 + 120, looks.length * cell.h);
    const g = sheet.getContext("2d");
    g.fillStyle = "#222";
    g.fillRect(0, 0, sheet.width, sheet.height);
    const close = new OffscreenCanvas(crop.w * 3, crop.h * 3), cg = close.getContext("2d");
    const steady = {}, compared = {};
    for (const [row, id] of looks.entries()) {
      const one = CAPTION_LOOKS[id].words === 1;
      v.exec("add_captions", { replace: true, look: id, captions: one ? LINE.split(" ").map((text, i) => ({ text, start: words[i], end: said[i + 1] / 30, words: [words[i]] })) : [line] });
      if (CAPTION_LOOKS[id].style.keyword) v.exec("highlight_words", { words: ["each"] });
      const boxesOf = [];
      for (const [col, [, f]] of FRAMES.entries()) {
        const still = await bitmap((await v.still(f, "1080p")).url);
        g.drawImage(still, crop.x, crop.y, crop.w, crop.h, 120 + col * cell.w, row * cell.h, cell.w, cell.h);
        if (row < 3) cg.drawImage(still, crop.x, crop.y, crop.w, crop.h, col * crop.w, row * crop.h, crop.w, crop.h);
        // The caption's raster alone: clear at its edges, and the same size all along.
        const l = planLayers(planFrame(v.project(), f)).find((x) => x.source.kind === "text");
        const r = rasterizeText(l.source.clip, 1080, 1920, l.source.word, l.source.kinetic, l.source.move);
        const px = read(r.image);
        let edge = 0;
        for (let x = 0; x < px.width; x++) edge = Math.max(edge, px.data[x * 4 + 3], px.data[((px.height - 1) * px.width + x) * 4 + 3]);
        for (let y = 0; y < px.height; y++) edge = Math.max(edge, px.data[y * px.width * 4 + 3], px.data[(y * px.width + px.width - 1) * 4 + 3]);
        boxesOf.push({ px, edge, move: l.source.move });
      }
      g.fillStyle = "#fff";
      g.font = "16px sans-serif";
      g.fillText(id, 8, row * cell.h + 24);
      const [a, , c] = boxesOf;
      const same = one || (a.px.width === c.px.width && a.px.height === c.px.height);
      steady[id] = { ok: same && boxesOf.every((b) => b.edge < 24), edges: boxesOf.map((b) => b.edge), size: [a.px.width, a.px.height], moves: boxesOf.map((b) => b.move ?? null) };

      // The viewer against the exported frame, mid-move.
      v.seek(MID);
      await v.rendered();
      const seen = v.pixels(1080);
      const file = read(await bitmap((await v.still(MID, "1080p")).url), seen.width, seen.height);
      let d = 0;
      for (let i = 0; i < seen.data.length; i++) d += Math.abs(seen.data[i] - file.data[i]);
      compared[id] = { ok: d / seen.data.length < 4, difference: +(d / seen.data.length).toFixed(2), width: seen.width };
    }
    details.steady = { ok: Object.values(steady).every((s) => s.ok), steady };
    details.viewerIsExport = { ok: Object.values(compared).every((s) => s.ok), compared };
    sheets.sheet = sheet;
    sheets.close = close;

    // ---- the words beside a popped one do not move
    v.exec("add_captions", { replace: true, look: "boldPunch", captions: [line] });
    const at = (f) => {
      const l = planLayers(planFrame(v.project(), f)).find((x) => x.source.kind === "text");
      return read(rasterizeText(l.source.clip, 1080, 1920, l.source.word, undefined, l.source.move).image);
    };
    const frames = [];
    for (let f = 199; f <= 232; f++) frames.push(at(f));
    // "meanings," alone on the last line holds still, to the pixel, while
    // every word before it pops above.
    const still = frames.every((p) => {
      const from = Math.floor(p.height * 0.72) * p.width * 4;
      for (let i = from; i < p.data.length; i++) if (p.data[i] !== frames[0].data[i]) return false;
      return true;
    });
    details.neighbors = { ok: still };

    // ---- the exported file itself
    const out = await v.render({ start: 6, end: 8, resolution: "1080p" });
    const video = document.createElement("video");
    video.muted = true;
    video.src = out.url;
    await new Promise((r, j) => ((video.onloadeddata = r), (video.onerror = () => j(new Error("the export would not play")))));
    video.currentTime = (MID - 180 + 0.5) / 30;
    await new Promise((r) => (video.onseeked = r));
    const coded = read(video, 540, 960), whole = read(await bitmap((await v.still(MID, "1080p")).url), 540, 960);
    let d = 0;
    for (let i = 0; i < coded.data.length; i++) d += Math.abs(coded.data[i] - whole.data[i]);
    details.file = { ok: d / coded.data.length < 5, difference: +(d / coded.data.length).toFixed(2) };

    const png = async (c) => {
      const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      let s = "";
      for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      return btoa(s);
    };
    return { ...details, sheets: { "caption-shorts": await png(sheet), "caption-shorts-close": await png(close) } };
  });
  for (const [name, b64] of Object.entries(sheets)) fs.writeFileSync(`__REPO__/scratch/${name}.png`, Buffer.from(b64, "base64"));
  return { ok: Object.values(details).every((d) => d.ok), details };
};
