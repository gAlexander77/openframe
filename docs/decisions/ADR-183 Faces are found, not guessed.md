# Faces are found, not guessed

2026-12-25 · Accepted

Where a face is was guessed as the upper half of what stands out in the picture
([[ADR-158 A finished short in one call]]), and a frame was placed on what stands
out ([[ADR-164 Auto reframe finds the subject by itself]]), which on a fast edit was
no better than a center crop. A busy background, a bright screen or a hand can stand
out more than the person.

## Decision

**The app ships YuNet** (Wu, Peng and Yu 2023; MIT; 230 KB), a detector that says
where faces are and never whose. It is part of the app, not a download, so it works
offline and a test checks its hash. It runs in a worker on the processor with the
ONNX runtime the app already carries for Remove background, in the web build and the
desktop app alike. `onnxruntime-web` is imported through transformers.js, which
brings it; it is not a dependency of ours.

**Faces lead the framing where there are any.** The picture's map of what stands out
is replaced by one of only its faces (`led` in `lib/analysis/faces.ts`), each weighing
most in its middle, so that a crop narrower than the face stays on it. All of what
follows it (the path, the cuts, how sure it is, the crop of a version) stays as it
was. Where no face is found nothing changes.

- **A face out of focus does not count** when a sharper one is there (`inFocus`):
  someone in front of the camera, back to it, is larger than the one the shot is
  about. Detail is measured against the face's own contrast, so that a dark face is
  not taken for a blurred one, and its size.
- `auto_reframe`, `export_versions`, `make_short`, `build_video`, `apply_layout` with
  `follow_subjects`, punch-ins and hooks all read the same looks, so all of them get it.
- **Titles and hooks keep off every face found**, or off the largest when there is no
  room for that. On a close-up they go under the chin, which a guess could not do: it
  ended at the eyes.
- If the detector cannot run, framing goes by what stands out, as before, and says so
  in the console only.

**Hide faces covers the file's own picture, and never says it is sure.** The covers are
kept on the media file in the project (`Asset.hideFaces`: the style, the source seconds
that were looked at, and an oval by source second for each face, in fractions of the
upright picture), of a video, a photo or a GIF alike: a still is looked at once and is second 0,
a GIF's seconds are those of its own round. `engine/faceCover.ts` paints them on each frame as it is uploaded, before
the crop, the lens, the effects, a transition, a blurred fill, optical flow or a compound
clip gets to see it. So whatever shows the file shows it covered, and there is nothing to
keep aligned.

- *One file has one record, and one function reads it.* A file imported twice is two assets
  (and in the browser two copies, told to be one by their name, size and length).
  `shareHiding` puts the same record on every asset of a file in each document the store
  takes in (an edit, undo, a project opened or pasted into), so nobody has to look for
  it elsewhere. Where two imports bring records of their own, the first is kept and the
  other adds what it has of seconds the first has not looked at. A paste brings the covers
  the file has now, not those of the moment it was copied, and an earlier version that is
  put back keeps the faces hidden since. `coverAt` says what a frame is covered with, and is
  asked with the frame's own time, never the time that was wanted. FFmpeg is asked for that
  time too: where a frame is held for seconds, it answers the frame after the one wanted.
  `fileKey` reads an address however it is written (slashes, case, `file://`, `%20`, `..`).
- *A file is what it holds.* The record keeps a hash of the file's size and eight pieces of it,
  the way footage search already knows a file (`contentOf`, [[ADR-189 Footage is searched by what is said in it, and heard once]]).
  `checkHidden` compares it when a project is opened, before the Check and before every export,
  and does nothing while playing or editing: a file overwritten under an open project is covered
  whole from the next of those on. Records from before this have no hash and are taken at their word.
