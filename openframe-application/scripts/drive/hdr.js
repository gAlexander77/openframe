// HDR video comes in with the colors it has in standard range (ADR-182).
// Eight patches are written as HLG and as PQ, as phones and cameras record
// them (BT.2408: SDR white at 203 nits), and read back from the viewer, the
// library's thumbnail and an exported picture. Midtones must be exact, white
// must be bright but not full, and twice and four times as bright must still
// differ from it. Needs ffmpeg with zscale and libx265 on PATH, and a computer
// that decodes HEVC Main 10; VP9 is decoded anywhere.
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const dir = "__REPO__/scratch/hdr-drive";
  mkdirSync(dir, { recursive: true });
  // [the SDR look, times as bright as SDR white]
  const patches = [[[0, 0, 0], 1], [[0.5, 0.5, 0.5], 1], [[0.86, 0.68, 0.58], 1], [[0.45, 0.62, 0.85], 1], [[0.75, 0, 0], 1], [[1, 1, 1], 1], [[1, 1, 1], 2], [[1, 1, 1], 4]];
  const wide = (c) => [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0114], [0.0164, 0.088, 0.8956]].map((r) => r.reduce((s, k, i) => s + k * c[i], 0));
  const pq = (n) => { const y = (n / 10000) ** 0.1593017578125; return ((0.8359375 + 18.8515625 * y) / (1 + 18.6875 * y)) ** 78.84375; };
  const hlg = (e) => (e <= 1 / 12 ? Math.sqrt(3 * e) : 0.17883277 * Math.log(12 * e - 0.28466892) + 0.55991073);
  const signal = {
    pq: (c, x) => wide(c.map((v) => v ** 2.4 * 203 * x)).map(pq),
    hlg: (c, x) => { const d = wide(c.map((v) => (v ** 2.4 * 203 * x) / 1000)), y = 0.2627 * d[0] + 0.678 * d[1] + 0.0593 * d[2]; return d.map((v) => hlg(y ? v * y ** (-0.2 / 1.2) : 0)); },
  };
  const make = (name, kind, encoder) => {
    const px = patches.map(([c, x]) => signal[kind](c, x)), raw = Buffer.alloc(1280 * 720 * 6);
    for (let y = 0; y < 720; y++) for (let x = 0; x < 1280; x++) for (let i = 0; i < 3; i++) raw.writeUInt16LE(Math.round(Math.min(1, px[(y < 360 ? 0 : 4) + Math.floor(x / 320)][i]) * 65535), (y * 1280 + x) * 6 + i * 2);
    writeFileSync(`${dir}/one.raw`, raw);
    const trc = kind === "pq" ? "smpte2084" : "arib-std-b67", tags = `primariesin=2020:transferin=${trc}:primaries=2020:transfer=${trc}`;
    execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-stream_loop", "29", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", "1280x720", "-r", "30", "-i", `${dir}/one.raw`, "-frames:v", "30",
      "-vf", `zscale=matrixin=gbr:rangein=full:${tags}:matrix=2020_ncl:range=limited,format=yuv420p10le`, "-color_primaries", "bt2020", "-color_trc", trc, "-colorspace", "bt2020nc", "-color_range", "tv", ...encoder(trc), `${dir}/${name}`], { timeout: 120000 });
  };
  const hevc = (trc) => ["-c:v", "libx265", "-crf", "8", "-tag:v", "hvc1", "-x265-params", `log-level=error:colorprim=bt2020:transfer=${trc}:colormatrix=bt2020nc:range=limited`];
  make("hlg.mp4", "hlg", hevc);
  make("pq.mp4", "pq", hevc);
  make("hlg.webm", "hlg", () => ["-c:v", "libvpx-vp9", "-profile:v", "2", "-crf", "12", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8"]);

  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  for (const name of ["hlg.mp4", "pq.mp4", "hlg.webm"]) {
    const seen = await page.evaluate(async (name) => {
      const api = window.videoEditor;
      const old = api.project().tracks.flatMap((t) => t.clips).map((c) => c.id);
      if (old.length) api.exec("delete_clips", { clip_ids: old });
      const [a] = await api.import([{ name, src: `${location.origin}/scratch/hdr-drive/${name}` }]);
      if (!a?.videoCodec) return null;
      api.exec("add_media_clip", { asset_id: a.id, start: 0 });
      api.seek(12);
      await api.rendered();
      const read = (px) => Array.from({ length: 8 }, (_, n) => { const i = (Math.floor(px.height * (n < 4 ? 0.25 : 0.75)) * px.width + Math.floor(px.width * ((n % 4) + 0.5) / 4)) * 4; return [...px.data.slice(i, i + 3)]; });
      const picture = async (url) => {
        const bmp = await createImageBitmap(await (await fetch(url)).blob()), g = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
        g.drawImage(bmp, 0, 0);
        return read(g.getImageData(0, 0, bmp.width, bmp.height));
      };
      const still = await api.still(0.4);
      // The library's, small and squeezed as a JPEG or WebP.
      let img;
      for (let i = 0; i < 50 && !img; i++) { img = [...document.querySelectorAll(".media-card")].find((c) => c.textContent.includes(name))?.querySelector("img[src]"); if (!img) await new Promise((r) => setTimeout(r, 200)); }
      return { viewer: read(api.pixels(640)), still: still.url ? await picture(still.url) : still, thumb: img ? await picture(img.src) : null };
    }, name);
    if (!seen) { details[name] = { ok: name !== "hlg.webm", skipped: "this computer does not decode it" }; continue; }
    const ok = (got) => Array.isArray(got) && patches.slice(0, 5).every(([c], n) => c.every((v, i) => Math.abs(got[n][i] - v * 255) <= (n === 4 ? 18 : 5)))
      && got[5].every((v) => v >= 232 && v <= 244) && got[6][1] > got[5][1] + 4 && got[7][1] > got[6][1] + 1;
    const like = (got) => Array.isArray(got) && got.every((c, n) => c.every((v, i) => Math.abs(v - seen.viewer[n][i]) <= 12));
    details[name] = { ok: ok(seen.viewer) && ok(seen.still) && like(seen.thumb), ...seen };
  }
  await page.screenshot({ path: "__REPO__/scratch/hdr.png" });
  // Every frame is whole and in its place: 300 flat frames of an upright video,
  // each a step lighter for 60 frames. A frame read half drawn, as encoders once
  // did (ADR-161), or one overwritten by the next, is not flat or not in order.
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=1080x1920:r=30:d=10,format=yuv420p10le,geq=lum='300+8*mod(N\\,60)':cb=512:cr=512", "-c:v", "libx265", "-preset", "ultrafast", "-crf", "8", "-tag:v", "hvc1",
    "-x265-params", "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited", "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", `${dir}/steps.mp4`], { timeout: 120000 });
  const steps = await page.evaluate(async () => {
    const api = window.videoEditor;
    api.exec("delete_clips", { clip_ids: api.project().tracks.flatMap((t) => t.clips).map((c) => c.id) });
    api.exec("set_project", { width: 1080, height: 1920 });
    const [a] = await api.import([{ name: "steps.mp4", src: `${location.origin}/scratch/hdr-drive/steps.mp4` }]);
    if (!a?.videoCodec) return null;
    api.exec("add_media_clip", { asset_id: a.id, start: 0 });
    const r = await api.render({ resolution: "1080p", audio: false }), buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { powerPreference: "high-performance" });
    return { frames: r.frames, b64: btoa(s), gpu: gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) };
  });
  if (steps) {
    writeFileSync(`${dir}/steps-out.mp4`, Buffer.from(steps.b64, "base64"));
    const out = execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", `${dir}/steps-out.mp4`, "-vf", "format=gray,signalstats,metadata=print:file=-", "-f", "null", "-"], { maxBuffer: 1 << 28 }).toString();
    const [low, high, mean] = ["YMIN", "YMAX", "YAVG"].map((k) => [...out.matchAll(new RegExp(`${k}=([\\d.]+)`, "g"))].map((m) => Number(m[1])));
    const torn = low.flatMap((v, n) => (high[n] - v > 10 ? [n] : [])), swapped = mean.flatMap((v, n) => (n % 60 > 1 && (v <= mean[n - 2] || v < mean[n - 1]) ? [n] : []));
    details.wholeFramesInOrder = { ok: steps.frames === 300 && mean.length === 300 && !torn.length && !swapped.length, gpu: steps.gpu, torn, swapped, from: mean[0], to: mean[59] };
  } else details.wholeFramesInOrder = { ok: true, skipped: "this computer does not decode it" };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
