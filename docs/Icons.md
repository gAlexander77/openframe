# Icon meanings

All UI icons are imported from `src/icons/`, the only lucide-react import site.
Use the same symbol for the same action in buttons, menus, tabs and empty states.
Do not use shortcut letters as tool faces. Charts and editing overlays are drawings,
not icons. Keep their SVG geometry with the feature that owns it.

| Meaning | Icon |
| --- | --- |
| Select / blade / stretch tool | MousePointer2 / Scissors / StretchHorizontal |
| Ripple / roll / slip / slide tool | FoldHorizontal / ArrowLeftRight / ChevronsLeftRight / MoveHorizontal |
| Reset / rotate clockwise | RotateCcw / RotateCw |
| Put a picture in a corner | ArrowUpLeft / ArrowUpRight / ArrowDownLeft / ArrowDownRight |
| Undo / redo / history | Undo2 / Redo2 / History |
| AI assistant, an AI agent's notices | Bot |
| Automatic tools, captions, adjustment | WandSparkles |
| Effects | Sparkles |
| Edit styles (one look over a whole edit) | Zap |
| Main track magnet / snapping | Magnet / SeparatorVertical |
| Linkage / unlink (clips; a marker and the clip it follows) | Link2 / Unlink2 |
| Sync audio | Merge |
| Media library, video media and video tracks | Film |
| Audio media / audio tracks | AudioLines / Music |
| Pictures / text / stickers | Image / Type / Sticker |
| Adjustment / shapes and solids / captions | SlidersHorizontal / Square / Captions |
| Compound layers | Layers |
| Stabilize / deflicker / reduce noise | Focus / Activity / Funnel |
| Preview axis / tracking subject | ScanLine / Crosshair |
| Hide faces | ScanFace |
| Pin to footage / unpin / callout | Pin / PinOff / Scan |
| Punch-in cuts, zoom in | ZoomIn |
| More tabs (the library's) | Ellipsis |
| Import / export | Upload / Download |
| Save frame / export duration | ImageDown / Clock |
| Home project placeholder / shot log | Clapperboard |
| Fit timeline or viewer | Maximize2 |
| Compare looks | Columns2 |
| Scopes | ChartColumnBig |
| Proxy playback | Files |
| Maximize / restore window | Square / PanelsTopLeft |
| Duplicate / rename / delete | Copy / Pencil / Trash2 |
| Grid view / list view (media library, Home) | LayoutGrid / List |
| Keyframe / animation graph | Diamond / ChartSpline |
| Markers / search / shortcuts | Bookmark / Search / Keyboard |
| Project check (the Check tab) | ListChecks |
| Timeline clip index | ListVideo |
| Play / pause / stop / loop | Play / Pause / Square / Repeat |
| Previous or next frame | ChevronLeft / ChevronRight |
| Start or end / preferences / new project | SkipBack or SkipForward / Settings / FilePlus2 |
| Close / add / remove | X / Plus / Minus |
| Crop / mirror | Crop / FlipHorizontal2 |
| Pen mask | Spline |
| Visibility / locked | Eye or EyeOff / Lock or LockOpen |
| Sound on or muted | Volume2 / VolumeX |
| Transitions / filters / color | Blend / Palette / PaintBucket |
| Recording, camera angles / voiceover | Video / Mic |
| Speed / freeze | Gauge / Snowflake |
| Favorite / selected | Heart / Check |
| A new take (another seed) / generated music | Dices / Music |
| Busy / error | Loader2 / CircleAlert |

Clip badges are 11 px; keyframe diamonds are 12 px. Empty states pair a
24 px contextual icon with a title and a hint describing the next step.
Track headers infer their icon from all clips; mixed visual tracks use Film.
Reserved exports used by adjacent feature work stay available.
