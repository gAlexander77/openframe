// The platform seam (ADR-003). Everything that differs between the desktop
// app and the web build goes through this interface; nothing else in the
// app branches on platform.

import type { Source, StreamTargetChunk } from "mediabunny";
import type { AboutLink } from "../lib/about";
import type { AgentCli, AgentCliResult } from "../lib/agentSetup";
import type { Backup } from "../lib/backups";
import type { MasterCodec } from "../lib/export";
import type { Folder, FolderFile } from "../lib/folderImport";
import type { Asset, PlaybackProxy, PlaybackProxySize, Project } from "../lib/project/types";

export interface ImportedFile {
  name: string;
  /** Opaque location the engine hands back to sourceFor/blobFor: an
   * absolute path on desktop, an OPFS key on the web. */
  src: string;
  size: number;
  /** The media folder it goes to (Import folder). */
  folder?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  /** Clips on its tracks; absent when last saved before they were counted. */
  clips?: number;
  /** Small JPEG data URL of a frame, when one was saved. */
  thumbnail?: string;
  /** The covers its picture was made with (lib/project/summary.ts). */
  covers?: string;
  /** When it went to Home's Recently deleted (ms since 1970); absent
   * while it is live (lib/projectTrash.ts, ADR-078). */
  deletedAt?: number;
}

export interface ExportTarget {
  /** Positional chunks from mediabunny's StreamTarget. */
  writable: WritableStream<StreamTargetChunk>;
  /** Desktop: have FFmpeg write the file from whole frames, in place of
   * chunks on `writable`, which then only keeps it (close) or drops it
   * (abort) (ProRes and DNxHR, ADR-168). */
  master?(spec: MasterSpec): Promise<MasterWriter>;
  /** Where the file landed, for the "show in folder" prompt. */
  displayName: string;
  /** Desktop: the folder it goes into, for more files beside it. */
  folder?: string;
  /** Reveal the finished file (desktop) or download it (web fallback). */
  reveal(): Promise<void>;
  /** The button text for reveal() ("Show in folder", "Download"); absent
   * when the file is already where the user chose and there is nothing to
   * reveal. */
  revealLabel?: string;
  /** After the export finished: a text file beside it with its name and
   * `extension` (captions as .srt). Desktop writes it in the same folder;
   * the web downloads it. Answers where it went, as displayName does. */
  sidecar?(extension: string, text: string): Promise<string>;
  /** An agent asked to replace a file of the name, and one was there. */
  replaced?: boolean;
  /** Desktop: write this export down, so the queue still holds it when the
   * app starts again (ADR-177), until its file is made or keptExports.forget
   * drops it. `job` is all the page needs to make it. Answers its key. */
  keep?(name: string, detail: string, job: string): Promise<string>;
}

/** A queued export the app was closed on. */
export interface KeptExport { key: string; name: string; detail: string }

/** What a master is made as; `fps` a fraction, `sound` 48 kHz stereo. */
export interface MasterSpec { codec: MasterCodec; width: number; height: number; fps: [number, number]; sound: boolean; alpha: boolean }

/** A master being written: all the sound, then picture(), then every frame.
 * Each call resolves once FFmpeg's side has taken the bytes. */