- *It fails closed.* A second nobody looked at is covered whole, and `check_project`, the
  Check tab, the export window and every export's answer say which stretches those are.
  Running Hide faces again looks only at what is new. A record in a saved project that is
  there and not whole, in whatever way, a file relinked to one of another size, or one
  overwritten by another, counts as
  not looked at: only an asset without the field hides nothing. If
  the graphics cannot paint a cover, drawing fails; it does not go on without.
- *One strength.* Every cover is worked out from a grid of eight cells along its longer side,
  anchored to the oval, so it moves and grows with the face. A cell is the average of all
  pixels around it, weighed by a Gaussian of one cell. Blur draws the cells smooth, Blocks
  draws them as cells. There is no slider: the only choices are the style and to take a
  cover off.
- *Looked for harder than for framing.* Eight to ten times a second (every third frame at
  24, 25 and 30), and on the first and the last frame of each shot, at 960 and at 320 pixels, in all that the file's clips show and a second past
  their ends. Where a face of one look is not within its own width of any in the next, or the
  other way round, it moves fast, came or went, and every frame between the two is looked at. If it is still
  not found there, all the way from the last find to the next is covered, however long that is within
  0.35 seconds, and up to two widths within 1.5. A face is followed while the detector is 0.4 sure or more and hidden when
  it was 0.6 sure once; it is hidden through 1.5 seconds of not being found, and for 0.4
  seconds before and after. The oval is 1.6 times the width and 1.7 times the height of
  all the face passes between the look before and the look after, and grows while it is not
  found: following the finds exactly left half a face bare where one look had caught only
  its other half, or the head turned fast.
- *A cut is not trusted.* Faces are not followed over a cut, as another person may stand
  in the same place. But a flash looks like two cuts, and a cut that went through a
  conversion of the frame rate has a frame of both shots. So where the small gray pictures
  of the three frames before and the second and third after are alike but for their light
  (a correlation of 0.9), it is no cut; and over every cut that is left, each side's covers
  go on for 0.2 seconds, and up to 1.5 where a face is found again just where it was lost.
- *One cover is one person.* Whoever takes a cover off means the face it is on. Where another face
  could be the same one as well (within 0.3 of its width of being as near, and what the face
  itself goes between two looks: people who walk past each other change places in a tenth of a
  second), both covers end and new ones begin. So a person can have several covers a shot, and
  two whose faces nearly touch share one until they part.
- *What was made before the hiding is not left lying about.* An export still in the queue is told
  of in the message, in its row and with its file, not changed: it is made of the project as it
  was. The still that the viewer is compared with, and pictures of earlier versions made with
  other covers than now, are dropped. A project saved before the viewer has drawn new covers is
  saved without a picture: it would be of the faces. The picture is taken in the same moment as
  the document, and one that an earlier save left is passed on only with the same covers.
- *A cover can be taken off* where it is over no face: at the playhead on the AI tools
  card, or by name with `uncover`. For a face it missed there is the tracked mask with a
  blur ([[ADR-174 A tracked mask grows and turns with its subject]]).
- *It says what it hid, and that it can miss some.* The answer and the message give how
  many faces were hidden and every stretch of half a second or more where none was found;
  the tool's answer also lists what looked nearly like a face.
- *It counts faces, not people*: anew in every shot and wherever one's covers end and begin
  again, since who somebody is is not looked at, and
  in all that the project shows of the file, inside compound clips too. A flash that whites
  out the picture, and a frame blended of two shots, can still count a face again.

**Where a file's picture goes.** The viewer, exports in the page and through FFmpeg (which
is handed finished frames), GIFs, stills, `--render`, the source monitor, effect previews,
compound clips' thumbnails and the home screen's cards all draw through the one place that
paints the covers. Playback proxies are covered as they are drawn. The pictures
of a file that an agent or the shot log's describer is shown, the timeline's filmstrip, the
library's card and hover, and the shot log's pictures are covered on their own. A filmstrip
takes a key frame that is near enough for the time it stands for, so each thumbnail keeps the
time of the frame it is.

