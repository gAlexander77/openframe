// Desktop only (run.mjs --cdp): one project exported in several shapes from the
// export dialog (ADR-187). The files must be in the folder picked for the first
// one, in their own shapes, as long as it, and named after it; the project
// stays as it was. The save dialog, which is the system's, is answered here.
// Needs ffprobe on PATH; Node runs this file (run.mjs).
async (page) => {
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const dir = path.join(process.cwd(), "scratch", "export-shapes");
  fs.rmSync(dir, { recursive: true, force: true });
  const details = {};

  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const before = await page.evaluate(async (dir) => {
    const api = window.videoEditor;
    api.exec("set_project", { name: "Shapes", width: 1280, height: 720 });
    const [a] = await api.import([{ name: "h264-1080p30.mp4", src: "__REPO__/fixtures/media/h264-1080p30.mp4" }]);
    api.exec("add_media_clip", { asset_id: a.id, start: 0, duration: 2 });
    api.exec("add_text", { text: "In every shape", start: 0, duration: 2 });
    const url = performance.getEntriesByType("resource").find((e) => new URL(e.name).pathname === "/src/platform/index.ts").name;
    const { platform } = await import(url);
    // The person picks a folder and another name.
    window.__asked = 0;
    platform.createExportTarget = (_, extension) => (window.__asked++, platform.createAgentExportTarget("Picked name", extension, dir));
    api.action("export");
    return JSON.stringify(api.project());
  }, dir);

  const group = page.getByRole("group", { name: "Also in other shapes" });
  const offered = await group.getByRole("button").allTextContents();
  await group.getByRole("button", { name: "9:16" }).click();
  await group.getByRole("button", { name: "1:1" }).click();
  await page.screenshot({ path: "__REPO__/scratch/export-shapes.png" });
  const go = page.locator(".export-go");
  const says = (await go.textContent()).trim();
  details.dialog = { ok: offered.join() === "9:16,1:1,4:5" && says === "Export 3 files", offered, says };
  await go.click();

  const want = { "Picked name.mp4": [1280, 720], "Picked name 9x16.mp4": [720, 1280], "Picked name 1x1.mp4": [720, 720] };
  const found = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".mp4")).sort() : []);
  for (let i = 0; i < 120 && found().length < 3; i++) await page.waitForTimeout(1000);
  await page.waitForTimeout(500);
  const files = Object.fromEntries(found().map((f) => {
    const v = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-count_packets", "-show_entries", "stream=width,height,nb_read_packets", "-of", "json", path.join(dir, f)]).toString()).streams[0];
    return [f, [v.width, v.height, Number(v.nb_read_packets)]];
  }));
  details.files = { ok: Object.keys(files).length === 3 && Object.entries(want).every(([f, [w, h]]) => files[f]?.[0] === w && files[f][1] === h && files[f][2] === files["Picked name.mp4"][2]), files };
  details.askedOnce = { ok: (await page.evaluate(() => window.__asked)) === 1 };
  details.projectKept = { ok: (await page.evaluate(() => JSON.stringify(window.videoEditor.project()))) === before };
  await page.waitForFunction(() => document.querySelector('[aria-label="Also in other shapes"]')?.querySelectorAll('[aria-pressed="true"]').length === 0);
  details.pickedAgainNextTime = { ok: true };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
