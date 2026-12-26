// Reduce noise drive: the AI tools card cleans a selected audio clip
// (it then plays "<name> (noise reduced).wav", same place and length), and
// a video clip (its sound is extracted to an audio clip that plays the
// cleaned copy, the picture's own sound muted, its EQ, filter, pitch and fade
// kept, and which moves with the picture). Each is one undo step.
// Then the voice model (ADR-184) on real sound: speech under noise that
// changes, in stereo at 44.1 kHz and longer than one block, comes back on the
// same samples and much nearer the clean speech, also from a film's center
// channel and under noise that is wide and louder; the voice can go instead,
// and an agent that does not ask for that keeps it whatever the card says;
// music says that no voice was found; a failed or damaged download and a
// cancel change nothing, "Hiss, hum" works without the model, and the rest
// works offline once it is there. It downloads the model (9 MB) twice. The signal code is unit-tested
// (src/lib/analysis/denoise.test.ts, voice.test.ts).
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const ids = await page.evaluate(async () => {
    const api = window.videoEditor;
    const [wav, vid] = await api.import([
      { name: "voice-8s.wav", src: location.origin + "/fixtures/media/voice-8s.wav" },
      { name: "talk-gaps.mp4", src: location.origin + "/fixtures/media/talk-gaps.mp4" },
    ]);
    api.exec("add_media_clip", { asset_id: vid.id, start: 0, duration: 4 });
    api.exec("add_media_clip", { asset_id: wav.id, start: 1, in: 1, duration: 3 });
    const clips = api.describe().tracks.flatMap((t) => t.clips);
    return { audio: clips.find((c) => c.type === "audio").id, video: clips.find((c) => c.type === "video").id };
  });
  const clips = () => page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips));
  const asset = (id) => page.evaluate((id) => window.videoEditor.project().assets.find((a) => a.id === id), id);
  const details = {};

  await page.evaluate((id) => window.videoEditor.select([id]), ids.audio);
  await page.getByRole("tab", { name: "AI tools" }).click().catch(() => page.evaluate(() => window.videoEditor.state && null));
  const before = (await clips()).find((c) => c.id === ids.audio);
  await page.evaluate((id) => window.videoEditor.ai.reduceNoise(id), ids.audio);
  const after = (await clips()).find((c) => c.id === ids.audio);
  const a = await asset(after.assetId);
  details.audio = { ok: a.name === "voice-8s (noise reduced).wav" && after.start === before.start && after.duration === before.duration && after.in === 0 && Math.abs(a.duration - 3) < 0.05, name: a.name, duration: a.duration };
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.audioUndo = { ok: (await clips()).find((c) => c.id === ids.audio).assetId === before.assetId };

  const soundOf = ({ volume, eq, pitch, highpass, fadeIn, fadeInCurve, duration }) => JSON.stringify({ volume, eq, pitch, highpass, fadeIn, fadeInCurve, duration });
  await page.evaluate((id) => {
    const { exec, action } = window.videoEditor;
    exec("set_param", { clip_ids: [id], path: "eq.low", value: 4 });
    exec("set_pitch", { clip_ids: [id], semitones: 2 });
    exec("set_audio_filter", { clip_ids: [id], type: "highpass", cutoff: 90 });
    exec("set_fades", { clip_ids: [id], fade_in: 0.5, curve_in: "sCurve" });
    action("toggleMagnet");
  }, ids.video);
  const n0 = (await clips()).length;
  const r = await page.evaluate((id) => window.videoEditor.ai.reduceNoise(id), ids.video);
  const now = await clips();
  const video = now.find((c) => c.id === ids.video);
  const sound = now.find((c) => c.id === r.clipId);
  details.video = { ok: now.length === n0 + 1 && video.muted && sound.type === "audio" && sound.start === video.start && sound.duration === video.duration && (await asset(sound.assetId)).name === "talk-gaps (noise reduced).wav" };
  details.settingsKept = { ok: soundOf(sound) === soundOf(video) && sound.eq?.low === 4 && sound.fadeInCurve === "sCurve", before: soundOf(video), after: soundOf(sound) };
  await page.evaluate(() => window.videoEditor.select([]));
  const box = await page.locator(`[data-clip="${ids.video}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 7);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + 7, { steps: 8 });
  await page.mouse.up();
  const moved = await clips(), at = (id) => moved.find((c) => c.id === id).start;
  details.movesWithPicture = { ok: at(ids.video) > 0 && at(r.clipId) === at(ids.video), picture: at(ids.video), sound: at(r.clipId) };
  await page.screenshot({ path: "scripts/drive/shots/reduce-noise-moved.png" });
  await page.evaluate(() => window.videoEditor.action("undo"));
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.videoUndo = { ok: (await clips()).length === n0 && !(await clips()).find((c) => c.id === ids.video).muted };
  // ---- the blocks a long clip is read in are the clip, for every codec --------
  details.blocks = await page.evaluate(async () => {
    const { decodePcm, pcmBlocks } = await import("/src/engine/analyze.ts");
    const names = ["onset-120.wav", "onset-120.mp3", "onset-120.m4a"];
    const out = {};
    for (const a of await window.videoEditor.import(names.map((n) => ({ name: n, src: `${location.origin}/fixtures/media/${n}` })))) {
      const whole = await decodePcm(a, 0.3, 9.7);
      let at = 0, off = 0, blocks = 0;
      for await (const b of pcmBlocks(a, 0.3, 9.7, 1.7)) {
        if (b.first !== at || b.total !== whole.total) off++;
        b.channels.forEach((c, i) => c.forEach((v, k) => v !== whole.channels[i][at + k] && off++));
        at += b.channels[0].length;
        blocks++;
      }
      out[a.name] = { samples: at, whole: whole.channels[0].length, off, blocks };
    }
    return { ok: Object.values(out).every((o) => o.samples === o.whole && !o.off && o.blocks === 6), ...out };
  });

  // ---- speech under noise that changes ------------------------------------------
  const noisy = await page.evaluate(async () => {
    const rate = 44100;
    const speech = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await (await fetch("/fixtures/media/speech-test.wav")).arrayBuffer());
    const said = speech.getChannelData(0), n = said.length * 4;
    const clean = Float32Array.from({ length: n }, (_, i) => said[i % said.length] * 0.5);
    // Clatter: short bursts of noise, each its own pitch and loudness, over a hum that wanders.
    let seed = 7, low = 0, a = 0.2, loud = 0;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const noise = Float32Array.from({ length: n }, (_, i) => {
      if (i % 5000 === 0) (a = 0.05 + random() * 0.5), (loud = random() ** 2 * 0.35);
      low += a * (random() * 2 - 1 - low);
      return low * loud * Math.exp(-(i % 5000) / 2500) + 0.03 * Math.sin((2 * Math.PI * 130 * i) / rate + 8 * Math.sin((2 * Math.PI * 0.4 * i) / rate));
    });
    const { encodeWav } = await import("/src/lib/wav.ts");
    const sides = [clean.map((v, i) => v + noise[i]), clean.map((v, i) => 0.5 * v + noise[i])];
    window.__clean = clean;
    window.__noisy = sides;
    const { adoptAndImport } = await import("/src/state/media.ts");
    const [asset] = await adoptAndImport([new File([encodeWav(sides, rate)], "noisy.wav", { type: "audio/wav" })]);
    window.videoEditor.exec("add_media_clip", { asset_id: asset.id, start: 20 });
    return window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === asset.id).id;
  });
  const run = (id, options) =>
    page.evaluate(async ([id, options]) => {
      const started = performance.now();
      const answer = await window.videoEditor.ai.reduceNoise(id, options).catch((e) => ({ error: e.message }));
      return { ...answer, seconds: (performance.now() - started) / 1000 };
    }, [id, options]);
  const same = async () => (await asset((await clips()).find((c) => c.id === noisy).assetId)).name === "noisy.wav";
  const hf = /^https:\/\/([\w-]+\.)*(huggingface\.co|hf\.co)\//;
  const context = page.context();
  // The first runs above brought the model: forget it, in the cache and,
  // by a run that does not need it, in the worker.
  await page.evaluate(() => caches.delete("voice-model"));
  await run(ids.audio, { remove: "steady" });
  await page.evaluate(() => window.videoEditor.action("undo"));
  await context.route(hf, (route) => route.abort("internetdisconnected"));
  const offline = await run(noisy, {});
  details.noInternet = { ok: /Couldn't download the voice model \(9 MB\).*hiss and hum needs no download/.test(offline.error ?? "") && (await same()), ...offline };
  const steady = await run(noisy, { remove: "steady" });
  details.steadyOffline = { ok: !steady.error && !(await same()), ...steady };
  await page.evaluate(() => window.videoEditor.action("undo"));
  await context.unroute(hf);
  await context.route(hf, (route) => route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: Buffer.alloc(5000) }));
  const damaged = await run(noisy, {});
  details.damaged = { ok: /Couldn't download the voice model/.test(damaged.error ?? "") && (await same()), ...damaged };
  await context.unroute(hf);

  // Through the card, with the model's download shown.
  await page.evaluate((id) => window.videoEditor.select([id]), noisy);
  await page.getByRole("tab", { name: "AI tools" }).click();
  const card = page.locator(".ai-denoise");
  await card.getByRole("button", { name: "Reduce noise settings" }).click();
  await card.evaluate((c) => c.scrollIntoView({ block: "start" }));
  const choices = page.getByRole("radiogroup", { name: "Take out" }).getByRole("radio");
  details.card = { choices: await choices.allInnerTexts(), chosen: await choices.evaluateAll((r) => r.filter((x) => x.getAttribute("aria-checked") === "true").map((x) => x.textContent)) };
  details.card.ok = details.card.choices.join("|") === "Background|Voice|Hiss, hum" && details.card.chosen.join() === "Background";
  await page.waitForTimeout(500);
  await page.screenshot({ path: "scripts/drive/shots/reduce-noise-card.png" });
  await page.getByRole("radio", { name: "Strong" }).click();
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: "Reduce", exact: true }).click();
  await page.waitForFunction((id) => {
    const p = window.videoEditor.project(), clip = p.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
    return p.assets.find((a) => a.id === clip.assetId).name !== "noisy.wav";
  }, noisy, { timeout: 120_000 });
  const byCard = (await clips()).find((c) => c.id === noisy).assetId;

  const score = (assetId) =>
    page.evaluate(async (assetId) => {
      const { decodePcm } = await import("/src/engine/analyze.ts");
      const a = window.videoEditor.project().assets.find((x) => x.id === assetId);
      const { channels } = await decodePcm(a, 0, a.duration);
      const clean = window.__clean, n = Math.min(clean.length, channels[0].length);
      const sdr = (y, lag = 0) => {
        let sy = 0, ss = 0;
        for (let i = 0; i < n; i++) (sy += clean[i] * (y[i + lag] ?? 0)), (ss += clean[i] ** 2);
        const g = sy / ss;
        let e = 0;
        for (let i = 0; i < n; i++) e += ((y[i + lag] ?? 0) - g * clean[i]) ** 2;
        return { db: 10 * Math.log10((g * g * ss) / e), gain: g };
      };
      const lags = Array.from({ length: 11 }, (_, i) => i - 5);
      const round = (x) => Math.round(x * 100) / 100;
      return {
        samples: channels[0].length, expected: window.__noisy[0].length,
        before: window.__noisy.map((y) => round(sdr(y).db)), after: channels.map((y) => round(sdr(y).db)), gain: channels.map((y) => round(sdr(y).gain)),
        lag: channels.map((y) => lags.reduce((b, l) => (sdr(y, l).db > sdr(y, b).db ? l : b), 0)),
      };
    }, assetId);
  const s = await score(byCard);
  // The clip is a whole number of frames, so its last one may run on.
  details.cleaned = { ok: s.samples >= s.expected && s.samples - s.expected < 44100 / 30 && s.lag.every((l) => l === 0) && s.after.every((d, i) => d > s.before[i] + 4), ...s };
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.cleanedUndo = { ok: await same() };

  // ---- offline, with the model kept from before (and out of the worker) ------------
  await context.route(hf, (route) => route.abort("internetdisconnected"));
  await run(ids.audio, { remove: "steady" });
  await page.evaluate(() => window.videoEditor.action("undo"));
  const cached = await run(noisy, {});
  details.cachedOffline = { ok: !cached.error && cached.removed === "background" && (await score(cached.assetId)).after.every((d, i) => d > s.before[i] + 3), ...cached };
  await page.evaluate(() => window.videoEditor.action("undo"));
  await context.unroute(hf);

  // ---- cancel -------------------------------------------------------------------
  const canceled = run(noisy, { strength: 1 });
  await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => /Reducing noise|voice model/.test(t.textContent)));
  await page.locator(".toast", { hasText: /Reducing noise|voice model/ }).getByRole("button", { name: "Cancel" }).click();
  details.cancel = { ok: !!(await canceled).error && (await same()) };

  const gone = await run(noisy, { remove: "voice", strength: 1 });
  const g = await score(gone.assetId);
  details.voiceRemoved = { ok: g.gain[0] < 0.3 && /voice removed/.test((await asset(gone.assetId)).name), gain: g.gain };
  await page.evaluate(() => window.videoEditor.action("undo"));
  const again = await run(noisy, { remove: "voice", strength: 0 });
  // Strength 0 is the sound itself, to the 16 bits it is written in.
  details.untouched = await page.evaluate(async (id) => {
    const { decodePcm } = await import("/src/engine/analyze.ts");
    const a = window.videoEditor.project().assets.find((x) => x.id === id);
    const { channels } = await decodePcm(a, 0, a.duration);
    const worst = Math.max(...channels.map((c, k) => window.__noisy[k].reduce((m, v, i) => Math.max(m, Math.abs(v - c[i])), 0)));
    return { ok: worst < 3 / 32768, worst };
  }, again.assetId);
  await page.evaluate(() => window.videoEditor.action("undo"));

  // ---- sound with nobody speaking --------------------------------------------------
  const music = await page.evaluate(async () => {
    const [a] = await window.videoEditor.import([{ name: "beat.wav", src: location.origin + "/fixtures/media/onset-120.wav" }]);
    window.videoEditor.exec("add_media_clip", { asset_id: a.id, start: 60 });
    return window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === a.id).id;
  });
  const agent = (clip_id, more) =>
    page.evaluate(async (args) => {
      const answer = await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "clean_up_clip", arguments: { fix: "noise", ...args } } });
      return JSON.parse(answer.result.content.at(-1).text);
    }, { clip_id, ...more });
  // With a call from before there was a choice.
  const none = await agent(music, { strength: 0.75 });
  details.noVoice = { ok: /Hardly any voice/.test(none.note ?? ""), ...none };
  await page.screenshot({ path: "scripts/drive/shots/reduce-noise-none.png" });

  // ---- an agent beside a card set to take the voice out ------------------------------
  await page.evaluate((id) => window.videoEditor.select([id]), noisy);
  await card.getByRole("button", { name: "Reduce noise settings" }).click();
  await page.getByRole("radio", { name: "Voice", exact: true }).click();
  await page.keyboard.press("Escape");
  const plain = await agent(noisy, { strength: 1 });
  const kept = await score(plain.asset_id);
  await page.evaluate(() => window.videoEditor.action("undo"));
  const asked = await agent(noisy, { strength: 1, remove: "voice" });
  const taken = await score(asked.asset_id);
  await page.evaluate(() => window.videoEditor.action("undo"));
  details.agent = { ok: plain.removed === "background" && kept.gain[0] > 0.8 && asked.removed === "voice" && taken.gain[0] < 0.3, plain, asked, kept: kept.gain, taken: taken.gain };

  // ---- a film's six channels, and a wide noise louder than the voice in the middle ---
  const made = await page.evaluate(async () => {
    const { encodeWav } = await import("/src/lib/wav.ts");
    const { adoptAndImport } = await import("/src/state/media.ts");
    const clean = window.__clean, noise = window.__noisy[0].map((v, i) => v - clean[i]), power = (x) => x.reduce((a, v) => a + v * v, 0);
    // 1 dB over the voice.
    const level = Math.sqrt(power(clean) / power(noise)) * 1.122 * 0.4;
    const wide = noise.map((v) => v * level), quiet = clean.map((v) => v * 0.4), none = new Float32Array(clean.length);
    const files = { film: [noise.map((v) => v * 0.3), noise.map((v) => v * 0.3), quiet, none, none, none], wide: [quiet.map((v, i) => v + wide[i]), quiet.map((v, i) => v - wide[i])] };
    // Six channels read as the browser plays them.
    const { decodePcm } = await import("/src/engine/analyze.ts");
    const six = [1, 2, 3, 4, 5, 6].map((d) => clean.map((v, i) => clean[(i * d) % clean.length] / 4)), ctx = new OfflineAudioContext(2, clean.length, 44100), from = ctx.createBufferSource();
    from.buffer = ctx.createBuffer(6, clean.length, 44100);
    six.forEach((x, ch) => from.buffer.copyToChannel(x, ch));
    from.connect(ctx.destination);
    from.start();
    const played = await ctx.startRendering();
    const [sixFile] = await adoptAndImport([new File([encodeWav(six, 44100)], "six.wav", { type: "audio/wav" })]);
    const read = await decodePcm(sixFile, 0, sixFile.duration);
    const out = { fold: Math.max(...read.channels.map((x, ch) => { const y = played.getChannelData(ch); return x.reduce((m, v, i) => Math.max(m, Math.abs(v - y[i])), 0); })) };
    for (const [name, sides] of Object.entries(files)) {
      const [a] = await adoptAndImport([new File([encodeWav(sides, 44100)], `${name}.wav`, { type: "audio/wav" })]);
      window.videoEditor.exec("add_media_clip", { asset_id: a.id, start: 120 });
      out[name] = window.videoEditor.project().tracks.flatMap((t) => t.clips).find((c) => c.assetId === a.id).id;
    }
    return out;
  });
  details.foldsAsPlayed = { ok: made.fold < 1e-3, furthest: made.fold };
  // The voice went in at 0.4: whole in a wide pair, 3 dB down in each side of a fold.
  for (const [name, whole] of [["film", 0.4 * Math.SQRT1_2], ["wide", 0.4]]) {
    const answer = await agent(made[name], { strength: 1 });
    const { gain, after } = await score(answer.asset_id);
    details[name] = { ok: !answer.note && gain.every((g) => g > 0.8 * whole), share: gain.map((g) => g / whole), after, ...answer };
  }
  return { ok: Object.values(details).every((d) => d.ok), details };
};
