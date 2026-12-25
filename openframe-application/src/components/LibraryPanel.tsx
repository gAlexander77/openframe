import { ShotLogTab } from "./ShotLogTab";
import { MakeClipsDialog, StreamLayoutsTab } from "./ClipDialogs";
import { createProxies, deleteProxies, proxyAction, proxyDetails, proxyStatus, useProxies } from "../state/proxies";
import { EmptyState } from "./EmptyState";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { thumbs } from "../engine/thumbs";
import {
  AudioLines,
  Blend,
  Bookmark,
  Captions,
  Clapperboard,
  Ellipsis,
  Film,
  FolderOpen,
  Heart,
  Image,
  LayoutGrid,
  List,
  ListChecks,
  ListVideo,
  Music,
  PaintBucket,
  Scan,
  Palette,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Type,
  Upload,
  Video,
  WandSparkles,
  Zap,
  X,
} from "../icons";
import { EFFECTS, FILTERS, TRANSITIONS } from "../lib/catalog";
import { formatBytes } from "../lib/export";
import { libraryLayout, type LibraryLayout } from "../lib/libraryLayout";
import { filterMedia, mediaUsage, type MediaBrowser, type MediaUse } from "../lib/mediaLibrary";
import { organizeMedia, removeMedia } from "../lib/project/mediaOrganization";
import type { Asset, Clip } from "../lib/project/types";
import { formatDuration } from "../lib/time";
import { runCommand } from "../lib/commands";
import { createProject } from "../lib/project/defaults";
import { addTemplate, TEXT_TEMPLATES, templateClips } from "../lib/templates";
import { ELEMENT_CARDS, elementPreview } from "../lib/elementCards";
import { addAdjustmentLayer, addCalloutLayer, addColorLayer, addElement, addTextPreset, applyEffect, applyFilter, applyTemplate, applyTransition, MADE_TEXT, madeText, presetClip, TEXT_PRESETS } from "../state/apply";
import { beginDrag, type DragPayload } from "../state/drag";
import { prefsStore, usePrefs } from "../state/prefs";
import { edit } from "../state/actions";
import { pickFolder } from "../state/folders";
import { addToTimeline, pickAndImport } from "../state/media";
import { manageMedia, useManagingMedia, useMediaState } from "../state/missing";
import { toast } from "../state/toast";
import { cancelCapture, canRecordScreen, startCapture, stopCapture, useCapture } from "../state/capture";
import { addSoundEffect, auditionSoundEffect } from "../state/sfx";
import { SFX } from "../lib/sfx";
import { addAmbience, auditionAmbience } from "../state/ambience";
import { AMBIENCE } from "../lib/ambience";
import { platform } from "../platform";
import { store, useEditor, type LeftTab } from "../state/store";
import { CaptionsTab } from "./CaptionsTab";
import { StylesTab } from "./StylesTab";
import { EnginePreview } from "./EnginePreview";
import { StickersTab } from "./StickersTab";
import "./library.css";
import { AiToolsTab } from "./AiToolsTab";
import { TimelineIndex } from "./TimelineIndex";
import { MarkersTab } from "./MarkersTab";
import { CheckTab } from "./CheckTab";
import { MediaManager } from "./MediaManager";
import { MusicCard } from "./MusicCard";
import { MenuList, useDismiss, type MenuItem } from "./Menu";
import { SourceMonitor } from "./SourceMonitor";
import { RenameField } from "./RenameField";
import { renameMedia } from "../state/rename";

type TabDef = { id: LeftTab; label: string; icon: typeof Film };

/** The labeled row, one line a tab. A narrow panel moves them into More
 * from the end, so what most videos need comes first (ADR-156). */
const MAIN_TABS: TabDef[] = [
  { id: "media", label: "Media", icon: Film },
  { id: "audio", label: "Audio", icon: Music },
  { id: "text", label: "Text", icon: Type },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "styles", label: "Styles", icon: Zap },
  { id: "ai", label: "AI tools", icon: WandSparkles },
  { id: "effects", label: "Effects", icon: Sparkles },
  { id: "transitions", label: "Transitions", icon: Blend },
  { id: "stickers", label: "Stickers", icon: Sticker },
  { id: "filters", label: "Filters", icon: Palette },
  { id: "adjustment", label: "Adjustment", icon: SlidersHorizontal },
];
/** Always under More. */
const MORE_TABS: TabDef[] = [
  { id: "check", label: "Check", icon: ListChecks },
  { id: "markers", label: "Markers", icon: Bookmark },
  { id: "timeline", label: "Timeline index", icon: ListVideo },
  { id: "layouts", label: "Layouts", icon: LayoutGrid },
  // Its measuring runs in the desktop app; the web build has nothing to show.
  ...(platform.shotlog ? [{ id: "shotlog" as const, label: "Shot log", icon: Clapperboard }] : []),
];
const TABS = [...MAIN_TABS, ...MORE_TABS];

