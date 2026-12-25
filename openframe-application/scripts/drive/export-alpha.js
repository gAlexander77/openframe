// Transparent exports (ADR-168): titles, a soft shadow, a glow, a sticker and
// see-through shapes with nothing behind them. The frame and the WebM file
// are laid by ffmpeg over white, black and a color, as another editor would,
// and compared with what the app draws over the same background color. Dark
// fringes show as pixels whose luma is under the app's, along the edges.
// Needs ffmpeg on PATH. Sheets land in scratch/export-alpha (gitignored).
async (page) => {
  const fs = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const out = "__REPO__/scratch/export-alpha";
  fs.mkdirSync(out, { recursive: true });
  const W = 1280, H = 720;
  const ff = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 1 << 30 });

  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await page.evaluate(async ([W, H]) => {
    const ve = window.videoEditor;
    ve.exec("set_project", { width: W, height: H, fps: 30, background: "#808080" });
    ve.exec("add_shape", { kind: "rectangle", start: 0, duration: 1, x: -0.25, y: 0.33, width: 0.4, height: 0.12, color: "#1060ff99" });
    ve.exec("add_shape", { kind: "ellipse", start: 0, duration: 1, x: 0.3, y: -0.2, width: 0.3, height: 0.5, color: "#ff2020", feather: 60 });
    ve.exec("add_text", { text: "Soft shadow", start: 0, duration: 1, y: -0.3, x: -0.15, style: { size: 130, color: "#ffffff", shadow: { color: "rgba(0,0,0,0.8)", blur: 40, x: 0, y: 14 } } });
    ve.exec("add_text", { text: "Yellow edge", start: 0, duration: 1, y: 0.05, x: -0.15, style: { size: 130, color: "#ffe000" } });
    ve.exec("add_text_template", { name: "neonPink", start: 0, texts: ["Glow"] });
    await ve.exec("add_sticker", { name: "fire", start: 0, duration: 1, x: 0.32, y: 0.28, scale: 0.3 });
  }, [W, H]);

  const bytes = (p) => page.evaluate(async (call) => {
    const ve = window.videoEditor;
    const r = call.still ? await ve.still(call.still.frame, "720p", call.still.transparent) : await ve.render(call.render);
    const buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(s), codec: r.videoCodec, frames: r.frames };
  }, p).then((r) => ({ ...r, data: Buffer.from(r.b64, "base64") }));

  const FRAME = 15;
  fs.writeFileSync(`${out}/clear.png`, (await bytes({ still: { frame: FRAME, transparent: true } })).data);
  const webm = await bytes({ render: { format: "webm", transparent: true, resolution: "720p", quality: "higher", audio: false, end: 1 } });
  fs.writeFileSync(`${out}/clear.webm`, webm.data);
  // The file's frame with its alpha: only libvpx reads VP9's alpha here.
  const inputs = { still: ["-i", `${out}/clear.png`], webm: ["-c:v", "libvpx-vp9", "-i", `${out}/clear.webm`] };

  const details = {};
  const probe = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_name,nb_read_frames:stream_tags=alpha_mode", "-of", "json", `${out}/clear.webm`]).toString();
  const s = JSON.parse(probe).streams[0];
  details.file = { ok: s.codec_name === "vp9" && s.nb_read_frames === "30" && Object.values(s.tags ?? {}).includes("1"), ...s };

  for (const [name, color] of [["white", "#ffffff"], ["black", "#000000"], ["blue", "#3060a0"]]) {
    await page.evaluate((background) => window.videoEditor.exec("set_project", { background }), color);
    fs.writeFileSync(`${out}/app-${name}.png`, (await bytes({ still: { frame: FRAME } })).data);
    const app = ff("-i", `${out}/app-${name}.png`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-");
    for (const [kind, input] of Object.entries(inputs)) {
      const pick = kind === "webm" ? `select=eq(n\\,${FRAME}),setpts=PTS-STARTPTS,scale=in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,` : "";
      const laid = (tail) => ff("-f", "lavfi", "-i", `color=${color.replace("#", "0x")}:s=${W}x${H},format=gbrp`, ...input, "-filter_complex", `[1:v]${pick}format=gbrap[t];[0:v][t]overlay=format=gbrp:alpha=straight`, "-frames:v", "1", ...tail);
      laid([`${out}/${kind}-${name}.png`]);
      const got = laid(["-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
      let square = 0, darker = 0, lighter = 0, dark = 0;
      for (let i = 0; i < app.length; i += 3) {
        const d = [0, 1, 2].map((k) => got[i + k] - app[i + k]);
        square += d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
        const luma = 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2];
        darker = Math.min(darker, luma);
        lighter = Math.max(lighter, luma);
        if (luma < -10) dark++;
      }
      const psnr = +(10 * Math.log10((255 * 255 * app.length) / Math.max(square, 1))).toFixed(1);
      // The frame itself is exact but for rounding; the file is lossy, and
      // its chroma has half the picture's size. 44.5 dB is what black under
      // the clear pixels gives.
      const ok = kind === "still" ? psnr > 55 && darker >= -3 : psnr > 45.5 && dark < 60;
      details[`${kind} over ${name}`] = { ok, psnr, darker: +darker.toFixed(1), lighter: +lighter.toFixed(1), darkPixels: dark };
    }
  }

  // The driver resets while the file is made: an error, not empty frames.
  details.lostContext = await page.evaluate(async () => {
    const read = WebGL2RenderingContext.prototype.readPixels;
    let left = 10;
    WebGL2RenderingContext.prototype.readPixels = function (...a) {
      if (--left === 0) this.getExtension("WEBGL_lose_context").loseContext();
      return read.apply(this, a);
    };
    try {
      const r = await window.videoEditor.render({ format: "webm", transparent: true, resolution: "480p", audio: false, end: 1 });
      return { ok: false, frames: r.frames };
    } catch (e) {
      return { ok: /graphics/.test(String(e)), error: String(e) };
    } finally {
      WebGL2RenderingContext.prototype.readPixels = read;
    }
  });
  return { ok: Object.values(details).every((d) => d.ok), details };
}
