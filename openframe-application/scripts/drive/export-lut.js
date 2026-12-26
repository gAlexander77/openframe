// Export a clip's color as a .cube (ADR-172), proved on 4,900 scattered
// colors. Each is a flat patch in one picture; the viewer draws the picture
// graded, then with the exported file applied instead of the grade, and
// FFmpeg's lut3d applies the same file to the same colors. The three are
// compared in 8-bit levels, for a clip and for an adjustment layer, and the
// CPU math the file is made with is compared with the viewer. Then the
// button: what it saves, and what it says a LUT cannot hold.
// Needs ffmpeg on PATH. Files land in scratch/export-lut/.
async (page) => {
  const fs = process.getBuiltinModule("node:fs");
  const { execFileSync } = process.getBuiltinModule("node:child_process");
  const dir = "__REPO__/scratch/export-lut";
  fs.mkdirSync(dir, { recursive: true });
  await page.goto("http://localhost:1420");
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};

  // The cube's corners first, then colors at random (always the same ones).
  const COLS = 98, ROWS = 50, colors = [];
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < COLS * ROWS; i++) colors.push(...[0, 1, 2].map((ch) => (i < 8 ? ((i >> ch) & 1) * 255 : Math.floor(next() * 256))));
  fs.writeFileSync(`${dir}/in.rgb`, Buffer.from(colors));
  const raw = ["-f", "rawvideo", "-pix_fmt", "rgb24"];
  execFileSync("ffmpeg", ["-v", "error", "-y", ...raw, "-s", `${COLS}x${ROWS}`, "-i", "in.rgb", "-vf", "scale=1960:1100:flags=neighbor", "-frames:v", "1", "patches.png"], { cwd: dir });
  await page.evaluate(async ({ COLS, ROWS }) => {
    const ve = window.videoEditor;
    const [asset] = await ve.import([{ name: "patches.png", src: `${location.origin}/scratch/export-lut/patches.png` }]);
    ve.exec("set_project", { width: 1960, height: 1100 });
    window.__slide = (clip_id, values) => Object.entries(values).map(([key, value]) => ve.exec("set_param", { clip_ids: [clip_id], path: `adjust.${key}`, value })).length;
    ve.exec("add_media_clip", { asset_id: asset.id, start: 0 });
    window.__patch = { clip: ve.project().tracks.flatMap((t) => t.clips)[0].id };
    // The save dialog, answered: the text it was given.
    window.showSaveFilePicker = async ({ suggestedName }) => ({ name: suggestedName, createWritable: async () => ({ write: async (k) => { window.__cube = { name: suggestedName, text: new TextDecoder().decode(k.data) }; }, close: async () => {}, abort: async () => {} }) });
    window.__sample = async () => {
      await new Promise((r) => setTimeout(r, 60));
      await ve.rendered();
      const px = ve.pixels(), out = [];
      for (let i = 0; i < COLS * ROWS; i++) {
        const x = Math.floor((((i % COLS) + 0.5) / COLS) * px.width), y = Math.floor(((Math.floor(i / COLS) + 0.5) / ROWS) * px.height);
        const at = (y * px.width + x) * 4;
        out.push(px.data[at], px.data[at + 1], px.data[at + 2]);
      }
      return out;
    };
  }, { COLS, ROWS });
  const compare = (a, b) => {
    const d = Array.from(a, (v, i) => Math.abs(v - b[i]));
    return { max: Math.max(...d), mean: +(d.reduce((s, v) => s + v, 0) / d.length).toFixed(3), over3: +((100 * d.filter((v) => v > 3).length) / d.length).toFixed(2) };
  };
  const plain = compare(await page.evaluate(() => window.__sample()), colors);
  details.patches = { ok: plain.max <= 1, ...plain };

  // The filter's own syntax trips on a drive letter: run beside the file.
  const lut3d = (cube, interp) => execFileSync("ffmpeg", ["-v", "error", ...raw, "-s", `${COLS}x${ROWS}`, "-i", "in.rgb", "-vf", `lut3d=file=${cube}:interp=${interp}`, ...raw, "-"], { cwd: dir });
  // [name, on an adjustment layer, commands, tolerances: mean and max]
  const CASES = [
    ["gentle", false, [["sliders", { exposure: 8, contrast: 12, saturation: 10, temperature: 15, shadows: 15 }]], [0.6, 4]],
    ["everything", false, [
      ["sliders", { exposure: 6, brightness: -4, contrast: 14, vibrance: 25, temperature: -12, tint: 10, highlights: -20, shadows: 18, whites: 8, blacks: 6, hue: 6, fade: 15 }],
      ["set_filter", { type: "teal", intensity: 0.7 }],
      ["set_curve", { channel: "luma", points: [[0, 0], [0.25, 0.2], [0.75, 0.82], [1, 1]] }],
      ["set_color_wheel", { wheel: "lift", hue: 200, amount: 15 }],
      ["set_hsl", { band: "orange", saturation: 25, hue: -20 }],
      ["set_colorize", { color: "#ffb347", amount: 0.15 }],
    ], [0.7, 5]],
    // The curves over the hue (ADR-185).
    ["hues", false, [
      ["set_curve", { channel: "hueSat", points: [[0, 0.5], [0.167, 0.6], [0.333, 0.2], [0.5, 0.5], [0.667, 0.75], [0.833, 0.5]] }],
      ["set_curve", { channel: "hueHue", points: [[0, 0.5], [0.167, 0.35], [0.333, 0.5], [0.667, 0.6]] }],
      ["set_curve", { channel: "hueLuma", points: [[0.05, 0.6], [0.333, 0.5], [0.6, 0.35]] }],
    ], [0.7, 6]],
    // Pushed until most colors clip: between two grid points a LUT rounds
    // the corner where the clipping starts.
    ["hard", false, [["sliders", { exposure: 30, contrast: 60, saturation: 60, blacks: 40 }]], [0.5, 12]],
    ["layer", true, [["sliders", { contrast: 15, temperature: 25, fade: 10 }], ["set_curve", { channel: "r", points: [[0, 0.05], [0.5, 0.55], [1, 1]] }]], [0.6, 4]],
  ];
  const near = (c, [mean, max]) => c.mean <= mean && c.max <= max;
  for (const [name, layer, commands, tolerance] of CASES) {
    const r = await page.evaluate(async ({ layer, commands }) => {
      const ve = window.videoEditor;
      const before = ve.project().tracks.flatMap((t) => t.clips).map((c) => c.id);
      if (layer) ve.exec("add_adjustment_clip", { start: 0, duration: 5 });
      const clip_id = layer ? ve.project().tracks.flatMap((t) => t.clips).find((c) => !before.includes(c.id)).id : window.__patch.clip;
      let steps = layer ? 1 : 0;
      for (const [command, args] of commands) {
        if (command === "sliders") steps += window.__slide(clip_id, args);
        else { ve.exec(command, { ...(command === "set_colorize" ? { clip_ids: [clip_id] } : { clip_id }), ...args }); steps++; }
      }
      const graded = await window.__sample();
      const said = await ve.exec("export_lut", { clip_id, name: "look" });
      const cube = window.__cube;
      // The mirror the file is made with, against the viewer.
      const { adjustRgb } = await import("/src/lib/gradeLut.ts");
      const { resolveAdjust } = await import("/src/lib/render/plan.ts");
      const { resolveGrade } = await import("/src/lib/grade.ts");
      const { bakeCurves } = await import("/src/lib/curves.ts");
      const p = ve.project(), clip = p.tracks.flatMap((t) => t.clips).find((c) => c.id === clip_id);
      const { adjust, tone } = resolveAdjust(clip, 0), grade = resolveGrade(p, clip, 0);
      window.__cpu = (rgb) => adjustRgb(rgb, adjust, tone, grade, undefined, grade?.curves && bakeCurves(grade.curves));
      for (let i = 0; i < steps; i++) ve.action("undo");
      return { graded, said, cube };
    }, { layer, commands });
    const cpu = await page.evaluate((colors) => { const out = []; for (let i = 0; i < colors.length; i += 3) out.push(...window.__cpu([colors[i] / 255, colors[i + 1] / 255, colors[i + 2] / 255]).map((v) => v * 255)); return out; }, colors);
    fs.writeFileSync(`${dir}/${name}.cube`, r.cube.text);
    // The file instead of the grade, on the same picture.
    const applied = await page.evaluate(async ({ layer, name }) => {
      const ve = window.videoEditor;
      const [lut] = await ve.importLuts([{ name: `${name}.cube`, src: `${location.origin}/scratch/export-lut/${name}.cube?${Date.now()}` }]);
      const before = ve.project().tracks.flatMap((t) => t.clips).map((c) => c.id);
      if (layer) ve.exec("add_adjustment_clip", { start: 0, duration: 5 });
      const on = layer ? ve.project().tracks.flatMap((t) => t.clips).find((c) => !before.includes(c.id)).id : window.__patch.clip;
      ve.exec("apply_lut", { clip_id: on, lut_id: lut.id });
      const seen = await window.__sample();
      for (let i = 0; i < (layer ? 3 : 2); i++) ve.action("undo");
      return seen;
    }, { layer, name });
    const c = {
      changedBy: compare(r.graded, colors).mean,
      mirror: compare(cpu.map(Math.round), r.graded),
      inApp: compare(applied, r.graded),
      ffmpeg: compare(lut3d(`${name}.cube`, "trilinear"), r.graded),
      ffmpegTetrahedral: compare(lut3d(`${name}.cube`, "tetrahedral"), r.graded),
    };
    details[name] = { ok: c.changedBy > 3 && c.mirror.max <= 2 && near(c.inApp, tolerance) && near(c.ffmpeg, tolerance) && near(c.ffmpegTetrahedral, tolerance) && r.said.file === "look.cube" && r.said.left_out.length === 0, ...c, bytes: r.cube.text.length };
  }

  // The button, on a clip with parts a LUT cannot hold.
  await page.evaluate(() => {
    const ve = window.videoEditor;
    window.__slide(window.__patch.clip, { contrast: 20, vignette: 40, grain: 20 });
    ve.select([window.__patch.clip]);
  });
  const inspector = page.locator(".inspector-panel");
  await inspector.getByRole("tab", { name: "Adjust", exact: true }).click();
  await inspector.getByRole("radio", { name: "LUT", exact: true }).click();
  const button = inspector.getByRole("button", { name: "Export color as .cube" });
  await button.click();
  const said = page.locator(".toast", { hasText: "Saved patches color.cube" });
  await said.waitFor();
  await page.screenshot({ path: "scratch/export-lut.png" });
  const text = await said.innerText();
  details.button = { ok: text.includes("Not in it, as a LUT cannot hold it: vignette, grain.") && (await page.evaluate(() => /^TITLE "patches color"\nLUT_3D_SIZE 33\n/.test(window.__cube.text))), text };
  await page.evaluate(() => window.__slide(window.__patch.clip, { contrast: 0 }));
  await button.click();
  await page.locator(".toast-error", { hasText: "changes nothing a LUT can hold" }).waitFor();
  details.nothing = { ok: true };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
