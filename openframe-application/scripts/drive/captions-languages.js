// Captions of another language (ADR-188): "Detect automatically" writes what was
// said in the language it was said in, and Translate to English writes English.
// Takes one Spanish sentence of FLEURS (Google, CC BY 4.0), read from the start
// of its archive, and the 77 MB model for any language: needs the internet.
async (page) => {
  const fs = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { createGunzip } = await import("node:zlib");
  const dir = "scratch/captions-languages", file = `${dir}/es.wav`;
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    const stop = new AbortController();
    const body = Readable.fromWeb((await fetch("https://huggingface.co/datasets/google/fleurs/resolve/main/data/es_419/audio/dev.tar.gz", { signal: stop.signal })).body);
    const tar = body.on("error", () => {}).pipe(createGunzip()).on("error", () => {});
    // The first file in the archive: a 512-byte header with its name and size, then its bytes.
    let buf = Buffer.alloc(0);
    for await (const part of tar) {
      buf = Buffer.concat([buf, part]);
      while (buf.length >= 512) {
        const size = parseInt(buf.toString("latin1", 124, 135), 8) || 0;
        if (buf.length < 512 + size) break;
        if (size && buf.toString("latin1", 0, 100).includes(".wav")) { fs.writeFileSync(file, buf.subarray(512, 512 + size)); break; }
        buf = buf.subarray(512 + Math.ceil(size / 512) * 512);
      }
      if (fs.existsSync(file)) break;
    }
    stop.abort();
  }

  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  await page.evaluate(async () => {
    const [a] = await window.videoEditor.import([{ name: "es.wav", src: `${location.origin}/scratch/captions-languages/es.wav` }]);
    window.videoEditor.exec("add_media_clip", { asset_id: a.id, start: 0 });
  });
  const captions = () => page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips).filter((c) => c.type === "text" && c.caption).sort((a, b) => a.start - b.start).map((c) => c.text).join(" "));
  const details = {};
  // Common words tell the two apart, whatever else is misheard.
  const spanish = (t) => (t.toLowerCase().match(/\b(el|la|los|las|de|que|en|un|una|y)\b/g) ?? []).length, english = (t) => (t.toLowerCase().match(/\b(the|of|that|and|in|a|to|is|was)\b/g) ?? []).length;

  await page.getByRole("tab", { name: "Captions" }).or(page.getByRole("button", { name: "Captions", exact: true })).first().click();
  const offered = () => page.getByLabel("Translate to English").count();
  const none = await offered();
  await page.getByLabel("Spoken language").selectOption({ label: "Detect automatically" });
  const some = await offered();
  await page.getByLabel("Accuracy").selectOption("onnx-community/whisper-base_timestamped");
  await page.getByRole("button", { name: "Generate captions" }).click();
  await page.waitForFunction(() => window.videoEditor.project().tracks.some((t) => t.clips.some((c) => c.caption)), null, { timeout: 300000 });
  const said = await captions();
  details.saidAsSpoken = { ok: spanish(said) >= 2 && english(said) <= 1, said };
  // Edit by transcript listens for the same language, and an agent can ask for it by ear.
  await page.evaluate(() => window.videoEditor.select([window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.type === "audio").id]));
  await page.getByRole("button", { name: /^Transcribe/ }).click();
  await page.locator(".transcript").waitFor({ timeout: 300000 });
  const transcript = (await page.locator(".transcript").innerText()).replace(/\s+/g, " ");
  const asked = await page.evaluate(async () => { const c = window.videoEditor.project().tracks.flatMap((t) => t.clips).find((x) => x.type === "audio"); return window.videoEditor.ai.clipTranscript(c.id, { language: "auto" }); });
  details.transcript = { ok: spanish(transcript) >= 2 && asked.language === "es" && asked.cached, transcript, language: asked.language, cached: asked.cached };
  // Translating is offered where there is something to translate, and says what it is worth.
  await page.getByLabel("Translate to English").click();
  const models = await page.getByLabel("Accuracy").locator("option").allTextContents();
  details.translateOffered = { ok: none === 0 && some === 1 && models.length === 1 && /Accurate/.test(models[0]) && (await page.getByText("A first draft: read it before you publish.").count()) === 1, none, some, models };
  await page.screenshot({ path: "__REPO__/scratch/captions-languages.png" });

  const answer = await page.evaluate(() => window.videoEditor.ai.autoCaptions("", { translate: true, model: "onnx-community/whisper-base_timestamped" }));
  const got = await captions();
  details.translated = { ok: english(got) >= 2 && spanish(got) <= 1 && answer.count > 0, got };
  // Nobody speaks: made rain has no words in any language, and no job fails.
  await page.evaluate(async () => {
    const v = window.videoEditor;
    v.exec("delete_clips", { clip_ids: v.project().tracks.flatMap((t) => t.clips).map((c) => c.id) });
    await v.ai.addAmbience({ name: "rain", start: 0, length: 20 });
  });
  const rain = await page.evaluate(async () => { const c = window.videoEditor.project().tracks.flatMap((t) => t.clips).find((x) => x.type === "audio"); return window.videoEditor.ai.clipTranscript(c.id, { language: "auto" }); });
  details.nobodySpeaks = { ok: rain.words.length === 0, words: rain.words.map((w) => w.text) };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