| Made from the picture | What of it |
|---|---|
| The matte of Remove background, and text behind a subject | A gray outline, no picture; it is made from the uncovered frames |
| A cutout of a picture | A new picture file, which takes the covers of the picture along. One made before those faces were hidden is bare, and the Check names it |
| Playback and thumbnail proxies | Bare, in the app's own storage; in no exported video, but Collect files copies them with the originals |
| Thumbnails kept for the next session | Bare, in the app's own storage; covered as they are drawn |
| Framing, stabilizing, tracking, footage search | Read on this computer from the uncovered frames; they keep numbers and no picture. What a shot log said of a face before it was hidden stays in its text |
| Freeze frame, reverse, repair, stabilize, slow motion | No new file; worked out from the covered frame |
| Collect files, OTIO, FCPXML, EDL | Point at or copy the original, bare: they say so |

## Measured

**The detector**, on 530 Open Images V7 validation pictures (CC BY 2.0) with faces
marked by people: 350 with 642 faces, 90 with people and no face, 90 with nobody.
Score 0.6 or more:

| | Faces found | Finds a face where there is none, of 90 and 90 |
|---|---|---|
| BlazeFace short range | 32% | 11, 23 |
| BlazeFace full range | 40% | 2, 1 |
| **YuNet, 320 px** | 65% | 11, 16 |
| **YuNet, 640 px** | 76% | 14, 19 |
| YuNet, 960 px | 81% | 12, 23 |

At 640 px it finds 42% of the faces lower than 4% of the picture, 70% up to 8%, and
80 to 89% of the larger ones. What it misses of those is mostly partly hidden,
turned away, on its side or very dark. What it finds wrongly is mostly animals,
drawings, masks and statues.

**Against the guess**: the guess is on the largest face in 32% of the pictures, YuNet
at 320 px and 0.7 in 62%. Where there is no face, the guess says a head on 87% and
78%, YuNet on 9% and 12%.

**Time**: 28 ms a picture at 320 px, 93 at 640, about 200 at 960, in a headless
browser on a shared machine; the first one takes 1.5 s. The smaller ONNX runtime
made for the processor alone was as fast and would have added 14 MB.

**Framing 16:9 into 9:16.** Stills: 186 of the pictures above. Clips: nine freely
licensed edited films, up to 90 s of each, 151 moments where one could say what the
shot is about, marked by eye before any framing was run. Right is the marked place
in the middle 60% of the frame:

| | Center crop | Before | Faces lead |
|---|---|---|---|
| Stills | 49% | 48% | 67% |
| Stills where a face was found | 49% | 53% | 83% |
| Clips | 60% (90) | 69% (104) | 80% (121) |

On two of the nine clips the center crop is still best (20 of 20 against 17, 19 of 22
against 17): both are cut to keep everything in the middle. Pictures without a face
moved by more than 5% in 2% of cases. A face that weighs the same all over gave 82% and
122 clips, and 4 to 5%: the same, but a crop narrower than the face could sit on its edge.

**Titles**: seven shorts made from five of the clips, before and after, looked at. Two
titles came off eyes or a mouth. One went onto the mouth of a second face, in an
opening whose shots leave no band free of faces for its three seconds. Four are
where they were, one of them over a forehead, as nothing else is free.

**Hiding**, on the first 30 seconds of the same nine clips. The check is a second look
by the same detector at pictures the first never saw: other frames, mirrored, and
half as large again. A face counts as covered when its middle four fifths are: 971 of
1,021 finds at 0.6 (95%), 912 of the 924 at 0.7 (99%). With ovals a little smaller it left 17 of
the surer ones; looked at one by one, 15 of those are no face, one is a cut-out and one is a
picture on a wall. Looking five or three times a second instead of eight to ten lost 1 and 2% more. The numbers of the ovals were chosen on these clips, and the same
detector shares its blind spots, so **the pictures marked by people say more: of their
642 faces the two sizes together find 84%** when 0.6 sure (89% at 0.4), and 90% (93%) of
those at least 8% of the picture high.

