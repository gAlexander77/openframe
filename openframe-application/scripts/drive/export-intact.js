// Every exported frame is whole (ADR-161), and in video range (ADR-169). A vertical video of one flat
// light color, 30 s at 1080x1920: any dark block in it is damage. Handing the
// encoder the WebGL canvas itself left black tiles in one frame in seventy
// here, on an Intel GPU in the desktop app, never in the same frames twice.
// Headless Edge on another GPU may not show it: run it in the app over its
// debug port (docs/Driving the app.md) to check an Intel laptop.
// Needs ffmpeg on PATH; Node runs this file (run.mjs).
async (page) => {
  const { spawnSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const file = path.join(process.cwd(), "scratch", "export-intact.mp4");
  fs.mkdirSync(path.dirname(file), { recursive: true });

  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const made = await page.evaluate(async () => {
    const ve = window.videoEditor;
    ve.exec("set_project", { width: 1080, height: 1920 });
    ve.exec("add_color_clip", { color: "#c8c8c8", start: 0, duration: 30 });
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { powerPreference: "high-performance" });
    const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    const r = await ve.render({ resolution: "1080p", audio: false });
    const buf = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
    URL.revokeObjectURL(r.url);
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { gpu, codec: r.videoCodec, seconds: +r.elapsed.toFixed(1), frames: r.frames, b64: btoa(s) };
  });
  fs.writeFileSync(file, Buffer.from(made.b64, "base64"));
  delete made.b64;

  // The darkest pixel of each frame.
  const out = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "format=gray,signalstats,metadata=print:key=lavfi.signalstats.YMIN:file=-", "-f", "null", "-"], { maxBuffer: 1 << 28 }).stdout.toString();
  const darkest = [...out.matchAll(/YMIN=(\d+)/g)].map((m) => Number(m[1]));
  const damaged = darkest.flatMap((y, n) => (y < 120 ? [n] : []));
  // Tagged limited range, and holding it: this gray is 188 there, 200 in full.
  const range = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=color_range", "-of", "csv=p=0", file]).stdout.toString().trim();
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", "extractplanes=y", "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 }).stdout;
  const gray = raw[raw.length >> 1];
  return { ok: darkest.length === made.frames && damaged.length === 0 && range === "tv" && Math.abs(gray - 188) <= 2, details: { ...made, read: darkest.length, damaged, range, gray } };
};