// Timeline thumbnails and waveforms (engine/thumbs.ts) stay out of the way.
// Two 4K files decoding beside the viewer took a third of its frames, for
// minutes, every time a project opened. So: a file imported while something
// plays decodes nothing until it stops; a project opened again after the
// page went decodes nothing at all, its strips and waveforms were kept; and
// the strips of a project with many files all stay, each with fewer
// pictures, instead of dropping each other.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  const details = {};
  // Every picture and sound decoded from here on, whoever asks. The viewer
  // asks for none: only a color is on the timeline.
  const count = () => page.evaluate(() => {
    window.__decoded = 0;
    for (const D of [VideoDecoder, AudioDecoder]) {
      const was = D.prototype.decode;
      D.prototype.decode = function (chunk) { window.__decoded++; return was.call(this, chunk); };
    }
    const loaded = performance.getEntriesByType("resource").map((e) => e.name);
    window.__mod = (path) => import(loaded.find((n) => new URL(n).pathname === path) ?? path);
  });
  const held = () => page.evaluate(async () => {
    const { thumbs } = await window.__mod("/src/engine/thumbs.ts"), { memoryOwners } = await window.__mod("/src/engine/memory.ts");
    const assets = window.videoEditor.project().assets;
    return {
      decoded: window.__decoded, jobs: memoryOwners.snapshot().thumbnail_jobs.count,
      strips: assets.map((a) => { const s = thumbs.strip(a); return s ? { step: s.step, pictures: s.frames.length, made: s.frames.filter(Boolean).length } : null; }),
      peaks: assets.map((a) => { const p = thumbs.peaks(a); return p ? Math.round(p.data.reduce((n, v) => n + v, 0) * 100) / 100 : null; }),
      posters: assets.map((a) => !!thumbs.poster(a)),
    };
  });
  const until = async (ok) => { let h; for (let i = 0; i < 600; i++) { h = await held(); if (ok(h)) return h; await page.waitForTimeout(100); } return h; };

  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await count();

  // ---- a file imported while something plays ----------------------------------------
  await page.evaluate(() => {
    const ve = window.videoEditor;
    ve.exec("add_color_clip", { color: "#203040", start: 0, duration: 60 });
    ve.seek(0);
    ve.action("playPause");
  });
  await page.waitForFunction(() => window.videoEditor.state().playing);
  await page.evaluate(() => window.videoEditor.import([{ name: "h264-1080p30.mp4", src: location.origin + "/fixtures/media/h264-1080p30.mp4" }]));
  await page.waitForTimeout(500);
  const early = await held();
  await page.waitForTimeout(2000);
  const during = await held(), playing = await page.evaluate(() => window.videoEditor.state().playing);
  details.waits = { ok: playing && during.decoded === early.decoded && !during.strips[0]?.made, playing, early: early.decoded, during: during.decoded, strip: during.strips[0] };
  await page.evaluate(() => window.videoEditor.action("playPause"));
  const after = await until((h) => h.jobs === 0 && h.strips[0]?.made);
  details.thenMade = { ok: after.strips[0]?.made === after.strips[0]?.pictures && after.posters[0] && after.peaks[0] > 0, ...after };

  // ---- the project opened again ------------------------------------------------------
  const id = await page.evaluate(async () => {
    const ve = window.videoEditor;
    ve.exec("set_project", { name: `Thumbs ${ve.project().id}` });
    ve.action("saveProject");
    for (let i = 0; i < 100; i++) {
      try {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("projects");
        if (JSON.parse(await (await (await dir.getFileHandle(`${ve.project().id}.json`)).getFile()).text()).assets.length) break;
      } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    return ve.project().id;
  });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await count();
  await page.locator(".project-card", { has: page.locator(".project-card-name", { hasText: new RegExp(`^Thumbs ${id}$`) }) }).click();
  await page.waitForFunction((id) => window.videoEditor.project().id === id, id);
  const again = await until((h) => h.jobs === 0 && h.strips[0]);
  details.kept = {
    ok: again.decoded === 0 && again.posters[0] && JSON.stringify(again.strips) === JSON.stringify(after.strips) && Math.abs(again.peaks[0] - after.peaks[0]) < 0.011,
    decoded: again.decoded, strips: again.strips, peaks: [after.peaks[0], again.peaks[0]],
  };

  // ---- more files than the budget holds in full ---------------------------------------
  const many = await page.evaluate(async () => {
    const { store } = await window.__mod("/src/state/store.ts");
    const p = store.get().project, a = p.assets[0];
    // The same file under 30 names that are one address: 8 MB each at full detail.
    const assets = Array.from({ length: 30 }, (_, i) => ({ ...a, id: `many_${i}`, name: `many ${i}`, src: `${location.origin}/fixtures/media/h264-1080p30.mp4?${i}`, duration: 60 }));
    store.edit("Many files", (q) => ({ ...q, assets: [...q.assets, ...assets] }));
    return assets.length;
  });
  const all = await until((h) => h.jobs === 0 && h.strips.every(Boolean)), more = await (await page.waitForTimeout(1500), held());
  details.allStay = { ok: all.strips.filter(Boolean).length === many + 1 && more.decoded === all.decoded && more.strips[1].pictures < 120, held: all.strips.filter(Boolean).length, first: more.strips[1], decoded: [all.decoded, more.decoded] };
  return { ok: Object.values(details).every((d) => d.ok), details };
}