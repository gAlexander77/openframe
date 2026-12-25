// Edit styles and the one-call tools (ADR-158). Only Whisper is stubbed:
// framing, cuts, captions, music, levels and the check are real. A person
// makes a short in the Styles tab and tries another style on it; an agent
// lands a cutaway on a spoken phrase and builds a video from a plan.
async (page) => {
  page.setDefaultTimeout(120000);
  const fs = await import("node:fs");
  // talk-gaps.mp4: 1.6 s of sound every 3 s, here four sentences.
  await page.route("**/asr.worker.ts*", (route) => route.fulfill({ contentType: "text/javascript", body: `
    self.onmessage = ({ data: m }) => {
      if (m.type === "load") return postMessage({ id: m.id, type: "ready" });
      const said = [["Nobody", 0.1], ["tells", 0.5], ["you", 0.8], ["this.", 1.1], ["It", 3.05], ["costs", 3.3], ["ninety", 3.7], ["percent.", 4.1], ["The", 6.05], ["old", 6.3], ["factory", 6.6], ["closed.", 7.1], ["Never", 9.1], ["look", 9.5], ["back.", 9.9]];
      const words = said.map(([text, start], i) => ({ text: " " + text, start, end: Math.min(start + 0.45, said[i + 1]?.[1] ?? 99) }));
      postMessage({ id: m.id, type: "words", words });
    };` }));
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const details = {};
  const read = () => page.evaluate(() => {
    const p = window.videoEditor.project(), clips = p.tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.name, main: !!t.main })));
    const end = Math.max(0, ...clips.map((c) => c.start + c.duration));
    return { width: p.width, height: p.height, seconds: (end * p.fps.den) / p.fps.num, style: p.autoEdit?.style, styled: p.autoEdit?.clips ?? [], ids: clips.map((c) => c.id), main: clips.filter((c) => c.main).length, punched: clips.filter((c) => c.punch).length, captions: clips.filter((c) => c.caption).map((c) => c.text), titles: clips.filter((c) => c.type === "text" && !c.caption).map((c) => c.text), adjust: clips.filter((c) => c.type === "adjustment").length, music: clips.filter((c) => c.track === "Music").length, look: clips.find((c) => c.caption)?.style.highlightStyle };
  });
  const settled = (style) => page.waitForFunction((s) => window.videoEditor.project().autoEdit?.style === s && [...document.querySelectorAll(".styles-tab button")].some((b) => b.textContent.includes("Apply to timeline") && !b.disabled), style, { timeout: 120000 });
  const shot = async (name) => { fs.mkdirSync("scripts/drive/shots/", { recursive: true }); await page.screenshot({ path: `scripts/drive/shots/${name}.png` }); };

  // ---- by hand: a short from a recording
  await page.evaluate(() => window.videoEditor.import([{ name: "talk.mp4", src: location.origin + "/fixtures/media/talk-gaps.mp4" }]));
  await page.getByRole("tab", { name: "Styles", exact: true }).or(page.locator(".lib-tab", { hasText: "Styles" })).first().click();
  const tab = page.locator(".styles-tab");
  details.empty = { ok: await tab.getByRole("button", { name: "Apply to timeline" }).isDisabled() };
  await tab.getByLabel("Opening title").fill("Nobody tells you this");
  await tab.getByRole("button", { name: "Bold punch" }).click();
  await shot("styles-tab");
  await tab.getByRole("button", { name: "Make a short" }).click();
  await settled("boldPunch");
  const bold = await read();
  details.short = { ok: bold.width === 1080 && bold.height === 1920 && bold.seconds > 5 && bold.seconds < 9 && bold.main >= 4 && bold.punched > 0 && bold.adjust === 1 && bold.music === 1 && bold.titles.includes("Nobody tells you this") && bold.captions.join(" ").toLowerCase().includes("ninety") && bold.look === "pop", ...bold, ids: undefined, styled: bold.styled.length };
  await shot("styles-short");

  // ---- while one is made the editor and agents wait; canceled, nothing changed
  const doc = () => page.evaluate(() => JSON.stringify(window.videoEditor.project().tracks));
  const was = await doc();
  await tab.getByRole("button", { name: "Quiet word" }).click();
  await tab.getByRole("button", { name: "Apply to timeline" }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor();
  const told = await page.evaluate(async () => (await window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_text", arguments: { text: "x", start: 0, duration: 1 } } })).result);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  const stayed = await dialog.isVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "hidden" });
  details.canceled = { ok: stayed && !!told.isError && told.content[0].text.includes("still at work") && (await doc()) === was, stayed, told: told.content[0].text.slice(0, 80) };

  // ---- another style takes the place of the first; one undo brings it back
  await tab.getByRole("button", { name: "Moving pill" }).click();
  await tab.getByRole("button", { name: "Apply to timeline" }).click();
  await settled("pill");
  const pill = await read();
  details.restyle = { ok: pill.look === "pill" && pill.music === 1 && pill.adjust === 1 && pill.titles.filter((t) => t === "Nobody tells you this").length === 1 && !bold.styled.some((id) => pill.ids.includes(id)) && Math.abs(pill.seconds - bold.seconds) < 0.2, seconds: pill.seconds, left: bold.styled.filter((id) => pill.ids.includes(id)) };
  await page.evaluate(() => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "undo", arguments: {} } }));
  const back = await read();
  details.undo = { ok: back.style === "boldPunch" && back.ids.sort().join() === bold.ids.sort().join() };

  // ---- by an agent
  Object.assign(details, await page.evaluate(async () => {
    const send = (name, args) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    const call = async (name, args) => {
      let r = await send(name, args), a = JSON.parse(r.result.isError ? JSON.stringify({ error: r.result.content[0].text }) : r.result.content[0].text);
      const id = a.job_id;
      while (a.state === "running") a = JSON.parse((await send("job_status", { job_id: id, wait: 20 })).result.content[0].text);
      return { ...(id ? (a.result ?? a) : a), pictures: r.result.content.filter((c) => c.type === "image").length };
    };
    const out = {}, clips = () => window.videoEditor.project().tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.name })));
    const fps = window.videoEditor.project().fps, sec = (f) => (f * fps.den) / fps.num;
    const [b] = await window.videoEditor.import([{ name: "shots.mp4", src: location.origin + "/fixtures/media/three-shots.mp4" }]);
    // A song of the user's own: asked for other music, it is muted and kept.
    const [song] = await window.videoEditor.import([{ name: "song.mp3", src: location.origin + "/fixtures/media/music-30s.mp3" }]);
    // A tune on one sine wave: import leaves its role unset, so say it.
    window.videoEditor.exec("add_track", { kind: "audio", name: "Music", role: "music" });
    window.videoEditor.exec("add_media_clip", { asset_id: song.id, track_id: window.videoEditor.project().tracks.find((t) => t.name === "Music").id, start: 0, duration: 5 });
    const cued = await call("apply_edit_style", { style: "clean", music: { style: "lofi" }, cues: [{ phrase: "the OLD factory", asset_id: b.id }, { phrase: "nobody said this", text: "No" }] });
    const cut = clips().find((c) => c.track === "Cutaways"), word = clips().find((c) => c.caption && /old|factory/i.test(c.text));
    // The word's own time inside its caption.
    const at = word.start + (word.wordTimes?.[word.text.toLowerCase().split(/\s+/).indexOf("the")] ?? 0);
    out.cue = { ok: !!cut && sec(at - cut.start) >= 0 && sec(at - cut.start) <= 0.3 && cut.volume === 0 && cued.notes.some((n) => n.includes("nobody said this")), before: cut && sec(at - cut.start), notes: cued.notes, error: cued.error };
    const beds = window.videoEditor.project().tracks.filter((t) => t.kind === "audio" && t.clips.some((c) => c.duration > 60) && t.name !== "SFX");
    const own = beds.find((t) => t.clips.some((c) => c.assetId === song.id));
    out.one_song = { ok: own?.muted === true && beds.some((t) => t !== own && !t.muted) && cued.notes.some((n) => n.includes("muted, not deleted")), beds: beds.map((t) => [t.name, !!t.muted, t.clips.length]) };
    // Two at once run one after the other: the second takes the first's place.
    const both = await Promise.all([call("apply_edit_style", { style: "clean", music: false }), call("apply_edit_style", { style: "quiet", music: false })]);
    const looks = new Set(clips().filter((c) => c.caption).map((c) => c.style.font));
    out.in_turn = { ok: both.every((x) => !x.error) && looks.size === 1 && clips().filter((c) => c.type === "adjustment").length === 1, errors: both.map((x) => x.error), looks: [...looks] };
    const bad = await call("build_video", { dry_run: true, shots: [{ color: "#000000" }, { in: 3 }, { asset_id: "nope", beats: 2, duration: 1 }] });
    out.plan_checked = { ok: bad.ok === false && bad.problems.some((x) => x.startsWith("shots[1]")) && bad.problems.filter((x) => x.startsWith("shots[2]")).length >= 2, problems: bad.problems };
    const made = await call("build_video", { name: "Plan", style: "clean", captions: false, shots: [{ asset_id: b.id, duration: 1.5, title: "One" }, { asset_id: b.id, in: 1, duration: 1.5, transition: "dissolve" }, { color: "#203040", duration: 2, title: "The end" }] });
    const p = window.videoEditor.project(), main = p.tracks.find((t) => t.main).clips;
    out.built = { ok: p.name === "Plan" && p.width === 1080 && main.length === 3 && !!main[0].transitionOut && Math.abs(made.seconds - 5) < 0.1 && made.shots?.length === 3 && clips().some((c) => c.text === "The end"), shots: made.shots, notes: made.notes, findings: made.findings, error: made.error };
    return out;
  }));
  return { ok: Object.values(details).every((d) => d.ok), details };
};
