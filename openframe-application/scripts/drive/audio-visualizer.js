// The audio visualizer (ADR-171, src/lib/soundGraphic.ts), added as a person
// does and measured in the engine's pixels:
// - a tone that sweeps from bass to treble raises the columns in turn, each
//   where its pitch belongs;
// - a click shows on the very frame it sounds in, and not on the one before;
// - the viewer after seeking forward and back, a still, and an exported MP4
//   decoded with ffmpeg draw the same frame;
// - it follows the sound's changes: muted, turned down, moved, undone; and
//   one track, picked in the inspector;
// - the Stickers tab finds it by "audio wave", its four cards show it, + and
//   a drop add it to the end of the edit, and a ring goes around the
//   selected picture;
// - inside a compound clip it draws the same.
// Needs ffmpeg on PATH. Frames to look at go to scripts/drive/shots/.
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  page.setDefaultTimeout(60000);
  fs.mkdirSync("scripts/drive/shots/", { recursive: true });
  const errors = [], details = {};
  page.on("console", (m) => (m.type() === "error" || /visualizer|preview failed/i.test(m.text())) && errors.push(m.text()));
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").first().click();
  await page.locator(".timeline-panel").waitFor();

  // Sweep: 60 Hz to 12 kHz in 8 s. Clicks: 5 ms at 1.01 s and every second after.
  await page.evaluate(async () => {
    const { encodeWav } = await import("/src/lib/wav.ts"), rate = 48000;
    const wav = (seconds, at) => encodeWav([Float32Array.from({ length: seconds * rate }, (_, i) => at(i / rate))], rate);
    const k = Math.log(12000 / 60) / 8;
    const click = (t) => { const x = (t - 1.01) % 1; return t > 1.01 && x < 0.005 ? 0.7 * Math.sin(2 * Math.PI * 1000 * x) : 0; };
    window.sounds = { sweep: wav(8, (t) => 0.5 * Math.sin((2 * Math.PI * 60 * (Math.exp(k * t) - 1)) / k)), clicks: wav(6, click) };
  });
  const fresh = (files) => page.evaluate(async (files) => {
    // The module the page itself loaded (a hot reload adds ?t= to its URL).
    const loaded = performance.getEntriesByType("resource").map((e) => e.name).find((n) => new URL(n).pathname === "/src/state/media.ts");
    const v = window.videoEditor, { adoptAndImport } = await import(loaded ?? "/src/state/media.ts");
    v.exec("delete_clips", { clip_ids: v.project().tracks.flatMap((t) => t.clips.map((c) => c.id)) });
    v.exec("set_project", { width: 1280, height: 720, background: "#11131a" });
    for (const [name, start, duration] of files) {
      const [a] = window.sounds[name] ? await adoptAndImport([new File([window.sounds[name]], `${name}.wav`, { type: "audio/wav" })]) : await v.import([{ name, src: `${location.origin}/fixtures/media/${name}` }]);
      v.exec("add_track", { kind: "audio", name });
      v.exec("add_media_clip", { asset_id: a.id, start, duration, track_id: v.project().tracks.find((t) => t.name === name).id });
    }
    v.seek(0);
  }, files);
  const exec = (name, args) => page.evaluate(([name, args]) => {
    const v = window.videoEditor, had = new Set(v.project().tracks.flatMap((t) => t.clips.map((c) => c.id)));
    v.exec(name, args);
    return v.project().tracks.flatMap((t) => t.clips).find((c) => !had.has(c.id))?.id;
  }, [name, args]);

  /** How many rows are lit in each of `n` columns of the box that spans the
   * middle 0.8 of the frame, as a share of its height. */
  const heights = (img, n) => {
    const ch = img.data.length / (img.width * img.height), out = [];
    for (let c = 0; c < n; c++) {
      const x = Math.round((0.1 + (0.8 * (c + 0.5)) / n) * img.width);
      let lit = 0;
      for (let y = 0; y < img.height; y++) { const i = (y * img.width + x) * ch; if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) > 110) lit++; }
      out.push(+(lit / img.height).toFixed(4));
    }
    return out;
  };
  const HEIGHTS = heights.toString();
  const still = (frame, n, name) => page.evaluate(async ({ frame, n, HEIGHTS, save }) => {
    const s = await window.videoEditor.still(frame, "720p"), blob = await (await fetch(s.url)).blob(), bmp = await createImageBitmap(blob);
    URL.revokeObjectURL(s.url);
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    g.drawImage(bmp, 0, 0);
    return { h: new Function("img", "n", `return (${HEIGHTS})(img, n);`)(g.getImageData(0, 0, bmp.width, bmp.height), n), png: save ? btoa(new Uint8Array(await blob.arrayBuffer()).reduce((a, b) => a + String.fromCharCode(b), "")) : "" };
  }, { frame, n, HEIGHTS, save: !!name }).then((r) => {
    if (name) fs.writeFileSync(`scripts/drive/shots/audio-visualizer-${name}.png`, Buffer.from(r.png, "base64"));
    return r.h;
  });
  const top = (h) => Math.max(...h), off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

  // The sweep: columns from left (bass) to right.
  await fresh([["sweep", 0, 8]]);
  const box = { width: 0.8, height: 0.8, y: 0, color: "#ffffff" };
  await exec("add_audio_visualizer", { look: "dots", bars: 32, fall: 0.05, ...box });
  const swept = [];
  for (let s = 1; s <= 7; s++) { const h = await still(s * 30 - 1, 32, s === 4 && "sweep"); swept.push({ at: s, column: h.indexOf(top(h)), height: top(h) }); }
  // 200 times the pitch is spread over 8 s and 32 columns: four a second.
  // Bass stands lower than treble at one level: music has more of it.
  const step = swept.slice(1).map((s, i) => s.column - swept[i].column);
  details.sweep = { ok: swept.every((s) => s.height > 0.3 && Math.abs(s.column - (s.at * 4 - 0.5)) <= 2) && step.every((d) => d >= 3 && d <= 5), swept };

  // The click: silent on frame 29, up on frame 30 (1.000 to 1.033 s).
  await fresh([["clicks", 0, 6]]);
  await exec("add_audio_visualizer", { look: "bars", bars: 40, fall: 0.3, ...box });
  const clicks = [];
  for (const f of [29, 30, 33, 45, 59, 60, 89, 90]) clicks.push({ f, height: top(await still(f, 40)) });
  const on = (f) => clicks.find((c) => c.f === f).height;
  details.click = { ok: [29, 59, 89].every((f) => on(f) < 0.05) && [30, 60, 90].every((f) => on(f) > 0.4) && on(33) < on(30) && on(45) < 0.05, clicks };

  // The library.
  await fresh([["beat-128.m4a", 0, 6], ["speech-test.wav", 7, 4]]);
  await page.locator("button", { hasText: /^Stickers$/ }).first().click();
  await page.getByPlaceholder("Search stickers").fill("audio wave");
  const cards = page.locator(".lib-section .card");
  await page.waitForFunction(() => document.querySelectorAll(".lib-section .eng-preview.ready").length === 4);
  const shown = await cards.count();
  await cards.first().hover();
  await page.waitForFunction(() => document.querySelector(".lib-section .eng-preview.has-motion"));
  await page.screenshot({ path: "scripts/drive/shots/audio-visualizer-cards.png" });
  const layers = () => page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).filter((c) => c.shape?.sound).map((c) => ({ id: c.id, look: c.shape.sound.look, start: c.start, duration: c.duration })));
  await page.evaluate(() => window.videoEditor.seek(30));
  await cards.first().hover();
  await page.getByRole("button", { name: "Add audio visualizer, bars", exact: true }).click();
  const [added] = await layers();
  const section = page.locator(".insp-section", { hasText: "Audio visualizer" });
  details.library = { ok: shown === 4 && added?.look === "bars" && added.start === 30 && added.duration === 300 && (await section.count()) === 1, shown, added };

  // Its rows in the inspector.
  const soundOf = () => page.evaluate((id) => window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id).shape.sound, added.id);
  await section.getByLabel("Bars value").fill("24");
  await section.getByLabel("Bars value").press("Enter");
  await section.getByLabel("Fall value").fill("0.9");
  await section.getByLabel("Fall value").press("Enter");
  await section.getByRole("radio", { name: /^Waveform/ }).click();
  const set = await soundOf(), fall = await section.getByLabel("Fall value").count();
  await section.getByRole("radio", { name: /^Spectrum/ }).click();
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "scripts/drive/shots/audio-visualizer-inspector.png" });
  details.inspector = { ok: set.bars === 24 && set.fall === 0.9 && set.shows === "waveform" && fall === 0 && !(await soundOf()).shows, set, fall };

  // Dragged, it lands where it is dropped.
  const card = await cards.nth(1).boundingBox(), panel = await page.locator(".timeline-panel").boundingBox();
  await page.mouse.move(card.x + 40, card.y + 30);
  await page.mouse.down();
  await page.mouse.move(panel.x + 500, panel.y + 120, { steps: 8 });
  await page.screenshot({ path: "scripts/drive/shots/audio-visualizer-drag.png" });
  await page.mouse.up();
  const dropped = (await layers()).find((c) => c.id !== added.id);
  details.dropped = { ok: dropped?.look === "line" && dropped.start > 0 && dropped.start + dropped.duration === 330, dropped };
  await exec("delete_clips", { clip_ids: [dropped.id] });

  // One frame, three ways, and after the sound changes.
  await exec("set_picture", { clip_ids: [added.id], shape: { width: 0.8, height: 0.5, color: "#ffffff", visualizer: { bars: 40 } } });
  await exec("set_param", { clip_ids: [added.id], path: "transform.y", value: 0 });
  const base = await still(71, 40, "bars");
  const out = await page.evaluate(async (HEIGHTS) => {
    const v = window.videoEditor, seen = [];
    for (const f of [71, 40, 170, 100, 71]) {
      v.seek(f);
      await v.rendered();
      seen.push(new Function("img", "n", `return (${HEIGHTS})(img, n);`)(v.pixels(), 40));
    }
    const r = await v.render({ start: 0, end: 4, resolution: "720p" });
    const buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
    URL.revokeObjectURL(r.url);
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { seen, file: btoa(s) };
  }, HEIGHTS);
  const file = "scripts/drive/shots/audio-visualizer.mp4";
  fs.writeFileSync(file, Buffer.from(out.file, "base64"));
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "select=eq(n\\,71)", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const exported = heights({ width: 1280, height: 720, data: raw }, 40), first = out.seen[0], back = out.seen[4];
  details.sameFrame = { ok: top(base) > 0.15 && off(first, back) === 0 && off(first, base) < 0.006 && off(exported, base) < 0.012 && off(out.seen[1], base) > 0.05, viewerTwice: off(first, back), viewerStill: off(first, base), exportStill: off(exported, base) };

  const sound = await page.evaluate(() => window.videoEditor.project().tracks.find((t) => t.name === "beat-128.m4a").clips[0].id);
  const track = await page.evaluate(() => window.videoEditor.project().tracks.find((t) => t.name === "beat-128.m4a").id);
  const undo = () => page.evaluate(() => window.videoEditor.action("undo"));
  await exec("update_track", { track_id: track, muted: true });
  const muted = await still(71, 40);
  await undo();
  const unmuted = await still(71, 40);
  await exec("move_clip", { clip_id: sound, start: 0.25 });
  const moved = await still(71, 40);
  await undo();
  await exec("set_param", { clip_ids: [sound], path: "volume", value: 0.02 });
  const quiet = await still(71, 40);
  await undo();
  details.follows = { ok: top(muted) < 0.05 && off(unmuted, base) === 0 && off(moved, base) > 0.02 && top(quiet) < top(base), muted: top(muted), moved: off(moved, base), quiet: top(quiet), base: top(base) };

  // One track, in the inspector: the voice's, while only the beat plays.
  await page.evaluate((id) => window.videoEditor.select([id]), added.id);
  const pick = page.getByLabel("Sound the visualizer listens to");
  await pick.selectOption({ label: "speech-test.wav" });
  const deaf = await still(71, 40);
  await pick.selectOption({ label: "Music and voices" });
  const hears = await still(71, 40);
  details.oneTrack = { ok: top(deaf) < 0.05 && off(hears, base) === 0, deaf: top(deaf) };

  // Playing: frames keep coming.
  const played = await page.evaluate(async () => {
    const v = window.videoEditor;
    v.seek(30);
    await v.rendered();
    let n = 0;
    const stop = v.onFrame(() => n++), before = v.playbackStats().dropped;
    v.action("playPause");
    await new Promise((r) => setTimeout(r, 3000));
    v.action("playPause");
    stop();
    return { frames: n, dropped: v.playbackStats().dropped - before, at: v.state().playhead };
  });
  details.plays = { ok: played.frames > 30 && played.at > 60, ...played };

  // Inside a compound clip with its sound, moved two seconds later.
  await page.evaluate(() => {
    const v = window.videoEditor;
    v.exec("create_compound_clip", { clip_ids: v.project().tracks.flatMap((t) => t.clips).map((c) => c.id) });
    v.exec("move_clip", { clip_id: v.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "compound").id, start: 2 });
  });
  const nested = await still(131, 40);
  details.inCompound = { ok: off(nested, base) < 0.02, off: off(nested, base) };

  // A ring around the selected picture.
  await fresh([["music-30s.mp3", 0, 6]]);
  const photo = await page.evaluate(async () => {
    const v = window.videoEditor, [a] = await v.import([{ name: "photo.jpg", src: `${location.origin}/fixtures/media/photo.jpg` }]);
    v.exec("add_media_clip", { asset_id: a.id, start: 0, duration: 6 });
    const c = v.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "image");
    v.select([c.id]);
    return c.id;
  });
  await page.getByRole("button", { name: "Add audio visualizer, ring", exact: true }).click();
  const ring = await page.evaluate((id) => {
    const all = window.videoEditor.project().tracks.flatMap((t) => t.clips), r = all.find((c) => c.shape?.sound), c = all.find((c) => c.id === id);
    return { mask: c.mask?.shape, pinned: r?.anchor?.clipId === id, round: Math.abs(r.shape.width * 1280 - r.shape.height * 720) < 1, spans: r.start === c.start && r.duration === c.duration };
  }, photo);
  await still(100, 40, "ring");
  await page.evaluate(() => (window.videoEditor.seek(100), window.videoEditor.rendered()));
  await page.screenshot({ path: "scripts/drive/shots/audio-visualizer-editor.png" });
  details.ring = { ok: ring.mask === "circle" && ring.pinned && ring.round && ring.spans && (await page.getByRole("button", { name: "Fit around the picture" }).count()) === 1, ...ring };

  details.noErrors = { ok: !errors.length, errors: errors.slice(0, 5) };
  return { ok: Object.values(details).every((d) => d.ok), details };
};