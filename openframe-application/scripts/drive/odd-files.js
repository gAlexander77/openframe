// Files recorders and streams make, exported with what an edit does to them:
// a picture that starts after the sound, one that changes its size midway, and
// uneven frame times. Every frame has its number drawn on it, so what an export
// shows is read back and compared. Needs ffmpeg on PATH.
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const dir = "__REPO__/scratch/odd-files", film = "__REPO__/fixtures/media/framecode-30.mp4";
  mkdirSync(dir, { recursive: true });
  const ff = (args) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], { maxBuffer: 1 << 30 });
  const h264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-g", "30"], vp9 = ["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "20", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8"];
  ff(["-itsoffset", "1", "-t", "3", "-i", film, "-f", "lavfi", "-t", "4", "-i", "sine=440", "-map", "0:v", "-map", "1:a", ...h264, "-c:a", "aac", `${dir}/late.mp4`]);
  ff(["-t", "1.5", "-i", film, "-an", ...vp9, `${dir}/a.webm`]);
  ff(["-ss", "1.5", "-t", "1.5", "-i", film, "-an", "-vf", "scale=iw/2:-2", ...vp9, `${dir}/b.webm`]);
  writeFileSync(`${dir}/list.txt`, "file 'a.webm'\nfile 'b.webm'\n");
  ff(["-f", "concat", "-i", `${dir}/list.txt`, "-c", "copy", `${dir}/sizes.webm`]);
  // Frames 31 to 50 are missing, and every seventh.
  const there = (n) => !(n >= 31 && n <= 50) && n % 7 !== 3, last = (n) => { while (!there(n)) n--; return n; };
  ff(["-t", "3", "-i", film, "-an", "-vf", "select='not(between(n,31,50))*not(eq(mod(n,7),3))'", "-fps_mode", "vfr", ...h264, `${dir}/uneven.mp4`]);

  await page.reload(); await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click(); await page.locator(".timeline-panel").waitFor();
  const details = {};
  const codes = (file) => {
    const W = 160, H = 90, raw = ff(["-i", file, "-map", "0:v:0", "-vf", `scale=${W}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"]);
    return Array.from({ length: Math.floor(raw.length / (W * H)) }, (_, k) => {
      let n = 0;
      for (let i = 0; i < 10; i++) if (raw[k * W * H + (H >> 1) * W + Math.floor((i + 0.5) * (W / 10))] > 128) n |= 1 << i;
      return n;
    });
  };
  /** The file as the only clip, edited, exported: the number on each frame wanted. */
  const check = async (name, file, edits, length, want) => {
    const r = await page.evaluate(async ([file, edits]) => {
      const api = window.videoEditor;
      for (const c of api.project().tracks.flatMap((t) => t.clips)) api.exec("delete_clips", { clip_ids: [c.id] });
      const [a] = await api.import([{ name: file, src: `${location.origin}/scratch/odd-files/${file}` }]);
      api.exec("add_media_clip", { asset_id: a.id, start: 0 });
      const id = api.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "video").id;
      try {
        for (const [n, args] of edits) api.exec(n, { ...args, ...(["set_reverse", "set_speed"].includes(n) ? { clip_id: id } : { clip_ids: [id] }) });
        const r = await api.render({ audio: false, resolution: "480p" }), buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
        URL.revokeObjectURL(r.url);
        let s = "";
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return { b64: btoa(s) };
      } catch (e) { return { error: String(e).slice(0, 200) }; }
    }, [file, edits]);
    if (r.error) return void (details[name] = { ok: false, error: r.error });
    const out = `${dir}/out.mp4`;
    writeFileSync(out, Buffer.from(r.b64, "base64"));
    const got = codes(out), wrong = got.flatMap((g, n) => { const w = want(n); return w === undefined || w === g ? [] : [[n, w, g]]; });
    details[name] = { ok: Math.abs(got.length - length) <= 1 && !wrong.length, frames: got.length, wrong: wrong.slice(0, 8), wrongs: wrong.length };
  };
  const slow = [["set_speed", { speed: 0.5 }], ["set_frame_blending", { on: true, method: "flow" }]], back = ["set_reverse", { reverse: true }], clean = ["set_noise_reduction", { amount: 100 }];
  const late = (n) => Math.max(0, n - 30);
  await check("late", "late.mp4", [], 120, late);
  await check("late, backward", "late.mp4", [back], 120, (n) => late(119 - n));
  await check("late, backward, less noise", "late.mp4", [back, clean], 120, (n) => late(119 - n));
  await check("size changes", "sizes.webm", [], 90, (n) => n);
  // Between two frames flow draws its own; every second one is the file's.
  await check("size changes, slow flow", "sizes.webm", slow, 180, (n) => (n % 2 ? undefined : n / 2));
  await check("size changes, less noise", "sizes.webm", [clean], 90, (n) => n);
  await check("size changes, slow flow, less noise", "sizes.webm", [...slow, clean], 180, (n) => (n % 2 ? undefined : n / 2));
  await check("uneven, less noise", "uneven.mp4", [clean], 90, last);
  await check("uneven, backward, less noise", "uneven.mp4", [back, clean], 90, (n) => last(89 - n));
  await check("uneven, backward slow flow, less noise", "uneven.mp4", [back, ...slow, clean], 180, () => undefined);
  return { ok: Object.values(details).every((d) => d.ok), details };
}