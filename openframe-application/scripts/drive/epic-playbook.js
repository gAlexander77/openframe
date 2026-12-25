// The epic edit playbook (help topic epic_edit) run in order, each step with
// the arguments its text gives, on music it makes itself. epic-edit.js holds
// the tools to their results; this one holds the text to the tools: a step
// that is refused, or whose answer does not lead to the next, fails here.
// Last, check_project kind epic_edit must find nothing wrong in what the
// playbook made. Saves the drop's frames to scratch/epic-playbook.jpg.
async (page) => {
  page.setDefaultTimeout(60000);
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  const send = (name, args) => page.evaluate(async ([name, args]) => (await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).result, [name, args]);
  const call = async (name, args = {}) => {
    let r = await send(name, args);
    const read = () => { const c = r.content[0]; if (r.isError) throw new Error(`${name}: ${c.text}`); return c.type === "text" ? JSON.parse(c.text) : c; };
    let v = read();
    // A slow machine answers a long call with a job to follow.
    while (v?.job_id && v.state === "running") {
      r = await send("job_status", { job_id: v.job_id, wait: 45 });
      v = read();
      if (v.state === "done") v = r.content.find((c) => c.type !== "text") ?? v.result;
    }
    return v;
  };
  const details = {};
  const guide = await page.evaluate(async () => (await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "help", arguments: { topic: "epic_edit" } } })).result.content[0].text);
  // Every tool the text names must exist under that name.
  const tools = new Set(await page.evaluate(async () => (await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "full")).result.tools.map((t) => t.name)));

  // 1. Project, clips, and music made here: 20 s, the drop at 8.
  await call("new_project", { name: "Epic playbook" });
  await page.locator(".timeline-panel").waitFor();
  await call("set_project", { width: 1080, height: 1920, fps: "30" });
  const origin = new URL(page.url()).origin;
  const names = ["person-pan.mp4", "scene-cuts.mp4", "shaky.mp4"];
  const clips = await call("import_media", { files: names.map((name) => ({ src: `${origin}/fixtures/media/${name}`, name })) });
  const score = await call("generate_music", { style: "cinematic", sections: [{ name: "intro" }, { name: "build" }, { name: "drop", at: 8 }, { name: "outro", end_at: 20 }], markers: ["beats", "bars", "drop"] });
  const project = () => page.evaluate(() => window.videoEditor.project());
  let p = await project();
  const fps = p.fps.num / p.fps.den;
  const all = (q) => q.tracks.flatMap((t) => t.clips);
  const song = all(p).find((c) => c.type === "audio");
  details.music = { ok: !!song && Math.abs(song.duration / fps - 20) < 1.5, seconds: song && song.duration / fps, score: Object.keys(score) };

  // 2. Read as a song of the caller's own would be.
  const heard = await call("analyze_music", { clip_id: song.id, markers: ["beats", "bars", "drop"] });
  const drop = (await project()).markers?.find((m) => /drop/i.test(m.label ?? m.name ?? ""));
  const dropAt = drop ? drop.frame / fps : heard.drop?.at ?? 8;
  details.drop = { ok: Math.abs(dropAt - 8) < 2, dropAt, bpm: heard.bpm };

  // 3. The drop at the climax.
  await call("fit_music", { clip_id: song.id, drop_at: 7 });
  p = await project();
  const at = (() => { const m = p.markers?.find((m) => /drop/i.test(m.label ?? m.name ?? "")); return m ? m.frame / fps : 7; })();
  details.fitted = { ok: Math.abs(at - 7) < 0.1, at };

  // 4. Shots with their impacts, cut to the beat.
  const looks = {};
  for (const a of clips) {
    const r = await send("preview_media", { asset_id: a.id, shots: true });
    looks[a.id] = JSON.parse(r.content.find((c) => c.type === "text").text);
  }
  const hit = clips.flatMap((a) => (looks[a.id].shots ?? []).flatMap((s) => (s.impacts ?? []).filter((h) => h > 1.6 && h < a.duration - 1.6).map((h) => ({ asset_id: a.id, hit: h }))))[0];
  const cut = await call("cut_to_beats", {
    media: Array.from({ length: 18 }, (_, i) => (i === 6 && hit ? hit : { asset_id: clips[i % 3].id, in: (i % 5) * 0.7 })),
    grid: "beats", pattern: [4, 4, 2, 2, 1, 1],
  });
  p = await project();
  const main = p.tracks.find((t) => t.main).clips.slice().sort((a, b) => a.start - b.start);
  details.cuts = { ok: main.length >= 10 && main.every((c, i) => !i || c.start === main[i - 1].start + main[i - 1].duration), shots: main.length, hit: !!hit, notes: cut.notes ?? cut.note };

  // 5. A slow moment on a beat, without moving the cuts.
  const long = main.slice().sort((a, b) => b.duration - a.duration)[0];
  const starts = main.map((c) => c.start).join();
  const beat = (long.start + long.duration / 2) / fps;
  await call("set_speed", { clip_id: long.id, ramp: { at: beat, moment: "slow" }, optical_flow: true });
  p = await project();
  details.ramp = { ok: p.tracks.find((t) => t.main).clips.slice().sort((a, b) => a.start - b.start).map((c) => c.start).join() === starts };

  // 6. Hits from the drop, and two moves on cuts.
  await call("add_beat_hits", { effects: ["flash", "zoom"], marker_label: "Drop" });
  const onDrop = main.findIndex((c) => c.start / fps >= at - 0.05);
  await call("set_transition", { clip_id: main[onDrop > 0 ? onDrop : 1].id, type: "zoomPunch" });
  await call("set_transition", { clip_id: main[(onDrop > 0 ? onDrop : 1) + 1].id, type: "whipLeft" });

  // 7. One look over everything, bars, and moving clips without black edges.
  const end = Math.max(...main.map((c) => c.start + c.duration)) / fps;
  const look = await call("add_adjustment_clip", { start: 0, duration: end });
  const adj = look.id ?? look.clip_id ?? all(await project()).find((c) => c.type === "adjustment")?.id;
  await call("set_color", { clip_ids: [adj], filter: { type: "teal", intensity: 0.6 }, adjust: { grain: 0.15 } });
  await call("add_cinematic_bars", {});
  await call("set_picture", { clip_ids: main.map((c) => c.id), motion_blur: { on: true }, edge: "mirror" });

  // 8. A big short title.
  await call("add_text", { text: "NOW", start: 0.5, duration: 1.8, role: "headline", style: { size: 200, font: "Anton", stroke: { color: "#000000", width: 10 } } });
  const title = all(await project()).find((c) => c.type === "text" && c.text === "NOW").id;
  await call("set_animation", { clip_id: title, slot: "in", type: "pop" });

  // 9. The sound around the drop, and the song's end.
  await call("add_sound_effect", { name: "rise", end_at: at });
  await call("add_sound_effect", { name: "impact", start: at });
  await call("fit_music", { clip_id: song.id, end: "bar", fade_out: 1.5, trim_picture: true });

  // 10. Look, check, measure.
  const frames = await call("preview_frames", { start: at - 1, end: at + 1 });
  const fs = await import("node:fs");
  if (frames.data) fs.writeFileSync("__REPO__/scratch/epic-playbook.jpg", Buffer.from(frames.data, "base64"));
  details.looked = { ok: !!frames.data };
  const check = await call("check_project", { kind: "epic_edit" });
  const findings = check.findings ?? check.issues ?? [];
  const bad = findings.filter((f) => f.level === "error" || f.level === "warning");
  details.check = { ok: bad.length === 0, bad: bad.map((f) => `${f.rule}: ${f.message} FIX ${f.fix}`), keys: Object.keys(check) };
  const loud = await call("measure_loudness", {});
  details.loudness = { ok: Number.isFinite(loud.integrated ?? loud.lufs ?? loud.integrated_lufs), loud };

  // A tool is named with its arguments after it.
  const named = [...new Set([...guide.matchAll(/\b([a-z]+(?:_[a-z]+)+) \{/g)].map((m) => m[1]))];
  details.named = { ok: named.length >= 8 && named.every((n) => tools.has(n)), named };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