/** Each label's width in the strip's own font, with a tab's padding. */
function tabWidths(strip: HTMLElement): number[] {
  const g = document.createElement("canvas").getContext("2d")!;
  const s = getComputedStyle(strip);
  g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  return [...TABS, { label: "More" }].map((t) => Math.max(26, Math.ceil(g.measureText(t.label).width) + 9));
}
/** Text cut short by its ellipsis or line clamp (marked data-cut) names
 * itself in full in a tooltip, and only then. The tip is set as the pointer
 * arrives: React's root sees the event before the tooltip layer, which
 * listens on the document. */
function tipIfCut(e: React.PointerEvent) {
  const el = (e.target as Element).closest?.("[data-cut]");
  if (!(el instanceof HTMLElement)) return;
  if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) el.dataset.tip = el.textContent?.trim() ?? "";
  else delete el.dataset.tip;
}

export function LibraryPanel() {
  const tab = useEditor((s) => s.leftTab);
  const ref = useRef<HTMLElement>(null);
  const strip = useRef<HTMLElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; byKey: boolean } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!menu, menuRef, () => {
    if (menuRef.current?.contains(document.activeElement)) more.current?.focus();
    setMenu(null);
  });
  // The panel's size picks the tabs in the row and where category lists go
  // (lib/libraryLayout.ts); state changes only when that layout does, so a
  // splitter drag does not re-render the cards on every frame.
  const [layout, setLayout] = useState<LibraryLayout | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const widths = tabWidths(strip.current!);
    const measure = () => {
      const open = Math.max(0, TABS.findIndex((t) => t.id === tab));
      const next = libraryLayout(widths, MAIN_TABS.length, widths[TABS.length], el.clientWidth - 8, open);
      setLayout((l) => (l && String(l.row) === String(next.row) && l.fits === next.fits && l.narrow === next.narrow ? l : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [tab]);
  const open = (id: LeftTab) => store.set({ leftTab: id });
  const items = (): MenuItem[] => {
    const item = (t: TabDef) => ({
      label: t.label,
      checked: tab === t.id,
      onSelect: () => {
        open(t.id);
        // The tab it became, once the row shows it: the menu held the focus.
        requestAnimationFrame(() => strip.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus());
      },
    });
    const hidden = MAIN_TABS.slice(layout?.fits ?? 0);
    return [...hidden.map(item), ...(hidden.length ? ["-" as const] : []), ...MORE_TABS.map(item)];
  };
  return (
    <section ref={ref} className={`panel library-panel${layout?.narrow ? " narrow" : ""}`} aria-label="Library" onPointerOver={tipIfCut}>
      <nav ref={strip} className="lib-tabs">
        <div
          role="tablist"
          aria-label="Library"
          onKeyDown={(e) => {
            const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
            const at = tabs.indexOf(e.target as HTMLElement);
            const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
            if (to === undefined || at < 0) return;
            e.preventDefault();
            e.stopPropagation(); // the timeline's Left and Right step frames
            const next = tabs[(to + tabs.length) % tabs.length];
            next.focus();
            next.click();
          }}
        >
          {(layout?.row ?? MAIN_TABS.map((_, i) => i)).map((i) => TABS[i]).map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`lib-tab${tab === t.id ? " on" : ""}`} onClick={() => open(t.id)}>
              <t.icon size={18} strokeWidth={1.6} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <button
          ref={more}
          className="lib-tab lib-more"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onPointerDown={(e) => menu && e.stopPropagation()}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            // A click from the keyboard has no press count.
            setMenu(menu ? null : { x: r.left, y: r.bottom + 2, byKey: e.detail === 0 });
          }}
        >
          <Ellipsis size={18} strokeWidth={1.6} />
          <span>More</span>
        </button>
        {menu && (
          <div className="ctx-anchor" ref={menuRef} style={{ left: menu.x, top: menu.y }}>
            <MenuList items={items()} onDone={() => setMenu(null)} autoFocus={menu.byKey} anchor={more.current} />
          </div>
        )}
      </nav>
      <div className="lib-body" key={tab}>
        {tab === "shotlog" && <ShotLogTab />}
        {tab === "media" && <MediaTab kind="all" />}
        {tab === "layouts" && <StreamLayoutsTab />}
        {tab === "audio" && <MediaTab kind="audio" />}
        {tab === "text" && <TextTab />}
        {tab === "stickers" && <StickersTab />}
        {tab === "effects" && <EffectsTab />}
        {tab === "transitions" && <TransitionsTab />}
        {tab === "filters" && <FiltersTab />}
        {tab === "adjustment" && <AdjustmentTab />}
        {tab === "captions" && <CaptionsTab />}
      {tab === "styles" && <StylesTab />}
        {tab === "ai" && <AiToolsTab />}
        {tab === "markers" && <MarkersTab />}
        {tab === "timeline" && <TimelineIndex />}
        {tab === "check" && <CheckTab />}
      </div>
    </section>
  );
}

