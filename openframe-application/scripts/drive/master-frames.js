// The frames a master is made from (ADR-175), as the GPU packs them. v210
// unpacked by FFmpeg has to be what FFmpeg itself makes of the same picture
// (its conversion wrote masters before), within a level of 1023, and the RGB
// has to be the picture. Noise and flat colors, at sizes that end anywhere in
// v210's groups of 6 and 48 pixels. Then whole masters: the export loop hands
// its frames to a stand-in for the desktop app's FFmpeg, and the files made of
// them are held against the viewer's picture. Needs ffmpeg on PATH; Node runs
// this file (run.mjs).
async (page) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdirSync } = await import("node:fs");
  const ff = (args, input) => {
    const r = spawnSync("ffmpeg", ["-v", "error", ...args.split(" "), "-f", "rawvideo", "-"], { input, maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error(r.stderr.toString());
    return r.stdout;
  };
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);

  const details = {};
  for (const [w, h] of [[1080, 1920], [1920, 1080], [1082, 64], [1284, 66], [854, 480]]) {
    const read = await page.evaluate(async ([w, h]) => {
      const { Compositor } = await import("/src/engine/compositor.ts");
      const out = {};
      for (const as of ["RGBA", "RGB24", "V210"]) {
        const comp = new Compositor(new OffscreenCanvas(w, h)), gl = comp.gl;
        comp.resize(w, h);
        // The top half noise, the rest bars of black, white and full colors.
        let seed = 7;
        const px = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          px[(y * w + x) * 4 + c] = c === 3 ? 255 : y >= h / 2 ? seed >> 16 : (Math.floor((x * 8) / w) >> c) & 1 ? 255 : 0;
        }
        const tex = gl.createTexture(), fb = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const first = await comp.finishRead(comp.startRead(as, fb));
        // Again into the same memory, as the export reads frame after frame.
        const data = await comp.finishRead(comp.startRead(as, fb), first);
        let s = "";
        for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
        out[as] = btoa(s);
        out.reused = data === first;
        comp.dispose();
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      return out;
    }, [w, h]);
    const [rgba, rgb, v210] = ["RGBA", "RGB24", "V210"].map((k) => Buffer.from(read[k], "base64"));
    const size = `-video_size ${w}x${h}`;
    const own = ff(`-f v210 ${size} -i pipe:0`, v210);
    const ffmpegs = ff(`-f rawvideo -pix_fmt rgba ${size} -i pipe:0 -vf scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv422p10le`, rgba);
    let most = 0, off = 0, sum = 0;
    for (let i = 0; i < ffmpegs.length; i += 2) {
      const d = own.readUInt16LE(i) - ffmpegs.readUInt16LE(i);
      most = Math.max(most, Math.abs(d));
      sum += d;
      if (d) off++;
    }
    let wrong = 0;
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) if (rgb[i * 3 + c] !== rgba[i * 4 + c]) wrong++;
    const samples = w * h * 2;
    details[`${w}x${h}`] = {
      ok: own.length === samples * 2 && ffmpegs.length === own.length && most <= 1 && rgb.length === w * h * 3 && wrong === 0 && read.reused,
      most, differing: +(off / samples).toFixed(4), mean: +(sum / samples).toFixed(4), wrongRgb: wrong,
    };
  }

  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const W = 1280, H = 720, FRAMES = 12;
  await page.evaluate(async ([W, H]) => {
    const ve = window.videoEditor;
    ve.exec("set_project", { width: W, height: H, fps: 30, background: "#406080" });
    const [clip] = await ve.import([{ name: "clip.mp4", src: "http://localhost:1420/fixtures/media/h264-1080p30.mp4" }]);
    ve.exec("add_media_clip", { asset_id: clip.id, start: 0, duration: 1 });
    ve.exec("add_shape", { kind: "ellipse", start: 0, duration: 1, x: 0.3, y: -0.2, width: 0.3, height: 0.5, color: "#ff2020", feather: 60 });
    ve.exec("add_text", { text: "Soft shadow", start: 0, duration: 1, y: -0.3, x: -0.15, style: { size: 130, color: "#ffe000", shadow: { color: "rgba(0,0,0,0.8)", blur: 40, x: 0, y: 14 } } });
    ve.exec("add_text_template", { name: "neonPink", start: 0, texts: ["Glow"] });
  }, [W, H]);
  mkdirSync("scratch", { recursive: true });
  const TAGS = "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709";
  const SCALE = "scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int";
  // What master.rs asks of FFmpeg.
  for (const [name, codec, transparent, input, filter, encoder] of [
    ["ProRes 422 HQ", "prores", false, "-f v210", TAGS, "-c:v prores_aw -profile:v 3"],
    ["DNxHR HQX", "dnxhr", false, "-f v210", TAGS, "-c:v dnxhd -profile:v dnxhr_hqx"],
    ["ProRes 4444", "prores4444", false, "-f rawvideo -pix_fmt rgb24", `${SCALE},format=yuv444p10le,${TAGS}`, "-c:v prores_aw -profile:v 4"],
    ["ProRes 4444 with alpha", "prores4444", true, "-f rawvideo -pix_fmt rgba", `${SCALE},format=yuva444p10le,${TAGS}`, "-c:v prores_aw -profile:v 4"],
  ]) {
    const made = await page.evaluate(async ([codec, transparent, FRAMES]) => {
      const [{ exportProject }, { defaultExportSettings, planExport, withFormat }, { Compositor }, { planFrame }, { CursorPool, resolveSources, sourceImages }] = await Promise.all(["engine/export", "lib/export", "engine/compositor", "lib/render/plan", "engine/player"].map((m) => import(`/src/${m}.ts`)));
      const ve = window.videoEditor, p = ve.project();
      if (transparent) ve.exec("delete_clips", { clip_ids: [p.tracks.flatMap((t) => t.clips).find((c) => c.type === "video").id] });
      const project = ve.project();
      const plan = planExport(project, { ...withFormat(defaultExportSettings(project), codec), resolution: "720p", transparent, range: "inout" }, { inPoint: 0, outPoint: FRAMES });
      const base64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
      const frames = [];
      let sound = 0, picture = false;
      const target = {
        writable: new WritableStream(),
        // The memory goes back at once and is written over: what a frame is
        // read from has to be its own.
        master: async () => ({
          write: async (bytes) => { if (picture) frames.push(base64(bytes)); else sound += bytes.length; return bytes.fill(0x55); },
          picture: async () => { picture = true; }, finish: async () => 1, stop: async () => {},
        }),
      };
      await exportProject(project, plan, target);
      const png = async (n) => base64(new Uint8Array(await (await fetch((await ve.still(n, "720p", transparent)).url)).arrayBuffer()));
      // A frame read without waiting is the frame read with it.
      let differs = null;
      if (transparent) {
        const comp = new Compositor(new OffscreenCanvas(1280, 720)), pool = new CursorPool({}, "still");
        comp.resize(1280, 720);
        differs = 0;
        for (let n = 0; n < FRAMES; n++) {
          const items = planFrame(project, n), images = sourceImages(await resolveSources(project, items, pool), 1280, 720);
          const now = comp.renderTransparent(items, images), later = await comp.finishRead(comp.startTransparent(items, images));
          for (let i = 0; i < now.length; i++) if (now[i] !== later[i]) differs++;
        }
        pool.clear();
        comp.dispose();
      }
      return { frames, sound, stills: [await png(0), await png(FRAMES - 1)], differs };
    }, [codec, transparent, FRAMES]);
    const file = `scratch/master-${codec}${transparent ? "-clear" : ""}.mov`;
    ff(`-y ${input} -video_size ${W}x${H} -framerate 30 -i pipe:0 -vf ${filter} ${encoder} -f mov ${file}`, Buffer.concat(made.frames.map((f) => Buffer.from(f, "base64"))));
    const rgbaOf = (file, n) => ff(`-i ${file} -vf select=eq(n\\,${n}),scale=in_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=rgba -frames:v 1`);
    // Color counts as much as it shows: a clear pixel's is not in the PNG.
    const against = (seen, kept) => {
      let square = 0, alpha = 0;
      for (let k = 0; k < seen.length; k++) k % 4 === 3 ? (alpha = Math.max(alpha, Math.abs(seen[k] - kept[k]))) : (square += (((seen[k] - kept[k]) * seen[k | 3]) / 255) ** 2);
      return { psnr: +(10 * Math.log10((255 * 255 * seen.length * 0.75) / Math.max(square, 1))).toFixed(1), alpha };
    };
    const psnr = made.stills.map((png, i) => {
      const seen = ff("-f png_pipe -i pipe:0 -pix_fmt rgba", Buffer.from(png, "base64"));
      const reached = against(seen, rgbaOf(file, i ? FRAMES - 1 : 0));
      if (input !== "-f v210") return reached;
      // Hard edges between full colors lose their chroma in 4:2:2 whoever
      // makes it: the measure is the file FFmpeg makes from the same picture.
      ff(`-y -f rawvideo -pix_fmt rgba -video_size ${W}x${H} -framerate 30 -i pipe:0 -vf ${SCALE},format=yuv422p10le,${TAGS} ${encoder} -f mov scratch/master-ffmpeg.mov`, seen);
      return { ...reached, ffmpegs: against(seen, rgbaOf("scratch/master-ffmpeg.mov", 0)).psnr };
    });
    const probe = spawnSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames,color_range,color_space", "-of", "csv=p=0", file]).stdout.toString().trim();
    details[name] = {
      ok: made.frames.length === FRAMES && made.sound === (FRAMES / 30) * 48000 * 8 && probe === `tv,bt709,${FRAMES}` && psnr.every((x) => x.psnr > (x.ffmpegs ? x.ffmpegs - 0.3 : 50) && x.alpha <= 1) && !made.differs,
      frames: made.frames.length, soundBytes: made.sound, probe, psnr, differs: made.differs,
    };
  }
  return { ok: Object.values(details).every((d) => d.ok), details };
}
