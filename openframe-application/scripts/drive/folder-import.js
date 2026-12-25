// Import a folder (ADR-172): from File, from the library's button, and
// dropped on the window as the system drops it. Its folders become media
// folders, what cannot be imported is said once, the same file is not
// imported twice, one undo takes it all back, and a large one asks first.
// Names, junk files and limits are unit-tested (folderImport.test.ts).
async (page) => {
  const fs = process.getBuiltinModule("node:fs");
  const root = "__REPO__/scratch/folder-drive", media = "__REPO__/fixtures/media";
  fs.rmSync(root, { recursive: true, force: true });
  const put = (path, from) => {
    fs.mkdirSync(`${root}/${path}`.replace(/\/[^/]+$/, ""), { recursive: true });
    if (from) fs.copyFileSync(`${media}/${from}`, `${root}/${path}`);
    else fs.writeFileSync(`${root}/${path}`, "not media");
  };
  put("Trip/cover.jpg", "photo.jpg");
  put("Trip/Day 1/clip.mp4", "framecode-30.mp4");
  put("Trip/Day 1/broken.mp4");
  put("Trip/Day 2/talk.m4a", "speech-gaps.m4a");
  put("Trip/Day 2/raw/bars.png", "color-bars.png");
  put("Trip/looks/invert.cube", "invert-17.cube");
  put("Trip/notes.txt");
  put("Trip/budget.xlsx");
  put("Trip/.DS_Store");
  put("Trip/Day 1/._clip.mp4");
  put("Papers/letter.txt");
  for (let i = 0; i < 201; i++) put(`Many/${i}.png`, "color-bars.png");

  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  const project = () => page.evaluate(() => { const p = window.videoEditor.project(); return { assets: p.assets.map((a) => [a.name, a.folder]), folders: p.mediaFolders ?? [], luts: (p.luts ?? []).map((l) => l.name), clips: p.tracks.flatMap((t) => t.clips).length }; });
  const toast = (text) => page.locator(".toast", { hasText: text });
  const pick = async (open, folder) => {
    const chooser = page.waitForEvent("filechooser");
    await open();
    await (await chooser).setFiles(`${root}/${folder}`);
  };
  const file = async () => {
    await page.locator(".menubar-item > button", { hasText: "File" }).click();
    await page.getByRole("menuitem", { name: "Import folder…" }).click();
  };

  // File > Import folder.
  await pick(file, "Trip");
  const said = toast("Imported 5 files from “Trip”");
  await said.waitFor();
  details.said = { ok: (await said.innerText()).includes("Skipped 3 files that can't be imported: broken.mp4, budget.xlsx and 1 more."), text: await said.innerText() };
  const first = await project();
  const want = { "clip.mp4": "Trip/Day 1", "talk.m4a": "Trip/Day 2", "bars.png": "Trip/Day 2/raw", "cover.jpg": "Trip" };
  details.inFolders = { ok: first.assets.length === 4 && first.assets.every(([n, f]) => want[n] === f) && first.luts.length === 1 && first.clips === 0, first };
  details.onlyFoldersWithMedia = { ok: [...first.folders].sort().join("|") === "Trip|Trip/Day 1|Trip/Day 2|Trip/Day 2/raw", folders: first.folders };
  details.oneError = { ok: (await page.locator(".toast.error").count()) === 0 };
  await page.screenshot({ path: "scratch/folder-import.png" });

  // The library's button, the same folder and one more file: only that comes in.
  fs.copyFileSync(`${media}/photo.png`, `${root}/Trip/Day 1/new.png`);
  await pick(() => page.getByRole("button", { name: "Import folder", exact: true }).click(), "Trip");
  await toast("Imported 1 file from “Trip”. 5 files were already in the project.").waitFor();
  details.notTwice = { ok: (await project()).assets.length === 5, now: await project() };

  // Same name and size, other bytes: another file.
  const same = fs.readFileSync(`${media}/color-bars.png`);
  same[same.length - 5] ^= 1; // the last chunk's checksum
  fs.mkdirSync(`${root}/Other`);
  fs.writeFileSync(`${root}/Other/bars.png`, same);
  await pick(file, "Other");
  const other = toast("Imported 1 file from “Other”.");
  await other.waitFor();
  details.sameNameOtherBytes = { ok: !(await other.innerText()).includes("already") && (await project()).assets.length === 6 };

  // Each folder is one undo step, its LUT with its media.
  const steps = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.videoEditor.action("undo"));
    const p = await project();
    steps.push([p.assets.length, p.luts.length, p.folders.length]);
  }
  details.undo = { ok: JSON.stringify(steps) === "[[5,1,4],[4,1,4],[0,0,0]]", steps };
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.videoEditor.action("redo"));
  details.redo = { ok: (await project()).assets.length === 6 };

  // Nothing to import: said.
  await pick(file, "Papers");
  await toast("“Papers” has no video, audio, picture, LUT or font to import.").waitFor();
  details.nothing = { ok: true };

  // Dropped on the window, as the system does it.
  const cdp = await page.context().newCDPSession(page);
  const drop = async (paths, x, y) => {
    const data = { items: [], files: paths, dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"]) await cdp.send("Input.dispatchDragEvent", { type, x, y, data });
  };
  put("Dropped/inner/one.png", "photo.png");
  put("Dropped/two.mp4", "flash-beep-30.mp4");
  const clipsBefore = (await project()).clips;
  await drop([`${root}/Dropped`.replace(/\//g, "\\"), `${media}/photo.jpg`.replace(/\//g, "\\")], 200, 400);
  await toast("Imported 2 files from “Dropped”").waitFor();
  const after = await project();
  details.dropped = { ok: after.assets.some(([n, f]) => n === "one.png" && f === "Dropped/inner") && after.assets.some(([n, f]) => n === "two.mp4" && f === "Dropped") && after.assets.some(([n, f]) => n === "photo.jpg" && !f) && after.clips === clipsBefore, after };
  // On the timeline, too: a file is placed, a folder goes to the library.
  put("Later/three.mp4", "flash-beep-30.mp4");
  await drop([`${root}/Later`.replace(/\//g, "\\")], 700, 800);
  await toast("Imported 1 file from “Later”").waitFor();
  details.droppedOnTimeline = { ok: (await project()).clips === clipsBefore };

  // Over 200 files: asked first, with the count and the size.
  const count = (await project()).assets.length;
  await pick(file, "Many");
  const asked = toast("“Many” has 201 files to import (2 MB).");
  await asked.waitFor();
  details.asks = { ok: (await project()).assets.length === count };
  await page.screenshot({ path: "scratch/folder-import-ask.png" });
  await asked.locator(".toast-action", { hasText: "Import all" }).click();
  await toast("Importing “Many”").waitFor();
  await toast("Importing “Many”").locator(".toast-action", { hasText: "Cancel" }).click();
  await toast("Importing “Many”").waitFor({ state: "detached" });
  details.canceled = { ok: (await project()).assets.length === count && !(await project()).folders.includes("Many") };
  await pick(file, "Many");
  const began = Date.now();
  await asked.locator(".toast-action", { hasText: "Import all" }).click();
  await toast("Imported 201 files from “Many”").waitFor({ timeout: 60_000 });
  details.all = { ok: (await project()).assets.length === count + 201, seconds: +((Date.now() - began) / 1000).toFixed(1) };
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.screenshot({ path: "scratch/folder-import-narrow.png" });

  // The browser build cannot take a path, and says what can.
  const byPath = await page.evaluate(() => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "import_media", arguments: { folder: "D:/Shoot" } } }));
  details.agentOnWeb = { ok: byPath.result.isError === true && byPath.result.content[0].text.includes("desktop only"), text: byPath.result.content[0].text };
  fs.rmSync(root, { recursive: true, force: true });
  return { ok: Object.values(details).every((d) => d.ok), details };
};
