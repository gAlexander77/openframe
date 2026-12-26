// Motion tracking (CapCut's Tracking): a title over person-pan.mp4, where
// the photo slides right one source pixel a frame (960 px wide, filling the
// canvas). Animation > Tracking > Pick subject puts a box on the viewer;
// it is dragged onto the jacket and Track pins the title. After 60 frames
// the title has moved 60/960 of the canvas right and not at all down, in
// one undo step, with a few keyframes rather than one a frame. Then the same
// for masks (ADR-167): a blur's, on an adjustment layer, by its button, and
// the video's own second one, by an agent's call. Last, a subject that comes
// closer and turns (ADR-174), made here with ffmpeg: its mask grows and turns
// with it, on its own picture and from above a mirrored half-size one, and a
// locked track is refused. And a file of two shots (ADR-179): the mask goes on
// through a flash, stops at the cut and leaves the next shot's keys. Needs
// ffmpeg on PATH.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const ids = await page.evaluate(async () => {
    const api = window.videoEditor;
    const [v] = await api.import([{ name: "person-pan.mp4", src: location.origin + "/fixtures/media/person-pan.mp4" }]);
    api.exec("add_media_clip", { asset_id: v.id, start: 0, duration: 3 });
    api.exec("add_text", { text: "Tracked", start: 0, duration: 3, x: 0.05, y: 0.1 });
    const clips = api.project().tracks.flatMap((t) => t.clips);
    const text = clips.find((c) => c.type === "text").id;
    api.select([text]);
    api.seek(0);
    return { text, video: clips.find((c) => c.type === "video").id };
  });
  const details = {};
  await page.getByRole("tab", { name: "Animation", exact: true }).click();
  const section = page.locator(".insp-section", { hasText: "Tracking" });
  await section.getByRole("button", { name: "Pick subject" }).click();
  const box = page.getByLabel("Subject to track");
  await box.waitFor();
  const before = await box.boundingBox();
  // Drag it 30 screen pixels left: the box follows the pointer.
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 - 30, before.y + before.height / 2, { steps: 4 });
  await page.mouse.up();
  const after = await box.boundingBox();
  details.boxDrags = { ok: Math.abs(after.x - (before.x - 30)) < 2 && Math.abs(after.y - before.y) < 2, before, after };
  // Growing with the subject is asked for beside the box (ADR-186).
  const grow = section.getByRole("switch", { name: "Grow with it" });
  await grow.click();
  details.growIsOffered = { ok: (await grow.getAttribute("aria-checked")) === "true" && (await section.getByRole("switch", { name: "Turn with it" }).getAttribute("aria-checked")) === "false" && (await box.count()) === 1 };
  await page.screenshot({ path: "__REPO__/scratch/motion-tracking-box.png" });
  await section.getByRole("button", { name: "Track", exact: true }).click();
  await page.waitForFunction(() => window.videoEditor.state().undoLabel === "Track motion", null, { timeout: 60000 });
  const r = await page.evaluate((ids) => {
    const api = window.videoEditor;
    const t = api.project().tracks.flatMap((x) => x.clips).find((c) => c.id === ids.text);
    return { x0: api.paramAt(ids.text, "transform.x", 0), x60: api.paramAt(ids.text, "transform.x", 60), y60: api.paramAt(ids.text, "transform.y", 60), keys: t.keyframes["transform.x"].length, s60: api.paramAt(ids.text, "transform.scale", 60) };
  }, ids);
  // This subject only walks by.
  details.keepsItsSize = { ok: Math.abs(r.s60 - 1) < 0.03, scale: r.s60 };
  // 60 frames of one source pixel each; the source is 960 wide and fills
  // the 1920-wide canvas.
  details.follows = { ok: Math.abs(r.x60 - r.x0 - 60 / 960) < 0.004 && Math.abs(r.y60 - 0.1) < 0.003 && Math.abs(r.x0 - 0.05) < 1e-4, ...r, want: 60 / 960 };
  details.fewKeys = { ok: r.keys >= 2 && r.keys < 20, keys: r.keys };
  details.boxGone = { ok: (await box.count()) === 0 };
  // An agent's call: no video under the layer past the video's end.
  details.refuses = {
    ok: await page.evaluate(async (ids) => {
      const api = window.videoEditor;
      api.exec("add_text", { text: "Alone", start: 4, duration: 1 });
      const lone = api.project().tracks.flatMap((x) => x.clips).find((c) => c.type === "text" && c.start > 100);
      return api.ai.trackMotion(lone.id, { at: 4.2 }).then(() => false, (e) => /video under this layer/.test(e.message));
    }, ids),
  };
  const blur = await page.evaluate(() => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    api.exec("delete_clips", { clip_ids: clips().filter((c) => c.type === "text").map((c) => c.id) });
    api.exec("add_adjustment_clip", { start: 0, duration: 3 });
    const id = clips().find((c) => c.type === "adjustment").id;
    api.exec("add_effect", { clip_id: id, type: "blur", params: { amount: 80 } });
    api.exec("set_mask", { clip_ids: [id], shape: "circle", width: 0.14, aspect: 1, x: 0.01, y: 0.1, feather: 0 });
    api.select([id]);
    api.seek(0);
    return id;
  });
  await page.getByRole("tab", { name: "Mask", exact: true }).click();
  await page.getByRole("button", { name: "Track mask" }).click();
  await page.waitForFunction(() => window.videoEditor.state().undoLabel === "Track mask", null, { timeout: 60000 });
  const at = (id, path) => page.evaluate(([id, path]) => [0, 60].map((f) => window.videoEditor.paramAt(id, path, f)), [id, path]);
  const x = await at(blur, "mask.x"), y = await at(blur, "mask.y");
  details.adjustmentMask = { ok: Math.abs(x[1] - x[0] - 60 / 960) < 0.004 && Math.abs(x[0] - 0.01) < 1e-4 && Math.abs(y[1] - 0.1) < 0.003, x, y };
  for (const f of [0, 60]) {
    await page.evaluate(async (f) => { window.videoEditor.seek(f); await window.videoEditor.rendered(); }, f);
    await page.screenshot({ path: `__REPO__/scratch/motion-tracking-mask-${f}.png` });
  }
  const second = await page.evaluate(async (id) => {
    const api = window.videoEditor;
    api.exec("set_mask", { clip_ids: [id], shape: "rectangle", width: 1, height: 1, feather: 0 });
    api.exec("set_mask", { clip_ids: [id], mask: 2, shape: "star", mode: "subtract", width: 0.14, aspect: 1, x: 0.01, y: 0.1 });
    const r = await api.ai.trackMotion(id, { mask: 2, at: 0 });
    const c = api.project().tracks.flatMap((t) => t.clips).find((c) => c.id === id);
    const missing = await api.ai.trackMotion(id, { mask: 3, at: 0 }).then(() => "", (e) => e.message);
    return { r, path: `moreMasks.${c.moreMasks[0].id}.x`, keyed: Object.keys(c.keyframes), missing };
  }, ids.video);
  const sx = await at(ids.video, second.path);
  details.ownMask = { ok: Math.abs(sx[1] - sx[0] - 60 / 960) < 0.004 && second.keyed.length === 2 && second.r.keyed?.join() === "x,y" && second.r.keys < 20 && second.missing === "This clip has no mask 3", x: sx, ...second };

  // A round cut of one photo, 110 pixels in radius around (700, 311) of it,
  // slides over another, doubles in size and turns 30 degrees in 90 frames.
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  fs.mkdirSync("__REPO__/scratch/motion-tracking", { recursive: true });
  const going = (n) => ({ x: 420 + 4.5 * n, y: 340 + 50 * Math.sin(n / 18), size: 1 + n / 89, turn: (30 * n) / 89 });
  const [cx, cy, s, a] = ["(420+4.5*(on-1))", "(340+50*sin((on-1)/18))", "(1+(on-1)/89)", "(30*(on-1)/89*PI/180)"];
  // Where in the cut each corner of the frame is taken from.
  const corners = [[0, 0], [1280, 0], [0, 720], [1280, 720]].map(([X, Y], i) => `x${i}='700+(cos${a}*(${X}-${cx})+sin${a}*(${Y}-${cy}))/${s}':y${i}='311+(cos${a}*(${Y}-${cy})-sin${a}*(${X}-${cx}))/${s}'`).join(":");
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-loop", "1", "-r", "30", "-i", "__REPO__/fixtures/media/photo.jpg", "-i", "__REPO__/fixtures/media/_cc0-portrait.jpg", "-filter_complex",
    `[1:v]scale=1280:-2,crop=1280:720:0:0,format=yuva444p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*lte(hypot(X-700,Y-311),110)',loop=-1:size=1,setpts=N/30/TB,fps=30,perspective=${corners}:interpolation=cubic:eval=frame[cut];[0:v]scale=1280:720,format=yuv444p[under];[under][cut]overlay,format=yuv420p`,
    "-frames:v", "90", "-c:v", "libx264", "-crf", "20", "-g", "30", "__REPO__/scratch/motion-tracking/closer.mp4"], { timeout: 120000 });
  // The most a mask's edge is off the subject's, in canvas pixels, given where
  // its picture puts the subject.
  const off = (rows, seen, from = 0) => Math.max(...rows.map(([x, y, w, h, r], n) => {
    const g = seen(going(n + from)), t = ((r - g.turn) * Math.PI) / 180;
    return Math.hypot((x + 0.5) * 1920 - g.x, (y + 0.5) * 1080 - g.y) + g.r * Math.max(...[w * 1920, h * 1080].map((d) => Math.hypot((d / 2 / g.r) * Math.cos(t) - 1, (d / 2 / g.r) * Math.sin(t))));
  }));
  const own = ({ x, y, size, turn }) => ({ x: x * 1.5, y: y * 1.5, r: 165 * size, turn });
  const above = (g) => { const o = own(g); return { x: 960 + 192 - (o.x - 960) / 2, y: 540 + (o.y - 540) / 2, r: o.r / 2, turn: -o.turn }; };
  const closer = await page.evaluate(async ([first, over]) => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    const [v] = await api.import([{ name: "closer.mp4", src: `${location.origin}/scratch/motion-tracking/closer.mp4` }]);
    api.exec("add_media_clip", { asset_id: v.id, start: 0 });
    const video = clips()[0].id;
    const mask = (id, g) => api.exec("set_mask", { clip_ids: [id], shape: "circle", width: (2 * g.r) / 1920, height: (2 * g.r) / 1080, x: g.x / 1920 - 0.5, y: g.y / 1080 - 0.5, feather: 0 });
    const rows = (id) => Array.from({ length: 90 }, (_, f) => ["x", "y", "width", "height", "rotation"].map((k) => api.paramAt(id, `mask.${k}`, f)));
    mask(video, first);
    const r = await api.ai.trackMotion(video, { mask: 1, at: 0 });
    const own = { rows: rows(video), r };
    api.exec("set_mask", { clip_ids: [video], shape: "none" });
    api.exec("set_param", { clip_ids: [video], path: "transform.x", value: 0.1 });
    api.exec("set_param", { clip_ids: [video], path: "transform.scale", value: 0.5 });
    api.exec("set_flip", { clip_ids: [video], horizontal: true });
    api.exec("add_adjustment_clip", { start: 0, duration: 3 });
    const id = clips().find((c) => c.type === "adjustment").id;
    api.exec("add_effect", { clip_id: id, type: "blur", params: { amount: 80 } });
    mask(id, over);
    const track = api.project().tracks.find((t) => t.clips.some((c) => c.id === id)).id;
    api.exec("update_track", { track_id: track, locked: true });
    const locked = await api.ai.trackMotion(id, { mask: 1, at: 0 }).then(() => "", (e) => e.message);
    const untouched = !clips().find((c) => c.id === id).keyframes;
    api.exec("update_track", { track_id: track, locked: false });
    const up = await api.ai.trackMotion(id, { mask: 1, at: 0 });
    return { own, above: { rows: rows(id), r: up }, locked, untouched };
  }, [own(going(0)), above(going(0))]);
  for (const [name, seen] of [["own", own], ["above", above]]) {
    const { rows, r } = closer[name], most = off(rows, seen);
    details[`${name}MaskGrowsAndTurns`] = { ok: most < 5 && r.lost === 0 && r.keyed?.join() === "x,y,width,height,rotation", off: most, first: rows[0], last: rows[89], ...r };
  }
  // A title above the same subject, on the whole picture: twice as big, turned
  // and twice as far from it at the end.
  const label = await page.evaluate(async () => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    const v = api.project().assets.find((a) => a.name === "closer.mp4");
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    api.exec("add_media_clip", { asset_id: v.id, start: 0 });
    api.exec("add_text", { text: "Label", start: 0, duration: 3, x: 420 / 1280 - 0.5, y: 170 / 720 - 0.5 });
    const id = clips().find((c) => c.type === "text").id;
    const r = await api.ai.trackMotion(id, { at: 0, box: { x: (420 - 78) / 1280, y: (340 - 78) / 720, w: 156 / 1280, h: 156 / 720 }, size: true, turn: true });
    return { r, rows: Array.from({ length: 90 }, (_, f) => ["x", "y", "scale", "rotation"].map((k) => api.paramAt(id, `transform.${k}`, f))) };
  });
  const offLabel = (rows, turns) => Math.max(...rows.map(([x, y, k, turn], n) => {
    const g = going(n), own = turns ? g.turn : 0, t = (own * Math.PI) / 180;
    // It started 170 of the picture's pixels above the subject's center.
    return Math.max(1.5 * Math.hypot((x + 0.5) * 1280 - g.x - 170 * g.size * Math.sin(t), (y + 0.5) * 720 - g.y + 170 * g.size * Math.cos(t)), 200 * Math.abs(k / rows[0][2] - g.size), 3 * Math.abs(turn - own));
  }));
  const labelOff = offLabel(label.rows, true);
  // The same by hand: the box beside its switch, which was left on above.
  await page.evaluate(() => {
    const api = window.videoEditor;
    api.action("undo");
    api.select([api.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "text").id]);
    api.seek(0);
  });
  await page.getByRole("tab", { name: "Animation", exact: true }).click();
  await section.getByRole("button", { name: "Pick subject" }).click();
  await box.waitFor();
  const [square, frame] = [await box.boundingBox(), await page.evaluate(() => { const r = document.querySelector(".player-canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })];
  const px = frame && frame.w / 1280;
  if (px) {
    await page.mouse.move(square.x + square.width / 2, square.y + square.height / 2);
    await page.mouse.down();
    await page.mouse.move(frame.x + 420 * px, frame.y + 340 * px, { steps: 5 });
    await page.mouse.up();
  }
  await section.getByRole("button", { name: "Track", exact: true }).click();
  await page.waitForFunction(() => window.videoEditor.state().undoLabel === "Track motion", null, { timeout: 60000 });
  const byHand = await page.evaluate(() => {
    const api = window.videoEditor, id = api.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "text").id;
    return Array.from({ length: 90 }, (_, f) => ["x", "y", "scale", "rotation"].map((k) => api.paramAt(id, `transform.${k}`, f)));
  });
  details.titleGrowsByHand = { ok: offLabel(byHand, false) < 10, off: offLabel(byHand, false), last: byHand[89] };
  details.titleGrowsAndTurns = { ok: labelOff < 8 && label.r.keyed?.join() === "x,y,scale,rotation", off: labelOff, first: label.rows[0], last: label.rows[89], ...label.r };
  for (const f of [0, 89]) {
    await page.evaluate(async (f) => { window.videoEditor.seek(f); await window.videoEditor.rendered(); }, f);
    await page.screenshot({ path: `__REPO__/scratch/motion-tracking-label-${f}.png` });
  }
  details.lockedRefused = { ok: /is locked/.test(closer.locked) && closer.untouched, said: closer.locked };
  // The same subject, a white frame at 20, and from 45 on the shot mirrored.
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", "__REPO__/scratch/motion-tracking/closer.mp4", "-filter_complex",
    "[0:v]split[a][b];[a]trim=end_frame=45,drawbox=c=white:t=fill:enable='eq(n,20)'[one];[b]trim=start_frame=45,setpts=PTS-STARTPTS,hflip[two];[one][two]concat=n=2:v=1[v]",
    "-map", "[v]", "-c:v", "libx264", "-crf", "20", "-g", "30", "__REPO__/scratch/motion-tracking/shots.mp4"], { timeout: 120000 });
  const shots = await page.evaluate(async (first) => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    const [v] = await api.import([{ name: "shots.mp4", src: `${location.origin}/scratch/motion-tracking/shots.mp4` }]);
    api.exec("add_media_clip", { asset_id: v.id, start: 0 });
    const id = clips()[0].id;
    api.exec("set_mask", { clip_ids: [id], shape: "circle", width: (2 * first.r) / 1920, height: (2 * first.r) / 1080, x: first.x / 1920 - 0.5, y: first.y / 1080 - 0.5, feather: 0 });
    api.exec("set_keyframes", { clip_ids: [id], path: "mask.x", keys: [{ at: 0, value: first.x / 1920 - 0.5 }, { at: 2.5, value: 0.3 }] });
    const r = await api.ai.trackMotion(id, { mask: 1, at: 0 });
    return { r, x: clips()[0].keyframes["mask.x"], rows: Array.from({ length: 45 }, (_, f) => ["x", "y", "width", "height", "rotation"].map((k) => api.paramAt(id, `mask.${k}`, f))) };
  }, own(going(0)));
  const inShot = off(shots.rows.slice(0, 44), own), next = shots.x.filter((k) => k.f >= 45);
  details.stopsAtTheCut = { ok: shots.r.cut_at === 1.5 && inShot < 5 && next.length === 1 && next[0].f === 75 && next[0].v === 0.3, off: inShot, next, ...shots.r };
  // The next shot, from its first frame, as the answer says to.
  const turned = own(going(45)), mirrored = (g) => ({ ...own(g), x: 1920 - own(g).x, turn: turned.turn - own(g).turn });
  const afterCut = await page.evaluate(async (first) => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    const v = api.project().assets.find((a) => a.name === "shots.mp4");
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    api.exec("add_media_clip", { asset_id: v.id, start: 0 });
    const id = clips()[0].id;
    api.exec("set_mask", { clip_ids: [id], shape: "circle", width: (2 * first.r) / 1920, height: (2 * first.r) / 1080, x: first.x / 1920 - 0.5, y: first.y / 1080 - 0.5, feather: 0 });
    const r = await api.ai.trackMotion(id, { mask: 1, at: 1.5 });
    return { r, rows: Array.from({ length: 45 }, (_, i) => ["x", "y", "width", "height", "rotation"].map((k) => api.paramAt(id, `mask.${k}`, 45 + i))) };
  }, mirrored(going(45)));
  const inSecond = off(afterCut.rows, mirrored, 45);
  details.nextShotFromItsFirstFrame = { ok: inSecond < 5 && afterCut.r.lost === 0 && afterCut.r.cut_at === undefined, off: inSecond, ...afterCut.r };
  for (const f of [0, 89]) {
    await page.evaluate(async (f) => { window.videoEditor.seek(f); await window.videoEditor.rendered(); }, f);
    await page.screenshot({ path: `__REPO__/scratch/motion-tracking-closer-${f}.png` });
  }
  // The same subject dissolves into another shot from 1.2 to 2 s: the keys end
  // in the middle of it, and the answer says where the next shot is alone
  // (ADR-186).
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", "__REPO__/scratch/motion-tracking/closer.mp4", "-i", "__REPO__/fixtures/media/person-pan.mp4", "-filter_complex",
    "[0:v]settb=1/30,fps=30[a];[1:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,settb=1/30,fps=30,format=yuv420p,setsar=1[b];[a]setsar=1[c];[c][b]xfade=transition=fade:duration=0.8:offset=1.2[v]",
    "-map", "[v]", "-frames:v", "100", "-c:v", "libx264", "-crf", "20", "-g", "30", "__REPO__/scratch/motion-tracking/dissolve.mp4"], { timeout: 120000 });
  const faded = await page.evaluate(async (first) => {
    const api = window.videoEditor;
    const clips = () => api.project().tracks.flatMap((t) => t.clips);
    api.exec("delete_clips", { clip_ids: clips().map((c) => c.id) });
    const [v] = await api.import([{ name: "dissolve.mp4", src: `${location.origin}/scratch/motion-tracking/dissolve.mp4` }]);
    api.exec("add_media_clip", { asset_id: v.id, start: 0 });
    const id = clips()[0].id;
    api.exec("set_mask", { clip_ids: [id], shape: "circle", width: (2 * first.r) / 1920, height: (2 * first.r) / 1080, x: first.x / 1920 - 0.5, y: first.y / 1080 - 0.5, feather: 0 });
    const r = await api.ai.trackMotion(id, { mask: 1, at: 0 });
    return { r, last: clips()[0].keyframes["mask.x"].at(-1).f, rows: Array.from({ length: 36 }, (_, f) => ["x", "y", "width", "height", "rotation"].map((k) => api.paramAt(id, `mask.${k}`, f))) };
  }, own(going(0)));
  const beforeIt = off(faded.rows, own);
  details.stopsInTheDissolve = { ok: Math.abs(faded.r.cut_at - 1.6) < 0.15 && Math.abs(faded.r.next_at - 2) < 0.2 && faded.last < faded.r.cut_at * 30 && beforeIt < 5, off: beforeIt, last: faded.last, ...faded.r };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
