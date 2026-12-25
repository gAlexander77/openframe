// Earlier versions of a project (ADR-172): an edit gone wrong an hour ago is
// still there to go back to, from File and from Home; restoring keeps what it
// replaces and can be undone; a damaged version changes nothing; a damaged
// project opens a version as a copy, its own file left alone. Which versions
// are kept is unit-tested (backups.test.ts); time is moved by hand here.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.evaluate(() => {
    const real = Date.now.bind(Date);
    window.__late = 0;
    Date.now = () => real() + window.__late;
  });
  const details = {};
  const later = (minutes) => page.evaluate((m) => void (window.__late += m * 60_000), minutes);
  const exec = (name, args) => page.evaluate(([name, args]) => window.videoEditor.exec(name, args), [name, args]);
  const clips = () => page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).length);
  const mcp = async (name, args = {}) => {
    const r = await page.evaluate(([name, args]) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), [name, args]);
    return { error: r.result?.isError === true || !!r.error, text: r.result?.content[0].text ?? r.error?.message };
  };
  // The file in the browser's storage, read or written past the app.
  const stored = (path, text) =>
    page.evaluate(async ([path, text]) => {
      const parts = path.split("/"), name = parts.pop();
      let d = await navigator.storage.getDirectory();
      for (const p of parts) d = await d.getDirectoryHandle(p);
      const f = await d.getFileHandle(name);
      if (text === undefined) return (await f.getFile()).text();
      const w = await f.createWritable();
      await w.write(text);
      await w.close();
    }, [path, text]);
  const id = async () => page.evaluate(() => window.videoEditor.project().id);
  // Polled in the page: waitForFunction takes an async test's promise for a yes.
  const saved = () =>
    page.evaluate(async () => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("projects", { create: true });
      for (let i = 0; i < 200; i++) {
        const p = window.videoEditor.project();
        const text = await d.getFileHandle(`${p.id}.json`).then((h) => h.getFile()).then((f) => f.text()).catch(() => "{}");
        if (JSON.parse(text).updatedAt === p.updatedAt && document.querySelector(".save-state")?.textContent?.startsWith("Saved")) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error("the project was not saved in 10 s");
    });
  const dialog = page.locator(".backups-dialog");
  const rows = dialog.locator(".trash-row");
  /** The version from before the mistake: the oldest with three clips. */
  const whole = rows.filter({ hasText: "3 clips" }).last();
  const restore = () => whole.getByRole("button", { name: /^Restore/ }).click();
  const fromFile = async () => {
    await page.locator(".menubar-item > button", { hasText: "File" }).click();
    await page.getByRole("menuitem", { name: "Earlier versions…" }).click();
    await rows.first().waitFor();
  };

  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await exec("set_project", { name: "Versions drive" });
  await exec("add_color_clip", { color: "#c2410c", start: 0, duration: 3 });
  await saved();
  await fromFile();
  details.noneYet = { ok: (await dialog.innerText()).includes("No earlier versions yet") };
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });

  // Three clips; ten minutes later two of them go by mistake, and the work
  // goes on for an hour, saving all the while.
  await exec("add_color_clip", { color: "#0f766e", start: 3, duration: 3 });
  await exec("add_color_clip", { color: "#4338ca", start: 6, duration: 6 });
  await saved();
  const good = await page.evaluate(() => JSON.stringify(window.videoEditor.project().tracks));
  await later(10);
  const third = await page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).slice(-2).map((c) => c.id));
  await exec("delete_clips", { clip_ids: third });
  await saved();
  for (let i = 0; i < 12; i++) {
    await later(5);
    await exec("set_project", { background: i % 2 ? "#000000" : "#101010" });
    await saved();
  }
  await fromFile();
  const texts = await rows.allInnerTexts();
  const wholeText = await whole.innerText();
  details.listed = { ok: texts[0].includes("As it is now") && texts[0].includes("1 clip") && texts.length >= 13 && wholeText.includes("2 clips more, 9 s longer"), rows: texts.length, first: texts[0], whole: wholeText };
  details.pictures = { ok: (await whole.locator("img").count()) === 1 };
  await page.screenshot({ path: "scratch/project-backups.png" });

  // What it replaces cannot be kept (the disk is full): nothing changes.
  const p1 = await id();
  await page.evaluate((id) => {
    const proto = FileSystemDirectoryHandle.prototype, real = proto.getDirectoryHandle;
    window.__mend = () => (proto.getDirectoryHandle = real);
    proto.getDirectoryHandle = function (name, o) {
      if (name === id && o?.create) return Promise.reject(new DOMException("The disk is full", "QuotaExceededError"));
      return real.call(this, name, o);
    };
  }, p1);
  const before = await page.evaluate(() => JSON.stringify(window.videoEditor.project()));
  await restore();
  await dialog.locator(".dialog-error").waitFor();
  details.notKept = { ok: (await dialog.locator(".dialog-error").innerText()).includes("nothing was changed") && before === (await page.evaluate(() => JSON.stringify(window.videoEditor.project()))), text: await dialog.locator(".dialog-error").innerText() };
  await page.evaluate(() => window.__mend());

  // Restored whole, under its own name; undo and redo step over it.
  await exec("set_project", { name: "Versions drive, renamed" });
  await restore();
  await dialog.waitFor({ state: "detached" });
  const restored = await page.evaluate(() => [JSON.stringify(window.videoEditor.project().tracks), window.videoEditor.project().name, window.videoEditor.project().id]);
  details.restored = { ok: restored[0] === good && restored[1] === "Versions drive, renamed" && restored[2] === p1 };
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.undone = { ok: (await clips()) === 1 };
  await page.evaluate(() => window.videoEditor.action("redo"));
  details.redone = { ok: (await clips()) === 3 };
  await saved();
  details.onDisk = { ok: JSON.parse(await stored(`projects/${p1}.json`)).tracks.flatMap((t) => t.clips).length === 3 };
  await fromFile();
  const kept = rows.filter({ hasText: "before a restore" });
  details.keptPresent = { ok: (await kept.count()) === 1 && (await kept.innerText()).includes("2 clips fewer"), text: (await kept.count()) ? await kept.innerText() : "" };
  await page.screenshot({ path: "scratch/project-backups-restored.png" });

  // A version cut short on disk: said, and nothing changed.
  const list = JSON.parse((await mcp("list_backups")).text);
  const { backup } = list.backups.filter((b) => b.clips === 3).at(-1);
  const file = `projects/backups/${p1}/${Date.parse(backup)}.json`;
  const text = await stored(file);
  await stored(file, text.slice(0, text.length / 2));
  const untouched = await page.evaluate(() => JSON.stringify(window.videoEditor.project()));
  await restore();
  await dialog.locator(".dialog-error").waitFor();
  details.damaged = { ok: (await dialog.locator(".dialog-error").innerText()).includes("damaged") && untouched === (await page.evaluate(() => JSON.stringify(window.videoEditor.project()))) };
  // Pressed far down the list, and still in sight.
  const [said, frame] = [await dialog.locator(".dialog-error").boundingBox(), await dialog.boundingBox()];
  details.inSight = { ok: said.y >= frame.y && said.y + said.height <= frame.y + frame.height, said, frame };
  await page.screenshot({ path: "scratch/project-backups-damaged.png" });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  const refused = await mcp("restore_backup", { backup });
  details.agentDamaged = { ok: refused.error && refused.text.includes("damaged"), text: refused.text };
  await stored(file, text);

  // An agent's way back.
  const shorter = list.backups.find((b) => b.clips === 1);
  const byAgent = await mcp("restore_backup", { backup: shorter.backup });
  details.agentRestores = { ok: !byAgent.error && JSON.parse(byAgent.text).counts.clips === 1 && (await clips()) === 1, text: byAgent.text.slice(0, 200) };
  await saved();

  // From Home, on a project that is not open.
  await page.locator(".menubar-item > button", { hasText: "File" }).click();
  await page.getByRole("menuitem", { name: "Back to home" }).click();
  const card = page.locator(".project-card", { has: page.locator(".project-card-name", { hasText: /^Versions drive, renamed$/ }) });
  const fromHome = async () => {
    await card.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Earlier versions…" }).click();
    await rows.nth(1).waitFor();
  };
  await fromHome();
  await page.screenshot({ path: "scratch/project-backups-home.png" });
  await restore();
  await page.locator(".timeline-panel").waitFor();
  await page.waitForFunction(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).length === 3);
  details.fromHome = { ok: (await id()) === p1 };
  await saved();

  // The project's own file is damaged: a version opens as a copy.
  await page.locator(".menubar-item > button", { hasText: "File" }).click();
  await page.getByRole("menuitem", { name: "Back to home" }).click();
  await card.waitFor();
  await stored(`projects/${p1}.json`, '{"id":"');
  await fromHome();
  await restore();
  await page.locator(".timeline-panel").waitFor();
  details.copyOfDamaged = { ok: (await id()) !== p1 && (await clips()) === 3 && (await stored(`projects/${p1}.json`)) === '{"id":"', name: await page.evaluate(() => window.videoEditor.project().name) };

  // Deleted for good, its versions go with it.
  await page.evaluate(async (id) => {
    const { platform } = await import("/src/platform/index.ts");
    await platform.deleteProject(id);
  }, p1);
  details.gone = { ok: await page.evaluate(async (id) => {
    const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("projects")).getDirectoryHandle("backups");
    return d.getDirectoryHandle(id).then(() => false, () => true);
  }, p1) };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