// ---- media --------------------------------------------------------------------

function useThumbs() {
  return useSyncExternalStore(thumbs.subscribe, thumbs.version);
}

/** Media lists every import, as CapCut's Media › Import does (an imported
 * MP3 used to vanish into Audio); Audio shows just the sound files. */
/** A list this long, or one with folders, is worth filtering and sorting;
 * a shorter one shows whole. */
const FILTERS_FROM = 12;

function MediaTab({ kind }: { kind: "all" | "audio" }) {
  const [clipAsset, setClipAsset] = useState<Asset | null>(null);
  useProxies();
  const managing = useManagingMedia();
  const [source, setSource] = useState<Asset | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!menu, menuRef, () => setMenu(null));
  /** The card whose name is a text field (Rename). */
  const [renaming, setRenaming] = useState<string | null>(null);
  const assets = useEditor((s) => s.project.assets);
  const tracks = useEditor((s) => s.project.tracks);
  const compounds = useEditor((s) => s.project.compounds);
  const options = useEditor((s) => s.mediaBrowser);
  const selectedMedia = options.selected.filter((id) => assets.some((a) => a.id === id));
  const folders = useEditor((s) => s.project.mediaFolders);
  useEffect(() => {
    if (options.folder && !folders?.includes(options.folder)) store.set({ mediaBrowser: { ...store.get().mediaBrowser, folder: null } });
  }, [folders, options.folder]);
  const change = (patch: Partial<MediaBrowser>) => store.set({ mediaBrowser: { ...store.get().mediaBrowser, ...patch } });
  const clearFilters = () => change({ query: "", kind: "all", usage: "all", folder: null, favorites: false });
  useThumbs();
  const usage = useMemo(() => mediaUsage(tracks, compounds), [tracks, compounds]);
  const list = filterMedia(assets, usage, kind === "audio" ? { ...options, kind: "audio" } : options);
  const total = assets.filter((a) => !a.sticker && (kind === "all" || a.kind === "audio")).length;
  const filtered = !!options.query || options.usage !== "all" || options.folder !== null || options.favorites || (kind === "all" && options.kind !== "all");

  return (
    <div className="lib-content media-browser">
      {/* Nothing to search, filter, sort or manage yet: the Import box (and
          Record), as CapCut's empty Media panel; the empty Audio tab's
          Import button sat right above its Import box. */}
      {(total > 0 || kind === "all") && <div className="lib-toolbar">
        <button className="btn import-btn" onClick={() => void pickAndImport()}>
          <Upload size={14} /> Import
        </button>
        <button className="icon-btn" aria-label="Import folder" data-tip="Import a folder, with the folders inside it" onClick={() => void pickFolder()}>
          <FolderOpen size={14} />
        </button>
        {kind === "all" && <RecordButton />}
        {total > 0 && <label className="lib-search">
          <Search size={14} />
          <input className="field" aria-label={kind === "audio" ? "Search audio" : "Search media"} placeholder={kind === "audio" ? "Search audio" : "Search media"} value={options.query} onChange={(e) => change({ query: e.target.value })} />
        </label>}
      </div>}
      {/* The folder is one more filter beside the others, and Favorites a
          toggle beside the views: a row of its own each pushed the first
          cards below a short panel's edge. */}
      {total > 0 && (<>
        {(assets.filter((a) => !a.sticker).length > FILTERS_FROM || !!folders?.length || options.kind !== "all" || options.usage !== "all" || options.sort !== "import") && <div className="media-filters">
          {kind === "all" && <select className="field" aria-label="Media type" value={options.kind} onChange={(e) => change({ kind: e.target.value as MediaBrowser["kind"] })}>
            <option value="all">All types</option><option value="video">Video</option><option value="audio">Audio</option><option value="image">Images</option>
          </select>}
          <select className="field" aria-label="Timeline usage" value={options.usage} onChange={(e) => change({ usage: e.target.value as MediaBrowser["usage"] })}>
            <option value="all">All usage</option><option value="used">Used</option><option value="unused">Unused</option>
          </select>
          <select className="field" aria-label="Filter by folder" value={JSON.stringify(options.folder)} onChange={(e) => change({ folder: JSON.parse(e.target.value) })}><option value="null">All folders</option><option value={'""'}>Unfiled</option>{folders?.map((f) => <option key={f} value={JSON.stringify(f)}>{f}</option>)}</select>
          <select className="field" aria-label="Sort media" value={options.sort} onChange={(e) => change({ sort: e.target.value as MediaBrowser["sort"] })}>
            <option value="import">Import order</option><option value="name">Name A–Z</option><option value="name-desc">Name Z–A</option>
            <option value="duration">Shortest first</option><option value="duration-desc">Longest first</option>
          </select>
        </div>}
        <div className="media-results">
          <button className="media-clear" onClick={() => manageMedia(true)}>Manage media</button>
          <span role="status">{list.length} of {total} {kind === "audio" ? "audio files" : "media files"}</span>
          {filtered && <button className="media-clear" onClick={clearFilters}>Clear filters</button>}
          <div className="media-toggles">
            <button className="icon-btn" aria-label="Favorites only" data-tip="Favorites only" aria-pressed={options.favorites} onClick={() => change({ favorites: !options.favorites })}><Heart size={14} /></button>
            <div className="media-views" role="group" aria-label="Media view">
              <button className="icon-btn" aria-label="Grid view" data-tip="Grid view" aria-pressed={options.view === "grid"} onClick={() => change({ view: "grid" })}><LayoutGrid size={14} /></button>
              <button className="icon-btn" aria-label="List view" data-tip="List view" aria-pressed={options.view === "list"} onClick={() => change({ view: "list" })}><List size={14} /></button>
            </div>
          </div>
        </div>
      </>)}
      {total === 0 ? (
        <button className={`drop-box${kind === "audio" ? " compact" : ""}`} onClick={() => void pickAndImport()}>
          <Upload size={22} />
          <strong>Import</strong>
          <span>{kind === "audio" ? "No audio imported yet. Click to browse." : "Drag videos, audio, photos or a folder here, or click to browse"}</span>
        </button>
      ) : list.length === 0 ? (
        <EmptyState icon={<Search size={24} />} title="No media matches" hint="Clear the search or filters to see more media." />
      ) : (
        <div className={`${options.view === "list" ? "media-list" : "card-grid"}${selectedMedia.length ? " picking" : ""}`}>
          {list.map((a) => (
            <MediaCard
              key={a.id}
              asset={a}
              uses={usage.get(a.id) ?? []}
              list={options.view === "list"}
              selected={selectedMedia.includes(a.id)}
              onSelect={(checked) => change({ selected: checked ? [...selectedMedia, a.id] : selectedMedia.filter((id) => id !== a.id) })}
              onPreview={() => setSource(a)}
              onMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, items: mediaMenu(a, usage.get(a.id)?.length ?? 0, () => setSource(a), () => setRenaming(a.id), selectedMedia.includes(a.id) ? selectedMedia : [a.id], () => setClipAsset(a)) });
              }}
              renaming={renaming === a.id}
              onRename={(name) => {
                if (name === undefined) return setRenaming(a.id);
                setRenaming(null);
                if (name !== null) renameMedia(a.id, name);
              }}
            />
          ))}
        </div>
      )}
      {menu && (
        <div className="ctx-anchor" ref={menuRef} style={{ left: menu.x, top: menu.y }}>
          <MenuList items={menu.items} onDone={() => setMenu(null)} style={{ top: 0 }} />
        </div>
      )}
      {kind === "audio" && (
        <section className="lib-section">
          <h4 className="lib-group">Music</h4>
          <MusicCard />
        </section>
      )}
      {kind === "audio" && <SoundEffects />}
      {kind === "audio" && <AmbienceBeds />}
      {clipAsset && <MakeClipsDialog asset={clipAsset} onClose={() => setClipAsset(null)} />}
      {managing && <MediaManager onClose={() => manageMedia(false)} />}
      {source && <SourceMonitor asset={source} onClose={() => setSource(null)} />}
    </div>
  );
}

