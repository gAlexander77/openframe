// The export queue (ADR-168), as a person uses it: one project added at three
// settings from the export dialog, edited while they run, one of them failing
// (a full disk), one canceled; Home and another project opened meanwhile; then
// two projects exported from Home. Every file is decoded with ffmpeg and must
// show the project as it was when it was added.
// Last, projects close and open all through an export graded by a LUT, whose
// table leaves memory with them: every frame keeps its grade.
// Needs ffmpeg on PATH. Files and screenshots land in scratch/export-queue.
async (page) => {
  const fs = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const out = "__REPO__/scratch/export-queue";
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const details = {};
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  // Where there is no save dialog a finished export is downloaded.
  await page.evaluate(() => (window.showSaveFilePicker = undefined));
  const files = [];
  page.on("download", (d) => files.push((async () => {
    const to = `${out}/${files.length}-${d.suggestedFilename()}`;
    await d.saveAs(to);
    return to;
  })()));
  const look = (file) => {
    const s = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=width,height,nb_read_frames", "-of", "json", file]).toString()).streams[0];
    const [r, g, b] = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", "crop=8:8:8:8,scale=1:1:flags=area", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
    return { file: file.split("/").pop(), size: `${s.width}x${s.height}`, frames: +s.nb_read_frames, color: r > 150 && g < 90 ? "red" : g > 90 && r < 90 ? "green" : b > 150 && r < 90 ? "blue" : `${r},${g},${b}` };
  };
  const fresh = async (name, background, seconds) => {
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
    await page.evaluate(([name, background, seconds]) => {
      const ve = window.videoEditor;
      ve.exec("set_project", { name, width: 1920, height: 1080, fps: 30, background });
      ve.exec("add_text", { text: name, start: 0, duration: seconds });
    }, [name, background, seconds]);
  };
  const goHome = async () => {
    await page.waitForTimeout(1500); // the autosave
    await page.locator(".menubar-button", { hasText: /^File$/ }).click();
    await page.getByRole("menuitem", { name: "Back to home", exact: true }).click();
    await page.locator(".create-card").waitFor();
  };
  const dialog = page.getByRole("dialog");
  const chip = page.locator(".queue-btn");
  const settled = () => page.waitForFunction(() => /finished|not exported/.test(document.querySelector(".queue-btn")?.textContent ?? ""), null, { timeout: 240_000 });

  // The write that fails is the second export's: the disk is full.
  await page.evaluate(() => {
    const open = FileSystemFileHandle.prototype.createWritable;
    let exportsOpened = 0;
    FileSystemFileHandle.prototype.createWritable = async function (...a) {
      const w = await open.apply(this, a);
      if (this.name.startsWith("export-") && ++exportsOpened === 2) w.write = async () => { throw new DOMException("The disk is full.", "QuotaExceededError"); };
      return w;
    };
  });

  await fresh("Queue one", "#d02020", 12);
  await page.getByRole("button", { name: "Export", exact: true }).first().click();
  await dialog.waitFor();
  const resolution = dialog.locator("select", { has: page.locator('option[value="720p"]') }).first();
  const sizes = [];
  for (const id of ["1080p", "720p", "480p"]) {
    await resolution.selectOption(id);
    await dialog.getByRole("button", { name: "Add to queue" }).click();
    sizes.push(id);
    await page.waitForTimeout(300);
  }
  // A fourth, to be canceled while it waits.
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/dialog.png` });
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

  // Edited while the first runs: none of the files may show it.
  await page.evaluate(() => window.videoEditor.exec("set_project", { background: "#20c040" }));
  details.guard = await page.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return { ok: e.defaultPrevented };
  });
  await chip.click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/queue.png` });
  const rows = dialog.locator(".queue-item");
  details.list = { ok: (await rows.count()) === 4, rows: await rows.allTextContents() };
  await rows.nth(3).getByRole("button", { name: /^Cancel/ }).click();
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

  // The person leaves: Home, then another project, whose edits stay smooth.
  await goHome();
  details.homeShows = { ok: await chip.isVisible(), text: await chip.textContent() };
  await page.screenshot({ path: `${out}/home.png` });
  await fresh("Queue two", "#2040e0", 2);
  details.edits = await page.evaluate(async () => {
    const busy = /Exporting/.test(document.querySelector(".queue-btn")?.textContent ?? "");
    const times = [];
    for (let i = 0; i < 30; i++) {
      const t = performance.now();
      window.videoEditor.exec("set_project", { background: i % 2 ? "#2040e0" : "#2040e1" });
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    return { ok: times[15] < 200, whileExporting: busy, medianMs: Math.round(times[15]), worstMs: Math.round(times[29]) };
  });
  await settled();
  await chip.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/finished.png` });
  const states = await dialog.locator(".queue-state").allTextContents();
  const message = await dialog.locator(".queue-item.failed p").allTextContents();
  details.states = { ok: states.join() === "Done,Not exported,Done,Canceled" && /disk is full/.test(message.join()), states, message };
  await dialog.getByRole("button", { name: "Clear finished" }).click();
  await dialog.waitFor({ state: "detached" }); // an empty queue has nothing to show
  details.cleared = { ok: (await chip.count()) === 0 };
  const first = (await Promise.all(files)).map(look);
  details.files = { ok: first.length === 2 && first.map((f) => `${f.size} ${f.frames} ${f.color}`).join() === "1920x1080 360 red,854x480 360 red", first, sizes };

  // Two projects from Home, as they were saved.
  await goHome();
  const boxes = page.locator(".home-project-select input");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await page.getByRole("button", { name: /Export selected/ }).click();
  await dialog.getByRole("button", { name: "Export selected", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await chip.waitFor();
  await settled();
  const batch = (await Promise.all(files)).slice(2).map(look);
  details.home = { ok: batch.length === 2 && batch.map((f) => f.color).sort().join() === "blue,green", batch };
  // Red and blue change places in the LUT: a frame without it stays blue.
  await page.route("**/swap.cube", (route) => route.fulfill({ body: `LUT_3D_SIZE 2\n${[0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${b} ${g} ${r}`))).join("\n")}\n` }));
  await fresh("Graded", "#000000", 1);
  const graded = await page.evaluate(async () => {
    const ve = window.videoEditor, { memoryOwners } = await import("/src/engine/memory.ts");
    const [lut] = await ve.importLuts([{ name: "swap.cube", src: `${location.origin}/swap.cube` }]);
    ve.exec("add_shape", { kind: "rectangle", start: 0, duration: 4, width: 1, height: 1, color: "#2020d0" });
    ve.exec("add_adjustment_clip", { start: 0, duration: 4 });
    ve.exec("apply_lut", { clip_id: ve.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "adjustment").id, lut_id: lut.id });
    const [{ exportProject }, { planExport, defaultExportSettings }] = await Promise.all([import("/src/engine/export.ts"), import("/src/lib/export.ts")]);
    const p = ve.project(), plan = planExport(p, { ...defaultExportSettings(p), resolution: "480p", audio: false }, { inPoint: null, outPoint: null });
    let s = new Uint8Array(0), ended = 0; // a file's own bytes: memory targets go with the session too
    const writable = new WritableStream({ write({ data, position }) { const end = position + data.byteLength; if (end > s.length) { const g = new Uint8Array(end); g.set(s); s = g; } s.set(data, position); } });
    const closing = setInterval(() => { memoryOwners.endSession(); ended++; }, 20);
    try {
      await exportProject(p, plan, { writable });
      let text = "";
      for (let i = 0; i < s.length; i += 0x8000) text += String.fromCharCode(...s.subarray(i, i + 0x8000));
      return { ended, file: btoa(text) };
    } finally { clearInterval(closing); }
  });
  fs.writeFileSync(`${out}/graded.mp4`, Buffer.from(graded.file, "base64"));
  const px = execFileSync("ffmpeg", ["-v", "error", "-i", `${out}/graded.mp4`, "-vf", "crop=8:8:8:8,scale=1:1:flags=area", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  const ungraded = [];
  for (let i = 0; i < px.length; i += 3) if (!(px[i] > 150 && px[i + 2] < 90)) ungraded.push(i / 3);
  details.graded = { ok: px.length === 360 && graded.ended > 2 && !ungraded.length, sessionsEnded: graded.ended, frames: px.length / 3, ungraded };
  details.pageErrors = { ok: errors.length === 0, errors };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