It took 1.6 to 1.9 seconds for a second of footage, on a shared machine, and takes a sixth more
since the third review (below). The nine clips'
covers take 1.1 MB of project file for an hour, and finding a frame's covers in an hour
of 3,000 faces takes 0.1 ms.

**Painting**, on an RTX 500 Ada laptop, headless, on a shared machine: 1.0 to 1.7 ms a frame
for one face a tenth of the picture wide, 1.7 (1080p) and 3.2 ms (4K) for one a third wide,
2.3 to 2.4 ms for six faces, and 1.9 to 2.1 ms for a picture covered whole. A whole export
took 10.0 to 10.7 ms a frame at 1080p with covers and 10.6 without, 37.3 to 37.9 and 37.4
at 4K: nothing that can be told from the noise.

**What an edit can do to it.** The first version laid adjustment layers over the clip and
moved them after every edit. A reviewer who exported files instead of looking at
stills found bare faces in seven ways, none of them told by the Check. `hide-faces.js` now
exports each case, decodes the file and runs the detector on it, and exports it without the
covers too, where the detector has to see the faces: 38 ways of changing or exporting a clip and the
eight of the third review below (GIF, WebM with alpha and the frames FFmpeg is handed for ProRes 422 and 4444 among them) and
five kinds of file (HDR, turned, pixels that are not square, shaken and stabilized, flashes and
blended cuts). At most 8% of the detail of a bare face is left in any of them, and 3% or less in
all but two. The first version, put through the first 30, failed 25: in 12 a face was wholly bare, and in 11 of those
the Check said nothing.

**Cuts that are none.** The same nine clips, 17 seconds of each with a one-frame flash every
second or a dip of the light every two, and 24 seconds put through a blending conversion
of the frame rate. 256 of the 287 false cuts are told by the likeness of the pictures around
them, and none of the 147 real or blended ones is taken for one (they reach 0.62, blended
0.83). A second look at the lit frames, and at two frames on either side of the blended
cuts:

| | Faces bare on flashes, of 120 | Around blended cuts, of 1,132 | Picture covered |
|---|---|---|---|
| Covers end at a cut, flashes count as cuts | 32 | 8 | 16.4%, 25.9% |
| Covers go 0.2 s over a cut | 2 | 4 | 24.0%, 28.5% |
| **And flashes are told** | 1 | 4 | 24.2%, 28.5% |
| With 0.07 s for 0.2 | 1 | 4 | 23.2%, 27.6% |
| With 0.3 s | 1 | 4 | 25.2%, 29.4% |

Of the five left, four are seen on one frame alone and on none beside it. One is a face in a
shot of 0.4 seconds that the detector was at most 0.55 sure of: the answer names it as nearly
a face. Hiding such a one because the next shot has a sure face in the same place would catch it, and
cover 0.6 to 1.9% more of every picture, so it is not done. What the 0.2 seconds cover for nothing is about a
fortieth of the picture on a fast edit. Faces counted in the clips with flashes fell from 244
to 91. In exported files, where the detector is sure of a face on the same frame of the
untouched clip (0.7, or of the blended clip without covers): 1 of 122 bare on flashes, which is
no person's, none of 394 in the dips and none of 103 around the blended cuts.

**An hour with 3,000 faces**: telling what a timeline shows of its covers took 10 to 14
seconds after every call, as each frame asked each face. The faces are now looked up by
second: 0.1 seconds.

**Undoing it.** A film of a drawn face, 120 frames, moving on a path that is known exactly.
The attacker is also given each cover's place, the wall behind it and the face's outline, and
solves for the one face that explains the cells of all frames, at up to 600 steps and five
strengths of smoothing, of which the best counts. It is one film and one path: a sign, not a
proof.