/** CapCut's hover scrub: across a video card, the filmstrip frame under the
 * pointer, with a line where it is. Uses the timeline's thumbnails, so it
 * decodes nothing. */
function HoverScrub({ asset }: { asset: Asset }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const draw = (e: React.PointerEvent<HTMLDivElement>) => {
    const strip = thumbs.strip(asset);
    if (!strip || !canvas.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1);
    const frames = strip.frames;
    let i = Math.min(frames.length - 1, Math.floor(x * frames.length));
    while (i > 0 && !frames[i]) i--; // still decoding: the nearest earlier one
    const bmp = frames[i];
    if (!bmp) return;
    const c = canvas.current;
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    setAt(x);
  };
  return (
    <div className="hover-scrub" onPointerMove={draw} onPointerLeave={() => setAt(null)}>
      <canvas ref={canvas} hidden={at === null} />
      {at !== null && <span className="hover-scrub-line" style={{ left: `${at * 100}%` }} />}
    </div>
  );
}

/** CapCut's Record beside Import: the camera or the screen, a live pill
 * with the elapsed time while it runs, and the take imported and placed
 * at the playhead on Stop (state/capture.ts). */
function RecordButton() {
  const phase = useCapture();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!menu, menuRef, () => setMenu(null));
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase.kind !== "recording") return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [phase.kind]);
  if (phase.kind === "recording")
    return (
      <span className="rec-live" role="status">
        <span className="rec-dot" aria-hidden="true" />
        <span className="num">{formatDuration((performance.now() - phase.since) / 1000)}</span>
        <button className="btn" onClick={() => void stopCapture()}>Stop</button>
        <button className="icon-btn small" aria-label="Discard recording" data-tip="Discard" onClick={cancelCapture}>
          <X size={13} />
        </button>
      </span>
    );
  return (
    <>
      <button
        className="btn"
        disabled={phase.kind !== "idle"}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({
            x: r.left,
            y: r.bottom + 4,
            items: [
              { label: "Record camera", onSelect: () => void startCapture("camera") },
              { label: "Record screen", disabled: !canRecordScreen(), onSelect: () => void startCapture("screen") },
            ],
          });
        }}
      >
        <Video size={14} /> {phase.kind === "saving" ? "Saving…" : "Record"}
      </button>
      {menu && (
        <div className="ctx-anchor" ref={menuRef} style={{ left: menu.x, top: menu.y }}>
          <MenuList items={menu.items} onDone={() => setMenu(null)} style={{ top: 0 }} />
        </div>
      )}
    </>
  );
}

