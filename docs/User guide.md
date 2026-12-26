# OpenFrame user guide

OpenFrame is a desktop-first video editor in active development (named
"Video Editor" until 2026-10-17).

## Get the editor

The source is public at github.com/gAlexander77/openframe; there is no
packaged release yet. Follow the root README's source setup and run
`npm run tauri dev` in the `openframe-application` folder. Node.js/npm, Rust, and the platform's Tauri prerequisites
are required. Install FFmpeg and ffprobe on `PATH` for the desktop's broader
media-format support. `OPENFRAME_FFMPEG` points the app at another FFmpeg
(the older `VIDEO_EDITOR_FFMPEG` still works).

Use `npm run dev` to try the secondary browser build at
`http://localhost:1420`. Browser support and codecs vary by device; desktop
is the development priority. Read [[Features]] for the current feature map
and [[Roadmap]] for what is still planned.

## Read what happens in footage

In the desktop app, open **Library > More > Shot log**, choose a video (the
selected video clip supplies the default), and choose **Analyze**. First use downloads
about 2.9 GB of runtime and vision-model files once; the size and progress
appear in the panel. The app starts the model on this computer. There is
nothing to install or start for the describer.

The log lists source time ranges, framing, camera movement, actions and
on-screen text. **Include speech** hears the source into its speech transcript
during the same analysis; it starts checked for videos under 20 minutes.
Search for words in the action or visible text; click a
moment's **Open in source monitor** button to start there with its In and Out
marked. Alike moments in one shot fold into a time-range row; click that row
to expand or collapse it. Small middle-frame thumbnails load as you scroll.
Search also recognizes a few related editing words, such as celebrate for
cheering and touchdown for landing. Gray entries have measured
motion, brightness and sound but no description yet. **Cancel** keeps the
finished descriptions; **Continue analysis** resumes them. **Refresh** measures
and describes the source again. Logs survive app restarts without changing
your timeline or undo history. The browser build does not list the tab:
analysis needs the desktop app.

Agents use `analyze_footage`, `get_shot_log` (which also searches every
log and looks closer at one moment) and `suggest_edit_points`. Cut suggestions include reasons
and join options, rather than editing the timeline. Speech appears only for
source windows already heard by the transcript; agents can request
`analyze_footage { speech: true }` to hear them too (default false).
Videos without sound read "no audio." Ranges extending past the source are
clamped; an empty range is refused by number. Reversed or retimed clip reads
explain playback and keep all times in source seconds. Find highlights also
uses an existing log for picture reactions and changes, with evidence in
each result. Review the actual frames before choosing cuts; descriptions and camera estimates can be wrong.

## Make your first edit

### Turn a stream into clips

Import the VOD once. On desktop, create a playback proxy from the Media
card's context menu for smoother previews of a long recording. Every clip
project shares that file and proxy; keep the originals available.

For one stream layout, select the VOD clip on the timeline and open
**Library > Layouts > Stream: facecam over gameplay**. Place the box around
the facecam on the viewer, then choose **Apply stream layout**. A wide
canvas becomes 1080 x 1920. The facecam appears above gameplay and its
copy is silent. The bands move, trim and split together; ungroup them
when they need independent timing.

To make several projects, add range markers labeled **Highlight 1**,
**Highlight 2**, and so on over moments on the VOD clip. Right-click its
Media card and choose **Make clips from markers**. Choose a stream,
vertical-fill or full 16:9 layout, optionally place the facecam box on the
source preview, and choose captions and an opening hook. Enter the
streamer's name, handle and platform to add an opening credit and Follow
end card. Making clips saves separate projects and leaves this project
open. Each reported length includes the credit card, held at least two
seconds and longer for longer copy. Hooks stay below the facecam or clear
of the detected subject; credits and captions stay clear of the apps'
buttons. Captions join short chunks when reading needs more time. Creation
checks the finished project, including rendered contrast. Agents receive
remaining findings; an impossible hook is omitted and reported. Open a
saved clip and use **Check** to review it, then review speech recognition
and edit its hook before publishing.

Imported audio is sampled for up to a minute to distinguish speech from
music. The import message explains the assigned role; uncertain audio
stays unclassified, as rain, a room or a single effect does. Songs count as
music, sung or not, and a voice over quiet music as speech. Set an audio
track's role yourself when the guess is wrong or missing. Agents receive
`role` and the analysis reason from `import_media`.

On Home, select projects with their selection boxes and choose **Export
selected**. Choose a desktop folder (blank uses the usual export folder),
loudness (default -14 LUFS), and an optional additional shape. Original
shapes are always included. They join the export queue (below), so one
that fails does not stop the others. The browser version cannot write to a
named folder: it asks where to save the first file, and downloads the rest. Agents use `create_clips` and
`export_video` with `project_ids`; `help` topic `stream_clips` explains the full pipeline.
Credit the streamer in each clip, keep shorts around 15-60 seconds, and
add deliberate framing, captions and a hook. Use 16:9 compilations for
long-form videos. Credit and editing do not guarantee monetization.

### Arrange and finish an edit

On desktop, drag any noninteractive part of the top header to move the
window, including the logo, save status and spaces between controls.
Double-click the same areas to maximize the window; double-click again to
restore its previous size. Menus, project renaming and buttons keep their
normal actions. The maximize button changes to a Restore button while the
window is maximized. Clicking a window control keeps your typing focus, so
resizing does not submit an unfinished project rename.

1. On the home screen, create a project and choose a canvas preset if you
   know the destination format. Otherwise, the first clip can establish the
   canvas size and frame rate on an empty timeline.
2. Import your own video, audio, or images with the media picker or by
   dropping files into the app. Dropping onto the timeline also places them.
   What a file is comes from the file itself: its extension, or its
   contents when its name has none. A file that cannot be imported says why.
   To bring in a whole folder, choose **File → Import folder…** or drop the
   folder on the window. Its subfolders become media folders, files you
   already have are not imported twice, and nothing goes on the timeline.
   Over 200 files, the app asks first.
3. Arrange clips on the timeline. Drag to move them, drag an edge to trim,
   and use the toolbar or context menu to split. The magnet keeps the main
   track gapless; snapping helps align edits, and linkage makes overlays
   follow their shots through ripples. Trim the start of a shot and its
   captions stay on their words.
4. Select a clip to adjust its visual or audio properties in the inspector.
   Add text or captions as needed. Double-click a title or caption in the
   viewer to edit its text on the canvas. Undo is available for edits.
   In the Text tab, **Direction** writes a title in columns, right to left
   (choose a font made for the language, such as Yu Gothic for Japanese),
   and **Bend** curves it: right for an arch, left for a smile, all the way
   for a circle. A curved title is typed in the Text box.
