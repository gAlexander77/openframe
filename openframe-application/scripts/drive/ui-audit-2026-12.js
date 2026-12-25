// The December 2026 interface audit: every bug it reproduced that a unit
// test cannot hold, each as a person meets it (docs/History.md). One new
// project a check, so one failure does not hide the next.
async (page) => {
  page.setDefaultTimeout(8000);
  await page.setViewportSize({ width: 1600, height: 950 });
  const details = {};
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (name) => page.screenshot({ path: `scripts/drive/shots/audit-${name}.png` }).catch(() => {});
  const only = ((typeof process === "undefined" ? "" : process.env.ONLY) ?? "").split(",").filter(Boolean); // ONLY=01,06

  const ready = async () => {
    await page.waitForFunction(() => !!window.videoEditor);
    await page.evaluate(async () => {
      const loaded = performance.getEntriesByType("resource").map((e) => e.name);
      const mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
      window.__store = (await mod("/src/state/store.ts")).store;
      window.__import = async (...names) => window.videoEditor.import(names.map((name) => ({ name, src: `${location.origin}/fixtures/media/${name}` })));
      window.__add = (asset, start, more = {}) => window.videoEditor.exec("add_media_clip", { asset_id: asset.id, start, ...more });
      window.__clips = () => window.videoEditor.project().tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.id, main: !!t.main, kind: t.kind })));
    });
  };
  const home = async () => {
    await page.goto("http://localhost:1420");
    await ready();
  };
  const fresh = async () => {
    await home();
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
  };
  const undoCount = () => page.evaluate(() => window.__store.history().undo.length);
  const clips = () => page.evaluate(() => window.__clips());
  const toasts = () => page.locator(".toast").allTextContents();
  const tab = async (name) => {
    const inRow = page.locator(".lib-tabs").getByRole("tab", { name, exact: true });
    if (await inRow.count()) return inRow.click();
    await page.locator(".lib-more").click();
    await page.getByRole("menuitem", { name }).or(page.locator(".menu-item", { hasText: name })).first().click();
  };
  const check = async (name, fn) => {
    if (only.length && !only.some((n) => name.startsWith(n))) return;
    try {
      details[name] = await fn();
    } catch (e) {
      details[name] = { ok: false, error: String(e.message).slice(0, 400) };
    }
  };
  /** Two shots on the main track and nothing selected; answers their ids. */
  const twoShots = () => page.evaluate(async () => {
    const [a, b] = await window.__import("talk-gaps.mp4", "h264-1080p30.mp4");
    window.__add(a, 0);
    window.__add(b, 12);
    window.videoEditor.select([]);
    return window.__clips().filter((c) => c.main).map((c) => c.id);
  });

  // 1. A head trim takes the captions of what is left along, to the frame.
  await check("01 captions follow a head trim", async () => {
    await fresh();
    await twoShots();
    await page.evaluate(() => {
      window.videoEditor.exec("add_captions", { captions: [{ text: "gone", start: 0.2, end: 1.2 }, { text: "cut", start: 1.5, end: 2.5 }, { text: "kept", start: 4, end: 5 }, { text: "second shot", start: 14, end: 15 }] });
      window.videoEditor.select([]);
    });
    await page.evaluate(() => (document.querySelector(".tl-scroll").scrollLeft = 0));
    const b = await page.locator(".tl-row.main .clip").first().boundingBox();
    const px = await page.evaluate(() => window.videoEditor.state().zoom * 60);
    await page.mouse.move(b.x + 3, b.y + 40);
    await page.mouse.down();
    await page.mouse.move(b.x + 3 + px / 2, b.y + 40, { steps: 4 });
    await page.mouse.move(b.x + 3 + px, b.y + 40, { steps: 4 });
    await page.mouse.up();
    await wait(100);
    const read = async () => {
      const all = await clips();
      const main = all.filter((c) => c.main).sort((x, y) => x.start - y.start);
      return { cut: Math.round(main[0].in * 30), second: main[1].start, caps: Object.fromEntries(all.filter((c) => c.caption).map((c) => [c.text, [c.start, c.duration]])) };
    };
    const drag = await read();
    const right = (r) => r.cut > 40 && r.cut < 75 && r.caps.kept?.[0] === 120 - r.cut && r.caps["second shot"]?.[0] === 420 - r.cut && !(r.cut >= 45 && r.caps.gone);
    await shot("01-head-trim");
    await page.evaluate(() => (window.videoEditor.action("undo"), window.videoEditor.seek(60)));
    await page.keyboard.press("q");
    const q = await read();
    return { ok: right(drag) && right(q) && q.cut === 60 && q.caps.cut?.[0] === 0 && q.caps.cut?.[1] === 15, drag, q };
  });

  // 2 and 10. Edits made while captions generate, and the tab left and back.
  // The recognizer is a stand-in that says each second of the sound's name.
  await check("02 captions land where the words are now", async () => {
    await page.context().route("**/asr.worker.ts*", (r) => r.fulfill({ contentType: "text/javascript", body: `self.onmessage = (e) => { const m = e.data;
      if (m.type === "load") return self.postMessage({ id: m.id, type: "ready", device: "stand-in" });
      const to = m.offset + m.audio.length / 16000, words = [];
      for (let t = Math.ceil(m.offset); t + 0.5 <= to; t++) words.push({ text: " word" + t, start: t, end: t + 0.5 });
      setTimeout(() => self.postMessage({ id: m.id, type: "words", words }), 2500); };` }));
    await fresh();
    await twoShots();
    await tab("Captions");
    await page.getByRole("switch", { name: "One word at a time" }).click();
    await page.locator(".cap-field select").first().selectOption("spanish");
    await page.locator(".cap-go").click();
    await wait(300);
    await tab("Media");
    await wait(200);
    await tab("Captions");
    const kept = { language: await page.locator(".cap-field select").first().inputValue(), oneWord: await page.getByRole("switch", { name: "One word at a time" }).getAttribute("aria-checked"), progress: await page.locator(".cap-progress").count() };
    await shot("10-captions-tab");
    await page.evaluate(() => (document.activeElement?.blur(), window.videoEditor.seek(90)));
    await page.keyboard.press("q"); // 3 s off the first shot's head
    await page.waitForFunction(() => window.__clips().some((c) => c.caption), null, { timeout: 40000 });
    await wait(200);
    const at = Object.fromEntries((await clips()).filter((c) => c.caption).map((c) => [c.text, c.start]));
    await page.context().unroute("**/asr.worker.ts*");
    details["10 the Captions tab keeps its job and options"] = { ok: kept.language === "spanish" && kept.oneWord === "true" && kept.progress === 1, kept };
    // word5 is 5 s into the first file, word14 2 s into the second.
    return { ok: at.word5 === 60 && at.word14 === 330 && !("word1" in at), at, toasts: await toasts() };
  });

  // 3. A file that is gone: said on opening, on its card and its clip, in
  // the check and by the export.
  await check("03 missing media is said", async () => {
    await fresh();
    await twoShots();
    const src = await page.evaluate(() => window.videoEditor.project().assets.find((a) => a.name === "h264-1080p30.mp4").src);
    await page.locator(".media-card").first().waitFor();
    await page.locator('.menubar-button:has-text("File")').click();
    await page.getByRole("menuitem", { name: /Back to home/ }).click();
    await page.locator(".project-card").first().waitFor();
    await page.evaluate(async (key) => (await (await navigator.storage.getDirectory()).getDirectoryHandle("media")).removeEntry(key), src);
    await home();
    await page.locator(".project-card").first().click({ position: { x: 100, y: 80 } });
    await page.locator(".timeline-panel").waitFor();
    await tab("Media");
    await page.locator(".toast-action", { hasText: "Locate" }).waitFor({ timeout: 6000 }).catch(() => {});
    const card = page.locator(".media-card", { hasText: "h264-1080p30.mp4" });
    const seen = { toasts: await toasts(), card: await card.locator(".badge-missing").count(), others: await page.locator(".badge-missing").count(), clip: await page.locator('.clip[data-missing="true"]').count() };
    await shot("03-missing");
    const checked = await page.evaluate(async () => {
      const r = await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_project", arguments: {} } });
      return JSON.parse(r.result.content.find((c) => c.type === "text").text);
    });
    const finding = checked.findings.find((f) => f.rule === "media_missing");
    const failed = await page.evaluate(() => window.videoEditor.render({ resolution: "480p" }).then(() => "it exported", (e) => e.message));
    const locate = page.locator(".toast-action", { hasText: "Locate" });
    const opened = (await locate.count()) ? (await locate.click(), await page.getByRole("dialog", { name: "Manage media" }).waitFor().then(() => true, () => false)) : false;
    await shot("03-locate");
    return { ok: seen.card === 1 && seen.others === 1 && seen.clip === 1 && seen.toasts.filter((t) => /Locate/.test(t)).length === 1 && finding?.level === "error" && /h264-1080p30\.mp4/.test(finding.message) && !checked.ok && /h264-1080p30\.mp4/.test(failed) && opened, seen, finding, failed, opened };
  });

  // 4. Cut takes the selected keyframe, not its clip.
  await check("04 Cut on a keyframe", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate((id) => {
      window.videoEditor.exec("add_keyframe", { clip_id: id, path: "opacity", at: 0, value: 1 });
      window.videoEditor.exec("add_keyframe", { clip_id: id, path: "opacity", at: 2, value: 0.5 });
      window.videoEditor.select([id]);
    }, id);
    await page.locator(".clip-key").nth(1).click();
    await page.keyboard.press("Control+x");
    const read = () => page.evaluate((id) => { const c = window.__clips().find((c) => c.id === id); return c && (c.keyframes?.opacity ?? []).length; }, id);
    const after = await read(), label = await page.evaluate(() => window.__store.history().undo[0]);
    await page.evaluate(() => window.videoEditor.seek(60));
    await page.keyboard.press("Control+v");
    return { ok: after === 1 && label === "Cut keyframe" && (await read()) === 2, after, label, pasted: await read() };
  });

  // 5. The last edit survives a reload at once after it.
  await check("05 an edit survives an instant reload", async () => {
    await fresh();
    await twoShots();
    await wait(1500); // saved
    const id = await page.evaluate(() => {
      window.videoEditor.exec("add_text", { text: "Last words", start: 0, duration: 2 });
      return window.videoEditor.project().id;
    });
    await page.reload();
    await ready();
    await page.locator(".project-card").first().waitFor();
    const listed = await page.locator(".project-card").count();
    await page.locator(".project-card").first().click({ position: { x: 100, y: 80 } });
    await page.locator(".timeline-panel").waitFor();
    const r = await page.evaluate(() => ({ id: window.videoEditor.project().id, texts: window.__clips().filter((c) => c.type === "text").map((c) => c.text) }));
    await wait(1200);
    // It is really on disk now, not only in the recovery copy.
    const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => /unsaved/.test(k)));
    return { ok: r.id === id && r.texts.includes("Last words") && left.length === 0, ...r, listed, left };
  });

  // 6. The playhead never stays past the end an edit left.
  await check("06 the playhead comes back to the end", async () => {
    await fresh();
    const [, second] = await twoShots();
    const at = () => page.evaluate(() => ({ playhead: window.videoEditor.state().playhead, end: Math.max(...window.__clips().map((c) => c.start + c.duration)) }));
    await page.evaluate((id) => (window.videoEditor.action("goEnd"), window.videoEditor.select([id]), window.videoEditor.action("delete")), second);
    const deleted = await at();
    await page.evaluate(() => (window.videoEditor.action("undo"), window.videoEditor.action("goEnd"), window.videoEditor.action("redo")));
    const redone = await at();
    return { ok: deleted.playhead === deleted.end && redone.playhead === redone.end, deleted, redone };
  });

  // 7. A clip copied in one project plays in the next.
  await check("07 paste in another project", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate((id) => (window.videoEditor.select([id]), window.videoEditor.action("copy")), id);
    await page.locator('.menubar-button:has-text("File")').click();
    await page.getByRole("menuitem", { name: /Back to home/ }).click();
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
    await page.keyboard.press("Control+v");
    const r = await page.evaluate(() => { const p = window.videoEditor.project(), c = window.__clips()[0]; return { clips: window.__clips().length, asset: p.assets.find((a) => a.id === c?.assetId)?.name, assets: p.assets.length }; });
    await wait(1200);
    await page.evaluate(() => window.videoEditor.seek(30));
    await wait(1200);
    const lit = await page.evaluate(() => { const px = window.videoEditor.pixels(64); return px ? Math.max(...px.data.filter((_, i) => i % 4 !== 3)) : 0; });
    await shot("07-pasted");
    return { ok: r.clips === 1 && r.asset === "talk-gaps.mp4" && r.assets === 1 && lit > 30, ...r, lit };
  });

  // 9. A transition with the music selected goes on the main track.
  await check("09 a transition with the music selected", async () => {
    await fresh();
    await twoShots();
    await page.evaluate(async () => {
      const [m] = await window.__import("music-30s.mp3");
      window.__add(m, 0);
      window.videoEditor.select([window.__clips().find((c) => c.type === "audio").id]);
    });
    await tab("Transitions");
    const card = page.locator(".lib-body .card").nth(1);
    await card.hover();
    await card.locator(".card-add").click();
    const on = (await clips()).filter((c) => c.transitionOut).map((c) => [c.main, c.transitionOut.type]);
    return { ok: on.length === 1 && on[0][0], on, toasts: await toasts() };
  });

  // 11. Duplicate needs a selection.
  await check("11 Duplicate with nothing selected", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate((id) => (window.videoEditor.select([id]), window.videoEditor.action("copy"), window.videoEditor.select([])), id);
    const before = await undoCount();
    await page.keyboard.press("Control+d");
    const none = { steps: (await undoCount()) - before, clips: (await clips()).length };
    await page.evaluate((id) => window.videoEditor.select([id]), id);
    await page.keyboard.press("Control+d");
    return { ok: none.steps === 0 && none.clips === 2 && (await clips()).length === 3, none, toasts: await toasts() };
  });

  // 12. A click on one of several selected clips selects it alone; a drag
  // still moves them all.
  await check("12 a click narrows the selection", async () => {
    await fresh();
    const [a, b] = await twoShots();
    await page.evaluate(() => (window.videoEditor.action("zoomFit"), window.videoEditor.action("selectAll")));
    const at = await page.locator(`[data-clip="${b}"]`).boundingBox();
    await page.mouse.click(at.x + 80, at.y + 40);
    const clicked = await page.evaluate(() => window.videoEditor.state().selection);
    await page.evaluate(() => window.videoEditor.action("selectAll"));
    await page.mouse.move(at.x + 80, at.y + 40);
    await page.mouse.down();
    await page.mouse.move(at.x + 120, at.y + 40, { steps: 4 });
    await page.mouse.up();
    const dragged = await page.evaluate(() => window.videoEditor.state().selection.length);
    return { ok: clicked.length === 1 && clicked[0] === b && dragged === 2, clicked, dragged, a };
  });

  // 13. Delete on a locked track: no undo step, and it says why.
  await check("13 Delete on a locked track", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate((id) => (window.videoEditor.exec("update_track", { track_id: window.__clips()[0].track, locked: true }), window.videoEditor.select([id])), id);
    const before = await undoCount();
    await page.keyboard.press("Delete");
    await page.keyboard.press("Control+x");
    await wait(100);
    const steps = (await undoCount()) - before, said = await toasts();
    return { ok: steps === 0 && (await clips()).length === 2 && said.some((t) => /locked/i.test(t)), steps, said };
  });

  // 14 and 19. The clip menu from the keyboard, and what it offers.
  await check("14 the clip menu from the keyboard", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate(() => window.videoEditor.seek(500)); // over the second shot
    await page.locator('.clip[tabindex="0"]').focus();
    await page.keyboard.press("Shift+F10");
    await page.locator(".ctx-anchor .menu").waitFor();
    await wait(300);
    const focus = () => page.evaluate(() => [document.activeElement?.getAttribute("role"), document.activeElement?.textContent?.slice(0, 12), document.activeElement?.getAttribute("data-clip")]);
    const opened = await focus();
    await page.keyboard.press("ArrowDown");
    const next = await focus();
    const off = {};
    for (const n of ["Split", "Paste"]) off[n] = await page.getByRole("menuitem", { name: new RegExp(`^${n}`) }).first().isDisabled();
    await shot("14-keyboard-menu");
    await page.keyboard.press("Escape");
    await wait(100);
    const back = await focus();
    details["19 clip menu items that would do nothing are off"] = { ok: off.Split && off.Paste, off };
    return { ok: opened[0] === "menuitem" && next[0] === "menuitem" && next[1] !== opened[1] && back[2] === id, opened, next, back };
  });

  // 15. One gesture, one undo step.
  await check("15 one undo step for several clips", async () => {
    await fresh();
    await twoShots();
    const before = await undoCount();
    await page.evaluate(() => (window.videoEditor.action("selectAll"), window.videoEditor.action("detachAudio")));
    const extract = { steps: (await undoCount()) - before, sounds: (await clips()).filter((c) => c.type === "audio").length };
    await fresh();
    const at0 = await undoCount();
    const data = await page.evaluateHandle(async () => {
      const d = new DataTransfer();
      for (const n of ["interview-a.mp4", "interview-b.mp4", "three-shots.mp4"]) d.items.add(new File([await (await fetch(`/fixtures/media/${n}`)).blob()], n, { type: "video/mp4" }));
      return d;
    });
    const b = await page.locator(".tl-scroll").boundingBox();
    for (const type of ["dragover", "drop"]) await page.locator(".tl-scroll").dispatchEvent(type, { dataTransfer: data, clientX: b.x + 300, clientY: b.y + 60, bubbles: true, cancelable: true });
    await page.waitForFunction(() => window.__clips().length === 3, null, { timeout: 15000 });
    const drop = { steps: (await undoCount()) - at0, clips: (await clips()).length };
    await page.evaluate(() => window.videoEditor.action("undo"));
    drop.undone = await page.evaluate(() => [window.__clips().length, window.videoEditor.project().assets.length]);
    return { ok: extract.steps === 1 && extract.sounds === 2 && drop.steps === 1 && drop.undone.join() === "0,0", extract, drop };
  });

  // 16. Reset on the Audio tab's Basic takes pan keyframes too.
  await check("16 Reset audio clears pan keyframes", async () => {
    await fresh();
    const [id] = await twoShots();
    await page.evaluate((id) => {
      for (const [path, value] of [["pan", -1], ["volume", 0.5], ["opacity", 0.5]]) window.videoEditor.exec("add_keyframe", { clip_id: id, path, at: 0, value });
      window.videoEditor.select([id]);
    }, id);
    const inspector = page.getByRole("region", { name: "Inspector" });
    await inspector.getByRole("tab", { name: "Audio", exact: true }).click();
    await inspector.getByRole("button", { name: /^Reset/ }).first().click();
    const keys = await page.evaluate((id) => Object.keys(window.__clips().find((c) => c.id === id).keyframes ?? {}), id);
    return { ok: keys.join() === "opacity", keys };
  });

  // 17. Undo in the middle of a trim cancels the trim and nothing else.
  await check("17 Undo during a trim drag", async () => {
    await fresh();
    await twoShots();
    await page.evaluate(() => (window.videoEditor.exec("add_text", { text: "Before the trim", start: 0, duration: 2 }), window.videoEditor.select([]), (document.querySelector(".tl-scroll").scrollLeft = 0)));
    const before = await undoCount();
    const b = await page.locator(".tl-row.main .clip").first().boundingBox();
    await page.mouse.move(b.x + 3, b.y + 40);
    await page.mouse.down();
    await page.mouse.move(b.x + 90, b.y + 40, { steps: 5 });
    await page.keyboard.press("Control+z");
    await page.mouse.move(b.x + 120, b.y + 40, { steps: 3 });
    await page.mouse.up();
    await wait(100);
    const r = { steps: (await undoCount()) - before, title: (await clips()).some((c) => c.text === "Before the trim"), head: (await clips()).find((c) => c.main).in };
    return { ok: r.steps === 0 && r.title && r.head === 0, ...r };
  });

  // 18. In alone marks to the end, Out alone from the start.
  await check("18 Mark In alone shows its range", async () => {
    await fresh();
    await twoShots();
    await page.evaluate(() => (window.videoEditor.action("zoomFit"), window.videoEditor.seek(300), window.videoEditor.action("markIn")));
    await wait(100);
    const width = await page.locator(".tl-range").evaluate((e) => e.getBoundingClientRect().width).catch(() => 0);
    const want = await page.evaluate(() => (Math.max(...window.__clips().map((c) => c.start + c.duration)) - 300) * window.videoEditor.state().zoom);
    await shot("18-in-alone");
    return { ok: Math.abs(width - want) < 2, width, want };
  });

  // 20. A file the import refused is not kept.
  await check("20 refused files leave the storage", async () => {
    await fresh();
    await tab("Media");
    const chooser = page.waitForEvent("filechooser");
    await page.locator(".drop-box, .import-btn").first().click();
    await (await chooser).setFiles([{ name: "audit-broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video") }, { name: "audit-notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") }]);
    await page.locator(".toast", { hasText: "audit-notes.txt" }).waitFor();
    await wait(1000);
    const left = await page.evaluate(async () => {
      const names = [];
      for await (const [n] of (await (await navigator.storage.getDirectory()).getDirectoryHandle("media")).entries()) names.push(n);
      return names.filter((n) => /audit-(broken|notes)/.test(n));
    });
    return { ok: left.length === 0, left, toasts: await toasts() };
  });

  // 21. A song whose track reads as something else still has its beat grid
  // once its beats were marked. A click track: an import hears a song as one.
  await check("21 the Beat grid stays with a marked song", async () => {
    await fresh();
    const id = await page.evaluate(async () => {
      const ve = window.videoEditor;
      const [m] = await window.__import("onset-120.m4a");
      window.__add(m, 0);
      const c = window.__clips()[0];
      ve.exec("update_track", { track_id: c.track, role: "ambience" });
      ve.select([c.id]);
      return c.id;
    });
    const section = page.getByRole("region", { name: "Inspector" }).getByText("Beat grid", { exact: true });
    await wait(300);
    const before = await section.count();
    await page.evaluate((id) => window.videoEditor.ai.markBeats(id), id);
    await wait(300);
    const after = await section.count();
    await shot("21-beat-grid");
    return { ok: before === 0 && after === 1, before, after, markers: await page.evaluate(() => window.videoEditor.project().markers.length) };
  });

  // 22. Four controls that did not look like the app's.
  await check("22 styling", async () => {
    await fresh();
    const [id] = await twoShots();
    await tab("Media");
    const card = page.locator(".media-card").first();
    await card.hover();
    const box = await card.locator('input[type="checkbox"]').boundingBox(), badge = await card.locator(".badge-added").boundingBox();
    const apart = box.x + box.width <= badge.x || badge.x + badge.width <= box.x || box.y + box.height <= badge.y || badge.y + badge.height <= box.y;
    await shot("22-media");
    await page.evaluate((id) => window.videoEditor.select([id]), id);
    const inspector = page.getByRole("region", { name: "Inspector" });
    await inspector.getByRole("tab", { name: "Adjust", exact: true }).click();
    const strength = inspector.getByLabel("Match strength");
    if (!(await strength.count())) await inspector.getByRole("button", { name: "Match color" }).first().click();
    await strength.scrollIntoViewIfNeeded();
    const slider = await strength.evaluate((e) => ({ look: getComputedStyle(e).appearance, className: e.className }));
    await shot("22-match");
    await tab("AI tools");
    const media = page.getByLabel("Highlight media");
    await media.scrollIntoViewIfNeeded();
    const fields = await page.locator(".ai-highlights select, .ai-highlights input[type=number]").evaluateAll((all) => all.map((e) => e.classList.contains("field")));
    await shot("22-highlights");
    await tab("Layouts");
    const pad = await page.locator(".lib-body h3", { hasText: "Layouts" }).evaluate((e) => e.getBoundingClientRect().left - e.closest(".lib-body").getBoundingClientRect().left);
    await shot("22-layouts");
    return { ok: apart && slider.look === "none" && fields.length === 4 && fields.every(Boolean) && pad >= 10, apart, slider, fields, pad };
  });

  return { ok: Object.values(details).every((d) => d.ok), details };
};