/** A media card's right-click menu. Removing takes the media out of the
 * project only; a file the timeline uses says so and takes its clips. */
function mediaMenu(asset: Asset, uses: number, preview: () => void, rename: () => void, assetIds: string[], makeClips: () => void): MenuItem[] {
  const remove = (withClips: boolean) => {
    try {
      edit(withClips ? `Remove ${asset.name} and its clips` : `Remove ${asset.name}`, (p) => removeMedia(p, [asset.id], withClips));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    }
  };
  const pictures = assetIds.filter((id) => store.document().assets.find((a) => a.id === id)?.kind === "image");
  return [
    { label: "Add to timeline", onSelect: () => addToTimeline(asset) },
    { label: "Preview", onSelect: preview },
    // More than one picture ticked (add_slideshow; each a clip after).
    ...(pictures.length > 1 ? [{ label: `Make a slideshow (${pictures.length})`, onSelect: () => edit("Slideshow", (p) => runCommand(p, "add_slideshow", { asset_ids: pictures })) }] : []),
    { label: "Make clips from markers", disabled: asset.kind !== "video", onSelect: makeClips },
    { label: assetIds.length > 1 ? `Create proxies (${assetIds.length})` : "Create proxy", disabled: assetIds.some((id) => store.document().assets.find((a) => a.id === id)?.kind !== "video"), children: [
      ...(["half", "quarter", "720p"] as const).map((size) => ({ label: size === "half" ? "Half (default)" : size === "quarter" ? "Quarter" : "720p", onSelect: () => proxyAction(Promise.resolve().then(() => createProxies(assetIds, size))) })),
    ] },
    { label: assetIds.length > 1 ? `Delete proxies (${assetIds.length})` : "Delete proxy", disabled: !assetIds.some((id) => store.document().assets.find((a) => a.id === id)?.playbackProxy), onSelect: () => proxyAction(Promise.resolve().then(() => deleteProxies(assetIds))) },
    { label: "Rename…", onSelect: rename },
    { label: "Favorite", checked: !!asset.favorite, onSelect: () => edit("Favorite media", (p) => organizeMedia(p, [asset.id], { favorite: !asset.favorite })) },
    "-",
    uses
      ? { label: `Remove from project and its ${uses === 1 ? "clip" : `${uses} clips`}`, onSelect: () => remove(true) }
      : { label: "Remove from project", hint: "The file stays", onSelect: () => remove(false) },
  ];
}

