// The ad playbook (help topic ad) run over MCP the way an agent runs it for
// an app's promo: a screen recording, the brand's own font file, a logo and
// a song given, captions, a part of the screen ringed as it is named,
// numbers that count up, an offer badge, an end card, the check, and the
// other shapes. What it holds the tools to (ADR-150, the RacePulse promo
// test):
// - import_media takes the brand's font file, and titles and captions are
//   set in the brand's two faces (the check finds none missing and no third);
// - one frame of the recording is shown large, ruled in tenths;
// - a caption drawn across the part a callout rings is said by add_callout
//   and named by check_project, and the move its fix gives clears it;
// - check_project kind ad finds no warning in what the playbook made (an
//   offer badge's tilted tag is not drawn across its badge);
// - the 9:16 and 1:1 versions draw no title across another: two counters
//   that sat side by side are stacked, the end card's parts stay apart.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const rpc = (name, args) => page.evaluate(([name, args]) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), [name, args]);
  const text = (r) => r.result.content.find((c) => c.type === "text")?.text ?? "";
  /** A tool's answer; a long tool's job is followed to its end (trap 29). */
  const call = async (name, args = {}) => {
    let r = await rpc(name, args);
    if (r.result.isError) throw new Error(`${name}: ${text(r)}`);
    let answer = JSON.parse(text(r));
    for (let i = 0; answer && answer.state === "running" && answer.job_id && i < 100; i++) {
      await page.waitForTimeout(1500);
      const s = JSON.parse(text(await rpc("job_status", { job_id: answer.job_id })));
      if (s.state === "failed") throw new Error(`${name}: ${JSON.stringify(s)}`);
      if (s.state === "done") answer = s.result;
    }
    return answer;
  };
  const details = {};
  const media = `${await page.evaluate(() => location.origin)}/fixtures/media`;

  // 2. The recording, the logo, the song and the brand's font file; the brand kit.
  const [rec, logo, song, font] = await call("import_media", {
    files: [{ src: `${media}/h264-1080p30.mp4`, name: "App recording" }, { src: `${media}/color-bars.png`, name: "Logo" }, { src: `${media}/music-30s.mp3` }, { src: `${media}/brand-font.ttf`, name: "Brand Display" }],
  });
  details.font = { ok: font.kind === "font" && font.font === "Brand Display" && rec.kind === "video" && song.role === "music", font };
  await call("set_brand", { name: "Lapwing", primary: "#E11D48", accent: "#22C55E", background: "#0B0B0F", text: "#FFFFFF", heading_font: "Brand Display", body_font: "Arial", logo: logo.id, url: "lapwing.example" });

  // 3-5. The grade first, the picture, and the lines as captions (a voiceover's, without the voice).
  await call("add_adjustment_clip", { start: 0, duration: 10 });
  const shot = (await call("add_media_clip", { asset_id: rec.id, start: 0, duration: 10, fit: "fill", volume: 0 })).added_clips[0].id;
  await call("add_captions", { captions: [{ start: 0.4, end: 3.2, text: "Live inputs on your screen." }, { start: 3.6, end: 6.6, text: "Fifteen overlays. Seven sims." }, { start: 7, end: 9.6, text: "Free, with no installer." }] });

  // One frame of the recording, large and ruled, to read a part's region off.
  const one = await rpc("preview_media", { asset_id: rec.id, times: [2], grid: true });
  const sheet = one.result.content.find((c) => c.type === "image");
  const size = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/jpeg" }));
    return { w: bmp.width, h: bmp.height };
  }, sheet.data);
  details.largeFrame = { ok: size.w >= 960 && size.w <= 1000, size };

  // The part a line names, low on the frame where captions sit: said at once, named by the check, cleared by its fix.
  const ring = await call("add_callout", { clip_id: shot, region: { x: 0.3, y: 0.8, w: 0.4, h: 0.14 }, at: 0.6, duration: 2.4 });
  const said = (ring.notes ?? []).join(" ");
  const before = await call("check_project", { kind: "ad" });
  const over = before.findings.filter((f) => f.rule === "text_over_callout");
  const y = Number(/set_caption_look y (-?[\d.]+)/.exec(over[0]?.fix ?? "")?.[1]);
  details.captionOverCallout = { ok: /is drawn across what a ring/.test(said) && over.length === 1 && Number.isFinite(y), said, over: over.map((f) => f.message), y };
  if (Number.isFinite(y)) await call("set_caption_look", { y });

  // 6, 9. Words: a hook, two numbers side by side, the offer, the end card.
  await call("add_text", { text: "See every lap", role: "headline", start: 0.2, duration: 2.2, y: -0.28, style: { stroke: { color: "#000000", width: 6 } } });
  for (const [words, to, x, start] of [["{n} OVERLAYS", 15, -0.24, 3.7], ["{n} SIMS", 7, 0.26, 4.4]])
    await call("add_counter", { text: words, from: 0, to, role: "headline", start, duration: 6.6 - start, count_seconds: 0.6, x, y: -0.3, style: { size: 110, stroke: { color: "#000000", width: 6 } } });
  await call("add_ad_element", { element: "offer_badge", headline: "FREE", subline: "No installer", start: 7, duration: 2.8 });
  await call("add_ad_element", { element: "end_card", start: 10, duration: 3, headline: "See every lap.", subline: "Telemetry overlays for sim racing", cta: "Download free" });

  // 8. The song given: read, placed, ended with the video.
  const music = (await call("add_media_clip", { asset_id: song.id, start: 0, duration: 13 })).added_clips[0].id;
  const read = await call("analyze_music", { clip_id: music });
  await call("set_fades", { clip_ids: [music], fade_out: 1.5 });
  details.music = { ok: read.bpm > 0 && read.downbeats.length > 0, bpm: read.bpm };

  // 10. The check: the brand's two faces and nothing to fix.
  const check = await call("check_project", { kind: "ad" });
  const open = check.findings.filter((f) => f.level !== "tip");
  details.check = { ok: open.length === 0 && check.summary.fonts.length === 2 && check.summary.fonts.includes("Brand Display") && check.summary.fonts.includes("Arial"), fonts: check.summary.fonts, verdict: check.verdict, findings: check.findings.map((f) => `${f.level} ${f.rule}: ${f.message}`) };

  // The other shapes: no title drawn across another in either.
  const versions = await call("export_versions", { check: true, ratios: ["9:16", "1:1"] });
  const crossed = (versions.text_overlaps ?? []).flatMap((v) => v.reports.map((r) => `${v.version}: ${r.message}`));
  details.versions = { ok: versions.versions === 2 && crossed.length === 0, crossed };

  return { ok: Object.values(details).every((d) => d.ok), details };
};
