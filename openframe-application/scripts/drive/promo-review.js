// The caption clears the ring at the midpoint. In portrait it covers the
// second control when the ring glides up. Review and repair just that
// shape through the same MCP calls an agent can make.
async (page) => {
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const call = async (name, args = {}) => {
    const { result } = await page.evaluate(([name, args]) => window.videoEditor.mcp({
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args },
    }), [name, args]);
    const text = result.content.find(c => c.type === "text").text;
    if (result.isError) throw new Error(name + ": " + text);
    return JSON.parse(text);
  };
  const media = await page.evaluate(() => location.origin + "/fixtures/media/h264-1080p30.mp4");
  const [rec] = await call("import_media", { files: [{ src: media }] });
  const shot = (await call("add_media_clip", { asset_id: rec.id, start: 0, duration: 5, volume: 0 })).added_clips[0].id;
  const zoom = await call("frame_region", { clip_id: shot, region: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 } });
  const tight = await call("check_project", { kind: "ad" });
  await call("frame_region", { clip_id: shot, region: { x: 0, y: 0, w: 1, h: 1 } });
  const cap = (await call("add_captions", { captions: [{ start: 1, end: 4, text: "Split the pane." }] })).added_clips[0].id;
  await call("add_callout", {
    clip_id: shot, at: 1.2, duration: 2.6,
    region: { x: 0.44, y: 0.62, w: 0.12, h: 0.12 },
    to: [{ at: 3.2, region: { x: 0.44, y: 0.49, w: 0.12, h: 0.12 } }],
  });
  const master = await call("describe_project");
  const check = await call("check_project", { kind: "ad" });
  const spec = { ratio: "9:16" };
  const before = await call("export_versions", { check: true, versions: [spec, { ratio: "original" }], check_times: [3.3] });
  // A short-list client reaches version checks through call_tool.
  const big = await call("call_tool", { name: "export_versions", arguments: {
    check: true, versions: [spec], resolution: "4k", check_times: [3.3],
  } });
  const large = big.upscaling?.[0]?.reports[0];
  const hits = (before.text_overlaps ?? []).flatMap(v => v.reports);
  const hit = hits.find(f => f.rule === "text_over_callout");
  const details = {
    zoom: { ok: zoom.notes?.some(n => n.includes("2.5x")) === true && tight.findings.some(f => f.rule === "source_upscaled"), notes: zoom.notes },
    resolution: { ok: !before.upscaling && large?.clip_id === shot && large.factor > 3.5 && large.factor < 3.6, large },
    clearMaster: { ok: !check.findings.some(f => ["text_over_callout", "source_upscaled"].includes(f.rule)) },
    portrait: { ok: hits.length === 1 && hit?.override?.clip_id === cap && Number.isFinite(hit.master_at), hits },
  };
  if (details.portrait.ok) {
    const versions = [{ ...spec, overrides: [hit.override] }];
    const after = await call("export_versions", { check: true, versions, check_times: [hit.master_at] });
    const saved = await call("export_versions", { save_projects: true, versions: [spec] });
    details.savedCopy = { ok: saved.projects[0].text_overlaps?.[0]?.override?.y === hit.override.y };
    details.recheck = { ok: !after.text_overlaps?.length, hits: after.text_overlaps };
  }
  details.unchanged = { ok: JSON.stringify(master) === JSON.stringify(await call("describe_project")) };
  return { ok: Object.values(details).every(d => d.ok), details };
};
