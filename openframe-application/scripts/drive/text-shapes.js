// Vertical and curved titles, and the overlap check that reads their
// letters (ADR-166), on a 1080x1920 project: columns run right to left with
// the long vowel mark standing and Latin on its side, exactly as tall as the
// browser lays the same text out in CSS; a bent title arches, smiles and
// closes a circle; the inspector's Direction and Bend set them; double-click
// types in the column on the canvas, and goes to the inspector's Text box
// for a bent title; tight lines pass check_project and touching letters do
// not; the exported file shows what the viewer does. Needs Yu Gothic (on
// every Windows). Screenshots go to scripts/drive/shots/. Returns
// { ok, details }.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  page.setDefaultTimeout(20000);
  const details = {};
  const check = (name, ok, seen) => (details[name] = { ok: !!ok, seen });
  const ve = (fn, arg) => page.evaluate(fn, arg);
  const exec = (name, args) => ve(([n, a]) => void window.videoEditor.exec(n, a), [name, args]);
  const clips = () => ve(() => window.videoEditor.project().tracks.flatMap((t) => t.clips));
  const text = async (t) => (await clips()).find((c) => c.type === "text" && c.text === t);
  const add = async (args) => {
    await exec("add_text", { start: 0, duration: 3, ...args });
    return (await text(args.text)).id;
  };
  const shot = (n) => page.screenshot({ path: `scripts/drive/shots/text-shapes-${n}.png` }).catch(() => {});
  /** The bright pixels of frame 45 as export draws it: their box, and the
   * box of each stretch of columns (or, down, rows) that has some. */
  const ink = (url) =>
    ve(async (url) => {
      const src = url ?? (await window.videoEditor.still(45)).url;
      const bmp = await createImageBitmap(await (await fetch(src)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const { data, width: w, height: h } = g.getImageData(0, 0, bmp.width, bmp.height);
      const on = (x, y) => data[(y * w + x) * 4 + 1] > 128;
      const group = (n, m, at) => {
        const out = [];
        for (let i = 0; i < n; i++) {
          let lo = Infinity, hi = -1;
          for (let j = 0; j < m; j++) if (at(i, j)) { lo = Math.min(lo, j); hi = j; }
          if (hi < 0) continue;
          const last = out.at(-1);
          if (last && last.to === i) Object.assign(last, { to: i + 1, lo: Math.min(last.lo, lo), hi: Math.max(last.hi, hi) });
          else out.push({ from: i, to: i + 1, lo, hi });
        }
        return out;
      };
      const across = group(w, h, on), down = group(h, w, (y, x) => on(x, y));
      return { w, h, across, down, left: across[0]?.from, right: across.at(-1)?.to, top: down[0]?.from, bottom: down.at(-1)?.to };
    }, url);
  const alone = async (args) => {
    for (const c of await clips()) await exec("delete_clips", { clip_ids: [c.id] });
    return add(args);
  };
  await exec("set_project", { width: 1080, height: 1920, background: "#101018" });

  // ---- vertical ----
  const look = { font: "Yu Gothic", size: 60, bold: true, color: "#ffffff" };
  await alone({ text: "ーーー\n一", style: { ...look, vertical: "mixed" } });
  let k = await ink();
  // Two columns, the first on the right; the vowel marks stand, 一 lies.
  const [second, first] = k.across;
  check("columns run right to left, ー stands", k.across.length === 2 && first.hi - first.lo > 4 * (first.to - first.from) && second.to - second.from > 4 * (second.hi - second.lo), k.across);
  const line = "東京TOKYO 2026年の夏、はじまる。";
  const id = await alone({ text: line, style: { ...look, vertical: "mixed", maxWidth: 1 } });
  await page.waitForTimeout(300);
  k = await ink();
  const css = await ve(({ line, px }) => {
    const d = document.createElement("div");
    d.textContent = line;
    d.style.cssText = `position:fixed;visibility:hidden;white-space:pre;writing-mode:vertical-rl;font:700 ${px}px "Yu Gothic"`;
    document.body.append(d);
    const h = d.getBoundingClientRect().height;
    d.remove();
    return h;
  }, { line, px: (60 * 1920) / 1080 });
  // The first letter's ink starts, and the closing mark's ends, inside its cell.
  check("a column is as long as CSS makes it", k.across.length === 1 && css - (k.bottom - k.top) > 0 && css - (k.bottom - k.top) < 107, { css, ink: k.bottom - k.top });
  await shot("vertical");
  await exec("set_text", { clip_id: id, style: { vertical: "upright" } });
  const upright = await ink();
  check("upright stands every letter, so the column is longer", upright.bottom - upright.top > k.bottom - k.top + 100, [k.bottom - k.top, upright.bottom - upright.top]);
  await exec("set_text", { clip_id: id, text: "彼女は「ありがとう」と言って、静かに部屋を出ていった。", style: { vertical: "mixed", maxWidth: 0.4 } });
  k = await ink();
  check("a long title wraps into columns at its share of the height", k.across.length >= 4 && k.bottom - k.top <= 0.4 * 1920, { columns: k.across.length, tall: k.bottom - k.top });

  // ---- typing on the canvas ----
  await exec("set_text", { clip_id: id, text: "東京の夏", style: { maxWidth: 0.8 } });
  const at = await page.locator(".player-canvas").boundingBox();
  const middle = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.dblclick(...middle);
  const area = page.locator(".te-text");
  await area.waitFor();
  check("the editor on the canvas is a column too", (await area.evaluate((e) => getComputedStyle(e).writingMode)) === "vertical-rl");
  await page.keyboard.press("End");
  await page.keyboard.insertText("2026");
  const named = await page.locator(".font-picker select").first().evaluate((e) => e.selectedOptions[0].textContent);
  check("the font list does not call an installed font missing", named === "Yu Gothic", named);
  await shot("typing");
  await page.keyboard.press("Escape");
  check("typing in it changes the title", !!(await text("東京の夏2026")), (await clips()).map((c) => c.text));

  // ---- the inspector ----
  await exec("set_text", { clip_id: id, text: "Curved title", style: { font: "Inter" } });
  await ve((id) => window.videoEditor.select([id]), id);
  const direction = (label) => page.locator(".inspector-panel [role=radio]", { hasText: label });
  const bend = page.getByRole("slider", { name: "Bend" });
  check("a vertical title has no Bend", (await bend.count()) === 0);
  await direction("Across").click();
  check("Direction ends the columns", !(await text("Curved title")).style.vertical);
  await bend.focus();
  await page.keyboard.press("End");
  check("Bend goes to a full circle", (await text("Curved title")).style.bend === 360, (await text("Curved title")).style);
  await direction("Upright").click();
  const up = (await text("Curved title")).style;
  check("choosing columns ends the bend", up.vertical === "upright" && !("bend" in up && up.bend), up);

  // ---- curved ----
  const flat = async (style) => (await exec("set_text", { clip_id: id, style: { size: 70, ...style } }), ink());
  const straight = await flat({ vertical: "none" });
  const arch = await flat({ bend: 120 });
  await shot("arch");
  const smile = await flat({ bend: -120 });
  // The first letter's foot against the highest one's, and its head against
  // the lowest one's on a smile: straight, they are level.
  const rise = arch.across[0].hi - Math.min(...arch.across.map((a) => a.hi)), dip = Math.max(...smile.across.map((a) => a.lo)) - smile.across[0].lo;
  check("a bent title arches, and smiles below zero", rise > 100 && dip > 100 && straight.bottom - straight.top < 140, { rise, dip, straight: straight.bottom - straight.top });
  const circle = await flat({ bend: 360 });
  check("360 closes a circle", Math.abs(circle.right - circle.left - (circle.bottom - circle.top)) < 40, [circle.right - circle.left, circle.bottom - circle.top]);
  await flat({ bend: 90 });
  await page.mouse.click(at.x + 4, at.y + 4);
  const seen = await ink();
  const letter = seen.across[Math.floor(seen.across.length / 2)];
  await page.mouse.dblclick(at.x + (((letter.from + letter.to) / 2) * at.width) / 1080, at.y + ((letter.lo + letter.hi) / 2 / 1920) * at.height);
  await page.waitForTimeout(300);
  const box = await ve(() => ({ on: document.activeElement?.matches(".inspector-panel .text-area"), all: document.activeElement?.selectionEnd, canvas: !!document.querySelector(".te-text") }));
  check("double-click on a bent title goes to its Text box", box.on && box.all === "Curved title".length && !box.canvas, box);
  await page.keyboard.insertText("Typed on an arc");
  check("and types there", !!(await text("Typed on an arc")));

  // ---- the exported file ----
  await exec("set_text", { clip_id: id, text: "東京TOKYO、夏", style: { ...look, vertical: "mixed" } });
  const still = await ink();
  const frame = await ve(async () => {
    const out = await window.videoEditor.render({ start: 1, end: 2 });
    // A bare "mediabunny" does not resolve here; take the URL Vite gave it.
    const served = await (await fetch("/src/engine/cutout.ts")).text();
    const { ALL_FORMATS, BufferSource, CanvasSink, Input } = await import(served.match(/from\s+"([^"]*mediabunny[^"]*)"/)[1]);
    const input = new Input({ source: new BufferSource(await (await fetch(out.url)).arrayBuffer()), formats: ALL_FORMATS });
    const { canvas } = await new CanvasSink(await input.getPrimaryVideoTrack()).getCanvas(0.51);
    const c = document.createElement("canvas");
    c.width = canvas.width;
    c.height = canvas.height;
    c.getContext("2d").drawImage(canvas, 0, 0);
    return c.toDataURL();
  });
  const out = await ink(frame), scale = 1080 / out.w;
  check("the exported file draws the same column", ["left", "right", "top", "bottom"].every((e) => Math.abs(out[e] * scale - still[e]) <= 3), { still: [still.left, still.right, still.top, still.bottom], file: [out.left, out.right, out.top, out.bottom], scale });

  // ---- the check ----
  const overlaps = () => ve(async () => {
    const r = await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_project", arguments: {} } });
    return JSON.parse(r.result.content[0].text).findings.filter((f) => f.rule === "text_overlaps_text" || f.rule === "font_missing").map((f) => `${f.rule}: ${f.message}`);
  });
  const big = { font: "Inter", size: 60, bold: true, lineHeight: 1.2 };
  await alone({ text: "TIGHT", style: big, y: -0.02 });
  const under = await add({ text: "LINES", style: big, y: 0.02 });
  const tight = await overlaps();
  await exec("set_param", { clip_ids: [under], path: "transform.y", value: 0.005 });
  const touching = await overlaps();
  check("tight lines pass, touching letters do not", !tight.length && touching.length === 1 && /their letters share/.test(touching[0]), { tight, touching });
  await shot("touching");
  await exec("set_text", { clip_id: under, text: "夏", style: { font: "Hiragino Mincho ProN", vertical: "mixed" } });
  await exec("set_param", { clip_ids: [under], path: "transform.y", value: 0.2 });
  const missing = await overlaps();
  check("a Japanese font this computer lacks is named", missing.some((m) => /font_missing: .*Hiragino Mincho ProN/.test(m)), missing);
  return { ok: Object.values(details).every((d) => d.ok), details };
};