5. Play the timeline and review the picture and sound, check it (the
   library's **More > Check**, below), then open Export.
   Choose from the formats and codecs the current platform can encode.
   Select the output destination when offered, or use Download when the
   browser's export workflow provides it. Play the exported file to check it.

In the inspector, one drag of a slider (or holding an arrow key on it) is
one Undo step, and so is dragging in a color picker. A typed value applies
when you press Enter or leave the field, including by clicking another
clip; Escape puts the old value back. An empty or non-numeric entry
changes nothing, and a decimal comma works ("1,5" is 1.5). Sections stay
open or closed as you left them, across clips and reloads. A section with
a switch in its header (Border, Shadow, Colorize, a title's Glow) opens
when you switch it on, so its settings show. The tab stays too: select
another clip of the same kind and the inspector opens where you were.

At the top of a video's or picture's **Video** tab, **Fit** shows all of it,
**Fill** covers the canvas and crops what runs past, and **Blur** shows all
of it over a blurred copy of itself: the three answers to a landscape clip
in a vertical project. **Stretch**, Tilt and Anchor are under **Advanced**,
which opens by itself for a clip that uses them.

**Subject**, beside them, crops to what the shot is about and follows it.
To turn a whole wide edit into a tall one, clear the selection, open
**AI tools > Auto reframe**, pick a shape in its settings and press
**Reframe**: every shot on the main track is framed on its subject, in one
undo step. With clips selected, only those are. It goes by the faces it finds, on
this computer, and without one by what stands out. When it is unsure of some,
the message offers **Show what to check**, which selects them; crowds,
scenery, dark and busy pictures are where it guesses, and it keeps
near the center when it cannot tell. Clips you framed yourself
stay as they are unless you press **Reframe those too**. To choose the
subject yourself, use **Animation > Tracking > Keep subject centered**.
4K footage is read three times faster once it has a playback proxy.

To steady a handheld shot, select it and switch on **Video > Basic >
Stabilize**. It takes out the camera's shifts, its rolling and its zooming in
and out, and leaves a pan, a tilt or a push-in you meant. The picture is
zoomed just enough to hide the edges, and the section says by how much:
**Least cropping** stays within 8%, **Recommended** within 15%, **Most
stable** within 30%. The clip keeps its place, size, crop and masks. A clip
stabilized in an older version looks as it did then; switch Stabilize off and
on to measure its roll and zoom too. Do the same after making a clip longer.

### Repair a picture

These three are in **Video > Basic**, beneath Stabilize, for video clips.

- **Noise reduction** takes the grain out of dark footage. Start at 50: about
  35 is enough for light grain, 70 or more for heavy noise. It compares each
  frame with its neighbors, so moving things stay sharp, but detail as faint as
  the noise goes with it. It is heavy work: if playback stutters, switch it off
  while you cut. The export is right either way.
- **Lens correction** straightens lines that bend near the edges. Choose a line
  that should be straight and raise **Straighten** until it is: about 75 for an
  action camera at its widest, 10 to 20 for a phone's wide camera. **Fill
  the frame** zooms in just enough to hide the empty edges.
- **Deflicker** evens out light that pumps from frame to frame, under mains
  light or in a time lapse. It reads the clip once, then stays on, and says how
  much flicker there was and how much is left. Fades, cuts and single flashes are
  left alone; a strobe is not, so leave it off there. Do it again after making the
  clip more than 5 seconds longer. Dark bands that roll through the picture are something else, and stay.

To soften a picture's crop, open **Video > Basic > Crop** and raise
**Softness**, or use the Softness slider beneath the viewer in crop mode.
Done applies the crop and softness together; Cancel drops the draft. The
soft edge stays inside the crop, so it reveals the pictures underneath.

**Transform > Rotate** has a dial beside its number. Drag around its center
(Shift snaps to 15 degrees), type an angle, or focus the dial and use arrows
for one degree (Shift for ten). It keeps complete turns, has the usual
keyframe diamond, and resets on double-click.

For a custom cutout, open **Video > Mask > Pen**. Click anchors around the
region to keep; drag while placing an anchor for a curved edge, and click
its first point to close. Drag a point or one of its round handles to refine
it. Alt-click a point for smooth or corner; Delete removes the selected
point. Choosing Pen again starts a new path. Position, size, rotation,
Feather and Invert affect the whole path; key the numeric controls to move
it over time. Individual anchors do not animate.

A clip takes several masks. The **Mask** tab lists them: **+** adds one, and
the sliders and the handles on the viewer change the one you pick. **Combine**
says what a mask does with the ones before it: **Add** shows its area too,
**Subtract** cuts it away, **Intersect** keeps only where they overlap. Each
has its own Opacity, Feather, Invert and keyframes.

To keep a mask on something that moves, put it over the subject and choose
**Track mask**. From the playhead on, the mask follows what it covers, growing,
shrinking and turning with it, and gets ordinary keyframes you can edit. On an
adjustment layer it follows the video underneath, so a blur stays on a face.
To keep the size or the angle as it was, delete the Width and Height or the
Rotate keyframes. A subject that turns its other side to the camera still needs a
look and a key or two by hand. A cut or a dissolve inside the clip ends the
tracking; the message says from where to track the next shot.

To hide the faces in a video, a photo or a GIF, select it and choose **Hide faces** in the
library's **AI tools** tab; its settings choose between a blur and blocks, both too strong to see
through. It looks through what your clips show of the file, which takes longer than
playing it. From then on the file's faces are covered in this project everywhere: in every
clip of it, before and after you cut, zoom, speed up or copy one, in versions and in
exports, also when you imported the file twice, and in another project you paste its clips
into. If you let a clip out to footage it has not looked at, that part is covered
whole, and the **Check** tab asks you to run Hide faces again; it then looks only at what
is new. The same happens when another program replaces the file by a different one. An
export you had put in the queue before still shows the faces: the queue says so, and you
have to export again.

**It can miss a face**: one turned away, small, dark or partly covered. The message says
how many it hid and where it found none, so look through those stretches first, then the
rest. For a face it missed, add an adjustment layer with a blur and a round mask, and
choose **Track mask** (**Mask** tab). If it covered something that is no face, put the
playhead there and choose **Uncover** on the card; the same button covers it again. Where
two people pass each other, or somebody moves very fast, one person has several covers, each
with its own button. Undo
takes the whole pass back.

**The file on your disk is not changed.** Give others the exported video: **Collect
files**, an exported timeline (OTIO, FCPXML, EDL) and the project file all lead to the
original, with every face in it. A project that imports the file by itself shows the faces
until you hide them there too. Before you publish, look at the exported file.

To pin a title or sticker to something that moves, open **Animation > Tracking**,
choose **Pick subject**, put the box on it and choose **Track**. Turn on **Grow
with it** first if the title should get bigger as the subject comes closer, and
**Turn with it** if it should tilt with it.

To put smoke, sparks or a light leak filmed on black over your video, open
**Video > Remove BG** and turn on **Luma key**. **Remove: Dark** takes the
black away and **Bright** takes white paper away from a drawing. Raise
**Threshold** until the background is gone. Keep **Softness** high for smoke
and glows, whose dim parts turn gray without it; lower it when the subject is
solid and should not be see-through. Both take keyframes.

To grade one region, add an **adjustment layer**, open its **Mask** tab, and
choose a circle, rectangle or Pen path on the canvas. Set its exposure to
darken a sky, or add Blur to soften a face. Only the masked region receives
the adjustment's grade and effects. Feather softens the boundary and Invert
applies the change outside. Adjustment masks use the whole canvas as their
coordinate frame, and their numeric controls take keyframes too.

The inspector fits any width its splitter gives it. Narrower than about
340 px, each slider takes a line of its own, with its keyframe buttons,
under its label and number; a choice that no longer fits beside its label
(the audio channels, the reverb presets, a color) moves under the label
instead of wrapping in place. A long name in a list (a LUT, a font, a
logo) ends in "…" and shows in full when you point at it. A number
shows as many decimals as its slider moves by (a letterbox ratio of
2.39:1 reads 2.39). The easing menu opens above its button when there is
no room below.

In a clip's **Animation** tab, each preset tile pictures its motion: the
layer where it settles and a dashed outline where it starts (In), ends
(Out) or swings to (loops); hover a tile to see it move. Picking one plays
that part of the clip once in the viewer, silently, and stops.

A title template (Text tab) lands on rows of its own above your footage,
never on a B-roll row, and its layers are grouped: they select and move
together. Alt+click one layer to edit it alone. The same **Templates** hold
a **Counter** (a number that counts up; set where it starts, where it ends
and how long it takes in its Text tab), rolling **Credits**, and a
**Progress bar** that fills over the whole timeline.

Export presets name where the video goes. **TikTok, Reels and Shorts** is
made for a 9:16 canvas; on another shape the dialog says what size will be
exported (a 16:9 project stays 1920×1080) and offers **Make the canvas
9:16**. The canvas changes only when you click it, and Undo restores it.
A 9:16 project opens the dialog on that preset. What you choose instead is
remembered, for vertical projects and for the others apart.
When a mix is normalized to its loudness target, the finished export says
so in green; an amber note means something did not go as asked.

**To export several times**, or go on working meanwhile, click **Add to
queue** in the Export dialog. Change the settings and add another, or open
another project and add that. They run one after another; the button at the
top right shows how far it is, on Home too. Click it to see each one, cancel
it, or read why it failed. Each file shows the project as it was when you
added it: what you edit afterwards is not in it. Keep the app open until
they are done: closing it warns you once, and the desktop app lists what is
left when you open it again.

**To post the same video in several shapes** (desktop app), pick them under
**Also in** in the Export dialog: 9:16 for phones, 1:1, 4:5 or 16:9. You choose a
folder once; the others go beside the first file with their shape in the name.
Every shot is framed on its subject again and titles are fitted to the new shape.
A message says when part of a subject does not fit, so look at that file before
you publish it. Your project stays as it is.

**For more editing elsewhere, or for a client**, the desktop app writes
masters: the **ProRes 422 HQ** and **DNxHR HQX** presets make large files with
almost nothing lost, and uncompressed sound. They need FFmpeg, as other parts
of the app do.

**To use a title, lower third or sticker in another program**, export it with
nothing behind it: the **Transparent background (ProRes 4444)** preset for
editors such as Premiere, Resolve and Final Cut (desktop app), or
**Transparent background (WebM)** for browsers and OBS. The picture in the
dialog shows a checkerboard where the file is see-through. Your project's
background color stays as it is.

For the sound alone, turn **Video** off and choose MP3, AAC (M4A) or WAV,
or pick the **Audio only (MP3)** preset. When the project has captions,
the **Captions** row decides what becomes of them: burned into the
picture (as you see them), an **SRT file beside it** for YouTube and other
sites that take one (the picture stays clean), both, or none. The SRT
matches the exported range. The desktop app saves it next to the video
with the same name; the browser version downloads it.

The camera button under the player saves the frame you see, as a **PNG**
(full quality) or a **JPEG** (a smaller file). The File menu and the Export
dialog offer both too.

Under the player, the outer buttons jump to the start and the end of the
timeline, and the inner ones step a frame. Drag the playhead along the
ruler to hear short snippets of the sound under it, to find a word or a
beat by ear; turn this off in **Preferences** under Playback. The gear at the top right opens
**Preferences** (also on Home); the keyboard beside it lists the shortcuts.
On a laptop with two graphics chips the Windows app uses the fast one. **Save
battery**, in the same place, has it use the other from the next start.
The app's shortcut panel is the source for the current keyboard bindings.
If your hands know another editor, pick it under **Keys of** in that panel:
CapCut, Premiere Pro, Final Cut Pro, DaVinci Resolve or VEGAS Pro. Shortcuts
you changed yourself stay as you set them.
[[Features]] explains the deeper trim, color, keyframe, and audio tools.

**File → New project** saves the current project and creates a new one.
A new project is kept once you do something in it: create a project and
go back to Home straight away, and no empty project is left behind.
**File → Open project** saves the current project, returns to Home and
focuses Search projects; select a saved project card to reopen it. Open also
focuses search when you are already on Home. The project shortcuts shown in
the shortcut panel use these same actions. Home ignores editing/playback
shortcuts so they cannot change a closed project.

If saving fails, New, Open and Back to home keep the current project open
with its edits. Resolve the storage problem and retry; a failed save does
not show a successful-save notification.

Edits made while a save is running are saved before navigation completes.
An edit made just before you reload or close is kept as well, and is there
when you open the project again. The desktop window waits up to four seconds
for its save. If the edit can be neither saved nor kept, the window stays
open once and says so, and the browser asks before it leaves the page.
While a project is opening or the old one is being saved for a switch,
repeated navigation requests are ignored. Home shows **Opening project…**
and disables creation/deletion during loading; retry after it finishes.
A focused project card opens with Enter or Space; its Delete button never
opens it. Right-click a card for **Open**, **Rename…**, **Duplicate** and
**Delete**. **List view**, beside Search projects, shows each project as a
row with its canvas size, length and last edit; Home remembers which view
you chose.

Deleting a project moves it to **Recently deleted** at the bottom of Home,
and the notice that says so has **Undo**. A deleted project waits there
for 30 days: open the section to **Restore** it (it returns to its place)
or **Delete forever** (click twice; this cannot be undone). After 30 days
it is deleted for good. Your media files are never deleted.

Closing or switching projects cancels unfinished captions/analysis and
discards late import results. Reopening the same project starts a new session;
restart unfinished work there. Exports you added to the queue go on, each
from the project as it was when you added it. Close the desktop app before
they are done and they are in the list when you open it again: click **left to
export** in the title bar, then **Export** or **Remove**. A half-made file
starts over.

Choose **File → Save a copy…**, give the version a name, and choose whether
to open it after saving. The original saves first and remains independent:
later edits to either version do not change the other. Both reference the
same footage, so keep those media files available. A project copy is not a
backup of the footage. Save errors keep the dialog open for retry.

To go back, choose **File → Earlier versions…**, or right-click the project
on Home. While you edit, a version is kept about every five minutes: all of
the last two hours, then one an hour for two days, then one a day for thirty
days. The list shows each version's picture, date and length, and how many
clips and seconds it differs by. **Restore** keeps the project as it is now
as a version first, and Undo takes the restore back. If the project's own
file is damaged, the version opens as a copy. A version holds the edit, not
the media files.

## Find and reuse imported media

Past a dozen files, or once there is a folder, **Media** has filters:
combine Search media with **All types**, **All usage** and
**All folders** to find video, audio, images, used or unused files, or one
folder's files; the heart beside the view buttons shows **Favorites only**.
**Clear filters** shows all imports again. **Audio** uses the same browsing
controls but only shows audio files. Stickers remain in their separate tab.
Before anything is imported, the tab shows only Import (and Record).

**Find a moment by what is said.** Type a word in the search. Under the files
with that name you see the sentences that say it, with the file and the time.
Click one to open it in the Source monitor, already marked, and add it. Files
nobody has listened to yet are counted on a button, **Listen to 12 files**. It
runs on this computer, and each recording is heard only once, also when you use
it in another project. Choose the language people speak in **Captions** first if
it is not English. Put words in "quotes" to find them side by side. Videos with a
shot log are searched for what they show as well.

The library's tabs are one row of names, most used first: Media, Audio,
Text, Captions, AI tools, Effects, Transitions, Stickers, Filters and
Adjustment. The row shows as many as fit. **More**, at its end, lists the
rest by name, with Check, Markers, Timeline index and Layouts (and Shot log
in the desktop app). A tab opened from More joins the row while it is open.
The arrow keys move along the row. In the narrowest library, the categories
of Text, Stickers, Effects, Transitions and Filters move from the side
column to a row above the cards.

A file's checkbox shows when you point at its card or reach it with the
keyboard, and on every card once one is checked. With two or more pictures
checked, right-click one for **Make a slideshow**: they land end to end,
each filling the frame with a slow move and a transition into the next.

An imported sound says what it was taken for ("Imported interview.wav as
speech"); point at the notice for the reason. Adding a video or picture
moves the playhead to its end, so the next one follows it; adding music or
a sound effect leaves the playhead where it was.

Choose **Import order**, a name sort, or shortest/longest source duration.
Name sorting puts numbered shots in natural order (Shot2 before Shot10).
Images have no fixed source duration, so they sort after timed media in
both duration directions. Sorting never rearranges timeline clips.

Switch to **List view** beside the file count to see duration, dimensions,
frame rate and file size when available, with the folder, the timeline uses
and Preview on one line under them. Click a **timeline uses** count
to select every referencing clip and seek the earliest one. Counts include
disabled clips and references on hidden, muted or locked tracks; **Unused**
means no timeline reference. It does not remove any source files.

To rename a file in the project, right-click its card and choose
**Rename…**, or in the grid view double-click its name; Enter keeps the new
name and Escape the old one. The file on disk keeps its own name, and clips you have not
renamed show the new one.

Drag a row, double-click it, or use its Add button to place media, just as
with the grid. Search/filter/view choices survive tab changes. Opening or
creating a project clears search/type/usage filters; view and sort last for
the app session. Browsing and selecting uses do not consume Undo steps.

## Edit heavy footage with playback proxies

On desktop, right-click a video card and choose **Create proxy**, then
**Half** (the default), **Quarter**, or **720p** (720 pixels on the short
side). To make a batch, check several video cards and right-click one of
them. A progress toast names each file; **Cancel** stops the remaining work.
Completed copies are added as one undo step. FFmpeg with libx264 must be
installed for this conversion.

The card's **P** badge and tooltip show the proxy's state, size and dimensions.
**P...** means making; **P!** means stale or missing. **Manage media** lists
that information and offers **Create proxies for all 4K and HEVC media**
(also including ProRes). An import hint offers proxies once per heavy import
batch. **Delete proxy** removes the cached file and reference. Undo restores
the reference, and the missing copy can be recreated.

Use **Proxy playback** in the player's toolbar or **View** to compare the
original and proxy without reopening the project. The choice is remembered;
it starts on. Export, saved frames, AI review and analysis always use the
original or its full-resolution decode fallback. Scopes switch the viewer
to that source while open. Missing copies, including on another computer,
and copies made from an original that changed or was relinked are ignored.
The browser build offers the controls but clearly says proxy generation and
deletion are desktop-only.

## Select and arrange clips

Click a picture in the viewer to select the top unlocked clip whose box
contains the pointer. Clicking empty canvas or stage space clears selection.
Hidden and locked tracks do not intercept the click.

With the main track magnet on, drag a clip to the start to make it the first
shot. Linkage carries short titles and sound effects with their shots;
a music bed covering two or more complete shots stays at its timeline time.
Drag a shot's left edge, or delete what is left of the playhead, and its
captions and extracted sound move by the same amount. What sat over the
removed part is trimmed with it; a title keeps its length.

If a track is locked, Delete leaves its clips and a notice names the track.
A copied clip can be pasted into another project: its media comes along.

Adding a title or sticker briefly previews its In animation, then restores
the playhead. Reduced motion skips that preview. Pausing a preview stops it
without a later jump back.

Right-click a clip for the everyday edits in one place: Ripple delete,
Split, **Speed…** (opens the Speed tab), **Reverse** (shows a check while
the clip plays backward), **Copy effects** and **Paste effects** (onto
every selected clip), Rename, Ungroup and Duplicate, among others.

**Deactivate clip** in the same menu (or its shortcut, V by default) turns
the selected clips off: they stay in place, hatched, and preview and
export skip them. With some clips off and some on, it turns them all off;
when every selected clip is off, the menu reads **Activate clip** and
turns them all back on. Undo names which it did.

Name a clip with right-click > **Rename…**, or double-click the name on
its strip (a title's double-click edits its words, so use the menu for
titles). Clear the name to show the file's name again.

Add a transition between touching clips, or click its timeline marker, to
open **Transition** settings. Undo history gives agent edits readable names
such as **Add clip**, **Change opacity** and **Change border width**.

A title an AI agent gave a drop shadow, a border or a colorize shows them
in its **Text** tab (as **Drop shadow**, **Border** and **Colorize**), where
you can change them or switch them off.

## Match and compare color

Select a video or picture and open **Adjust > Match color**. Choose
**Pick reference**, then click the timeline clip whose look you want. The
selection stays on your targets; Escape cancels picking. Adjust Strength
and **Match saturation**, then choose **Match**. Select several targets to
match them together in one Undo step. **Cancel match** discards the work.
Matching replaces the targets' other look settings with editable red,
green and blue curves and Basic saturation; it preserves the master curve, the
curves over the hue,
placement, crop, opacity and chroma key. Strength zero leaves everything
unchanged. Similar subjects match best; clipped tones cannot be recovered.

Turn on **Compare** in the Player header to see the selected clips before
and after their look. Open **Comparison options** to choose **Reference
frame** or **Capture reference**: the captured picture stays on the left
while the live viewer follows the playhead on the right. Choose a vertical
or horizontal split, drag its handle to move it, and double-click the
handle to center it. Arrow keys move a focused handle, and Home/End put it
at an edge. Turn Compare off to release the captured picture. Compare is
only for this session and has no effect on exports or Undo.

Agents can call `match_color` with `reference_clip_id`, target `clip_ids`,
`strength` and `match_saturation`. For an ungraded preview without an edit,
use `preview_frames` with `before: true`; optional
`before_clip_ids` limits the bypass to those clips, otherwise every visible
look, including adjustment layers, is bypassed.

### Change one color

Open **Adjust > Curves** and choose **Hue vs sat**, **Hue vs hue** or **Hue vs
luma**. The graph runs through the colors from red to red, and the middle line
leaves them alone. Drag the point on a color down to make it grayer, turn it
toward the color before it, or darken it; drag up for the opposite. The points beside
it hold the other colors in place, and grays never change.

### Take a grade to another project or editor

Select the clip or adjustment layer, open **Adjust > LUT** and choose
**Export color as .cube**. The file holds the look, the sliders, the clip's
LUT, curves, wheels, HSL and colorize. A LUT knows only a pixel's color, so
vignette, grain, sharpen, masks and effects stay behind; the message names
the ones this clip has. When the color changes over time, the file holds it
as it is at the playhead. **Import .cube** in the same place brings it into
another project.

## Apply transitions at several cuts

Set **Default video transition**, **Transitions** seconds and **Audio
crossfades** seconds in Preferences. In the Transitions library,
right-click a card and choose **Set as default**; its Default badge marks
it. The starting choices are Dissolve, 0.5 s for video and 0.5 s for audio.

Select the clips before the cuts, then choose **Timeline > Apply default
video transition** or **Apply default audio crossfade**. The Keyboard
shortcuts panel lists their keys. One Undo removes the whole application.
With no selection, the nearest eligible main-track cut is used. On audio
tracks, select the outgoing audio clips; the incoming clips need sound
before their in-points. Gaps and locked tracks are skipped, existing
transitions stay, and each new length shortens to fit the join.

## Compose with viewer guides

Choose **Safe margins**, **Rule of thirds**, or **Safe margins + thirds**
from the Player header's guides selector or the View menu. The action box
encloses 93% of the canvas dimensions and is labeled at its top; the title
box encloses 90% and is labeled at its bottom. Use them to keep text away
from edges and balance a shot. They are general guides,
not platform-specific safe-area requirements.

Guides follow the picture when resizing, using a portrait canvas or entering
full screen. They do not block editing handles, appear in exports, change
the project or consume an Undo step. The choice lasts for this app session;
choose **Guides off** to hide them.

## Find a clip on the timeline

Open the library's **More > Timeline index**. Search a clip's name,
its media name, its text (including a title's later lines), or its kind.
Filter by Video, Audio, Text, Captions, Pictures or Other, and sort by
Start, Name or Track. Rows show the track, start timecode, duration and
color label; deactivated clips are dimmed.

Click a row to select its clip, jump to its start and bring it into view.
Up and Down move through rows; Enter selects the focused row. Selecting
on the timeline highlights the matching row too. Double-click a compound
row to open it; the list then follows that compound's own timeline.

## Organize edits with markers

Open **View → Markers**, **Timeline → Manage markers**, or the library's
**More > Markers**. **Add marker** places a note at the playhead. Click a row
to jump to it and edit its note, position and color; choose **Save marker**
to apply all changes in one Undo step. Cancel discards the draft. Position
accepts timecode or seconds with `s`, such as `12.5s`, rounded to the nearest
project frame. Invalid timecodes cannot be saved.

Search matches note text or displayed timecode; the color filter narrows
that list. Ruler flags remain visible while searching. Previous/Next moves
through all markers. Double-click a flag to open its editor, or use the
list's trash button to delete it. Undo restores a deletion. The shortcuts
panel lists marker navigation bindings.

Markers you add keep their timeline positions when clips move. A song's
markers (its beats, bars, parts and drop, from **Beat markers** in AI
tools, the Beat grid or an agent) follow their clip instead: the list
names the clip after the marker's time, with a link icon, and they move
when the song is moved, trimmed, split or sped up. **Detach** (the
broken-link button on such a row) makes one stay where it is, like your
own; giving it a new position does the same. Searching a clip's name
lists the markers that follow it. Notes beyond the last clip are
reachable and appear in the list, but do not make the exported movie
longer. Editing markers leaves clips, gaps and clip selection alone.
Saved markers reopen with the project. Set **Duration** with the same
timecode or seconds rules as Position (zero makes a point marker). A range
draws a band on the ruler; drag its right end to resize it in one undo step.
Its start keeps following its clip when attached; changing only Duration
does not detach it. Turn on **Chapter** to include its start and note in an
MP4 export with **Chapters from markers** enabled. Only chapter-marked notes
are included. Partial exports start the preceding chapter at zero.
MP4 supports up to 255 chapters, and titles use at most 255 UTF-8 bytes.
Chapter exports put their movie metadata at the end of the file. Export
answers list the chapter titles and seconds written. To verify the delivered
file, use `preview_media` with `file`; it reads OpenFrame's Nero MP4 chapter
table and says which other chapter formats it does not inspect.

Use **Export shown markers** to preview and save just the notes shown by
the current search and color filter. **Timecoded notes** keeps frame-exact
positions; **YouTube chapters** uses whole-second timestamps. The export
preview can be selected and copied with your normal text-copy shortcut.
**Save text** uses the platform's save picker or browser download fallback.

Chapter checks flag a missing `00:00` start, fewer than three chapters,
duplicate timestamps, markers at/past the movie end, and chapters shorter
than ten seconds (including the last). You can still save a draft and fix
its markers later. Names without notes become numbered chapter titles.
Times refer to the full timeline, even if an export In/Out range is set;
chapter timestamps round down to whole seconds. This saves a text file for
your video description; chapter display also depends on the destination's
requirements. [YouTube's chapter guidance](https://support.google.com/youtube/answer/9884579?hl=en).

## Check the edit before you export

The library's **More > Check** reviews the edit against the rules
professional editors keep, the same check an AI agent runs: text that
runs past the title-safe area or under TikTok, Reels and Shorts buttons,
text too small for a phone, on screen too briefly to read, or hard to
read against the picture behind it (measured on the rendered frames),
captions too fast, more than two fonts, a title hidden behind its
subject, strobes that flash too fast, black gaps on the main track,
a black ending while the music plays on, media files that are missing,
music that stops dead at the end, sound cut off mid-sound, and a click,
a dropout or a sound cut off where one audio clip meets the next (each
join is played on its own track and measured; its fix is a crossfade
from the clip menu). Choose what you are making under **Made as**.
**Ad** checks for an end card and flags foreground shots enlarged more
than twice their source size on the canvas. Click a zoom tip to inspect
the shot in the Video tab. If small details look soft, reduce Scale or
use a higher-resolution recording. **Social short** sizes text for a
phone. **Cut to music** checks that the cuts land on the beat. A 9:16
project starts on Social short and any other on General video; what you
choose is remembered for each. **File → Check project…** opens the tab
and checks.

**Check project** measures the picture and the sound, so it runs only
when you ask, with its progress shown; Cancel stops it. The findings are
grouped as **Text**, **Timing** and **Sound**, with a count for each and
a summary that says whether anything must be fixed before you export.
Each says what is wrong, what was measured, and what to change in the
app ("Raise Size in the Text tab to 49 or more"). Click one to go to it:
the playhead moves to its time, its clip is selected and the inspector
opens on the tab with the fix. After you change something the tab says
the check is out of date; **Check again** checks once more.

The Export dialog's **Check** row shows what the last check found;
**Review** opens the tab, and **Check project** (or **Check again**, after
changes) checks first. The check never stops an export. It does not
measure loudness: choose a **Loudness** target in Export, or run
**Normalize loudness** in AI tools.

## Manage effects

Select a visual clip or adjustment layer on the timeline, then open the
right-hand inspector's **Effects** tab. Its count shows how many effects
are attached. Adding an effect from the library opens the tab at the new
one. Use the eye to enable/disable an effect, or its trash button
to remove it; Undo restores a removed effect. Filters and color correction
remain under **Adjust**. Inspector tabs wrap when space is narrow.

Effects run from top to bottom. Use the up/down arrows to change their
order, or Reset to restore one effect's defaults and clear its keyframes.
**Disable all / Enable all** sets the whole stack off/on; Undo restores a
previous mix of enabled and disabled effects. **Remove all** clears the
stack and its effect keyframes in one undoable step. Color grading,
transforms and their keyframes are retained. Unlock a track before editing
its effects. Text and caption clips have the same Effects tab.

To reuse a stack, choose **Copy effects**, select another clip, and choose
**Paste effects** in its Effects tab. For several selected clips, use
**Paste effects to N clips** in the Selection inspector. It appends effects
and their keyframes to unlocked visual clips; audio and locked clips are
excluded and the count reflects that. Existing effects, grading, transforms
and timing stay intact. One Undo reverses the whole paste.

This clipboard lasts for the current app session and is separate from
normal clip/keyframe copying. Animation keeps its timing relative to the
clip's beginning, including when copied between projects with different
frame rates. Keys beyond a shorter clip's end are retained so the visible
part of an animated effect keeps the same interpolation.

## Where your work lives

**Desktop:** project JSON and home-screen summaries are saved in the app's
data folder. Saves keep the previous save as a `.json.bak` file, and earlier
versions (**File → Earlier versions…**) take up to 50 MB a project.
Imported media is referenced by its path, so keep the original files
available. Autosave does not make a portable backup of all source footage.

**Browser:** locally imported media and project JSON are kept in the origin private
file system (OPFS) for that browser profile and site. Clearing site data,
changing the site origin, or switching profiles can make those projects
unavailable. Storage failures can leave imported files usable for the current
session without keeping them for a reload. Keep independent backups of your
original media and important project data.
Media imported by its address (through automation) is copied into the same
storage, so the project keeps working when the address goes away; a file
over 1 GB stays linked to its address, and the app says so when it is
imported. See [[Web capability log]].

The OpenFrame rename must preserve existing saved work. Its migration plan
is in [[Renaming]]. The project format itself is documented in
[[Project format]].

## AI features and automation

Manual editing does not require an AI coding agent. The editor's optional
features include auto captions, local analysis, and the AI assistant. Some models or
tools need a separate download or installation; local inference can still
require network access to obtain model files. The current AI assistant uses a
local model server such as Ollama or LM Studio.

**Find the moments in a stream:** import the VOD, place it on the timeline,
then open **AI tools > Find highlights**. Choose the media and optionally
**Choose chat replay** (TwitchDownloader/Twitch JSON, chat-downloader JSON
or JSONL, or timestamped text, up to 32 MiB). Set Count and the minimum and
maximum seconds, then Run. Cancel stops a reading. The first pass streams
the audio; repeat runs reuse its features. Scores suggest moments to
review, not guaranteed highlights: music and game sounds can resemble a
shout. Select a result to seek or use its Play button. **Add markers** adds
all results as Highlight N ranges following that source clip, one undo step;
rerunning replaces those ranges. A range follows its start through edits.
Turn on **Hear candidates** for local Whisper quotes and sentence boundaries;
only candidates plus five seconds of context are heard, and first use may
download a speech model. Results include short quote or phrase titles. Agents use `find_highlights` (source-second times,
optional viewer clip times and transcript keywords), `preview_media` to
review, and `add_highlight_markers` to mark a reviewed reading. Long videos
sample scenes every four seconds after 20 minutes; the answer reports
sampling coverage if its 75-second scene budget runs out.

**Long operations:** a progress toast names the current stage; use its
**Cancel** button to stop. Agents get a job ID if a tool takes over
45 seconds (or immediately with `wait: 0`). Call `job_status` with
`job_id` until `state` is `done`, then read `result` as the tool's original
answer; `failed` includes an error, and `canceled` stays canceled. Without
an ID, `job_status` lists running and recent jobs and the last export;
with one, `cancel: true` stops that job. Text results remain up to 30 minutes within a 32 MiB budget
and 128 recent jobs. Image/audio payloads are released after delivery; ask
for another preview to receive them again. Switching projects cancels
running jobs and releases cached answers. `elapsed_seconds` and
`quiet_seconds` show total time and time since the last progress update.

**Long editing sessions:** thumbnails and analysis features are cached within
byte budgets. Older entries regenerate when needed. The timeline's thumbnails
and waveforms are also kept on this computer, so a project opened again shows
them at once; for a new file they are made while nothing plays. Speech and background
models unload after two idle minutes, so the next use may take a little
longer to start; downloaded weights remain available offline. Back to home
or opening another project releases the previous project's working caches
and undo history. The saved edit and its media remain available to reopen.

**Remove a background:** select a video clip, open Video > Remove BG and
turn on Auto removal (or use the AI tools card). The first time downloads
the model (88 MB, or 0.5 MB on a computer without a capable GPU); after
that it works offline. A bar shows progress and Cancel stops it. When it
finishes, the person plays over whatever is on the tracks below. Turning it
off and on again is instant.

**Read a title aloud:** select a title, open Text > Text to speech, pick a
voice, a pace and a quality, and click **Add voice**. The voice is made on
this computer and lands on an audio track where the title starts; one
Undo removes it and its file. Best quality downloads the full speech model
(325 MB) the first time; Draft downloads a smaller one (92 MB). Normal
pace is a narrator's 2.3-2.8 words a second (Slow and Fast move it half a
word): the app reads the title, measures it and reads it again at the
speed that lands it there, so short words are not rushed. Voices come
with natural pauses, one level, and a quiet room under the silences.

**Tighten a talk:** **AI tools > Remove silences** cuts the pauses and
leaves every piece selected, so what you do next applies to all of them.
**Punch in on the cuts** in its notice, or the **Punch-in cuts** card under
it, shows every other piece a little larger, so the jump cuts look meant;
**Remove** takes that off.

**Cut to the beat:** mark the beats of your music with **Beat markers**.
Then select clips on the timeline, or check videos and pictures in Media,
and choose **Cut clips to beat**: they become one run of shots with every
cut on a beat (or every 2 or 4, in the card's settings). Set **On the
beat** to **Cuts and action** to also put the moment something hits in each
video on a beat. **Add beat hits**
puts a zoom, a flash or a shake on every marked beat; choosing it again
replaces them.

**Switch cameras:** put two cameras' clips of the same moment on separate
tracks, select both and run **Sync audio**. **Angle switch**, on the card
below it, then has a button for each camera at the playhead: the one you
press is shown from there on.

**Change the spoken word:** select a caption and open **Text > Spoken
word** to change what the word being said does: turn it on, pick its color,
and choose **Color**, **Pop**, **Pill** or **Dim** under **Shown as**, then
**Apply to all captions**. The Quiet look is made for one word at a time:
turn on **One word at a time** before generating.

**Caption a voice:** pick a **Look** at the top of the Captions tab; the
captions you generate are made in it, and picking another restyles the ones
you have. If the speech is not English, pick its language, or **Detect
automatically**. **Translate to English** then writes the captions in English
(249 MB once). Read them before you publish: names and numbers go wrong, and
from Japanese, Korean, Chinese, Hindi and Arabic the meaning often does. **Highlight words**, under the looks, colors the words you list in
every caption that says them. **Generate captions** hears the
timeline on this computer. A voice made by the app (Text to speech, or an
agent's voiceover) is captioned in the words it was given to read, at the
times it says them, so a word the recognizer mishears never reaches the
captions. You can keep editing while it listens: the captions land where
the words are when it finishes. An agent can call `auto_captions` after the
cuts: whole lines by default, or `words_per_caption: 2` and
`look: "boldPunch"` for a short. Set
`start`/`end` to caption a stretch, `track_ids` to choose the speech tracks,
and `replace: false` to keep earlier captions. Imported audio intended as
speech should have the Dialog role; music and effects roles are skipped.
`detail: "full"` lists the caption times. Captions, `get_transcript` and
filler removal hear the clip's source window with three seconds of context
on each side and reuse cached words from that file. Their answers report
`audio_seconds` heard (zero when reused), hearing `elapsed_seconds` and
`model`; English uses base.en unless another model is chosen. Whole-line captions use phrase
breaks, up to two lines, at least 0.83 s and at most 20 characters a second
where the available speech window allows. The answer's `readability` names
cues that still need repair. For difficult source speech, choose Accurate
(English), or pass `model: "onnx-community/whisper-small.en_timestamped"`;
review names and technical terms even with that model. This is one undoable
edit.

**Ask the AI assistant for an edit:** click **AI assistant** in the title
bar. It opens as a column at the right of the editor, which makes room for
it (in a window too narrow for four columns the media library steps aside
until you close it; in a browser window narrower than 1066 px it floats over
the editor's right side instead); drag its left edge to resize it. Pick the model server
and model at the top, type what you want in the box at the bottom and
press Enter to send (Shift with Enter starts a new line). The box grows as
you type. While the model works, the steps it takes appear as they run;
**Stop** ends the turn. Each answer that changed the timeline has an
**Undo** button for all of its changes at once, and a failed request can be
tried again. The examples in an empty conversation fill the box for you.

**Connect Codex or Claude Code (desktop app):** open the AI assistant's
**Connect agents** tab and turn on **Allow AI agents**. Then click **Add to
Codex** or **Add to Claude Code**: the app asks that program to add
OpenFrame to its settings and tells you whether it was added, was already
there, or the program was not found (with a link to install it). You can
also copy the ready-made command or, for Codex, the `config.toml` entry.
Start a new Codex or Claude Code session afterwards, and keep OpenFrame
open with Allow AI agents on while the agent works. After updating
OpenFrame, an agent added with the button sees the new tools by itself;
one connected over HTTP (the copied command) needs a reconnect: in Claude
Code, type `/mcp`, choose openframe and Reconnect.

While an agent (or the docked assistant) works, each change it makes is
named in a notice at the top of the window, marked **AI agent** with the
robot icon, so you can tell its edits from yours; your own notices stay at
the bottom. Every change it makes is undoable like your own.

External agents connect only after the user enables "Allow AI agents".
[[Automation]] explains the controls, MCP connection (with step-by-step
Codex CLI and Claude Code setup, and a shorter or a full tool list for
clients that want one), headless rendering, and the `openframe`
command line. An agent's older tool names keep working after an update. [[AI tools]] records the algorithms and limits.

## Make a short in one step

Open **Styles** in the library. Each card is a whole look: captions, zooms on
the important words, color, music under the voice and sound effects.

**From a recording.** Import a video of someone talking, choose a style,
write an opening title if you want one, pick the recording and the longest it
may be, and press **Make a short**. OpenFrame opens a new vertical project,
frames the speaker, cuts the pauses and fillers and applies the style. Your
open project stays as it was; both are on the home screen.

**On an edit you have.** With the talking video on the main track, choose a
style and press **Apply to timeline**. Try another style the same way: it
takes the place of the last one. One undo takes a style away.

Turn off **Captions**, **Punch-ins**, **Music** or **Sound effects** to leave
that part alone. **Split stack** also asks for a second video to play under
the speaker.

The editor waits while it works and shows how far it is. **Cancel** leaves
everything as it was. If your project had music and you ask for other music,
the old track is muted, not deleted.

Everything it adds is an ordinary clip or setting, so change or delete any of
it. If something was left out (no speech, no clear room for the title), the
tab says so, and **things to check** opens the Check tab. The first time, the
speech model downloads; after that it works offline. A 30-second
short takes about a minute and a half, mostly listening.

An agent can do the same with `make_short` and `apply_edit_style`, place
cutaways on the words that name them, and make a whole video from a plan of
shots with `build_video`. See [[Automation]].
## Generate music

Open the library's **Audio** tab: under your audio files, the **Generate
music** card makes an original score on your computer, free to use.

1. Pick a **Style** (Product launch, Cinematic, Upbeat corporate, Lo-fi
   chill or Ambient); the line under it says what it sounds like.
2. Set the **Length** in seconds. **Tempo** and **Key** are optional (each
   style has its own); **Ending** rings out or stops on a final hit.
3. **Preview** renders it (a few seconds) and plays it; **Stop** stops it.
   Not the one? The dice button makes a new take with another seed.
4. **Add** puts it on an audio track at the playhead. With **Bar and drop
   markers** on, markers show every bar and where the drops land, ready
   to cut to; **Stems too** also adds the drums, bass, harmony and lead
   as separate files in your media. One undo removes what Add placed.

Agents get more control through `generate_music` (sections with fixed
times, the loudness, the stems on their own tracks); see [[Automation]].

## Correct a song's beat grid

Select a music clip and open its **Audio** tab: **Beat grid** shows the
song's tempo, where its first bar starts (in the song's own seconds) and
its parts. A generated score already has one. For any other song choose
**Detect beat grid**: the app reads the song on your computer and draws
the grid on the clip, a dot on each beat and a line on each bar's first
beat. A grid holds one tempo: when the song changes tempo, a message says
where, and the grid fits its longest stretch. **Beat markers** in AI tools
follow every tempo. If the lines fall between the kicks, correct them:

- **Tempo**: type it, or play the song and click **Tap** along with the
  beat; the tempo shows on the button and is kept when you stop tapping.
- **First bar**: the arrows beside it nudge the grid 10 ms earlier or
  later; or park the playhead on a downbeat you hear and choose **Set
  downbeat here**.
- **Parts**: put the playhead where the drop (or the build, the outro)
  starts, pick it and choose **Add here**: it starts on the nearest bar.
  Rename or remove a part in its row; its time takes you there.

Each change is one undo step, and the song's beat and bar markers move
with the grid. **Clear grid** forgets it.

### Cut bars out of a song

Mark **In** and **Out** around the bars to take out, right-click the
song and choose **Cut bars**: the menu names how many (Cut 4 bars). Each
mark moves to the nearest bar line, the bars go, the rest of the song
closes up and plays on the beat, and the two pieces meet with a short
crossfade so nothing clicks. The marks are cleared; Undo brings the bars
back. The song needs its beat grid first, and plays at its own speed.

## Add sound effects and natural sound

The **Audio** tab also lists **Sound effects** (whooshes, hits, risers,
message sounds, a cash register, a record scratch and more)
and **Ambience**: wind, a stream, a waterfall, surf, rain, a rocket's
rumble, city traffic and room tone, made on your computer and free to
use. Play a card to hear it first.

- A sound effect lands at the playhead on the **SFX** track (made the
  first time), never in a gap on your voiceover or your music; sounds
  that overlap get a second SFX track.
- An ambience bed lands on the **Ambience** track from the playhead (or
  where you drop it) to the end of the timeline, fading in and out. It
  moves like a recording (gusts come and go, waves break, cars pass) and
  can be trimmed like any audio clip; its level sits under a
  voice as it is.

Each audio track is a stem (dialog, music, effects or ambience), which
the loudness check and agents use; a track the app made knows which it
is, and an imported song counts as music.

## About OpenFrame

**Help → About OpenFrame** shows the version, the license (GPL-3.0-only:
you may share and change the app under its terms) and the open-source
packages it is built with. Its links open the license text, the source
code, this guide and the full list of third-party licenses in your
browser.

## Report a problem or help improve it

Follow [CONTRIBUTING.md](../CONTRIBUTING.md). Include the revision, OS,
desktop/browser target, steps, expected result, and actual result. Share only
media you have permission to share and remove private paths and tokens from
logs. Report it as an issue on the repository.

## Reuse settings

In the clip inspector's **Effects** tab, open **Effect presets…**. Name and
save the selected clip's stack, then choose it on another clip and **Apply
preset**. Presets append effects with independent animation and work across
projects on this device. Rename/delete them in the same dialog. Applying is
undoable; deleting a saved preset does not remove already applied effects.

Use **Copy attributes** in a clip inspector, select the destination clip(s),
then **Paste attributes…**. Choose transform (with crop, opacity, the drop
shadow and the border), lens correction and noise reduction, color, audio (with the EQ and compressor) or effects. Checked
groups replace those settings and their animation; effects append unless
**Replace existing effects** is selected. Timing and source offsets stay put.
Unavailable groups need compatible targets on unlocked tracks. Undo restores
the previous settings.

## Preview trim edges

While dragging with Trim, Ripple, Slip, Roll or Slide, the player shows two
clip-edge frames and their times. Roll compares the outgoing and incoming
frames; Slide compares neighboring clips. Other tracks and transitions are
excluded so the cut is clear. Release to keep the edit; cancel the gesture to
restore it. The whole drag is one Undo step. In a short player the frames
shrink so the preview's title and note stay in view.

## Smooth a slowed clip

Slow a clip down in **Speed**, then choose what stands between its frames
under **Playback**, **Slow motion**:

- **Off** repeats each frame.
- **Blending** mixes neighboring frames: soft, and fast motion looks double.
- **Optical flow** moves the picture along its motion, so it stays sharp.
  Footage that repeats frames, such as a screen recording or a file
  converted to another rate, glides from each picture to the next one.

Optical flow keeps a cut inside the clip as a cut, and works backward and
with a speed curve. Where something moves too far or too fast to follow,
that part of the picture blends. If it looks wrong on a shot, choose
Blending or a less extreme speed. A frozen frame has nothing between its
frames, so the choice is not shown there. For a compound clip, open it and
set the clips inside.

## Nest clips in a compound clip

Select the clips (any tracks: video, titles, sound), then choose **Create
compound clip** from the right-click menu or the **Timeline** menu (Alt+G).
They become one green clip that plays them as they were. Its speed,
position, scale, opacity, blend mode, color, effects and volume act on the
whole group, so a fade or a filter covers every layer at once.
Double-click it to edit what is inside; the bar above the timeline shows
where you are, and its first name takes you back. A change inside shows in
every copy of that compound clip. **Break apart** (Alt+Shift+G) puts the
clips back where they were. Undo works the same inside and out, and saving
or exporting always takes the whole project.

What you hear stays the same going in and coming out. The compound clip sits
on the lowest video track of the clips you chose; if that track is muted and
the others are not, unmute it first.

## Preview sources

Choose **Preview** under a media card to open its source. Play, scrub or step
frames, set **Mark In** and **Mark Out**, then **Add range**. Out includes the
frame you see. The range is placed using the current timeline mode; Undo
removes it. Previewing does not move the timeline playhead. Marks reset when
the preview closes. Image previews offer **Add image** instead.

**Insert** and **Overwrite** also honor the timeline marks. Mark source In
and Out plus timeline In to place that source range at the timeline In.
With timeline In and Out, mark only source In to read forward for that
length, or only source Out to backtime the source so it ends there. Outs
are exclusive in commands; the source monitor includes the displayed frame.
Four marks of different lengths ask for **Fit to fill** (change constant
speed) or **Trim source to fit** (speed one). The separate **Fit to fill**
button overwrites the timeline range using the selected source range; its
binding is shown in Keyboard shortcuts. Too little media leaves the timeline
and marks untouched. Successful Insert/Overwrite clears the timeline marks.
Agents use `edit_from_source` with optional source/timeline In/Out seconds.

To extend a timeline cut precisely, click a clip edge with Select. Its
bracket shows the chosen side. Add edges with Shift; Alt-click or
double-click a touching cut to choose both sides for a roll. Move the
playhead and use **Extend edit to playhead** from Timeline or Keyboard shortcuts.
With no edge selected, it finds the nearest edge on selected clips' tracks
(or all unlocked tracks). The frame nudge actions move selected edges; with
no selected edges they move clips. Escape clears brackets. **Select nearest
edit point**, **Select next edit point**, and **Select previous edit point**
move the edge selection without moving the playhead. A tie chooses the
earlier frame, then the outgoing side; gaps never roll. Limits appear in a
toast. These edits leave gaps even with the main-track magnet enabled.

## Organize media

In **Manage media → Organize folders**, create a folder, then choose it beside
each file. Mark **Favorite** for your preferred takes. Filter the library by
folder (**All folders**, beside the other filters) or **Favorites only** (the
heart beside the view buttons), combined with its other filters. Rename and
delete folders in the same section; deleting a folder unfiles its media and
keeps all clips and source files. Organization is saved with this project and
can be undone. These are virtual folders, so footage stays on disk where it is.

## Remove media

Right-click a media card and choose **Remove from project**. A file that
clips on the timeline use says how many and removes those clips too. To
clear out everything the timeline does not use, open **Manage media** and
choose **Remove unused**. Only the project forgets the file; it stays on
disk, and Undo brings it back.

## Relink moved media

When you open a project whose files moved, their media cards and timeline
clips say **Missing** and a notice offers **Locate**, which opens this list.

Open **Media → Manage media** to check source availability and see file paths.
Choose **Locate…**, pick one replacement, review its path, then **Relink file**.
Every use keeps its cuts and effects; Undo restores the old location. Choose
the same media kind with the original audio/video streams and at least the
original duration. When a proxy exists, the check reports that editing copy.

## Titles that fit the frame

A new title's lines wrap inside the frame's safe area: on a vertical (9:16)
project, inside the column the TikTok, Reels and Shorts buttons leave, so a
long line breaks onto the next instead of running under them. To break a
line where you want, press Enter while editing the title on the canvas.
Titles made before this keep the width they had. On a tall canvas a new
title starts in the upper third, sized to the frame's width and made smaller
until it fits; stickers land clear of titles, and captions above the part
the apps' own text covers.

## Comments, chats, lists and name cards

The **Text** tab's **Social** group has the pieces short videos are built
from. Click **+** on a card to add it at the playhead, or drag it onto the
timeline; it comes with sample words to type over.

- **Comment, Post, Notification, Message, Search box:** a card over the
  footage. A comment's and a message's box grows with what you type; the
  other cards keep their size, so keep their words short.
- **Text conversation:** bubbles come in one after another with a sound
  each. **Ranked list:** the numbers stand, the items come in one by one;
  trim an item's start to move it onto the word it is said at.
- **Freeze-frame name:** put the playhead on a clear face in a video. The
  picture holds for two seconds under the name, and the video goes on
  after it. Remove the clip's background first (Video > Remove BG; you can
  switch it off again) and the person stands out of the gray picture with a
  white outline.
- **Before and after:** select the two clips, the earlier one is the
  before; or put the playhead on a clip with the after one next to it.

Each lands as one group, so it moves and deletes together, and Undo takes
it back in one step.

## Show the sound as a moving graphic

For a song, a lyric video or a podcast clip, open **Stickers > Audio
visualizers** and pick **Bars**, **Line**, **Ring** or **Dots**. Click **+** to
add it from the playhead to the end of the video, or drag it onto the
timeline. Pointing at a card shows it moving.

It listens to the music and voices, not to sound effects. In the inspector's
**Audio visualizer** section you can:

- choose one track or one file under **Listens to**;
- switch **Shows** from **Spectrum** (each pitch, bass to treble: best for
  music) to **Waveform** (the last moments, flowing outward: best for a voice);
- set the number of **Bars**, their **Thickness** and **Corners**, and how slowly
  they **Fall**;
- give it a **Gradient**; its one color is in **Color** above.

**A ring around a cover or a portrait:** select the picture, then click **+** on
**Ring**. The picture is cut to a circle and the ring stays on it when it moves.
For a ring you already have, put the playhead on the picture and choose **Fit
around the picture**.

On a long song the graphic starts moving within a second or two and settles
to its final height when the whole song has been read. Over a bright picture,
a shadow (Video > Shadow) or a darker color keeps thin lines readable.

## Inline title styling

In the text inspector, expand **Style range**, choose a word, and set its color, font, weight or italics. Clear word style restores that word to the title style. Agents can use `style_text_range` with character offsets or a literal match, including all occurrences, to apply color, font, gradient, weight, italic, underline, or size scale. Ranges use UTF-16 offsets with an exclusive end. Typing shifts and trims ranges; inserted characters inside a range inherit it. Run colors override animated base color. The inline editor preserves styling while typing; its caret and selection use the base font, so use the word picker for precise mixed-font range styling. Preview, alignment, text checks and version exports use the same run-aware raster layout.

## A small picture over a large one

Select the picture that goes on top. The arrows beside the Align buttons, under
**Transform**, put it in a corner. One that fills the frame shrinks to a third of it
first; a smaller one keeps its size, so you can try the other corners. Its shape,
mask and animations stay. For two to four pictures at once, use Layouts below.

On the viewer, drag a corner to scale a picture and a side to stretch it one way.
Near its own proportions a side catches; hold Ctrl to pass. **Uniform scale** under
Transform undoes a stretch.

## Layout presets

Select two to four overlapping pictures and open **Layouts** in the inspector. A picture on the main track stays there (in picture in picture it must be the full-frame one), so the timeline never ripples; the others stack above it on Layout tracks. Tiles offer side-by-side, stacked, grid, triptych (three pictures), and picture-in-picture arrangements. Choose **Fill** to crop each picture to its cell, **Subject** to crop it around the person or action in it and follow them as they move, or **Fit** to show the whole picture centered in it (a screen recording stays readable). The pictures move to Layout tracks just above the highest of their tracks, so a label you already placed above them stays on top. `apply_layout` also accepts gap and margin (fractions of the shorter canvas side), rounded mask radius, editable border shapes, and a slide or scale entrance. Clips are placed in input order, with the first PIP picture full frame. Layout replaces position, scale, rotation, crop, mask and their keys, plus clip animations, canvas fill, edge repetition and wiggle. Other effects remain. The whole layout is one undo step. Borders are separate shapes grouped with their pictures; remove an old border before applying another bordered layout.

## Group transforms

A multi-selection has one viewer box: drag it to move, use a corner to scale the arrangement, or the rotation handle to rotate it about its combined center. Each gesture is one undo step. `transform_group` accepts a `group_id` or explicit `clip_ids`, canvas-fraction x/y offsets, a scale multiplier and a rotation offset in degrees. Add `at` in timeline seconds to key every visual member using its own clip-relative time. Existing keys are preserved; audio members remain unchanged. Without `at`, geometry is evaluated at the latest member start and existing keyed paths receive keys there. Times outside a member clamp to that member’s span.

## Motion path points

Select a picture with position keyframes to see its motion path. Drag a dot to move that key position; the gesture is one undo step. A focused dot can also move one canvas pixel with an arrow key. The `move_motion_point` command takes a clip id, an existing key time in timeline seconds, and x/y positions in canvas fractions from center. Both axes receive a key at that time, with existing easing preserved.

## Shape a clip's sound

Select an audio clip or a video with sound and open **Audio**. Beside each
fade slider, choose its curve: **Linear** rises steadily, **Equal power**
uses a sine curve, **Logarithmic** rises quickly, **Exponential** rises
slowly, and **S curve** eases both ends. The timeline draws that shape.
The **Crossfade** row has the same choice; its default is Equal power.

**Pitch** moves the sound up or down by as much as an octave (12 semitones)
without changing its length. It works with speed changes and reverse.
Double-click the slider to reset to zero. This is separate from the Speed
tab's **Change pitch**, which lets pitch follow speed like tape. Pitch
cannot be keyframed.

In **Voice changer**, click Chipmunk, Deep, Robot, Radio, Telephone,
Megaphone, Cave or Monster to apply it and hear the clip's first three
seconds alone. Another chip replaces the audition. Fine-tune Pitch and
the ordinary EQ, compressor, filter, saturation, Robot frequency/mix,
echo and reverb controls. **None** clears those settings and their keys;
volume, pan, fades and tape stop stay. Undo restores the previous settings.
**Normalize loudness** measures the processed sound, including the voice
changer, so a filtered or distorted voice can be balanced with other lines.

## Take the noise out from behind a voice

Select the clip and open **AI tools > Reduce noise**, then press **Reduce**.
Traffic, crowds, wind, music and hiss go down and the voice stays. The clip
plays a cleaned copy; your original stays in the library, and undo brings it
back. A video keeps its picture, and its cleaned sound becomes an audio clip
that moves with it. Volume, EQ and the clip's other sound settings stay.
The first use downloads a small model (9 MB); after that it works offline.

The card's settings hold two choices. **Take out** is **Background**, or
**Voice** to keep the scene and lose the talking, or **Hiss, hum** for music and
other sound without speech: Background would take the music itself away.
**Strength** starts at Medium, which leaves a little of the place in; Strong
takes everything it can. Another person talking close by may stay in part.

## Crossfade audio clips

Where one audio clip ends and another starts on the same track, right-click
the first and choose **Crossfade into next clip**: the first fades out as
the second fades in, at constant power, over the seconds before the cut, so
the cut itself still lands where you put it. It takes the default
**Audio crossfades** length from **Preferences** (0.5 s), or as much as the clips
allow when that is less.
The timeline draws it as a small marker at the end of the first clip;
click it to open the clip's **Audio** tab, where **Crossfade** sets its
length (0 removes it). The second clip rises from the part of its file
before its start, so it needs some: when it starts at the very beginning
of its file, the menu says to trim its start first. Choose the menu item
again to remove the crossfade. Dragging any transition from the
**Transitions** tab onto the cut between two audio clips makes the same
crossfade.

Between two video clips that have their own sound, the same menu has **J cut
into next clip** (you hear the next clip half a second before you see it)
and **L cut into next clip** (this clip's sound runs on half a second under
the next picture). The sound moves to an audio track, where you can roll the
cut further.

## Mix tracks

Open **Mixer** from the timeline toolbar or **View > Mixer**. Move each
track's vertical fader to balance its level in dB, and use pan to place it
left or right. **Mute** silences a track; **Solo** plays only soloed tracks.
The meters show peak and RMS after track gain and pan. The master strip
controls the whole mix, including exports, and shows stereo levels and
short-term LUFS; with many tracks, their strips scroll sideways and the
master stays in view at the right. A drag is one undo step. Double-click a
fader or pan to reset it. Close the panel with **Close mixer** or Escape.

In an audio strip's **Effects** area, choose a processor and press **Add
insert**, or choose **Add preset**. **Dialog cleanup** starts with an 80 Hz
high-pass, a -50 dBFS gate, 4 dB de-essing, voice compression and a -1 dBFS
limiter. Click an insert's name to open its controls, then adjust sliders
or reset it. Its checkbox bypasses it; drag rows or use their up/down
buttons to change order; the trash button removes it. Track effects hear
all of the track's clips together and keep their state across cuts.

For one clip, select it and open **Audio > Dynamics**. Switch on **Gate**
to reduce noise between words, **De-esser** to soften sibilance, or
**Limiter** to hold peaks. Each shows its main control; **More** exposes
attack, hold, release or detector frequencies. **Parametric EQ** adds up
to eight bands with frequency (Hz), gain (dB), Q and filter shape. It runs
after the old Equalizer. Presets also work here and replace the clip's
insert chain; **Insert order and other effects** exposes the full chain.
A limiter's ceiling applies before later inserts and faders, which can
raise the level again. Its lookahead delays sound 5 ms per limiter.


The speaker in the player's transport and on the master strip is **Mute
playback**. It silences previews, scrubbing and auditions, and the master
meters read silence. It lasts for the app session and leaves exports
unchanged. Use **Mute track** and **Solo track** in the Timeline menu or
their entries in Keyboard shortcuts to toggle the tracks of selected
clips in one undo step. Those track settings do affect export.

## Use animated images

Import an animated GIF, WebP or APNG like any image. Supported webviews read
its frame timing and transparency. A new clip lasts one loop; drag its right
edge farther to repeat it. Hover across its library card to scrub frames.
The same animation is drawn during playback and export, including imported
animated stickers. Renaming it in the library keeps it moving: its format
comes from the file, not the name it shows. When ImageDecoder is
unavailable the image is treated as a still. Loops larger than 256 MiB after decoding are refused; use a smaller
animation in that case.

## Change the timeline display

Open **Timeline display** on the timeline toolbar to show or hide waveforms,
video thumbnails or clip names, and choose small, medium or large tracks.
These choices stay with your profile and do not change exports. Medium
retains individual heights set in track menus. On taller tracks (audio,
video and the main track) the name has a line of its own above the lock,
eye and sound buttons; point at a header to read a long name in full. A
tool that would change a locked track's clips does nothing and says which
track to unlock. The inspector can still change a clip you selected before
locking its track.
Right-click a track header and choose a **Track color** swatch to tint its
clips. A clip with its own label color keeps that color instead. **No
track color** removes the tint.

## Move or open a project file

On desktop, choose **File > Collect files**, then a destination folder.
OpenFrame creates a new subfolder containing `project.json` and `media`.
Wait for copying to finish, then move that entire subfolder together. Media,
proxies, LUTs, background-removal cutouts and the fonts you imported are
included. If a title uses a font that is only installed on this computer, a
notice names it: install it on the other computer too. A missing source must
be relinked before collecting. The original project and files stay put.

Choose **File > Open project file** and select the JSON. It opens as a new
saved project; its relative media paths are resolved beside the JSON on
desktop, and fonts that came with it are imported. If media is missing, open **Media > Manage media** and relink it.

On the web, **Collect files** downloads only the JSON. Media remains in this
browser profile. Opening that JSON elsewhere does not transfer its media;
relink the original files there. Automation's `collect_project` is desktop
only, and can name the destination folder itself (`folder`) instead of
asking; `open_project` accepts a `file` path only on desktop.

An AI agent exporting over MCP writes into your Videos folder, in a folder
named OpenFrame, or into a folder it names. It never replaces a file: a
second export of the same name is saved as "Name (2)", and the agent is told.
Only when it names the folder and asks to replace (to supersede its own
earlier export there) does a new file take the old one's place, once the
export has finished.

## Move a timeline between editors

Choose **File > Import timeline…** and pick an `.otio`, `.fcpxml` or FCPXML
`.xml` file. It opens as a new saved project. The result lists the imported
tracks and media, plus anything that could not be mapped. Cuts, gaps,
overlays, audio tracks, dissolves, markers and compound sequences are
supported. Effects and speed changes need rebuilding after import.
On desktop, relative media paths are resolved beside the timeline file.
For missing sources, open **Media > Manage media** and relink the files.
The web build accepts the timeline file but can resolve only HTTP(S) media
URLs; local paths need relinking through its media picker.

Choose **File > Export timeline > OpenTimelineIO, FCPXML or EDL** to save
an editable timeline for another editor. FCPXML is version 1.10; EDL is
CMX 3600 and writes the main video track plus one file per audio track.
EDL omits overlays and markers and represents compounds as black.
FCPXML carries basic editable titles, clip and track levels, ducking volume
keys, linear audio fades, dissolves, markers and chapter starts. Color clips
and shapes become gaps; OpenFrame can recover their color from metadata.
Use the finished video and a final WAV mix as references for the colleague:
cleanup/inserts, grading, picture transforms, advanced title styling and
animation need finishing in the receiving editor. OTIO's OpenFrame metadata
also needs OpenFrame to reproduce those elements.
The export result names each saved file and any format limitations.
Keep the original source files available: these exports do not collect
or render media. Other editors' interpretation still needs checking.

Agents use `open_project` with an absolute desktop `file` path, and `export_timeline` with `format` (`otio`, `fcpxml`,
`edl`) and an optional absolute desktop `folder`. Each answer includes the
import or export report. On the web, export uses the save picker or download.

### Checking an agent-made film

Ask `preview_audio` to hear up to 30 seconds of the mix or one stem. MP3
is the default; if its encoder cannot run, the preview uses M4A or WAV and
names the actual `format`. You can request `format: "wav"` directly.
If a join fades into silence and there is no grid or Bar marker, its
measurements can suggest a target for `trim_clip` with `mode: roll`, within half a second, where
both source files are silent. Apply that target to move the handoff while
keeping the two clips' outer edges.
`audio: false` returns measurements alone. Flat-range advice names pauses
held down by ducking; lower `duck_under_speech min_gap` or choose `open_at`
moments if you want music to rise there.

For portrait hooks, use size 70-110 and two to four words per line;
ordinary portrait titles use 50-90. Explicit lines in an end-card headline
shrink to fit the column before wrapping, down to the readable floor.
A 9:16 end card sizes its headline and button from the safe column, then
gives logo space first if the card needs to fit a shorter room.
Voiceover line start/end answers are the placed clip times; `seconds`
remains the speech length.

With `export_versions check: true`, use `check_times: [1, 11.5, 29]` for
seconds of the master, or `check_at: [0.15, 0.5, 0.92]` for fractions of
each version. Choose one. Cut-downs omit moments cut out of the master,
move end-card moments with the card, and show the opening if none remain.
Rings and spotlights inside compound scenes follow the footage in each
version. On tall versions, captions crossing a ring move above it when
there is safe room; the check sheet reports what moved in `done`.
A version override with `hidden: true` can hide a cinematic-bars adjustment.
On repeating texture without a distinct subject, automatic reframing stays
centered and says so; give `focus` to choose a region yourself. An adapted
title whose fade measures unevenly ends with a cut instead, named in
`options`; the master keeps its original animation.

## Interview cutaways and portrait review

A fitted picture shows its whole source and leaves transparent bands when
its shape differs from the canvas. For a cutaway over an interview, agents
can add the clip with `fit: "fill"` to cover the frame, or `fit: "blur"` to
show the whole source over a covering blurred copy. For an existing clip,
use `frame_region` with `mode: "fill"`, or enlarge it in the Video inspector.
Solid **Canvas fill** covers the entire frame even when the picture is cropped.

Review `export_versions` with `check: true` before exporting. `check_times`
and `check_at` accept up to eight moments per call; request another check
for additional moments. Read `options`: automatic subject framing goes by the
faces found; where there is none it goes by what stands out, and can favor a
background monitor over an interviewee.
Use `preview_media` to locate the speaker in the original picture, then give
`focus: [{clip_id: "the-shot-id", x: 0.68, y: 0.5}]` with that person's
coordinates, measured from the source's top-left corner. An explicit focus
wins over the saliency candidate. Portrait identifiers move out of the
framed subject's box where space permits, and unresolved placements are
reported. Use `overrides` to move a title by hand, or save the portrait as
a project to refine its layout. Inspect the resulting frames again.