function MediaCard({ asset, uses, list, selected, onSelect, onPreview, onMenu, renaming, onRename }: { asset: Asset; uses: MediaUse[]; list: boolean; selected: boolean; onSelect: (checked: boolean) => void; onPreview: () => void; onMenu: (e: React.MouseEvent) => void; renaming: boolean; onRename: (name?: string | null) => void }) {
  const poster = thumbs.poster(asset);
  const missing = useMediaState(asset) === "missing";
  const Icon = asset.kind === "audio" ? AudioLines : asset.kind === "image" ? Image : Film;
  const metadata = [asset.animated ? `Animated image · ${formatDuration(asset.duration)}` : asset.kind === "image" ? "Still image" : `${asset.kind === "audio" ? "Audio" : "Video"} · ${formatDuration(asset.duration)}`,
    asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
    asset.fps ? `${Number(asset.fps.toFixed(3))} fps` : null,
    asset.size ? formatBytes(asset.size) : null].filter(Boolean).join(" · ");
  const add = <button
    className={list ? "icon-btn media-add" : "card-add"}
    aria-label={`Add ${asset.name} to the timeline`} data-tip="Add to timeline"
    onPointerDown={(e) => e.stopPropagation()}
    onDoubleClick={(e) => e.stopPropagation()}
    onClick={(e) => { e.stopPropagation(); addToTimeline(asset); }}
  ><Plus size={14} strokeWidth={2.4} /></button>;
  return (
    <div
      className="card media-card"
      data-tip={`${asset.name}\n${metadata}\n${proxyDetails(asset)}`}
      onPointerDown={(e) => beginDrag(e, { kind: "asset", asset })}
      onDoubleClick={() => addToTimeline(asset)}
      onContextMenu={onMenu}
    >
      <label className="media-proxy-select" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${asset.name}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} /></label>
      {proxyStatus(asset) && <span className={`proxy-badge ${proxyStatus(asset)}`} data-tip={proxyDetails(asset)} aria-label={proxyDetails(asset)}>P{proxyStatus(asset) === "making" ? "..." : proxyStatus(asset) === "ready" ? "" : "!"}</span>}
      <div className={`card-thumb${asset.kind === "audio" ? " audio" : ""}`}>
        {poster ? <img src={poster} alt="" draggable={false} /> : <Icon size={22} strokeWidth={1.4} />}
        {!list && (asset.kind === "video" || asset.animated) && asset.hasVideo && <HoverScrub asset={asset} />}
        {!list && asset.kind !== "image" && <span className="chip num">{formatDuration(asset.duration)}</span>}
        {missing ? <span className="badge-added badge-missing">Missing</span> : !list && uses.length > 0 && <span className="badge-added">Added</span>}
        {!list && add}
      </div>
      <div className="media-info">
        {renaming ? (
          <RenameField name={asset.name} label={`New name for ${asset.name}`} className="field card-rename" onDone={onRename} />
        ) : (
          // In the grid, double-click the name under the picture to rename;
          // elsewhere on the card it adds the file to the timeline. A list
          // row is mostly its name, so there a double-click adds, as the
          // user guide says; rename is in the menu.
          <span className="card-label" onDoubleClick={list ? undefined : (e) => (e.stopPropagation(), onRename())}>{asset.name}</span>
        )}
        <button className="media-preview-button" aria-label={`Preview ${asset.name}`} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onPreview(); }}>Preview</button>
        {(asset.folder || asset.favorite) && <span className="media-details media-folder" data-cut>{[asset.favorite ? "Favorite" : "", asset.folder].filter(Boolean).join(" · ")}</span>}
        {list && <>
          <span className="media-details media-meta">{metadata}</span>
          {uses.length ? <button className="media-uses" aria-label={`Select ${uses.length} timeline uses of ${asset.name}`}
            onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); store.select(uses.map((u) => u.clipId)); store.set({ hoverFrame: null }); store.seek(uses[0].start); }}>
            {uses.length} timeline {uses.length === 1 ? "use" : "uses"}
          </button> : <span className="media-details">Unused</span>}
        </>}
      </div>
      {list && add}
    </div>
  );
}

// ---- catalogs -----------------------------------------------------------------

/** The built-in sound effects (lib/sfx.ts), made on this computer: play
 * one from its card, double-click, + or drag it in to add it. */
function SoundEffects() {
  const add = (id: string) => void addSoundEffect(id).catch((e) => toast(e instanceof Error ? e.message : String(e), "error"));
  return (
    <section className="lib-section">
      <h4 className="lib-group">Sound effects</h4>
      <div className="card-grid small">
        {Object.entries(SFX).map(([id, s]) => (
          <CatalogCard
            key={id}
            label={s.label}
            payload={{ kind: "sfx", id, label: s.label }}
            onAdd={() => add(id)}
            preview={
              <div className="fx-preview">
                <button className="sfx-play" aria-label={`Play ${s.label}`} data-tip="Listen" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={() => auditionSoundEffect(id)}>
                  <Play size={16} />
                </button>
              </div>
            }
          />
        ))}
      </div>
    </section>
  );
}

/** Ambience beds (lib/ambience.ts), made on this computer: play eight
 * seconds from its card; + or a drag lays it from the playhead (or the
 * drop) to the end of the timeline on the Ambience track. */
