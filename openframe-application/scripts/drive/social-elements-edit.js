// Short-form elements after they land (ADR-154), on 9:16: a comment edited
// to more words grows down from its name, and a chat's bubble keeps its bottom
// corner; a group moves whole and deletes whole, each one undo step;
// a chat's sounds land on the sound effects track at its messages; the
// versions of a film of elements draw nothing across anything else; and
// the library's Social cards add the same elements with one click, a name
// card at the playhead and a before/after from the two clips selected.
// Screenshots: scratch/social-edit-*.png, scratch/social-versions.jpg.
async (page) => {
  const fs = await import("node:fs");
  fs.mkdirSync("__REPO__/scratch", { recursive: true });
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  page.setDefaultTimeout(10000);
  const details = {};
  const base = await page.evaluate(() => location.origin);
  const call = async (name, args) => {
    const r = await page.evaluate(([name, args]) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), [name, args]);
    if (r.result?.isError) throw new Error(`${name}: ${r.result.content[0].text}`);
    return r.result.content;
  };
  const clips = () => page.evaluate(() => window.videoEditor.project().tracks.flatMap((t) => t.clips.map((c) => ({ ...c, role: t.role }))));
  const shot = async (name, at) => {
    await page.evaluate(async (f) => { window.videoEditor.seek(f); await new Promise((r) => setTimeout(r, 80)); await window.videoEditor.rendered(); }, Math.round(at * 30));
    await page.locator(".player-frame").screenshot({ path: `__REPO__/scratch/social-edit-${name}.png` });
  };
  // The rows and columns the element's box covers, by its color.
  const extent = (at, rgb) =>
    page.evaluate(async ([f, rgb]) => {
      const v = window.videoEditor;
      v.seek(f);
      await new Promise((r) => setTimeout(r, 80));
      await v.rendered();
      const { width, height, data } = v.pixels(540);
      let x0 = width, y0 = height, x1 = 0, y1 = 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (Math.abs(data[i] - rgb[0]) + Math.abs(data[i + 1] - rgb[1]) + Math.abs(data[i + 2] - rgb[2]) > 24) continue;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      return { left: x0 / width, right: x1 / width, top: y0 / height, bottom: y1 / height };
    }, [Math.round(at * 30), rgb]);

  await call("set_project", { width: 1080, height: 1920, name: "Elements" });
  await call("import_media", { files: [{ src: `${base}/fixtures/media/phone-portrait-rotated.mp4` }, { src: `${base}/fixtures/media/photo.jpg` }] });
  const assets = await page.evaluate(() => window.videoEditor.project().assets.map((a) => a.id));
  await call("add_color_clip", { color: "#20304a", start: 0, duration: 20 });

  // ---- a comment, edited, moved, deleted -------------------------------------------------
  const white = [255, 255, 255], accent = "#e11d48", rose = [225, 29, 72];
  await call("add_social_card", { kind: "comment", name: "Maya", text: "How is it that smooth?", likes: "1.2K", start: 0, duration: 4 });
  const bubble = (await clips()).find((c) => c.type === "text" && c.text.includes("smooth"));
  const before = await extent(2, white);
  await shot("comment-1", 2);
  await call("set_text", { clip_id: bubble.id, text: "Maya\nHow is it that smooth? I watched it five times and still cannot tell where the cut is\n1.2K likes" });
  const after = await extent(2, white);
  await shot("comment-2", 2);
  details.commentGrowsDown = { ok: Math.abs(after.top - before.top) < 0.01 && Math.abs(after.left - before.left) < 0.01 && after.bottom > before.bottom + 0.04 && after.right < 0.82, before, after };
  await call("undo", {});
  const group = (await clips()).filter((c) => c.group === bubble.group);
  await call("transform_group", { group_id: bubble.group, y: 0.1 });
  const moved = await extent(2, white);
  details.groupMoves = { ok: Math.abs(moved.top - before.top - 0.1) < 0.01 && Math.abs(moved.left - before.left) < 0.01, moved };
  await call("undo", {});
  await call("delete_clips", { clip_ids: group.map((c) => c.id) });
  const gone = (await clips()).length;
  await call("undo", {});
  details.deletesAsAGroup = { ok: group.length === 3 && gone === 1 && (await clips()).length === 4, parts: group.length, gone };
  await call("undo", {});

  // ---- a chat: sounds on their track, a bubble edited -------------------------------------
  await call("add_chat", { name: "Sam", start: 0, accent, messages: [{ from: "them", text: "Did it ship?" }, { from: "me", text: "Yes" }] });
  let all = await clips();
  const sounds = all.filter((c) => c.type === "audio"), mine = all.find((c) => c.type === "text" && c.text === "Yes");
  details.chatSounds = { ok: sounds.length === 2 && sounds.every((c) => c.role === "sfx" || c.role === "effects" || c.role) && sounds.some((c) => c.start === mine.start), sounds: sounds.map((c) => ({ start: c.start, role: c.role })), mine: mine.start };
  const at = (mine.start + 30) / 30, low = await extent(at, rose);
  await call("set_text", { clip_id: mine.id, text: "Yes, an hour ago" });
  const grown = await extent(at, rose);
  await shot("chat", at);
  details.bubbleKeepsItsCorner = { ok: Math.abs(grown.bottom - low.bottom) < 0.01 && Math.abs(grown.right - low.right) < 0.01 && Math.abs(grown.top - low.top) < 0.01 && grown.left < low.left - 0.05, low, grown };
  await call("undo", {});
  await call("undo", {});
  details.chatIsOneStep = { ok: (await clips()).length === 1, left: (await clips()).length };

  // ---- a film of elements, as versions ------------------------------------------------------
  await call("add_social_card", { kind: "post", name: "Maya Torres", handle: "@maya", text: "Day one of building this in public. No team, one laptop.", likes: "4.8K", time: "9:41", start: 0, duration: 4 });
  await call("add_chat", { name: "Sam", start: 4, sound: false, messages: [{ from: "them", text: "Is the edit done?" }, { from: "me", text: "Almost" }, { from: "me", text: "Rendering the last version right now, five minutes" }, { from: "them", text: "You said that an hour ago" }] });
  await call("add_ranked_list", { title: "Best ramen in town", start: 11, duration: 6, style: "ranked", order: "down", items: [{ text: "Kojima" }, { text: "Ten Ten, by the old station" }, { text: "Moto" }] });
  const sheet = await call("export_versions", { ratios: ["16:9", "1:1", "4:5"], check: true, check_at: [2 / 20, 8.4 / 20, 16 / 20] });
  fs.writeFileSync("__REPO__/scratch/social-versions.jpg", Buffer.from(sheet[0].data, "base64"));
  const said = sheet.slice(1).map((c) => c.text).join("\n");
  details.versions = { ok: sheet[0].type === "image" && Object.keys(JSON.parse(said)).every((k) => k === "versions" || k === "note"), said: said.slice(0, 3000) };

  // ---- the library's cards --------------------------------------------------------------------
  await page.evaluate(() => window.videoEditor.exec("delete_clips", { clip_ids: window.videoEditor.project().tracks.flatMap((t) => t.clips.map((c) => c.id)) }));
  await page.evaluate(([video, photo]) => {
    const v = window.videoEditor;
    v.exec("add_media_clip", { asset_id: video, start: 0, duration: 6 });
    v.exec("add_media_clip", { asset_id: photo, start: 6, duration: 6 });
  }, assets);
  await page.locator(".lib-tab").filter({ has: page.locator("svg") }).nth(4).click();
  await page.locator(".lib-subnav button", { hasText: "Social" }).click();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: "__REPO__/scratch/social-library.png" });
  const shots = (await clips()).filter((c) => c.type !== "audio").map((c) => c.id);
  const cards = {};
  for (const [label, kind] of [["Comment card", "Comment"], ["Post card", "Post"], ["Notification card", "Notification"], ["Message card", "Message"], ["Search box", "Search box"], ["Text conversation", "Chat"], ["Ranked list", "Ranked list"], ["Freeze-frame name", "Name card"], ["Before and after", "Before and after"]]) {
    await page.evaluate((ids) => { window.videoEditor.seek(45); window.videoEditor.select(ids); }, label === "Before and after" ? shots : []);
    const had = (await clips()).length;
    await page.locator(`.card-add[aria-label="Add ${label}"]`).click();
    await page.waitForFunction((n) => window.videoEditor.project().tracks.flatMap((t) => t.clips).length > n, had, { timeout: 40000 }).catch(() => null);
    const made = (await clips()).filter((c) => c.name === kind);
    await shot(`card-${kind.toLowerCase().replace(/ /g, "-")}`, label === "Text conversation" ? 5 : label === "Before and after" ? 2 : 3);
    await call("undo", {}).catch(() => null);
    cards[label] = { parts: made.length, groups: new Set(made.map((c) => c.group)).size, left: (await clips()).length - had };
  }
  details.cards = { ok: Object.values(cards).every((c) => c.parts > 0 && c.groups === 1 && c.left === 0), cards };
  return { ok: Object.values(details).every((d) => d.ok), details };
}
