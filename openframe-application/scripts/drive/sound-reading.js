// What the app hears in a new sound (ADR-165), on sounds made here:
// - an imported song (chords, bass, drums) comes in as music, a voice as
//   dialog, noise as neither, and the toast and import_media say why;
// - a song that goes from 112 to 126 BPM is read as two tempos:
//   analyze_music answers tempo_changes and a note, its beats follow both;
// - Detect beat grid keeps the longer stretch's tempo and says in a toast
//   that the tempo changes, and where.
// Screenshots go to scripts/drive/shots/.
async (page) => {
  page.setDefaultTimeout(60000);
  const details = {};
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").first().click();
  await page.locator(".timeline-panel").waitFor();
  const r = await page.evaluate(async () => {
    const ve = window.videoEditor, RATE = 22050;
    const call = async (name, args) => {
      const res = await ve.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
      if (res.result.isError) throw new Error(`${name}: ${res.result.content[0].text}`);
      return JSON.parse(res.result.content[0].text);
    };
    const { adoptAndImport } = await import("/src/state/media.ts");
    const { encodeWav } = await import("/src/lib/wav.ts");
    const bring = async (pcm, name) => (await adoptAndImport([new File([encodeWav([pcm], RATE)], name, { type: "audio/wav" })]))[0];
    // Bars of four: kick on one and three, snare on two and four, hats, a chord a bar.
    const parts = [[112, 10], [126, 16]], bars = [];
    let end = 0;
    for (const [bpm, n] of parts) for (let k = 0; k < n; k++, end += 240 / bpm) bars.push([end, 60 / bpm]);
    const pcm = new Float32Array(Math.ceil((end + 0.2) * RATE));
    const add = (at, seconds, f) => { for (let i = Math.round(at * RATE), z = Math.min(pcm.length, i + Math.round(seconds * RATE)); i < z; i++) pcm[i] += f(i / RATE - at); };
    let seed = 1;
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    bars.forEach(([at, beat], k) => {
      const root = [220, 174.61, 261.63, 196][k % 4], bar = 4 * beat;
      for (let b = 0; b < 4; b++) {
        if (b % 2) add(at + b * beat, 0.2, (u) => (0.35 * noise() + 0.2 * Math.sin(2 * Math.PI * 190 * u)) * Math.exp(-u / 0.06));
        else {
          add(at + b * beat, 0.25, (u) => 0.6 * Math.sin(2 * Math.PI * (55 * u + 3 * (1 - Math.exp(-u / 0.02)))) * Math.exp(-u / 0.07));
          add(at + b * beat, beat, (u) => 0.18 * Math.sin(Math.PI * root * u) * Math.min(1, u / 0.005, (beat - u) / 0.02));
        }
        for (const h of [0, beat / 2]) add(at + b * beat + h, 0.05, (u) => 0.12 * noise() * Math.exp(-u / 0.012));
      }
      add(at, bar, (u) => [1, 1.2, 1.5].reduce((x, m) => x + 0.05 * Math.sin(2 * Math.PI * root * m * u), 0) * Math.min(1, u / 0.03, (bar - u) / 0.03));
    });
    const song = await bring(pcm, "one.wav"), hiss = await bring(Float32Array.from({ length: 10 * RATE }, () => 0.1 * noise()), "two.wav");
    const [voice] = await call("import_media", { files: [{ src: `${location.origin}/fixtures/media/speech-test.wav`, name: "three.wav" }] });
    await call("add_media_clip", { asset_id: song.id, start: 0 });
    const clip = ve.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === song.id);
    const read = await call("analyze_music", { clip_id: clip.id });
    ve.select([clip.id]);
    return { roles: [song.role, voice.role, hiss.role ?? null], heard: voice.audio_role, read: { bpm: read.bpm, tempo_changes: read.tempo_changes, confidence: read.confidence, downbeats: read.downbeats }, change: bars[10][0], bars: bars.map((b) => b[0]), id: clip.id };
  });
  details.roles = { ok: JSON.stringify(r.roles) === '["music","dialog",null]' && /speech/.test(r.heard.reason), roles: r.roles, heard: r.heard };
  const t = r.read.tempo_changes ?? [];
  details.tempos = { ok: t.length === 2 && Math.abs(t[0].bpm - 112) < 0.6 && Math.abs(t[1].bpm - 126) < 0.6 && Math.abs(t[1].at - r.change) < 1.2 && r.read.bpm === t[1].bpm && /one tempo does not hold/.test(r.read.confidence.note), read: r.read, change: r.change };
  details.downbeats = { ok: r.bars.filter((b) => r.read.downbeats.some((d) => Math.abs(d - b) < 0.06)).length >= r.bars.length - 1 };
  await page.getByRole("button", { name: "Detect beat grid" }).click();
  const toast = page.getByText(/^Check the grid on the clip/);
  await toast.waitFor();
  const text = await toast.textContent();
  await page.screenshot({ path: "scripts/drive/shots/sound-reading-tempo.png" });
  const grid = await page.evaluate((id) => {
    const p = window.videoEditor.project(), c = p.tracks.flatMap((x) => x.clips).find((x) => x.id === id);
    return p.assets.find((a) => a.id === c.assetId).musicGrid;
  }, r.id);
  details.detect = { ok: /tempo changes \(112 BPM from 0:00, 126 from 0:2\d\)/.test(text) && Math.abs(grid.bpm - 126) < 0.2, text, grid };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