function AmbienceBeds() {
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), "error");
  return (
    <section className="lib-section">
      <h4 className="lib-group">Ambience</h4>
      <div className="card-grid small">
        {Object.entries(AMBIENCE).map(([id, b]) => (
          <CatalogCard
            key={id}
            label={b.label}
            payload={{ kind: "ambience", id, label: b.label }}
            onAdd={() => void addAmbience({ name: id }).catch(fail)}
            preview={
              <div className="fx-preview">
                <button className="sfx-play" aria-label={`Play ${b.label}`} data-tip="Listen" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={() => void auditionAmbience(id).catch(fail)}>
                  <Play size={16} />
                </button>
              </div>
            }
          />
        ))}
      </div>
    </section>
  );
}

function CatalogCard(props: { label: string; payload: DragPayload; onAdd: () => void; preview: React.ReactNode; className?: string; onContextMenu?: (e: React.MouseEvent) => void }) {
  return (
    <div className={`card ${props.className ?? ""}`} onContextMenu={props.onContextMenu} onPointerDown={(e) => beginDrag(e, props.payload)} onDoubleClick={props.onAdd}>
      <div className="card-thumb">
        {props.preview}
        <button className="card-add" aria-label={`Add ${props.label}`} data-tip={`Add ${props.label}`} onPointerDown={(e) => e.stopPropagation()} onClick={props.onAdd}>
          <Plus size={14} strokeWidth={2.4} />
        </button>
      </div>
      <span className="card-label" data-cut>{props.label}</span>
    </div>
  );
}

function grouped<T extends { category: string }>(defs: Record<string, T>) {
  const groups = new Map<string, [string, T][]>();
  for (const [k, d] of Object.entries(defs)) {
    if (!groups.has(d.category)) groups.set(d.category, []);
    groups.get(d.category)!.push([k, d]);
  }
  return [...groups.entries()];
}

