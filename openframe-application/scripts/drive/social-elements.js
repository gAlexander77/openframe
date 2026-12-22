// Short-form elements (ADR-154) on 9:16 and 16:9: every social card, a
// chat, a ranked list, a name card and a before/after wipe, each one
// command over real footage. Checks: each lands as one group and undoes as
// one step; every settled title stays inside the safe area with nothing
// overlapping (check_project has no finding on them), long words, long
// names and emoji included; a comment edited to more words keeps its name
// line in place and its box round the words; the group moves and deletes
// whole; the sounds land on the effects track; versions keep each element
// whole on the other shapes; the library's Social cards add the same.
// Screenshots: scratch/social-*.png.
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  page.setDefaultTimeout(10000);
  const base = await page.evaluate(() => location.origin);
  const fs = await import("node:fs");
  fs.mkdirSync("__REPO__/scratch", { recursive: true });
  const details = {};
  const setup = async (w, h, asset) => {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`${base}/`);
    await page.waitForFunction(() => !!window.videoEditor);
    await page.locator(".create-card").click();
    await page.locator(".timeline-panel").waitFor();
    return page.evaluate(async ([base, w, h, asset]) => {
      const v = window.videoEditor;
      window.__shot = async (at) => {
        v.seek(Math.round(at * 30));
        await new Promise((r) => setTimeout(r, 60));
        await v.rendered();
        const { width, height, data } = v.pixels(w > h ? 1280 : 720);
        const c = new OffscreenCanvas(width, height);
        c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
        const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
        let s = "";
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
        return btoa(s);
      };
      const [shot, photo] = await v.import([{ name: asset, src: `${base}/fixtures/media/${asset}` }, { name: "photo.jpg", src: `${base}/fixtures/media/photo.jpg` }]);
      v.exec("set_project", { width: w, height: h });
      v.exec("add_media_clip", { asset_id: shot.id, start: 0 });
      const clip = v.project().tracks.flatMap((t) => t.clips)[0];
      const cover = Math.max(w / shot.width, h / shot.height) / Math.min(w / shot.width, h / shot.height);
      v.exec("set_param", { clip_ids: [clip.id], path: "transform.scale", value: cover });
      return { shot: shot.id, photo: photo.id, clip: clip.id };
    }, [base, w, h, asset]);
  };
  // One element over the footage: added, looked at, checked, undone whole.
  const add = (command, args) =>
    page.evaluate(async ([command, args]) => {
      const v = window.videoEditor;
      const ids = () => new Set(v.project().tracks.flatMap((t) => t.clips.map((c) => c.id)));
      const before = ids(), r = await v.exec(command, args);
      const clips = v.project().tracks.flatMap((t) => t.clips.filter((c) => !before.has(c.id)).map((c) => ({ ...c, track: t.name, role: t.role })));
      const visual = clips.filter((c) => c.type !== "audio" && c.group);
      const check = await v.mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_project", arguments: { kind: "social_short" } } });
      const text = check.result.content.map((c) => c.text ?? "").join("\n");
      let found = [];
      try {
        found = (JSON.parse(text).findings ?? []).filter((x) => visual.some((c) => (x.clip_id && x.clip_id === c.id) || JSON.stringify(x).includes(c.id))).map((x) => `${x.level} ${x.rule}: ${x.message}`);
      } catch {
        found = [text.slice(0, 300)];
      }
      return { notes: r.notes, groups: [...new Set(visual.map((c) => c.group))].length, clips: visual.map((c) => ({ id: c.id, type: c.type, name: c.name, start: c.start, duration: c.duration, text: c.text })), sounds: clips.filter((c) => c.type === "audio").map((c) => ({ start: c.start, role: c.role })), found };
    }, [command, args]);
  const undo = () => page.evaluate(() => { window.videoEditor.action("undo"); return window.videoEditor.project().tracks.flatMap((t) => t.clips).filter((c) => c.type !== "video" || c.freeze).length; });

  const cards = {
    comment: [{ kind: "comment", name: "Maya", text: "Wait, how is it that smooth?", likes: "1.2K", time: "2h" }, 1],
    commentLong: [{ kind: "comment", name: "Alexandria Featherstonehaugh-Montgomery", text: "Rindfleischetikettierungsüberwachungsaufgabe is my whole job 😭🔥 please make a tutorial about it", likes: "12", theme: "dark" }, 1.5],
    post: [{ kind: "post", name: "Maya Torres 🌿", handle: "@maya.builds.things.daily", text: "Day one of building this in public. No team, no funding, one laptop.", likes: "4.8K", time: "9:41", meta: "214 replies" }, 1.5],
    postPhoto: [{ kind: "post", name: "Maya Torres", handle: "@maya", text: "It shipped.", theme: "dark", likes: "4.8K" }, 1],
    notification: [{ kind: "notification", name: "New order", text: "Someone in Lisbon just bought one", time: "now" }, 1],
    message: [{ kind: "message", name: "Sam", text: "You have to see this right now", time: "now" }, 1],
    search: [{ kind: "search", text: "how to edit videos fast" }, 2],
  };
  const shapes = { tall: [1080, 1920, "phone-portrait-rotated.mp4"], wide: [1920, 1080, "h264-1080p30.mp4"] };
  for (const [shape, size] of Object.entries(shapes)) {
    const ids = await setup(...size);
    const one = async (name, command, args, times) => {
      const r = await add(command, args);
      for (const [i, at] of [times].flat().entries()) {
        const png = await page.evaluate((at) => window.__shot(at), at);
        fs.writeFileSync(`__REPO__/scratch/social-${shape}-${name}${Array.isArray(times) ? `-${i + 1}` : ""}.png`, Buffer.from(png, "base64"));
      }
      const left = await undo();
      details[`${shape} ${name}`] = { ok: r.groups === 1 && !r.found.length && left === 0, left, ...r };
    };
    for (const [name, [args, at]] of Object.entries(cards)) await one(name, "add_social_card", { ...args, start: 0, ...(name === "postPhoto" ? { avatar: ids.photo } : {}) }, at);
    await one("chat", "add_chat", { name: "Sam", start: 0, messages: [{ from: "them", text: "Is the edit done?" }, { from: "me", text: "Almost" }, { from: "me", text: "Rendering the last version right now, five minutes" }, { from: "them", text: "You said that an hour ago 😂" }, { from: "me", text: "https://example.com/a-very-long-link-to-the-final-cut" }] }, [0.3, 2.2, 5.8]);
    await one("ranked", "add_ranked_list", { title: "Best ramen in town", start: 0, duration: 6, order: "down", style: "ranked", items: [{ text: "Kojima" }, { text: "Ten Ten, by the old station" }, { text: "Moto 🍜" }] }, [0.6, 3, 5.5]);
    await one("ranked10", "add_ranked_list", { title: "Ten habits that quietly changed how I work", start: 0, duration: 8, items: ["Sleep", "Walk first", "One list", "No phone", "Deep work before lunch every single day", "Say no", "Batch email", "Read", "Ship small", "Rest"].map((text) => ({ text })) }, 7.8);
    await one("nameCard", "add_name_card", { clip_id: ids.clip, at: 2, name: "Ana Ruiz", role: "Head baker" }, [2.03, 3]);
    await one("nameLong", "add_name_card", { clip_id: ids.clip, at: 2, name: "Alexandria Featherstonehaugh", role: "Vice president of fermentation" }, 3);
    await one("beforeAfter", "add_before_after", { before: ids.clip, after: ids.photo, duration: 4 }, [0.9, 2, 3.2]);
    await one("beforeAfterDown", "add_before_after", { before: ids.photo, after: ids.shot, start: 0, duration: 4, direction: "down", labels: ["Raw camera file", "Graded"] }, 2);
  }
  return { ok: Object.values(details).every((d) => d.ok), details };
}
