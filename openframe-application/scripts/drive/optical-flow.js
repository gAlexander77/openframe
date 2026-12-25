// Optical flow drive (ADR-163). Makes a small file in the page: a figure
// held for three frames a picture walks over a still
// background, a hard cut, then a panning shot that moves on every frame.
// Slowed to a quarter with Optical flow (Speed > Playback):
// - the figure moves a little on every timeline frame, one figure, not two;
// - the cut stays a cut, no frame mixes the shots;
// - backward, a freeze, the file's last frame and a compound clip behave;
// - what moves too fast to follow is never far worse than blending, and a
//   limb-sized shape stays whole when it jumps by up to a tenth of the width;
// - the viewer shows what the export writes;
// - 1080p at a quarter speed plays as smoothly as with nothing in between.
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
    const W = 640, H = 360;
    const canvas = new OffscreenCanvas(W, H), g = canvas.getContext("2d");
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const wall = (hue) => {
      const c = new OffscreenCanvas(W * 2, H), x = c.getContext("2d");
      x.fillStyle = `hsl(${hue} 35% 55%)`;
      x.fillRect(0, 0, W * 2, H);
      for (let i = 0; i < 260; i++) {
        x.fillStyle = `hsl(${hue + rnd() * 50 - 25} ${25 + rnd() * 30}% ${40 + rnd() * 35}%)`;
        x.beginPath();
        x.ellipse(rnd() * W * 2, rnd() * H, 6 + rnd() * 34, 6 + rnd() * 24, rnd() * 3, 0, 7);
        x.fill();
      }
      return c;
    };
    const one = wall(210), two = wall(30);
    // Frames 0..44: each picture held for three, 18 px apart. 45..89: a 6 px pan.
    // `matte`: the same figure white on black, as a removed background has it.
    const paint = (n, matte) => {
      if (matte) {
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        g.fillStyle = "#fff";
        if (n < 45) g.fillRect(94 + Math.floor(n / 3) * 18, 120, 52, 120);
      } else if (n < 45) {
        g.drawImage(one, 0, 0);
        const x = 120 + Math.floor(n / 3) * 18, y = 180;
        g.lineWidth = 4;
        g.strokeStyle = "#1a1020";
        g.fillStyle = "#ff2010";
        g.beginPath();
        g.roundRect(x - 26, y - 60, 52, 120, 12);
        g.fill();
        g.stroke();
      } else g.drawImage(two, -(n - 45) * 6, 0);
    };
    const { platform } = await mod("/src/platform/index.ts");
    // Fast things over the same wall, four frames of each, filmed at 1920: a
    // tapered, speckled limb jumping 60, 120 and 200 px a frame, and thin lines
    // sweeping 90. Drawn here in thirds of that.
    const JUMPS = [20, 40, 67];
    const fast = (t) => {
      const k = Math.min(Math.floor(t / 4), 3), u = t - k * 4 - 1.5;
      g.drawImage(one, -30, 0);
      g.save();
      if (k < 3) {
        g.translate(320 + JUMPS[k] * u, 380);
        g.rotate(0.25 + 0.03 * u);
        g.fillStyle = "#d8966f";
        g.beginPath();
        g.moveTo(-28, 0); g.lineTo(-15, -230); g.lineTo(15, -230); g.lineTo(28, 0);
        g.fill();
        g.fillStyle = "#7a4a30";
        seed = 7; // the same specks every time
        for (let i = 0; i < 60; i++) g.fillRect(rnd() * 28 - 14, -rnd() * 215 - 10, 2 + rnd() * 3, 2 + rnd() * 3);
      } else {
        for (let i = 0; i < 12; i++) {
          g.strokeStyle = i % 2 ? "#15110f" : "#f3ead8";
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(40 + i * 50 + 30 * u, -5);
          g.quadraticCurveTo(40 + i * 50 + 30 * u + ((i * 29) % 60) - 30, 180, 40 + i * 50 + 30 * u, 365);
          g.stroke();
        }
      }
      g.restore();
    };
    const film = async (name, matte, draw = paint, frames = 90, scale = 1) => {
      canvas.width = W * scale;
      canvas.height = H * scale;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
      const src = new mb.CanvasSource(canvas, { codec: "avc", bitrate: 4e6 * scale ** 2, keyFrameInterval: 1 });
      out.addVideoTrack(src, { frameRate: 30 });
      await out.start();
      for (let n = 0; n < frames; n++) {
        draw(n, matte);
        await src.add(n / 30, 1 / 30);
      }
      await out.finalize();
      return (await platform.adoptFiles([new File([out.target.buffer], name, { type: "video/mp4" })]))[0];
    };
    const file = await film("threes.mp4"), matte = await film("matte.mp4", true), quick = await film("fast.mp4", false, fast, 16, 3);
    canvas.width = W;
    canvas.height = H;
    const { exportStill } = await mod("/src/engine/export.ts");
    window.flowDrive = {
      file, matte: matte.src, quick, W, H,
      truth: (t) => (fast(t), g.getImageData(0, 0, W, H).data),
      async still(f) {
        const bmp = await createImageBitmap(await exportStill(window.videoEditor.project(), f, W, H));
        const c = new OffscreenCanvas(W, H).getContext("2d");
        c.drawImage(bmp, 0, 0);
        return c.getImageData(0, 0, W, H).data;
      },
      diff(a, b) {
        let s = 0;
        for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        return s / (a.length * 0.75);
      },
      /** The red figure: its middle and its area, solid red only. */
      figure(d) {
        let n = 0, x = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) { n++; x += (i / 4) % W; }
        return { area: n, x: n ? x / n : -1 };
      },
    };
  });

  // The control.
  const id = await page.evaluate(async () => {
    const api = window.videoEditor;
    const [a] = await api.import([window.flowDrive.file]);
    api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: 3 });
    const c = api.project().tracks.find((t) => t.main).clips[0];
    api.select([c.id]);
    return c.id;
  });
  await page.getByRole("tab", { name: "Speed", exact: true }).click();
  await page.getByRole("radio", { name: "Optical flow", exact: true }).click();
  const hint = page.locator(".insp-hint", { hasText: "Nothing to fill in" });
  details.saysWhenNotSlowed = { ok: await hint.isVisible() };
  await page.evaluate((id) => window.videoEditor.exec("set_speed", { clip_id: id, speed: 0.25 }), id);
  await page.locator(".insp-hint", { hasText: "along its motion" }).waitFor();
  details.control = { ok: !(await hint.isVisible()) && (await page.evaluate((id) => window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id).frameBlend, id)) === "flow" };
  await page.screenshot({ path: "scripts/drive/shots/optical-flow-control.png" });

  // Pictures 3 to 6 stand at source frames 9..20, timeline frames 36..84:
  // 18 px every 12 frames.
  details.heldPictures = await page.evaluate(async () => {
    const { still, figure } = window.flowDrive;
    const at = [];
    for (let f = 36; f <= 72; f += 2) at.push(figure(await still(f)));
    const steps = at.slice(1).map((a, i) => +(a.x - at[i].x).toFixed(2));
    const areas = at.map((a) => a.area);
    const off = Math.max(...at.map((a, i) => Math.abs(a.x - (120 + 18 * (3 + (i * 2) / 12)))));
    return { ok: Math.max(...steps) < 5 && Math.min(...steps) > 1 && off < 1.5 && Math.min(...areas) > 0.93 * Math.max(...areas), steps, off: +off.toFixed(2), areas };
  });

  // The cut lies at source frame 45, timeline frame 180.
  details.cut = await page.evaluate(async () => {
    const { still, diff } = window.flowDrive;
    const before = await still(168), after = await still(180), d = [];
    for (const f of [172, 174, 176, 178, 179]) d.push(+diff(await still(f), before).toFixed(2));
    return { ok: Math.max(...d) < 2 && diff(before, after) > 20, d, shots: +diff(before, after).toFixed(1) };
  });
  details.pan = await page.evaluate(async () => {
    // Halfway between two frames of a 6 px pan: 3 px along, sharp. The still
    // of a whole frame, shifted, is what it should be.
    const { still, W, H } = window.flowDrive;
    const a = await still(220), m = await still(222);
    let err = 0, n = 0, own = 0;
    for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 40; x++) { const i = (y * W + x) * 4; err += Math.abs(m[i] - a[i + 12]); own += Math.abs(m[i] - a[i]); n++; }
    return { ok: err / n < 3 && own / n > 1.5 * (err / n), shifted: +(err / n).toFixed(2), still: +(own / n).toFixed(2) };
  });

  // The file's last frame is held; past its middle there is nothing to go to.
  details.lastFrame = await page.evaluate(async () => {
    const { still, diff } = window.flowDrive;
    const end = window.videoEditor.project().tracks.find((t) => t.main).clips[0].duration;
    const d = diff(await still(end - 4), await still(end - 1));
    return { ok: end === 360 && d < 1, end, d };
  });

  // Viewer against export, on frames between frames.
  details.viewerIsExport = await page.evaluate(async () => {
    const { diff } = window.flowDrive, api = window.videoEditor;
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
    const { player } = await mod("/src/engine/player.ts");
    const { exportStill } = await mod("/src/engine/export.ts");
    const d = [];
    for (const f of [41, 46, 67, 222, 175]) {
      api.seek(f);
      await api.rendered();
      const v = player.pixels();
      const bmp = await createImageBitmap(await exportStill(api.project(), f, v.width, v.height));
      const c = new OffscreenCanvas(v.width, v.height).getContext("2d");
      c.drawImage(bmp, 0, 0);
      d.push(+diff(v.data, c.getImageData(0, 0, v.width, v.height).data).toFixed(3));
    }
    return { ok: Math.max(...d) < 0.5, d };
  });

  // Backward: the same pictures in the other order. Reversed frame r shows
  // what covers (r+1)/4 before the out point: forward frame 359 - r.
  details.reverse = await page.evaluate(async (id) => {
    const { still, diff, figure } = window.flowDrive, api = window.videoEditor;
    const frames = [40, 46, 53, 66, 222];
    const forward = [];
    for (const f of frames) forward.push(await still(f));
    api.exec("set_reverse", { clip_id: id, reverse: true });
    const back = [];
    for (const f of frames) back.push(await still(359 - f));
    const d = frames.map((_, i) => +diff(forward[i], back[i]).toFixed(2));
    api.exec("set_reverse", { clip_id: id, reverse: false });
    return { ok: Math.max(...d) < 2, d, x: frames.slice(0, 4).map((_, i) => [figure(forward[i]).x, figure(back[i]).x].map((x) => +x.toFixed(1))) };
  }, id);

  // Remove BG: its matte moves with the picture, so the figure keeps its size.
  details.matte = await page.evaluate(async (id) => {
    const { still, figure, matte } = window.flowDrive, api = window.videoEditor;
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const { store } = await import(loaded.find((n) => new URL(n).pathname === "/src/state/store.ts") ?? "/src/state/store.ts");
    store.edit("Matte", (p) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, cutout: { enabled: true, src: matte, from: 0, to: 3, model: "drive" } } : c)) })) }));
    const mid = await still(42), whole = await still(36);
    let lit = 0;
    for (let i = 0; i < mid.length; i += 4) if (mid[i] + mid[i + 1] + mid[i + 2] > 60) lit++;
    const a = figure(whole), b = figure(mid);
    api.action("undo");
    return { ok: b.area > 0.93 * a.area && Math.abs(b.x - a.x - 9) < 1.5 && lit < 1.25 * b.area, held: a, between: b, lit };
  }, id);

  // A speed curve, and the clip inside a compound one.
  details.compound = await page.evaluate(async (id) => {
    const { still, diff } = window.flowDrive, api = window.videoEditor;
    const plain = [await still(40), await still(222)];
    api.exec("create_compound_clip", { clip_ids: [id] });
    const inside = [await still(40), await still(222)];
    const d = plain.map((p, i) => +diff(p, inside[i]).toFixed(2));
    api.action("undo");
    return { ok: Math.max(...d) < 1, d };
  }, id);
  details.curve = await page.evaluate(async (id) => {
    const { still, figure } = window.flowDrive, api = window.videoEditor;
    api.exec("set_speed_curve", { clip_id: id, points: [{ t: 0, speed: 0.5 }, { t: 0.5, speed: 0.2 }, { t: 1, speed: 1 }] });
    const x = [];
    for (let f = 20; f < 60; f += 4) x.push(+figure(await still(f)).x.toFixed(2));
    const steps = x.slice(1).map((v, i) => +(v - x[i]).toFixed(2));
    api.action("undo");
    return { ok: steps.every((s) => s > 0.5 && s < 14), steps };
  }, id);

  // Halfway between two frames of each fast thing, against what is really
  // there: the whole picture, and the block where flow is furthest behind blending.
  details.fastThings = await page.evaluate(async () => {
    const { still, truth, quick, W, H } = window.flowDrive, api = window.videoEditor;
    for (const t of api.project().tracks) for (const c of t.clips) api.exec("delete_clips", { clip_ids: [c.id] });
    const [a] = await api.import([quick]);
    api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: 16 / 30 });
    const c = api.project().tracks.find((t) => t.main).clips[0];
    api.exec("set_speed", { clip_id: c.id, speed: 0.25 });
    const S = 40, errors = (d, real) => {
      const blocks = new Float64Array((W / S) * (H / S));
      for (let i = 0; i < d.length; i++) if (i % 4 < 3) blocks[Math.floor(i / 4 / W / S) * (W / S) + Math.floor(((i >> 2) % W) / S)] += (d[i] - real[i]) ** 2 / (S * S * 3);
      return { db: 10 * Math.log10(65025 / (blocks.reduce((a, b) => a + b) / blocks.length)), blocks: [...blocks].map(Math.sqrt) };
    };
    const out = {};
    for (const [k, name] of ["limb60", "limb120", "limb200", "lines"].entries()) {
      const at = {};
      for (const method of ["blend", "flow"]) {
        api.exec("set_frame_blending", { clip_ids: [c.id], on: true, method });
        at[method] = errors(await still((k * 4 + 1.5) * 4), truth(k * 4 + 1.5));
      }
      out[name] = { blend: +at.blend.db.toFixed(2), flow: +at.flow.db.toFixed(2), behind: +Math.max(...at.flow.blocks.map((b, i) => b - at.blend.blocks[i])).toFixed(1) };
    }
    // At 120 and 200 px the limits lie between the version that tore (3.8 and
    // 1.1 dB over blending) and this one (5.3 and 3.2).
    const gains = { limb60: 5.5, limb120: 4.4, limb200: 2.2, lines: -0.3 };
    return { ok: Object.entries(out).every(([k, l]) => l.flow > l.blend + gains[k] && l.behind < 3), ...out };
  });

  // Real playback of 1080p at a quarter speed.
  const drawn = await page.evaluate(async () => {
    const api = window.videoEditor;
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
    const { player } = await mod("/src/engine/player.ts");
    for (const t of api.project().tracks) for (const c of t.clips) api.exec("delete_clips", { clip_ids: [c.id] });
    const [hd] = await api.import([{ name: "h264-1080p30.mp4", src: location.origin + "/fixtures/media/h264-1080p30.mp4" }]);
    api.exec("add_media_clip", { asset_id: hd.id, start: 0, duration: 4 });
    const c = api.project().tracks.find((t) => t.main).clips[0];
    api.exec("set_speed", { clip_id: c.id, speed: 0.25 });
    // Beside the same clip with nothing between its frames, so a busy machine
    // costs both alike; the better of two turns each. A turn in which the
    // browser itself stood still is taken again: headless, handing its window
    // to Windows (DXGI Present) can block for 0.4 s.
    const drawn = { off: [], flow: [], again: 0 };
    for (const turns = ["off", "flow", "off", "flow"]; turns.length; ) {
      const kind = turns[0];
      api.exec("set_frame_blending", { clip_ids: [c.id], on: kind === "flow", method: "flow" });
      api.seek(0);
      await api.rendered();
      let last = performance.now(), gap = 0, on = true;
      const tick = () => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      api.action("playPause");
      await new Promise((r) => setTimeout(r, 4000));
      api.action("playPause");
      on = false;
      if (gap > 250 && drawn.again++ < 8) continue;
      turns.shift();
      drawn[kind].push({ ...player.drawn });
    }
    return drawn;
  });
  const least = (runs) => Math.min(...runs.map((r) => r.dropped));
  details.realtime = { ok: drawn.flow.every((r) => r.frame > 80) && least(drawn.flow) <= least(drawn.off) + 4, ...drawn };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