function CatalogTab<T extends { category: string; label: string }>(props: {
  defs: Record<string, T>;
  hint: string;
  render: (key: string, def: T) => React.ReactNode;
  /** Grid class per category (default: small square cards). */
  grid?: (category: string) => string;
}) {
  const [cat, setCat] = useState<string | null>(null);
  const groups = grouped(props.defs);
  const shown = cat ? groups.filter(([c]) => c === cat) : groups;
  return (
    <div className="lib-split">
      <div className="lib-subnav">
        <button className={!cat ? "on" : ""} onClick={() => setCat(null)}>All</button>
        {groups.map(([c]) => (
          <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="lib-content">
        <p className="lib-hint">{props.hint}</p>
        {shown.map(([c, items]) => (
          <section key={c} className="lib-section">
            <h4 className="lib-group">{c}</h4>
            <div className={props.grid?.(c) ?? "card-grid small"}>{items.map(([k, d]) => props.render(k, d))}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

function EffectsTab() {
  return (
    <CatalogTab
      defs={EFFECTS}
      hint="Drop on a clip to apply it there, or on empty timeline to affect everything below."
      render={(k, d) => (
        <CatalogCard
          key={k}
          label={d.label}
          payload={{ kind: "effect", type: k, label: d.label }}
          onAdd={() => applyEffect(k)}
          preview={<EnginePreview spec={{ kind: "effect", type: k }} />}
        />
      )}
    />
  );
}

function TransitionsTab() {
  const prefs = usePrefs();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!menu, menuRef, () => setMenu(null));
  return (<>
    {menu && <div className="ctx-anchor" ref={menuRef} style={{ left: menu.x, top: menu.y }}><MenuList items={menu.items} onDone={() => setMenu(null)} style={{ top: 0 }} /></div>}
    <CatalogTab
      defs={TRANSITIONS}
      hint="Drop on the cut between two clips, or select a clip and click +. Between two audio clips it makes a crossfade."
      render={(k, d) => (
        <CatalogCard
          key={k}
          label={d.label}
          onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [{ label: "Set as default", checked: prefs.transitionType === k, onSelect: () => prefsStore.set({ transitionType: k }) }] }); }}
          payload={{ kind: "transition", type: k, label: d.label }}
          onAdd={() => applyTransition(k)}
          preview={<><EnginePreview spec={{ kind: "transition", type: k }} />{prefs.transitionType === k && <span className="badge-added transition-default">Default</span>}</>}
        />
      )}
    />
  </>);
}

function FiltersTab() {
  return (
    <CatalogTab
      defs={FILTERS}
      hint="Drop on a clip to apply it, or on empty timeline for a filter layer."
      render={(k, d) => (
        <CatalogCard
          key={k}
          label={d.label}
          payload={{ kind: "filter", type: k, label: d.label }}
          onAdd={() => applyFilter(k)}
          preview={<EnginePreview spec={{ kind: "filter", type: k }} />}
        />
      )}
    />
  );
}

const PREVIEW_FPS = { num: 30, den: 1 };

/** What a command-made card adds, over three seconds of picture (the
 * progress bar runs along what is there). */
function madeClips(key: string): Clip[] {
  const p = addTemplate(createProject({ fps: PREVIEW_FPS }), TEXT_TEMPLATES[Object.keys(TEXT_TEMPLATES)[0]], 0).project;
  // A thumbnail is a hundred pixels tall: the bar is drawn thicker there.
  if (key === "progress") return runCommand(p, "add_progress_bar", { thickness: 80 }).tracks.flatMap((t) => t.clips).filter((c) => c.name === "Progress bar");
  const r = madeText(p, key, 0)!;
  return r.project.tracks.flatMap((t) => t.clips).filter((c) => r.clipIds.includes(c.id));
}

/** Basic presets add a text clip; word art and templates come from
 * src/lib/templates.ts. Each card's preview renders the exact clips it adds. */
function TextTab() {
  const defs: Record<string, { category: string; label: string }> = {
    ...Object.fromEntries(Object.entries(TEXT_PRESETS).map(([k, v]) => [`preset:${k}`, { category: "Basic", label: v.label }])),
    ...Object.fromEntries(Object.entries(TEXT_TEMPLATES).map(([k, v]) => [`template:${k}`, { category: v.category, label: v.label }])),
    ...Object.fromEntries(Object.entries(ELEMENT_CARDS).map(([k, v]) => [`element:${k}`, { category: "Social", label: v.label }])),
    ...Object.fromEntries(Object.entries(MADE_TEXT).map(([k, v]) => [`made:${k}`, { category: "Templates", label: v.label }])),
  };
  const elements = useMemo(() => Object.fromEntries(Object.keys(ELEMENT_CARDS).map((k) => [k, elementPreview(k)])), []);
  return (
    <CatalogTab
      defs={defs}
      hint="Click + to add at the playhead, or drag onto the timeline. Word art restyles the selected text."
      grid={(c) => (c === "Templates" || c === "Social" ? "card-grid wide" : "card-grid small")}
      render={(id, d) => {
        const [kind, k] = id.split(":");
        if (kind === "preset") {
          return (
            <CatalogCard
              key={id}
              label={d.label}
              payload={{ kind: "text", preset: k, label: d.label }}
              onAdd={() => addTextPreset(k)}
              preview={<EnginePreview spec={{ kind: "text", id, clips: [presetClip(TEXT_PRESETS[k], 0, PREVIEW_FPS)], scene: false }} />}
            />
          );
        }
        if (kind === "element") {
          return (
            <CatalogCard
              key={id}
              label={d.label}
              payload={{ kind: "element", id: k, label: d.label }}
              onAdd={() => void addElement(k)}
              preview={<EnginePreview spec={{ kind: "text", id, clips: elements[k], scene: true, still: ELEMENT_CARDS[k].still }} shape="wide" />}
            />
          );
        }
        const t = TEXT_TEMPLATES[k];
        const titles = !t || t.category === "Templates";
        return (
          <CatalogCard
            key={id}
            label={d.label}
            payload={{ kind: "template", id: k, label: d.label }}
            onAdd={() => applyTemplate(k)}
            preview={<EnginePreview spec={{ kind: "text", id, clips: t ? templateClips(t, 0, PREVIEW_FPS) : madeClips(k), scene: titles }} shape={titles ? "wide" : "square"} />}
          />
        );
      }}
    />
  );
}

function AdjustmentTab() {
  return (
    <div className="lib-content">
      <p className="lib-hint">An adjustment layer grades everything below it on the timeline for its length. A solid color is a plain background or a flash; set its color in the inspector. A callout rings a part of the video under the playhead and dims the rest: drag the ring onto what it points at, and it stays there through the video's zooms.</p>
      <div className="card-grid small">
        <CatalogCard
          label="Custom adjustment"
          payload={{ kind: "adjustment", label: "Adjustment" }}
          onAdd={() => addAdjustmentLayer()}
          preview={<div className="fx-preview"><SlidersHorizontal size={18} strokeWidth={1.4} /></div>}
        />
        <CatalogCard
          label="Solid color"
          payload={{ kind: "color", label: "Solid color" }}
          onAdd={() => addColorLayer()}
          preview={<div className="fx-preview"><PaintBucket size={18} strokeWidth={1.4} /></div>}
        />
        <CatalogCard
          label="Callout"
          payload={{ kind: "callout", label: "Callout" }}
          onAdd={() => addCalloutLayer()}
          preview={<div className="fx-preview"><Scan size={18} strokeWidth={1.4} /></div>}
        />
      </div>
    </div>
  );
}
