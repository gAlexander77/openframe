// Picture repair drive (ADR-185): noise reduction, lens correction and
// deflicker, on small films made in the page, so what each should come to is
// known exactly. Through the inspector's switches:
// - noise: closer to the clean picture by decibels, on what moves too, no less
//   sharp, drawn smaller too, nothing of one shot in the next at a cut, and the
//   same picture at any seek, split, trimmed, reversed, frozen, slowed with
//   frame blending or optical flow, and in the viewer as in the export; in light
//   that pumps, once it is evened out; 1080p still plays;
// - lens: a grid filmed through a fisheye comes out straight, full frame or
//   whole, and one bent the other way below 0; crop and a mask stay where they were put;
// - deflicker: light that pumps holds still, while a lamp switched on, a flash
//   and a cut stay as filmed, by a quarter too, and through a transition, which
//   shows frames past the clip's end; steady light is left alone;
// - a curve over the hue is drawn by hand (export-lut.js checks its colors).
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};

  await page.evaluate(async () => {
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
    const mb = await import(loaded.find((n) => /\/mediabunny\.js/.test(n)));
    const W = 640, H = 360, canvas = new OffscreenCanvas(W, H), g = canvas.getContext("2d", { willReadFrequently: true });
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const wall = (hue) => {
      const c = new OffscreenCanvas(W * 2, H), x = c.getContext("2d");
      x.fillStyle = `hsl(${hue} 30% 32%)`;
      x.fillRect(0, 0, W * 2, H);
      for (let i = 0; i < 420; i++) {
        x.fillStyle = `hsl(${hue + rnd() * 50 - 25} ${20 + rnd() * 30}% ${18 + rnd() * 38}%)`;
        x.beginPath();
        x.ellipse(rnd() * W * 2, rnd() * H, 4 + rnd() * 26, 4 + rnd() * 18, rnd() * 3, 0, 7);
        x.fill();
      }
      return c;
    };
    const one = wall(210), two = wall(30);
    const figure = (x, y) => {
      g.fillStyle = "#b8562f";
      g.beginPath();
      g.roundRect(x - 30, y - 70, 60, 140, 12);
      g.fill();
      g.fillStyle = "#f0dcb0";
      for (let k = 0; k < 6; k++) g.fillRect(x - 24 + (k % 2) * 28, y - 60 + k * 20, 20, 8);
    };
    const CUT = 30;
    // A 2 px pan with a figure going 9 px a frame against it; another shot from CUT.
    const night = (n) => {
      g.drawImage(n < CUT ? one : two, -n * 2, 0);
      if (n < CUT) figure(560 - n * 9, 200);
    };
    const grain = (sigma) => {
      const img = g.getImageData(0, 0, W, H), d = img.data;
      for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] += sigma * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2831853 * rnd());
      g.putImageData(img, 0, 0);
    };
    // Lines at the same places a straight picture has them, bent as a fisheye
    // 124 degrees across its corners does (the model of src/lib/lens.ts at 75).
    const lines = { x: [40, 120, 200, 320, 440, 520, 600], y: [20, 60, 120, 180, 240, 300, 340] };
    const grid = (bend = 1.25 * Math.sqrt(0.75)) => {
      const img = g.createImageData(W, H), half = Math.hypot(W, H) / 2;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - W / 2, dy = y + 0.5 - H / 2, r = Math.hypot(dx, dy) / half, k = (bend > 0 ? Math.tan(r * bend) / Math.tan(bend) : Math.atan(r * Math.tan(-bend)) / -bend) / r;
        const u = W / 2 + dx * k, v = H / 2 + dy * k, near = Math.min(...lines.x.map((l) => Math.abs(l - u)), ...lines.y.map((l) => Math.abs(l - v)));
        img.data.set(Array(3).fill(255 - 165 * Math.min(1, Math.max(0, near - 1))).concat(255), (y * W + x) * 4);
      }
      g.putImageData(img, 0, 0);
    };
    // Mains light on a wall, a third of it hidden by what moves; a lamp comes on
    // at 40, a flash at 60, another shot from 75.
    const LAMP = 40, FLASH = 60, OTHER = 75;
    const light = (n) => (n < LAMP ? 0.6 : n < OTHER ? 1 : 0.8) * (n === FLASH ? 1.7 : 1);
    const pump = (n) => 1 + 0.07 * Math.sin(n * 2.1);
    const lamp = (n, at = light(n) * pump(n)) => {
      g.filter = `brightness(${at})`;
      g.drawImage(n < OTHER ? one : two, 0, 0);
      g.filter = "none";
      g.fillStyle = "#101418";
      g.fillRect(80 + n * 2, 0, 200, H);
    };
    // Every third frame a quarter darker: more than a flash is off by, but no flash.
    const third = (n) => (n % 3 ? 1 : 0.75);
    const dim = (by) => { const i = g.getImageData(0, 0, W, H); for (let k = 0; k < i.data.length; k++) if (k % 4 < 3) i.data[k] *= by; g.putImageData(i, 0, 0); };
    const small = new OffscreenCanvas(40, 24);
    const { platform } = await mod("/src/platform/index.ts");
    const film = async (name, frames, draw, from = canvas) => {
      const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
      const src = new mb.CanvasSource(from, { codec: "avc", bitrate: 40e6, keyFrameInterval: 0.5 });
      out.addVideoTrack(src, { frameRate: 30 });
      await out.start();
      for (let n = 0; n < frames; n++) {
        draw(n);
        await src.add(n / 30, 1 / 30);
      }
      await out.finalize();
      return (await platform.adoptFiles([new File([out.target.buffer], name, { type: "video/mp4" })]))[0];
    };
    const files = {
      night: await film("night.mp4", 45, (n) => (night(n), grain(14))),
      grid: await film("grid.mp4", 6, () => grid()),
      pinched: await film("pinched.mp4", 6, () => grid(-1.25 * Math.sqrt(0.5))),
      dark: await film("dark.mp4", CUT, (n) => (night(n), dim(third(n)), grain(14))),
      thirds: await film("thirds.mp4", 60, (n) => (g.drawImage(one, 0, 0), dim(third(n)))),
      tiny: await film("tiny.mp4", 6, () => small.getContext("2d").drawImage(one, 0, 0, W, H, 0, 0, 40, 24), small),
      lamp: await film("lamp.mp4", 90, (n) => lamp(n)),
      steady: await film("steady.mp4", 30, () => g.drawImage(one, 0, 0)),
    };
    const { exportStill } = await mod("/src/engine/export.ts");
    const { player } = await mod("/src/engine/player.ts");
    const { deflickerClip } = await mod("/src/state/ai.ts");
    const read = (bmp, w = W, h = H) => {
      const c = new OffscreenCanvas(w, h).getContext("2d");
      c.drawImage(bmp, 0, 0);
      return c.getImageData(0, 0, w, h).data;
    };
    const api = window.videoEditor;
    window.repair = {
      W, H, CUT, LAMP, FLASH, OTHER, lines, player, deflickerClip, files,
      still: async (f, w = W, h = H) => read(await createImageBitmap(await exportStill(api.project(), f, w, h)), w, h),
      truth: (n) => (night(n), g.getImageData(0, 0, W, H).data),
      /** The same without the pumping. */
      evenly: (n) => (lamp(n, light(n)), g.getImageData(0, 0, W, H).data),
      clips: () => api.project().tracks.find((t) => t.main).clips,
      /** Only this file on the timeline. */
      async only(name, over = {}) {
        const all = api.project().tracks.flatMap((t) => t.clips.map((c) => c.id));
        if (all.length) api.exec("delete_clips", { clip_ids: all });
        const [a] = await api.import([files[name] ?? { name, src: `${location.origin}/fixtures/media/${name}` }]);
        api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: a.duration, ...over });
        const c = this.clips()[0];
        api.select([c.id]);
        return c.id;
      },
      diff(a, b) {
        let s = 0;
        for (let i = 0; i < a.length; i++) if (i % 4 < 3) s += Math.abs(a[i] - b[i]);
        return +(s / (a.length * 0.75)).toFixed(3);
      },
      /** Decibels from the clean picture, all of it or between two columns. */
      db(a, b, x0 = 0, x1 = W) {
        let s = 0, n = 0;
        for (let y = 0; y < H; y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) for (let c = 0, i = (y * W + x) * 4; c < 3; c++, n++) s += (a[i + c] - b[i + c]) ** 2;
        return +(10 * Math.log10(65025 / (s / n))).toFixed(1);
      },
      /** The same in the light that fits best. */
      dbLit(a, b) {
        let ab = 0, bb = 0;
        for (let i = 0; i < a.length; i++) if (i % 4 < 3) { ab += a[i] * b[i]; bb += b[i] * b[i]; }
        return this.db(a, b.map((v, i) => (i % 4 < 3 ? (v * ab) / bb : v)));
      },
      /** How much of the clean picture's detail is there: its slopes, matched. */
      sharp(a, b) {
        let ab = 0, bb = 0;
        for (let i = 0; i < a.length - 4; i += 4) { const p = a[i + 5] - a[i + 1], q = b[i + 5] - b[i + 1]; ab += p * q; bb += q * q; }
        return +(ab / bb).toFixed(3);
      },
      /** The mean of the wall's green right of what moves. */
      level(d) {
        let s = 0, n = 0;
        for (let y = 0; y < H; y++) for (let x = W - 90; x < W; x++, n++) s += d[(y * W + x) * 4 + 1];
        return s / n;
      },
    };
  });

  const toggle = (name) => page.getByRole("switch", { name, exact: true });
  const state = (key) => page.evaluate((key) => window.repair.clips()[0][key], key);

  // ---- noise ----
  await page.evaluate(() => window.repair.only("night"));
  details.off = await page.evaluate(async () => {
    const { still, truth, db } = window.repair;
    window.repair.noisy = await still(12);
    return { ok: true, db: db(window.repair.noisy, truth(12)) };
  });
  await toggle("Noise reduction").click();
  details.control = { ok: (await state("denoise")).amount === 50 };
  await page.evaluate(() => window.videoEditor.exec("set_picture", { clip_ids: [window.repair.clips()[0].id], noise_reduction: { amount: 65 } }));
  details.noise = await page.evaluate(async () => {
    const { still, truth, db, sharp, noisy } = window.repair, clean = truth(12), got = await still(12), x = 560 - 12 * 9;
    window.repair.got = got;
    const out = { before: db(noisy, clean), after: db(got, clean), figureBefore: db(noisy, clean, x - 40, x + 40), figureAfter: db(got, clean, x - 40, x + 40), sharp: sharp(got, clean) };
    return { ok: out.after > out.before + 8 && out.figureAfter > out.figureBefore + 6 && out.sharp > 0.85, ...out };
  });
  details.cutAndEnds = await page.evaluate(async () => {
    const { still, truth, db, CUT } = window.repair, at = {};
    for (const f of [0, 1, CUT - 1, CUT, CUT + 1, 43, 44]) at[f] = db(await still(f), truth(f));
    return { ok: Math.min(...Object.values(at)) > 29, at };
  });
  details.sameEverywhere = await page.evaluate(async () => {
    const { still, diff, got, clips, player } = window.repair, api = window.videoEditor, id = clips()[0].id, d = {};
    // Whatever was shown before: each still opens the file anew, the viewer's cursor goes on.
    const viewer = async (f) => {
      api.seek(f);
      await api.rendered();
      const v = player.pixels();
      return +diff(v.data, await still(f, v.width, v.height)).toFixed(2);
    };
    for (const f of [30, 12, 13, 14, 3, 44, 12]) d[`viewer ${f}`] = Math.max(d[`viewer ${f}`] ?? 0, await viewer(f));
    const undo = (n = 1) => { for (let i = 0; i < n; i++) api.action("undo"); };
    api.exec("split", { clip_ids: [id], at: 12 / 30 });
    d.split = diff(await still(12), got);
    undo();
    api.exec("trim_clip", { clip_id: id, edge: "start", to: 12 / 30 });
    d.trimmed = diff(await still(clips()[0].start), got);
    undo();
    api.exec("set_speed", { clip_id: id, reverse: true });
    d.reversed = diff(await still(44 - 12), got);
    d["viewer reversed"] = Math.max(await viewer(32), await viewer(33), await viewer(20));
    undo();
    api.exec("create_compound_clip", { clip_ids: [id] });
    d.compound = diff(await still(12), got);
    undo();
    api.exec("freeze_frame", { clip_id: id, at: 12 / 30, duration: 0.5 });
    d.frozen = clips().some((c) => c.freeze && c.denoise) ? diff(await still(20), got) : 99;
    undo();
    return { ok: Object.values(d).every((v) => v < 0.7), ...d };
  });
  details.slowed = await page.evaluate(async () => {
    const { still, truth, db, clips } = window.repair, api = window.videoEditor, id = clips()[0].id, out = {};
    api.exec("set_speed", { clip_id: id, speed: 0.5 });
    for (const [k, args] of [["repeated", { on: false }], ["blend", { on: true, method: "blend" }], ["flow", { on: true, method: "flow" }]]) {
      api.exec("set_frame_blending", { clip_ids: [id], ...args });
      // 24 is frame 12 itself, 25 halfway to the next, which only flow can draw.
      out[k] = [24, ...(k === "flow" ? [25] : [])].map((f) => [f, f / 2]);
      out[k] = await Promise.all(out[k].map(async ([f, n]) => db(await still(f), truth(n))));
    }
    for (let i = 0; i < 4; i++) api.action("undo");
    return { ok: Object.values(out).flat().every((v) => v > 29) && !clips()[0].frameBlend, ...out };
  });

  // The least amount changes next to nothing, so what it draws smaller has the
  // slopes of the clip without it; and a picture this small has no quarter size.
  details.smaller = await page.evaluate(async () => {
    const { still, sharp, diff } = window.repair, api = window.videoEditor, out = {};
    const id = await window.repair.only("steady"), size = [432, 243], plain = await still(5, ...size);
    api.exec("set_noise_reduction", { clip_ids: [id], amount: 1 });
    out.sharp = sharp(await still(5, ...size), plain);
    const small = await window.repair.only("tiny"), before = await still(2);
    api.exec("set_noise_reduction", { clip_ids: [small], amount: 50 });
    out.tiny = diff(await still(2), before);
    return { ok: Math.abs(out.sharp - 1) < 0.03 && out.tiny < 12, ...out };
  });
  // A dark frame's neighbors say the same as it once they are in its light.
  details.noiseInFlicker = await page.evaluate(async () => {
    const { still, truth, clips, deflickerClip } = window.repair, api = window.videoEditor, id = await window.repair.only("dark");
    const rows = async () => { const r = []; for (const f of [11, 12, 13, 21]) r.push(window.repair.dbLit(await still(f), truth(f))); return r; };
    const filmed = await rows(), said = await deflickerClip(id);
    api.exec("set_noise_reduction", { clip_ids: [id], amount: 65 });
    const both = await rows();
    return { ok: said.changed && !!clips()[0].deflicker && both.every((v, i) => v > filmed[i] + 4 && v > 32.5), filmed, both, said };
  });

  // ---- lens ----
  await page.evaluate(() => window.repair.only("grid"));
  await toggle("Lens correction").click();
  await page.getByRole("spinbutton", { name: "Straighten value" }).or(page.getByLabel("Straighten value")).first().fill("75");
  await page.keyboard.press("Enter");
  details.lensControl = { ok: JSON.stringify(await state("lens")) === JSON.stringify({ amount: 75, fill: true }) };
  details.lens = await page.evaluate(async () => {
    const { still, clips, W, H, lines } = window.repair, api = window.videoEditor, id = clips()[0].id;
    // How far each upright or level line is from the straight one through it.
    const bent = (d) => {
      const lit = (x, y) => Math.max(0, d[(y * W + x) * 4 + 1] - 110), worst = [];
      for (const [upright, length, across] of [[true, H, W], [false, W, H]]) {
        // Start at the middle of the picture and follow each line outward.
        const mid = length >> 1, starts = [];
        for (let a = 2; a < across - 2; a++) {
          const v = (k) => (upright ? lit(a + k, mid + 7) : lit(mid + 7, a + k));
          if (v(0) > 60 && v(0) >= v(-1) && v(0) > v(1)) starts.push(a);
        }
        for (const s of starts) {
          const at = [];
          for (const way of [1, -1]) for (let p = mid, c = s; p > 3 && p < length - 3; p += way) {
            let sum = 0, w = 0;
            for (let k = -3; k <= 3; k++) { const q = Math.round(c) + k; if (q >= 0 && q < across) { const v = upright ? lit(q, p) : lit(p, q); sum += v * q; w += v; } }
            // At a crossing the other line fills the window.
            if (w > 800) continue;
            if (w < 100) break;
            c = sum / w;
            at.push([p, c]);
          }
          const n = at.length, mx = at.reduce((t, a) => t + a[0], 0) / n, my = at.reduce((t, a) => t + a[1], 0) / n;
          const slope = at.reduce((t, a) => t + (a[0] - mx) * (a[1] - my), 0) / at.reduce((t, a) => t + (a[0] - mx) ** 2, 0);
          if (n > length * 0.5) worst.push(Math.max(...at.map(([p, c]) => Math.abs(c - my - slope * (p - mx)))));
        }
      }
      return { lines: worst.length, off: +Math.max(...worst).toFixed(2) };
    };
    const empty = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 12) n++; return +(n / (W * H)).toFixed(4); };
    const straight = await still(2);
    api.exec("set_lens", { clip_ids: [id], fill: false });
    const whole = await still(2);
    api.exec("set_lens", { clip_ids: [id], off: true });
    const filmed = await still(2);
    for (let i = 0; i < 2; i++) api.action("undo");
    const pinched = await window.repair.only("pinched"), before = await still(2);
    api.exec("set_lens", { clip_ids: [pinched], amount: -50 });
    const other = await still(2);
    await window.repair.only("grid");
    api.exec("set_lens", { clip_ids: [clips()[0].id], amount: 75 });
    const out = { filmed: bent(filmed), straight: bent(straight), whole: bent(whole), pinched: bent(before), unpinched: bent(other), middle: [empty(straight), empty(whole), empty(other)], drawn: lines.x.length + lines.y.length };
    // A line may be a pixel of 640 off: the most an eye could find with a ruler.
    return { ok: out.filmed.off > 6 && out.pinched.off > 6 && [out.straight, out.whole, out.unpinched].every((x) => x.off < 1 && x.lines >= 6) && out.middle[2] === 0, ...out };
  });
  await page.screenshot({ path: "scripts/drive/shots/repair-lens.png" });
  details.cropAndMask = await page.evaluate(async () => {
    // Both cut the clip's frame, not the picture the lens moved inside it.
    const { still, clips, W, H } = window.repair, api = window.videoEditor, id = clips()[0].id;
    const box = (d) => {
      let x0 = W, x1 = 0, y0 = H, y1 = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return [x0, x1, y0, y1];
    };
    const both = async () => { const on = box(await still(2)); api.exec("set_lens", { clip_ids: [id], off: true }); const off = box(await still(2)); api.action("undo"); return [on, off]; };
    api.exec("set_crop", { clip_ids: [id], left: 0.2, top: 0.1 });
    const crop = await both();
    api.action("undo");
    api.exec("set_mask", { clip_ids: [id], shape: "rectangle", width: 0.5, height: 0.5 });
    const mask = await both();
    api.action("undo");
    const near = ([a, b]) => a.every((v, i) => Math.abs(v - b[i]) <= 4);
    return { ok: near(crop) && near(mask), crop, mask };
  });

  // ---- deflicker ----
  await page.evaluate(() => window.repair.only("lamp"));
  details.pumping = await page.evaluate(async () => {
    const { still, level } = window.repair;
    window.repair.filmed = [];
    for (let f = 0; f < 90; f++) window.repair.filmed.push(level(await still(f)));
    return { ok: true };
  });
  await toggle("Deflicker").click();
  await page.waitForFunction(() => !!window.repair.clips()[0].deflicker, null, { timeout: 30000 });
  await page.screenshot({ path: "scripts/drive/shots/repair-inspector.png" });
  details.deflicker = await page.evaluate(async () => {
    const { still, level, filmed, evenly, LAMP, FLASH, OTHER } = window.repair, got = [], real = [];
    for (let f = 0; f < 90; f++) { got.push(level(await still(f))); real.push(level(evenly(f))); }
    const wobble = (v) => { let s = 0, n = 0; for (let f = 1; f < 90; f++) if (![LAMP, FLASH, FLASH + 1, OTHER].includes(f)) { s += Math.log(v[f] / v[f - 1]) ** 2; n++; } return +(100 * Math.sqrt(s / n)).toFixed(2); };
    // The lamp, the flash and the cut are in what it should be: how far off is it anywhere?
    const off = (v) => +(100 * Math.max(...v.map((x, f) => (f === FLASH ? 0 : Math.abs(x / real[f] - 1))))).toFixed(1);
    const out = { before: wobble(filmed), after: wobble(got), offBefore: off(filmed), off: off(got), flash: +(got[FLASH] / filmed[FLASH]).toFixed(3) };
    return { ok: out.before > 6 && out.after < out.before / 10 && out.off < 3 && Math.abs(out.flash - 1) < 0.01, ...out };
  });
  details.strong = await page.evaluate(async () => {
    const { still, level, clips, deflickerClip } = window.repair, api = window.videoEditor;
    // A second of it, dissolving into the same wall in steady light: from 25 to
    // 35, frames past the clip's end are shown.
    const id = await window.repair.only("thirds", { in: 0.5, duration: 1 }), steady = window.repair.files.steady;
    const [a] = await api.import([steady]);
    api.exec("add_media_clip", { asset_id: a.id, start: 1, duration: 1 });
    api.exec("set_transition", { clip_id: id, type: "dissolve", duration: 0.6 });
    const levels = async () => { const v = []; for (let f = 2; f < 45; f++) v.push(level(await still(f))); return v; };
    // How far each frame is from halfway between its neighbors: a dissolve is even.
    const uneven = (v, from, to) => { let s = 0; for (let f = from; f < to; f++) s = Math.max(s, Math.abs(v[f - 2] / ((v[f - 3] + v[f - 1]) / 2) - 1)); return +(100 * s).toFixed(2); };
    const before = await levels(), said = await deflickerClip(id), after = await levels();
    const out = { before: uneven(before, 3, 20), after: uneven(after, 3, 20), dissolveBefore: uneven(before, 21, 40), dissolve: uneven(after, 21, 40), said };
    return { ok: out.before > 20 && out.after < 1 && out.dissolveBefore > 10 && out.dissolve < 2 && said.changed && said.flicker_percent > 10 && said.left_percent < 1 && clips()[0].deflicker.gain.length > 45, ...out };
  });
  details.steady = await page.evaluate(async () => {
    const id = await window.repair.only("steady"), got = await window.repair.deflickerClip(id);
    return { ok: !got.changed && !window.repair.clips()[0].deflicker, ...got };
  });

  // ---- a curve over the hue ----
  // What it does to every color is export-lut.js's to check; here, the graph.
  // In a narrow window, where the channels' buttons just fit their lines.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.repair.only("night"));
  await page.getByRole("tab", { name: "Adjust", exact: true }).click();
  await page.getByRole("radio", { name: "Curves", exact: true }).click();
  await page.getByRole("radio", { name: "Hue vs sat", exact: true }).click();
  // The pane rises into place; measured on its way, the graph is some pixels low.
  await page.evaluate(() => Promise.all(document.querySelector(".grade-pane").getAnimations({ subtree: true }).map((a) => a.finished)));
  const point = page.getByRole("button", { name: /^Point 5 of 6: Hue 240/ }), at = await point.boundingBox(), graph = await page.locator(".curve-graph").boundingBox();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, graph.y + graph.height * 0.8, { steps: 4 });
  await page.mouse.up();
  await page.evaluate(() => window.videoEditor.rendered());
  await page.screenshot({ path: "scripts/drive/shots/repair-hue.png" });
  await page.setViewportSize({ width: 1600, height: 950 });
  const drawnCurve = (await state("adjust")).curves?.hueSat;
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.hueCurve = { ok: drawnCurve?.length === 6 && Math.abs(drawnCurve[4][1] - 0.2) < 0.02 && drawnCurve.every(([, y], i) => i === 4 || y === 0.5) && !(await state("adjust")).curves, drawnCurve };

  // ---- 1080p plays with the noise taken out ----
  const drawn = await page.evaluate(async () => {
    const { only, clips, player } = window.repair, api = window.videoEditor;
    const id = await only.call(window.repair, "h264-1080p30.mp4", { duration: 4 }), drawn = { off: [], on: [], again: 0 };
    for (const turns = ["off", "on", "off", "on"]; turns.length; ) {
      const kind = turns[0];
      api.exec("set_noise_reduction", { clip_ids: [id], ...(kind === "on" ? { amount: 50 } : { off: true }) });
      api.seek(0);
      await api.rendered();
      let last = performance.now(), gap = 0, on = true;
      const tick = () => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      api.action("playPause");
      await new Promise((r) => setTimeout(r, 3500));
      api.action("playPause");
      on = false;
      // The browser itself stood still (see optical-flow.js).
      if (gap > 250 && drawn.again++ < 8) continue;
      turns.shift();
      drawn[kind].push({ ...player.drawn });
    }
    return drawn;
  });
  const least = (runs) => Math.min(...runs.map((r) => r.dropped));
  details.realtime = { ok: drawn.on.every((r) => r.frame > 80) && least(drawn.on) <= least(drawn.off) + 4, ...drawn };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