export interface MasterWriter {
  /** Sound as interleaved f32, or one frame from the top, as master.rs has
   * FFmpeg read it: v210 for ProRes 422 and DNxHR, RGB for ProRes 4444, RGBA
   * (its alpha straight) for that with alpha. The memory is given up, and
   * answered when it is free to use again. */
  write(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>>;
  picture(): Promise<unknown>;
  /** The end of the picture; answers the file's size. */
  finish(): Promise<number>;
  /** Give the export up; resolves when FFmpeg has let go of the file. */
  stop(): Promise<void>;
}

export interface DescriberStatus {
  state: "missing" | "downloading" | "starting" | "ready" | "stopped" | "error";
  runtime_installed: boolean; model_installed: boolean; bytes_needed: number; device: string | null; error: string | null;
}
export interface PrepareProgress { stage: "runtime" | "model" | "starting"; fraction: number; bytes: number; total: number }
export interface Platform {
  describer?: {
    status(): Promise<DescriberStatus>;
    prepare(onProgress: (p: PrepareProgress) => void): Promise<DescriberStatus>;
    ask(request: { images: string[]; prompt: string; schema?: object; maxTokens?: number }): Promise<string>;
    stop(): Promise<void>;
  };
  shotlog?: {
    measure(src: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<import("../lib/shotlog").Measures>;
    /** Each with the second it lies at: the first frame at or after the one asked for. */
  frames(src: string, times: number[], width: number): Promise<[jpeg: string, at: number][]>;
    load(src: string): Promise<string | null>;
    save(src: string, json: string): Promise<void>;
  };
  /** Desktop: every frame's content score (lib/analysis/scenes.ts) over
   * seconds [from, to) of the file's own clock, each frame shrunk to
   * `width` x `height`, decoded by FFmpeg. Throws where FFmpeg is missing or
   * cannot read the file: the caller then decodes in the webview (ADR-160). */
  sceneScores?(src: string, window: { from: number; to: number; width: number; height: number }, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<{ times: number[]; scores: number[] }>;
  kind: "desktop" | "web";
  /** Chat replay picker (32 MiB maximum); explicit locations are absolute desktop paths or web URLs. */
  openChatReplay(path?: string, signal?: AbortSignal): Promise<{ name: string; text: string } | null>;
  /** Ask the user for media files. */
  pickMedia(): Promise<ImportedFile[]>;
  /** Take files dropped onto the window (web) into the app's keeping. */
  adoptFiles(files: File[]): Promise<ImportedFile[]>;
  /** Web: copy a file imported by its address into the app's keeping, as
   * adoptFiles does a picked one, so the project survives the address
   * going offline. Null when it is over URL_COPY_LIMIT (it stays linked);
   * throws when the address or the storage fails. */
  adoptUrl?(url: string, name: string, onProgress?: (fraction: number) => void): Promise<ImportedFile | null>;
  /** Web: a picked file could not be copied into the browser's storage (it
   * is full, or the window is private), so it is there until the page goes. */
  onNotKept?(cb: (name: string) => void): void;
  /** Web: delete the copy kept of a file that turned out not to be media.
   * Only a copy made this session goes: anything else may be a project's. */
  discard?(src: string): Promise<void>;
  /** Desktop: run `before` when the window is asked to close, and close it
   * once that answers true. */
  onClose?(before: () => Promise<boolean>): void;
  /** Files and folders dropped from the OS as real paths (desktop, where
   * HTML5 file drops are off). Returns the unsubscribe. */
  onFileDrop?(cb: (files: ImportedFile[], folders: Folder[]) => void): () => void;
  /** Ask for a folder (or take the one at `path`, desktop only) and list
   * the files in it and in the folders inside it, FOLDER_FILES at most.
   * Null when canceled. */
  openFolder(path?: string): Promise<Folder | null>;
  /** The one of `srcs` that is this very file, imported before. */
  findImported(file: FolderFile, srcs: string[]): Promise<string | undefined>;
  sourceFor(src: string): Promise<Source>;
  blobFor(src: string): Promise<Blob>;
  /** An edit-friendly copy of media the webview cannot decode (desktop,
   * FFmpeg); resolves to its src. Progress is 0..1. */
  makeProxy?(src: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<string>;

  makePlaybackProxy(asset: Asset, size: PlaybackProxySize, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<PlaybackProxy>;
  /** Check the original fingerprint and whether the cached copy exists. */
  playbackProxyInfo?(asset: Asset): Promise<{ fingerprint?: string; exists: boolean }>;
  deletePlaybackProxy(src: string): Promise<void>;

  /** Let external AI agents connect over MCP (desktop: a local server plus a
   * stdio bridge, ADR-009). Returns how to connect, or null when off. */
  agents?: {
    enable(on: boolean): Promise<AgentEndpoint | null>;
    /** Desktop: run Codex's or Claude Code's own `mcp add` for the stdio
     * bridge, when that CLI is on PATH; never over an existing entry
     * (ADR-065). */
    addTo?(cli: AgentCli): Promise<AgentCliResult>;
    /** Desktop: open the CLI's install guide in the default browser. */
    openInstallPage?(cli: AgentCli): Promise<void>;
  };

  /** Open one of Help > About's pages in the default browser (desktop:
   * by name, through Rust; web: a new tab). */
  openLink(page: AboutLink): Promise<void>;

  /** fetch for the local model servers (Ollama, LM Studio). The desktop
   * webview's origin is refused by Ollama's CORS, so Rust makes the call. */
  fetchModel?(url: string, init?: { method?: string; body?: string }): Promise<Response>;

  /** Desktop only: the job when the app was started with --render (ADR-029). */
  headless?: {
    job(): Promise<RenderJob | null>;
    /** The job's output file. */
    output(): Promise<Pick<ExportTarget, "writable" | "master">>;
    report(line: string): Promise<void>;
    finish(ok: boolean, line: string): Promise<void>;
  };

  openProjectFile(path?: string): Promise<unknown | null>;
  /** Read an OTIO or FCPXML document. path is accepted only on desktop;
   * its directory is also the base for relative media references. */
  openTimelineFile(path?: string): Promise<{ name: string; text: string; path?: string } | null>;
  /** Copy the project and its media into a new folder inside `folder`
   * (desktop: an absolute path an agent named, created if missing), or
   * inside one the user picks when it is absent. Answers the project
   * file's path, or null when the user cancels. `fonts` go with it (desktop),
   * named in the file's own `fonts`. */
  collectProject(project: Project, onProgress: (value: number) => void, folder?: string, fonts?: File[]): Promise<string | null>;
  listProjects(): Promise<ProjectSummary[]>;
  loadProject(id: string): Promise<unknown>;
  saveProject(project: Project, summary: ProjectSummary): Promise<void>;
  /** The project, with every version kept of it. */
  deleteProject(id: string): Promise<void>;
  /** Earlier versions of a saved project (ADR-172). Which to keep and which
   * to drop is lib/backups.ts's; this copies, lists, reads and deletes. */
  backups: {
    /** Keep the project file as it is on disk now, under its summary's
     * updatedAt. */
    keep(summary: ProjectSummary & Pick<Backup, "restore">): Promise<void>;
    /** Newest first. */
    list(id: string): Promise<Backup[]>;
    load(id: string, at: number): Promise<unknown>;
    drop(id: string, at: number[]): Promise<void>;
  };

  /** Desktop: whether FFmpeg is here to write masters (ProRes, DNxHR). */
  canMaster?(): Promise<boolean>;
  /** Windows desktop: keep to the slower graphics chip of a computer with two, from
   * the next start on (ADR-180). */
  saveBattery?: { get(): Promise<boolean>; set(on: boolean): Promise<void> };
  /** Windows desktop: forget a "Block" on the camera and the microphone, so the next
   * recording asks again (ADR-181). A browser has a page of its own for it. */
  askForDevicesAgain?(): Promise<void>;
  /** Where exports go, in a few words, for the export dialog. */
  exportLocation?: string;
  /** Ask where to save an export; null when the user cancels. */
  createExportTarget(suggestedName: string, extension: string): Promise<ExportTarget | null>;
  /** Desktop: start an export without a dialog, for agents (export_video),
   * in the user's Videos folder, or in `folder` (an absolute path the agent
   * named, created if missing), under a name that replaces nothing ("Trip
   * (2).mp4" when Trip.mp4 is there), or with `replace` and a folder the
   * name itself, a file of that name replaced when it finishes (ADR-125).
   * displayName is the whole path. */
  createAgentExportTarget?(suggestedName: string, extension: string, folder?: string, replace?: boolean): Promise<ExportTarget>;
  /** Desktop: queued exports an earlier run left (ExportTarget.keep). */
  keptExports?: {
    list(): Promise<KeptExport[]>;
    /** Its file, open again, and its `job`. It stays kept until its file is made. */
    open(key: string): Promise<{ target: ExportTarget; job: string }>;
    forget(key: string): Promise<void>;
  };
  /** `bytes` of a media file from byte `at` (its first, by default), to
   * tell its format by content when its name says nothing (an import by a
   * path without an extension), or read an MP3's gapless tag past its
   * ID3 tag (engine/media.ts). Shorter at the file's end. */
  head(src: string, bytes: number, at?: number): Promise<Uint8Array>;
}

export interface AgentEndpoint {
  /** Streamable HTTP endpoint. */
  url: string;
  /** Bearer token every request must carry. */
  token: string;
  /** Command line for clients that launch MCP servers as processes. */
  stdio: string;
  /** The app's exe alone, for clients that take the command and its
   * arguments apart (Codex's config.toml). */
  exe: string;
}

export interface RenderJob {
  /** Project JSON with media paths already absolute. */
  project: string;
  out: string;
  format: string | null;
  resolution: string | null;
  quality: string | null;
  transparent: boolean;
}
