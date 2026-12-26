// Hide faces drive (ADR-183), on a small film of drawn faces made in the page,
// so where each one is on every frame is known: one crosses the picture, a
// second comes and goes beside it, then a cut to a wall, then a large one.
// - the AI tools card hides them on the file, in one undo step, says where none
//   was found, and takes one cover off and puts it back;
// - then, for everything an edit can do to a clip, the video is exported,
//   decoded again, and exported and decoded without the covers too. Wherever the
//   finder sees a face in either, next to none of the detail of the bare face may
//   be in the covered one (the finder alone does not do: a skin-colored blur with
//   something dark on top is a face to it). Footage nobody looked at is covered
//   whole;
// - next to nothing of a pattern as fine as a face gets through a cover, as what
//   does could be added up over many frames;
// - the exports, the export window and the Check say what is hidden.
// Needs ffmpeg with zscale on PATH, for an HDR, a turned, a squeezed and a
// shaken copy of the film. `only`: a part of the cases' names, to run fewer.
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const dir = "__REPO__/scratch/hide-faces", only = process.env.HIDE_FACES_ONLY ?? "";
  mkdirSync(dir, { recursive: true });
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};

  details.drawn = await page.evaluate(async () => {
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    const mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
    const mb = await import(loaded.find((n) => /\/mediabunny\.js/.test(n)));
    const { platform } = await mod("/src/platform/index.ts"), { exportStill } = await mod("/src/engine/export.ts"), { findFaces } = await mod("/src/engine/faces.ts"), { store } = await mod("/src/state/store.ts");
    const W = 960, H = 540, canvas = new OffscreenCanvas(W, H), g = canvas.getContext("2d", { willReadFrequently: true });
    const blob = (color, x, y, rx, ry) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
    // A face `r` px from its middle to its chin.
    const face = (x, y, r, skin, hair) => {
      g.save();
      g.translate(x, y);
      g.scale(r / 100, r / 100);
      blob("#3b5a7a", 0, 230, 130, 110);
      blob(skin, 0, 95, 34, 60);
      blob(hair, 0, -28, 84, 96);
      const light = g.createRadialGradient(-18, -20, 10, 0, 0, 115);
      light.addColorStop(0, "#fff3");
      light.addColorStop(1, "#0005");
      blob(skin, 0, 0, 70, 98);
      blob(light, 0, 0, 70, 98);
      for (const s of [-1, 1]) {
        blob("#0002", s * 28, -14, 21, 13);
        blob("#f4efe8", s * 28, -12, 14, 7.5);
        blob("#33221a", s * 28, -12, 6.5, 6.5);
        g.fillStyle = hair;
        g.beginPath();
        g.ellipse(s * 28, -32, 20, 5, s * 0.12, 0, 7);
        g.fill();
        blob("#0003", s * 9, 27, 5, 3);
        blob("#c0604022", s * 40, 25, 17, 13);
      }
      g.fillStyle = "#0002";
      g.beginPath();
      g.moveTo(-4, -14);
      g.lineTo(-13, 27);
      g.lineTo(13, 27);
      g.lineTo(4, -14);
      g.fill();
      blob("#a04a44", 0, 52, 26, 8);
      blob("#6d2a28", 0, 51, 22, 1.8);
      g.restore();
    };
    const wall = (hue) => {
      const c = new OffscreenCanvas(W, H), x = c.getContext("2d");
      let seed = hue;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      x.fillStyle = `hsl(${hue} 25% 45%)`;
      x.fillRect(0, 0, W, H);
      for (let i = 0; i < 60; i++) { x.fillStyle = `hsl(${hue + rnd() * 30} 25% ${30 + rnd() * 35}%)`; x.fillRect(rnd() * W, rnd() * H, 20 + rnd() * 90, 10 + rnd() * 60); }
      return c;
    };
    const walls = [wall(200), wall(90), wall(20)], CUT = 120, LARGE = 150, END = 210;
    // Where each face is on frame n: [middle x, y, size].
    const at = (n) => (n < CUT ? [[180 + n * 4, 230, 80], ...(n >= 45 && n < 75 ? [[820, 270, 60]] : [])] : n >= LARGE && n < END - 20 ? [[420 + (n - LARGE), 250, 170]] : []);
    const draw = (n) => {
      g.drawImage(walls[n < CUT ? 0 : n < LARGE ? 1 : 2], 0, 0);
      at(n).forEach(([x, y, r], i) => face(x, y, r, i ? "#8d5a3c" : "#e0ac8a", i ? "#1c1412" : "#4a2e1e"));
    };
    const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const src = new mb.CanvasSource(canvas, { codec: "avc", bitrate: 12e6, keyFrameInterval: 0.5 });
    out.addVideoTrack(src, { frameRate: 30 });
    await out.start();
    const seen = [];
    for (let n = 0; n < END; n++) {
      draw(n);
      if (n % 30 === 15) seen.push([n, at(n).length, (await findFaces(g.getImageData(0, 0, W, H).data, W, H, 0.5)).map((f) => +f.score.toFixed(2))]);
      await src.add(n / 30, 1 / 30);
    }
    await out.finalize();
    const base64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
    const film = new File([out.target.buffer], "drawn.mp4", { type: "video/mp4" });
    const [file] = await platform.adoptFiles([film]);
    const api = window.videoEditor, [a] = await api.import([file]);
    api.exec("set_project", { width: 1920, height: 1080, fps: 30 });
    api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: a.duration });
    const clips = () => api.project().tracks.flatMap((t) => t.clips), id = clips()[0].id;
    api.select([id]);
    const picture = async (f, w, h) => {
      const c = new OffscreenCanvas(w, h).getContext("2d");
      c.drawImage(await createImageBitmap(await exportStill(api.project(), f, w, h)), 0, 0);
      return c.getImageData(0, 0, w, h);
    };
    /** The frames of the video as it is exported now, decoded again. */
    async function* frames({ master, ...opts }) {
      if (master) {
        // What FFmpeg is handed for ProRes and DNxHR on the desktop.
        const { exportProject } = await mod("/src/engine/export.ts"), { defaultExportSettings, planExport, withFormat } = await mod("/src/lib/export.ts"), p = api.project(), got = [];
        const plan = planExport(p, { ...withFormat(defaultExportSettings(p), master), resolution: "480p", transparent: !!opts.transparent }, { inPoint: null, outPoint: null });
        let picture = false;
        await exportProject(p, plan, { writable: new WritableStream(), master: async () => ({ write: async (b) => (picture && got.push(b.slice()), b), picture: async () => (picture = true), finish: async () => 1, stop: async () => {} }) });
        const { width: w, height: h } = plan.video, c = new OffscreenCanvas(w, h), x = c.getContext("2d");
        for (const [n, b] of got.entries()) {
          const img = x.createImageData(w, h), px = new Uint32Array(img.data.buffer), v210 = master === "prores", words = new DataView(b.buffer), row = b.length / h, k = b.length / (w * h);
          // v210: of three words' ten-bit parts every second one is a pixel's gray.
          for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
            if (v210) { const part = i * 2 + 1, v = Math.max(0, Math.min(255, (((words.getUint32(y * row + Math.floor(part / 3) * 4, true) >> ((part % 3) * 10)) & 1023) - 64) / 3.44)) | 0; px[y * w + i] = (255 << 24) | (v << 16) | (v << 8) | v; }
            else { const o = (y * w + i) * k; px[y * w + i] = (255 << 24) | (b[o + 2] << 16) | (b[o + 1] << 8) | b[o]; }
          }
          x.putImageData(img, 0, 0);
          yield { canvas: c, w, h, n };
        }
        return;
      }
      const r = await api.render(opts), got = await (await fetch(r.url)).blob();
      URL.revokeObjectURL(r.url);
      if (opts.format === "gif") {
        const d = new ImageDecoder({ data: await got.arrayBuffer(), type: "image/gif" });
        await d.tracks.ready;
        for (let i = 0; i < d.tracks.selectedTrack.frameCount; i++) { const { image } = await d.decode({ frameIndex: i }); yield { canvas: image, w: image.displayWidth, h: image.displayHeight, n: i }; image.close(); }
        return;
      }
      const input = new mb.Input({ source: new mb.BlobSource(got), formats: mb.ALL_FORMATS });
      let n = 0;
      for await (const { canvas } of new mb.CanvasSink(await input.getPrimaryVideoTrack()).canvases()) yield { canvas, w: canvas.width, h: canvas.height, n: n++ };
    }
    /** Every `step`th of them (or those it says), with the faces the finder sees there. */
    async function look(step, shot = -1, opts = {}) {
      const looks = new Map(), wanted = typeof step === "function" ? step : (n) => n % step === 0;
      let count = 0, picture;
      for await (const { canvas, w, h, n } of frames({ audio: false, resolution: "480p", ...opts })) {
        count++;
        if (!wanted(n) && n !== shot) continue;
        const c = new OffscreenCanvas(w > h ? 640 : 480, Math.round(((w > h ? 640 : 480) * h) / w)), x = c.getContext("2d", { willReadFrequently: true });
        x.drawImage(canvas, 0, 0, c.width, c.height);
        if (wanted(n)) looks.set(n, { c, found: await findFaces(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, 0.5) });
        if (n === shot) picture = await base64(await c.convertToBlob({ type: "image/jpeg", quality: 0.85 }));
      }
      return { looks, count, picture };
    }
    /** The fine half of what is in a box of a picture, as far as it is in it, 24 x 24. */
    const detail = (c, b) => {
      const S = 24, s = new OffscreenCanvas(S, S).getContext("2d", { willReadFrequently: true });
      s.imageSmoothingQuality = "high";
      const [l, t, r, u] = [b.left, b.top, b.right, b.bottom].map((v) => Math.min(1, Math.max(0, v)));
      s.drawImage(c, l * c.width, t * c.height, (r - l) * c.width, (u - t) * c.height, 0, 0, S, S);
      const px = s.getImageData(0, 0, S, S).data, at = (x, y) => px[(y * S + x) * 4 + 1];
      return Array.from({ length: S * S }, (_, i) => { let sum = 0, n = 0; for (let y = Math.max(0, ((i / S) | 0) - 3); y <= Math.min(S - 1, ((i / S) | 0) + 3); y++) for (let x = Math.max(0, (i % S) - 3); x <= Math.min(S - 1, (i % S) + 3); x++) (sum += at(x, y)), n++; return at(i % S, (i / S) | 0) - sum / n; });
    };
    /** The boxes of the drawn faces on frame n of the film. */
    const known = (n) => at(n).map(([x, y, r]) => ({ left: (x - r * 0.7) / W, right: (x + r * 0.7) / W, top: (y - r) / H, bottom: (y + r) / H, score: 1 }));
    /** How much of each bare face is still there: 1 all of it, 0 nothing. `more`:
     * the faces of a frame the finder may not see there. */
    const compare = (covered, plain, least = 0.5, more = () => []) => {
      const bare = [];
      let worst = 0, faces = 0, blobs = 0;
      for (const [n, p] of plain.looks) {
        const q = covered.looks.get(n), seen = [...p.found.filter((f) => f.score >= least), ...more(n)];
        faces += seen.length;
        blobs += q.found.length;
        for (const b of [...seen, ...q.found]) {
          const [x, y] = [detail(q.c, b), detail(p.c, b)], left = x.reduce((s, v, i) => s + v * y[i], 0) / y.reduce((s, v) => s + v * v, 1);
          worst = Math.max(worst, left);
          if (left > 0.3) bare.push([n, +b.score.toFixed(2), +left.toFixed(2)]);
        }
      }
      return { bare, worst: +worst.toFixed(3), faces, blobs };
    };
    /** The same project with nothing hidden. */
    const plainly = async (p, ...args) => (store.replace("reset", { ...p, assets: p.assets.map(({ hideFaces: _, ...a }) => a) }), look(...args));
    async function call(name, args) {
      const send = (n, a) => api.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: n, arguments: a } });
      const r = await send(name, args);
      if (r.result.isError) return { error: r.result.content[0].text };
      let a = JSON.parse(r.result.content[0].text);
      const job = a.job_id;
      while (a.state === "running") a = JSON.parse((await send("job_status", { job_id: job, wait: 20 })).result.content[0].text);
      return a.result ?? a;
    }
    const hide = async (args = {}) => { let said; for (const c of clips().filter((c) => c.type === "video")) said = await call("hide_faces", { clip_id: c.id, ...args }); return said; };
    const check = async () => (await call("check_project", {})).findings.filter((f) => f.rule.startsWith("face")).map((f) => `${f.level} ${f.rule}`);
    const put = (p) => (store.replace("reset", p), api.select([clips()[0].id]));
    window.hide = { api, mod, mb, store, asset: a, id, at, W, H, clips, picture, look, known, detail, compare, plainly, call, hide, check, put, base64, findFaces, bare: api.project() };
    return { ok: seen.every(([, n, found]) => found.length === n), seen, film: await base64(film) };
  });
  writeFileSync(`${dir}/film.mp4`, Buffer.from(details.drawn.film, "base64"));
  delete details.drawn.film;

  // 1. The card, in blocks.
  await page.getByRole("tab", { name: "AI tools" }).click();
  const card = page.locator(".ai-faces");
  await card.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Hide faces settings" }).click();
  await card.getByText("Blocks", { exact: true }).click();
  await page.keyboard.press("Escape");
  await page.evaluate(async () => { const { hide } = window; hide.plain = await hide.picture(60, hide.W, hide.H); hide.wall = await hide.picture(135, hide.W, hide.H); });
  await card.locator(".ai-run").click();
  await page.waitForFunction(() => !!window.videoEditor.project().assets[0].hideFaces, null, { timeout: 120000 });
  await page.waitForTimeout(400);
  const said = await page.locator(".toast").allInnerTexts();
  await page.evaluate(() => window.videoEditor.seek(60));
  await page.waitForTimeout(500);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "scripts/drive/shots/hide-faces.png" });
  details.card = await page.evaluate(async () => {
    const { api, at, picture, plain, wall, W, H } = window.hide, h = api.project().assets[0].hideFaces;
    // Outside the covers nothing changes, and under them no detail is left.
    const now = await picture(60, W, H), after = await picture(135, W, H);
    const off = (x, y) => { const i = (y * W + x) * 4; return Math.abs(now.data[i] - plain.data[i]) + Math.abs(now.data[i + 1] - plain.data[i + 1]) + Math.abs(now.data[i + 2] - plain.data[i + 2]); };
    let out = 0, inside = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (Math.min(...at(60).map(([fx, fy, r]) => Math.hypot((x - fx) / (r * 2), (y - fy) / (r * 2.4)))) > 1) out = Math.max(out, off(x, y));
      const [fx, fy, r] = at(60)[0];
      if (Math.hypot((x - fx) / (r * 0.7), (y - fy) / r) < 1) (inside += off(x, y)), n++;
    }
    const wallOff = after.data.reduce((m, v, i) => Math.max(m, Math.abs(v - wall.data[i])), 0);
    return { ok: h.style === "pixelate" && h.faces.length === 3 && out === 0 && inside / n > 12 && wallOff === 0, looked: h.looked, faces: h.faces.map((f) => [f.id, f.path.length / 5, f.path[0], f.path.at(-5)]), out, inside: inside / n, wallOff };
  });
  details.said = { ok: said.some((s) => /Hid 3 faces in drawn\.mp4\. None was found from .+ to .+: look there/.test(s)), said };

  // 2. One cover off and on again, and one undo step for the whole.
  const offs = page.getByRole("button", { name: /^Uncover the / }), first = page.getByRole("button", { name: "Uncover the right" });
  const buttons = await offs.allInnerTexts();
  await first.focus(); // by the keyboard, which stays on the button to put it back
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Cover the right" }).waitFor();
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  details.uncover = await page.evaluate(async () => {
    const { api, look, compare, call, check } = window.hide, range = { start: 2, end: 2.1 }, off = api.project().assets[0].hideFaces.faces.map((f) => !!f.off), bare = await look(1, -1, range), told = (await call("check_project", {})).findings.find((f) => f.rule === "faces_hidden")?.message;
    api.action("undo");
    const back = compare(await look(1, -1, range), bare, 0.8);
    api.action("undo");
    const none = [api.project().assets[0].hideFaces, await check()];
    api.action("redo");
    window.hide.hidden = api.project();
    return { ok: off.join() === "false,true,false" && back.faces === 3 && !back.bare.length && none[0] === undefined && !none[1].length && window.hide.hidden.assets[0].hideFaces.faces.length === 3, off, back, told };
  });
  details.uncover.ok &&= buttons.join() === "Uncover the middle,Uncover the right" && focused === "Cover the right";
  details.uncover.focused = focused;
  details.uncover.buttons = buttons;

  // 3. Every way a clip can be changed after its faces were hidden: `first`
  // before hiding (else it is hidden as it stands), `then` after it.
  await page.evaluate(() => {
    const { api, mod, call, clips, put, id, asset } = window.hide, set = (path, value) => api.exec("set_param", { clip_ids: [id], path, value }), effect = (type, params) => api.exec("add_effect", { clip_id: id, type, ...(params ? { params } : {}) });
    const joined = { first: () => api.exec("cut_ranges", { clip_id: id, ranges: [{ start: 4, end: 5.2 }] }) }, join = (type) => ({ ...joined, shot: 90, then: () => (api.exec("trim_clip", { clip_id: id, edge: "end", to: 3, ripple: true }), api.exec("set_transition", { clip_id: id, type, duration: 1 })) });
    const compound = (ids) => (api.exec("create_compound_clip", { clip_ids: ids }), clips().find((c) => c.type === "compound").id);
    const version = (options) => async () => put((await mod("/src/lib/versions.ts")).versionProject(api.project(), options));
    window.hide.cases = {
      "as it is": { then() {} },
      "as a blur": { then: () => window.hide.hide({ style: "blur" }) },
      "let out, a little": { first: () => api.exec("trim_clip", { clip_id: id, edge: "end", to: 5 }), then: () => api.exec("trim_clip", { clip_id: id, edge: "end", to: 5.9 }), shot: 170 },
      "slipped": { first: () => api.exec("cut_ranges", { clip_id: id, ranges: [{ start: 0, end: 0.5 }, { start: 5, end: 7 }] }), then: () => api.exec("slip_clip", { clip_id: id, by: 0.9 }), shot: 150 },
      "let out, far": { first: () => api.exec("trim_clip", { clip_id: id, edge: "end", to: 3 }), then: () => api.exec("trim_clip", { clip_id: id, edge: "end", to: 6.9 }), shot: 170, whole: true },
      "dissolve": join("dissolve"),
      "push": join("pushLeft"),
      "wipe": join("wipeLeft"),
      "compound, flipped": { then: () => api.exec("set_flip", { clip_ids: [compound([id])], horizontal: true }) },
      "compound in a compound, on a tall canvas": { then: () => (compound([compound([id])]), api.exec("set_project", { width: 1080, height: 1920 })) },
      "mirror": { then: () => effect("mirror"), shot: 20 },
      "zoom effect": { then: () => effect("zoom", { amount: 100 }), shot: 20 },
      "fisheye": { then: () => effect("fisheye", { amount: 80 }) },
      "magnify": { then: () => effect("magnify"), shot: 90 },
      "kaleidoscope": { then: () => effect("kaleidoscope", { segments: 4 }), shot: 90 },
      "tilt": { then: () => api.exec("set_tilt", { clip_ids: [id], y: 45, perspective: 800 }) },
      "mirrored edges": { then: () => (set("transform.scale", 0.6), api.exec("set_edge_mode", { clip_ids: [id], edge: "mirror" })) },
      "three times as large": { then: () => (set("transform.scale", 3), set("transform.x", 0.3)), shot: 170 },
      "9:16 over a blurred copy": { then: version({ ratio: "9:16", fit: "blur" }), shot: 165 },
      "9:16, framed": { then: version({ ratio: "9:16" }) },
      "1:1, framed": { then: version({ ratio: "1:1" }) },
      "backward": { then: () => api.exec("set_reverse", { clip_id: id, reverse: true }), shot: 150 },
      "speed curve": { then: () => api.exec("set_speed_curve", { clip_id: id, points: [{ t: 0, speed: 0.6 }, { t: 0.5, speed: 3 }, { t: 1, speed: 0.6 }] }) },
      "optical flow, from between two frames": { then: () => (api.exec("set_speed", { clip_id: id, speed: 0.4 }), api.exec("set_frame_blending", { clip_ids: [id], on: true, method: "flow" })), shot: 0, opts: { start: 121 / 30, end: 5 } },
      "slow, optical flow": { then: () => (api.exec("set_speed", { clip_id: id, speed: 0.4 }), api.exec("set_frame_blending", { clip_ids: [id], on: true, method: "flow" })), shot: 151 },
      "slow, blended": { then: () => (api.exec("set_speed", { clip_id: id, speed: 0.4 }), api.exec("set_frame_blending", { clip_ids: [id], on: true })), shot: 151 },
      "frozen": { then: () => api.exec("freeze_frame", { clip_id: id, at: 2, duration: 1 }) },
      "GIF": { then() {}, opts: { format: "gif", start: 1, end: 3 }, shot: 10 },
      "WebM, see-through": { then: () => set("transform.scale", 0.8), opts: { format: "webm", transparent: true } },
      "ProRes 422": { then() {}, opts: { master: "prores" } },
      "ProRes 4444": { then() {}, opts: { master: "prores4444" } },
      "ProRes 4444, see-through": { then: () => set("transform.scale", 0.8), opts: { master: "prores4444", transparent: true } },
      "noise reduction": { then: () => api.exec("set_noise_reduction", { clip_ids: [id], amount: 100 }), shot: 151 },
      "two angles": { then: () => { api.exec("edit_track", { action: "add", kind: "video", name: "Second" }); api.exec("add_media_clip", { asset_id: asset.id, start: 0, duration: 7, track_id: api.project().tracks.find((t) => t.name === "Second").id }); const [a, b] = clips(); api.exec("set_flip", { clip_ids: [b.id], horizontal: true }); api.exec("switch_angles", { angles: [a.id, b.id], cuts: [{ at: 1, angle: b.id }, { at: 5.5, angle: a.id }] }); }, shot: 90 },
      "a stream layout": { then: () => api.exec("apply_stream_layout", { clip_id: id, facecam: { x: 0.1, y: 0.1, w: 0.7, h: 0.7 } }) },
      "create_clips": { then: async () => { const r = await call("create_clips", { asset_id: asset.id, clips: [{ start: 1, end: 4, title: "One" }] }); await call("open_project", { project: (r.clips ?? r.projects ?? r)[0].id }); } },
      "a new project of the media (make_short, build_video)": { then: async () => { await (await mod("/src/state/autoEdit.ts")).openWith("Short", [asset.id]); api.exec("add_media_clip", { asset_id: asset.id, start: 0, duration: 7 }); } },
      "deleted, and placed again": { then: () => (api.exec("delete_clips", { clip_ids: [id] }), api.exec("add_media_clip", { asset_id: asset.id, start: 0, duration: 7 })) },
    };
  });
  const cases = await page.evaluate(() => Object.keys(window.hide.cases));
  const run = async (name, fn, arg) => {
    const r = await page.evaluate(fn, arg).catch((e) => ({ ok: false, error: String(e).slice(0, 600) }));
    if (r.picture) writeFileSync(`${dir}/${name.replace(/\W+/g, "-")}.jpg`, Buffer.from(r.picture, "base64"));
    if (r.plain) writeFileSync(`${dir}/${name.replace(/\W+/g, "-")}-bare.jpg`, Buffer.from(r.plain, "base64"));
    delete r.picture;
    delete r.plain;
    details[name] = r;
  };
  for (const name of cases.filter((c) => c.includes(only))) await run(name, async (name) => {
    const { cases, put, bare, hidden, hide, look, compare, plainly, check, api } = window.hide, { first, then, whole, shot = 60, opts } = cases[name];
    put(first ? bare : hidden);
    if (first) (await first(), await hide());
    await then();
    const p = api.project(), covered = await look(10, shot, opts), told = await check(), err = "error faces_not_looked_at";
    // Looked at again, the rest is hidden face by face.
    let again;
    if (whole) again = { said: await hide(), looks: await look(10, -1, opts), told: await check() };
    const plain = await plainly(p, 10, shot, opts), left = compare(covered, plain);
    if (again) (Object.assign(again, compare(again.looks, plain)), delete again.looks);
    return { ok: !left.bare.length && left.faces >= 3 && told.includes(err) === !!whole && (!again || (!again.bare.length && !again.told.includes(err))), ...left, frames: covered.count, told, again, picture: covered.picture, plain: plain.picture };
  }, name);

  // 4. Files whose stored frames are not the picture as it is seen, and one
  // that is stabilized; then playback from a proxy of other frame times.
  const make = (name, args) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args, `${dir}/${name}`], { timeout: 180000 });
  const film = `${dir}/film.mp4`, h264 = ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p"];
  const files = {
    "HDR": () => (make("hdr.webm", ["-i", film, "-vf", "zscale=matrixin=709:transferin=709:primariesin=709:rangein=limited:primaries=2020:transfer=arib-std-b67:matrix=2020_ncl:range=limited:npl=203,format=yuv420p10le", "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-c:v", "libvpx-vp9", "-profile:v", "2", "-crf", "18", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8"]), "hdr.webm"),
    "turned": () => (make("side.mp4", ["-i", film, "-vf", "transpose=2", ...h264]), make("turned.mp4", ["-display_rotation", "-90", "-i", `${dir}/side.mp4`, "-c", "copy"]), "turned.mp4"),
    "squeezed": () => (make("squeezed.mp4", ["-i", film, "-vf", "scale=480:540,setsar=2", ...h264]), "squeezed.mp4"),
    "stabilized": () => (make("shaken.mp4", ["-i", film, "-vf", "scale=1056:594,crop=960:540:x='48+24*sin(n*0.9)':y='27+14*cos(n*0.7)'", ...h264]), "shaken.mp4"),
  };
  for (const [name, file] of Object.entries(files)) if (name.includes(only)) await run(name, async ([name, file]) => {
    const { api, put, bare, hide, look, compare, plainly, check, clips, call } = window.hide;
    put(bare);
    const [a] = await api.import([{ name: file, src: `${location.origin}/scratch/hide-faces/${file}` }]);
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: a.duration });
    api.select([clips()[0].id]);
    const said = await hide({ style: "blur" }), steady = name === "stabilized" ? await call("stabilize_clip", { clip_id: clips()[0].id }) : undefined, p = api.project(), covered = await look(10, 60), told = await check();
    const steadied = !!clips()[0].stabilize, left = compare(covered, await plainly(p, 10));
    return { ok: said.faces === 3 && !left.bare.length && left.faces >= 3 && (name !== "stabilized" || steadied), size: [a.width, a.height, a.rotation], hid: said.faces ?? said, steady, ...left, told, picture: covered.picture };
  }, [name, file()]);
  // Flashes of one frame, and every frame mixed with the one before it, as a
  // conversion of the frame rate leaves cuts: looked at where a cut or a flash is.
  if ("flashes and mixed cuts".includes(only)) {
    make("flashes.mp4", ["-i", film, "-vf", "tmix=frames=2,eq=brightness=0.4:enable='eq(mod(n,25),12)'", ...h264, "-g", "14", "-keyint_min", "14", "-sc_threshold", "0"]);
    await run("flashes and mixed cuts", async () => {
      const { api, mod, put, bare, call, look, compare, plainly, known, detail, clips, W, H } = window.hide;
      put(bare);
      const [a] = await api.import([{ name: "flashes.mp4", src: `${location.origin}/scratch/hide-faces/flashes.mp4` }]);
      api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
      api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: a.duration });
      const id = clips()[0].id, said = await call("hide_faces", { clip_id: id }), p = api.project();
      const where = (n) => n % 25 === 12 || Math.min(Math.abs(n - 120), Math.abs(n - 150)) <= 2, both = (n) => [...known(n), ...(n ? known(n - 1) : [])];
      const covered = await look(where, 150), left = compare(covered, await plainly(p, where), 2, both);
      put(p);
      // The same pictures elsewhere: a thumbnail is covered as its own frame is,
      // here a key frame that stands in; the library's picture and those of the
      // desktop's shot log are covered as well.
      const { thumbs } = await mod("/src/engine/thumbs.ts"), { coverJpegs, sourceFrames } = await mod("/src/engine/analyze.ts"), hid = p.assets.find((x) => x.id === a.id), naked = { ...hid, hideFaces: undefined };
      const wait = async (get) => { for (let i = 0; i < 100; i++) { const got = get(); if (got) return got; await new Promise((r) => setTimeout(r, 100)); } throw new Error("It never came"); };
      const strip = await wait(() => { const s = thumbs.strip(naked); return s?.frames.every(Boolean) && s; }), times = strip.times.map((t) => +t.toFixed(3));
      const drawn = async (src) => { const img = new Image(); img.src = src; await img.decode(); const c = new OffscreenCanvas(img.width, img.height); c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0); return c; };
      const remains = (x, y, n) => { const [b] = known(n), [p, q] = [detail(x, b), detail(y, b)]; return +(p.reduce((s, v, i) => s + v * q[i], 0) / q.reduce((s, v) => s + v * v, 1)).toFixed(3); };
      const posters = [await drawn(await wait(() => thumbs.poster(hid))), await drawn(thumbs.poster(naked))];
      const still = async (f) => { const c = new OffscreenCanvas(W, H), src = await sourceFrames(naked, [f / 30], W); c.getContext("2d").drawImage(src[0], 0, 0); return window.hide.base64(await c.convertToBlob({ type: "image/jpeg" })); };
      const jpeg = await still(60), [safe] = await coverJpegs([jpeg], [2], hid.hideFaces), shots = [await drawn(`data:image/jpeg;base64,${safe}`), await drawn(`data:image/jpeg;base64,${jpeg}`)];
      const elsewhere = { poster: remains(...posters, 21), shotlog: remains(...shots, 60) };
      // Three faces, and the halves of two of them in the frame that is two shots.
      return { ok: said.faces >= 3 && said.faces <= 5 && !left.bare.length && left.faces > 12 && times[1] === 0.467 && times[2] === 1 && Object.values(elsewhere).every((x) => x < 0.15), said, ...left, times, elsewhere, picture: covered.picture };
    });
  }
  if ("proxy".includes(only)) {
    make("proxy.mp4", ["-i", film, "-vf", "scale=480:270", ...h264, "-g", "15"]);
    await run("proxy", async () => {
      const { api, put, hidden, findFaces, store, asset } = window.hide;
      put(hidden);
      const [b] = await api.import([{ name: "proxy.mp4", src: `${location.origin}/scratch/hide-faces/proxy.mp4` }]);
      const proxied = { ...hidden, assets: hidden.assets.map((a) => (a.id === asset.id ? { ...a, playbackProxy: { src: b.src, width: b.width, height: b.height, size: "half", fingerprint: "drive" } } : a)) };
      const see = async (p) => {
        store.replace("reset", p);
        const out = [];
        for (let f = 0; f < 210; f += 7) {
          api.seek(f);
          await api.rendered();
          const px = api.pixels(960), found = await findFaces(px.data, px.width, px.height, 0.5);
          if (found.length) out.push([f, ...found.map((x) => +x.score.toFixed(2))]);
        }
        return out;
      };
      const bare = await see(proxied), state = api.describe().assets.find((a) => a.id === asset.id).proxy, without = (await see({ ...proxied, assets: proxied.assets.map(({ hideFaces: _, ...a }) => a) })).length;
      // The desktop app takes only a proxy it made: hide-faces-proxy.js.
      return { ok: !bare.length && without > 10 && state === ("__TAURI_INTERNALS__" in window ? "missing" : "ready"), bare, without, state };
    });
  }

  // 5. Stripes 1.2 cells wide, black and white, under both covers: what is left
  // of them. Cells that averaged only their own pixels would leave a fifth.
  if ("stripes".includes(only)) await run("stripes", async () => {
    const { mb, mod, api, put, bare, picture, store, W, H } = window.hide, { platform } = await mod("/src/platform/index.ts");
    const c = new OffscreenCanvas(W, H), g = c.getContext("2d"), out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() }), src = new mb.CanvasSource(c, { codec: "avc", bitrate: 12e6 });
    out.addVideoTrack(src, { frameRate: 30 });
    await out.start();
    for (let x = 0; x < W; x += 32) { g.fillStyle = (x / 32) % 2 ? "#fff" : "#000"; g.fillRect(x, 0, 32, H); }
    for (let n = 0; n < 15; n++) await src.add(n / 30, 1 / 30);
    await out.finalize();
    const [file] = await platform.adoptFiles([new File([out.target.buffer], "stripes.mp4", { type: "video/mp4" })]);
    put(bare);
    const [a] = await api.import([file]), left = {};
    api.exec("delete_clips", { clip_ids: api.project().tracks.flatMap((t) => t.clips).map((c) => c.id) });
    api.exec("add_media_clip", { asset_id: a.id, start: 0 });
    const p = api.project();
    for (const style of ["none", "blur", "pixelate"]) {
      store.replace("reset", { ...p, assets: p.assets.map((x) => (x.id === a.id && style !== "none" ? { ...x, hideFaces: { style, looked: [[0, 9]], faces: [{ id: "f1", path: [0, 0.5, 0.5, 0.2, 0.35, 9, 0.5, 0.5, 0.2, 0.35] }] } } : x)) });
      const px = await picture(5, W, H), row = Array.from({ length: 200 }, (_, i) => px.data[((H / 2) * W + W / 2 - 100 + i) * 4]);
      left[style] = Math.max(...row) - Math.min(...row);
    }
    return { ok: left.none > 230 && left.blur <= 4 && left.pixelate <= 4, left };
  });

  // 6. What the exports, the export window and the Check say.
  await page.evaluate(async () => { const { put, hidden, api, id } = window.hide; put(hidden); api.exec("trim_clip", { clip_id: id, edge: "end", to: 6 }); });
  await page.getByRole("button", { name: "Export", exact: true }).first().click();
  const hint = page.locator(".export-dialog").getByText(/faces hidden/);
  await hint.waitFor();
  await hint.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "scripts/drive/shots/hide-faces-export.png" });
  const told = await hint.innerText();
  await page.locator(".export-dialog").getByRole("button", { name: "Check project" }).click();
  await page.getByText(/faces hidden/).first().waitFor();
  await page.screenshot({ path: "scripts/drive/shots/hide-faces-check.png" });
  details.told = await page.evaluate(async (told) => {
    const { api, call, hide } = window.hide, r = await api.render({ start: 0, end: 0.2 }), off = await hide({ off: true });
    return { ok: /^3 faces hidden, each counted once a shot\. Some may have been missed/.test(told) && r.faces?.hidden === 3 && !api.project().assets[0].hideFaces && (await call("check_project", {})).findings.every((f) => !f.rule.startsWith("faces_")), told, faces: r.faces, off };
  }, told);

  return { ok: Object.values(details).every((d) => d.ok), details };
}