| Cells | Detector's score of the best rebuild (the face itself 0.94) | Its likeness to the face |
|---|---|---|
| One pixel each, as the first version did | a clear face | |
| Plain averages with hard edges | 0.91 | 0.76 |
| Averages three cells wide (B-spline), 8-bit | 0.81 | 0.58 |
| The same, from an exported file (150 steps) | 0.60 | 0.50 |
| **Gaussian of one cell**, 8-bit | 0.70 | 0.27 |
| **The same, from an exported file at 40 Mbps** | 0.32 | 0.23 |
| The whole picture covered, from an exported file | 0.22 | 0.21 |

8-bit is what an export without loss would hold. The Gaussian's rebuild from it is a head's
outline, which the attacker was given, with one faint band at the height of the eyes and a
darker patch at the mouth: enough for the detector to call it a face, and not for eyes or a
mouth to be told. From an exported file the band is gone. Three cells wide gave back the dark of
both eyes and the mouth, and hard edges a face anybody would know. A first run with 80 steps
had given the Gaussian 0.49: an attack that is stopped while it still gains says too little.

**What a second review of exported files found** (a face left as it was in each): the clip of a
second import, pasted elsewhere; a copy made before the hiding; the wrong file's face, taken
off by a button made for another; a damaged record read as "looked at, nothing found"; and the
frames beside cuts that are none. On the screen: thumbnails, effect tiles and the shot log.
Most had one of two causes: places that looked for a file's record in their own way, and
places that asked for a cover at a time that was not the frame's.

**What the cases it had not reached found.** Noise reduction bared every face, and so did a
whole export with optical flow that began between two frames of the file. The cover was painted,
without an error, and onto one pixel in the corner: both upload a frame into a texture that is
read by its mipmaps, which are made after the cover, and until then WebGL answers 1 x 1 for its
size. That size was then remembered. Flow from a file's first frame had passed, because a plain
frame had been drawn before. The texture is now read plainly while it is covered, and a
size of 1 x 1 stops the drawing.

**What a third review found**, each made again before it was fixed and exported again after. How much
of the face's detail was left:

| | Before | Now |
|---|---|---|
| A drawn face going 2.5 of its widths in 0.1 s | bare on 12 of 18 frames, up to 0.68 | 0.003 |
| The same, 4 widths | 8 of 12, 1.0 | 0.004 |
| A photographed face in a pan of 0.55 s without motion blur | 6 of 11, up to 0.92 | 0.011 |
| Two faces pass, the covers of one are taken off | the other bare once they had passed, 1.0 | 0.01 |
| A photo, a GIF | 1.0, and no word of it in the Check | 0.013 |
| The file overwritten by another film | 1.0, "faces hidden" | covered whole, and said |
| `preview_media` of the same file by another address, or of a copy | 1.0 | as by its own |
| The still the viewer is compared with | 1.0 | gone |
| The pictures of earlier versions, and of a project saved right after the hiding | the faces are found in them | none |
| An export added to the queue before | bare without a word | bare, and said |
| A save under way while the hiding is undone | a bare picture saved as a covered one | covered |

The last one was found by the drive alone, which passed on some runs and failed on one: the save took its picture
after waiting for the disk. A check that fails now and then has found something.

The first two and the pan are one mistake: a face was linked up to two widths from one look to the
next, and past that its covers simply ended on both sides. Linking further does not help, as two
people are then one path sooner, and that was the other mistake: the nearest find is not the same
face when two pass each other. So paths are linked less far (one width), end where there is doubt,
and what lies between an end and a beginning is covered.

*What that costs.* On nine clips of 14 seconds, 1,619 looks for 1,425 (14% more). On four of them, the
old and the new scan by turns in one page, 18% more time. Every frame of those four was looked at, to know where each face is:

| | Picture covered before | Now | Finds at 0.6 bare before, now |
|---|---|---|---|
| First, 13 cuts | 16.6% | 21.4% | 0, 0 of 205 |
| Second, 3 cuts | 38.6% | 41.9% | 2, 0 of 1,083 |
| Third, 10 cuts | 12.0% | 12.8% | 0, 0 of 356 |
| Fourth, 4 cuts | 16.1% | 16.4% | 2, 2 of 144 |

Joining finds that are far apart cost most of it: a doubtful find in another corner was hidden because
a sure one was near it in time. It is now only covered between, and does not count as sure.
Without that the first clip had 24.5%. The covers of the four clips went from 53 to 91, as people who
stand close together are given new ones; the message counts them all.

**The lessons.** A record that has to be looked for will be looked for in a different way
somewhere: give everyone the same one. A cover that has to be kept in step with a picture will be out of step
somewhere: put it where the picture comes from. Blocks are no protection by being blocks:
a face that moves under a grid gives another sample of itself on every frame, so what
counts is how little of its detail reaches a cell, not how large the cell is. And a check that
looks at the project cannot see what only the exported file shows. That a face is found is no
proof either: a skin-colored blur with something dark on top is a face to the detector, so the
drive compares the detail with the bare frame. It found one more this way: Chromium uploads a
video whose pixels are not square at its stored size, not the size it reports, and
the cover sat beside the face. The size is now asked of the graphics. A new pass that reads the
file's frames (noise reduction was built beside this) needs its own case in that drive: that it is
handed the covers says nothing of where they land.

## Considered

- *A larger picture* (640 px): 71% of the stills right against 67%, for three times
  the time. Not worth it for framing.
- *Weighing larger faces more*, *holding a face through looks that miss it*, *leaving
  out small ones*: no better (117, 118 and the same of 151), so not built.
- *MediaPipe's or a cloud's detector*: a dependency, or a server.
- *Following each face with the tracker of [[ADR-174 A tracked mask grows and turns with
  its subject]]*: it needs a box to start from, drifts, and ends at the first thing that
  passes in front. Finding the face again in every tenth of a second does not drift.
- *Adjustment layers above the clip*, one mask a face: built first, since each cover could then
  be moved and restyled by hand. They were bare under a transition, a compound clip, an
  effect that moves pixels, a blurred fill, and in every project made from the file.
- *An effect on the clip*: follows by itself, but a copy without effects, a new clip of the
  file and the blurred fill are bare.
- *A strength slider*: its lower end is a recognizable face.
- *A solid shape*: cannot be undone at all, but nobody would publish it. The blur and the
  blocks keep the color of a head and nothing of the face.

## Limits

- The two numbers in `inFocus` were chosen on the clips they are measured with. On the
  stills, which had no part in it, the rule changed nothing.
- Of two sharp faces the larger wins, whoever is speaking.
- **Hide faces can miss a face**, most of all one that is turned away, cut by the edge,
  small, dark or partly covered. It is a start that has to be looked through, and it says so.
  What else tells who somebody is (a voice, a name, a tattoo) is not its matter.
- The covers belong to the project, not to the file on disk: the same file imported into
  another project, or removed and imported again, is bare there until Hide faces is run. So is what other
  editors get, and an older version of this app that opens the project.
- **Two people who change places across a soft cut the app does not see**, or in the first tenth of
  a second of a shot, can share a cover: taking it off bares both.
- A file overwritten while its project is open keeps its old covers on the screen until the
  Check, an export or the next opening of the project looks at it.
- A single cover cannot be moved or sized, only taken off.
- A face at the edge of a stretch looked at earlier is not followed across the join; each
  side holds its covers for 0.4 seconds instead.
- Colors stay: hair, skin and clothes around the oval can still tell somebody to a person
  who knows them.
- **Captions on a tall canvas were not changed**: they already sit as low as the phone
  apps leave free. On an extreme close-up that can still be on a chin; higher would be
  the mouth. On a wide canvas they move under the head as before, now to the real chin.
