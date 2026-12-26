// Footage searched by what is said in it (ADR-189): typed in the Media search,
// heard once, opened at the sentence, and still known when the app opens again.
// Takes the speech model the first time: needs the internet.
async (page) => {
  const details = {};
  const open = async () => {
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
    await page.evaluate(async () => {
      await window.videoEditor.import(["speech-test.wav", "h264-1080p30.mp4"].map((name) => ({ name, src: `${location.origin}/fixtures/media/${name}` })));
    });
  };
  await page.reload();
  // A clean start: heard in an earlier run, there would be nothing to listen to.
  await page.evaluate(() => new Promise((done) => { const r = indexedDB.deleteDatabase("ve.heard"); r.onsuccess = r.onerror = r.onblocked = done; }));
  await page.reload();
  await open();

  const field = () => page.getByRole("textbox", { name: "Search media", exact: true });
  const said = () => page.getByRole("region", { name: "Said in the footage" });
  const rows = () => said().locator(".shotlog-moment");
  details.quietUntilAsked = { ok: await said().count() === 0 };

  // Whatever the recording says, its own words find it.
  await field().fill("zzzz");
  const listen = said().getByRole("button", { name: /^Listen to/ });
  const offered = await listen.innerText();
  await listen.click();
  await listen.waitFor({ state: "detached", timeout: 300000 });
  const none = await said().innerText();
  details.heard = { ok: /^Listen to/.test(offered) && await rows().count() === 0 && /Not said/.test(none), offered, none };

  const { words, id } = await page.evaluate(async () => {
    const a = window.videoEditor.project().assets.find((x) => x.name.startsWith("speech-test"));
    const t = await window.videoEditor.ai.clipTranscript("", { assetId: a.id });
    return { id: a.id, words: t.words.map((w) => w.text.trim()) };
  });
  // The longest word is a rare one; its beginning is enough.
  const word = words.map((w) => w.replace(/[^\p{L}]/gu, "")).sort((a, b) => b.length - a.length)[0];
  await field().fill(word.slice(0, -1).toUpperCase());
  await rows().first().waitFor();
  const first = await rows().first().innerText();
  details.found = { ok: first.toLowerCase().includes(word.toLowerCase()) && first.includes("speech-test"), word, first };

  // It opens in the Source monitor, marked around the sentence, and stays open
  // when the file is renamed or starred while it is.
  await rows().first().click();
  const monitor = page.getByRole("dialog");
  await monitor.waitFor();
  await page.evaluate((id) => window.videoEditor.exec("rename_media", { asset_id: id, name: "speech-test two" }), id);
  await page.waitForTimeout(300);
  const stays = await monitor.count() === 1;
  await page.evaluate((id) => window.videoEditor.exec("rename_media", { asset_id: id, name: "speech-test.wav" }), id);
  const asked = await page.evaluate((query) => window.videoEditor.ai.findSpeech("", { query }), word);
  const at = asked.matches[0];
  details.opened = { ok: stays && await monitor.count() === 1 && at.asset_id === id && at.end > at.start, at, monitor: (await monitor.innerText()).replace(/\s+/g, " ").slice(0, 200) };
  await page.keyboard.press("Escape");
  await monitor.waitFor({ state: "detached" });
  details.focusBack = { ok: await page.evaluate(() => document.activeElement?.classList.contains("shotlog-moment")), on: await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)) };
  details.agentsToo = { ok: at.said.toLowerCase().includes(word.toLowerCase()) && asked.not_heard.length === 0, not_heard: asked.not_heard };

  // What a shot log shows is found from the same field (logs are the desktop
  // app's to make: this one is put there).
  const row = page.getByRole("region", { name: "Seen in the footage" }).locator(".shotlog-moment");
  await page.evaluate(async () => {
    const { installShotLogForTest } = await import(performance.getEntriesByType("resource").find((r) => r.name.includes("/src/state/shotlog.ts")).name);
    const v = window.videoEditor.project().assets.find((x) => x.hasVideo), measured = { motion: 0, luma: 0.5, loudness_db: -30, pan: null, rgb: [90, 90, 90] };
    const described = (action) => ({ shot_size: "wide", camera: "static", people: 1, on_screen_text: [], action, mood: "calm", description: action });
    installShotLogForTest(v.id, { version: 1, duration: v.duration, model: "test", measured_at: "2026-12-25", interval: 8, complete: true, silences: [], shots: [{ start: 0, end: v.duration }], moments: [
      { start: 0, end: v.duration / 2, shot: 0, frames: [0.1], measured, described: described("A person lights a lantern") },
      { start: v.duration / 2, end: v.duration, shot: 0, frames: [v.duration / 2 + 0.1], measured, described: described("The street is empty") },
    ] });
  });
  await field().fill("street");
  await row.first().waitFor();
  await field().fill("lantern");
  await row.filter({ hasText: "lantern" }).waitFor();
  details.seen = { ok: await row.count() === 1 && /lights a lantern/.test(await row.first().innerText()), text: await row.first().innerText() };

  // Another day, another project, the same recording: nothing to listen to again.
  await page.reload();
  await open();
  await field().fill(word);
  await rows().first().waitFor({ timeout: 10000 });
  details.rememberedByFile = { ok: (await rows().first().innerText()) === first && await listen.count() === 0 };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
