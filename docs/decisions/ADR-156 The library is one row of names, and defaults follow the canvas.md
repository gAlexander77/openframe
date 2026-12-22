# The library is one row of names, and defaults follow the canvas

2026-12-22 · Accepted

An audit of the editor against CapCut found fifteen unlabeled tabs in two
rows at 1280 x 720, defaults that ignored a vertical canvas, and
commands only an agent could reach.

**One row.** The library shows CapCut's row: icon over name, the main tabs in
order of use, and as many as fit. The others are named in a More menu, with
the tabs few edits need (Check, Markers, Timeline index, Layouts). Shrinking
to bare icons was dropped: a menu of names costs one click, an unnamed icon
costs a guess each time. An open tab is always in the row, so the row says
where you are. A main tab is one line in `MAIN_TABS`; which fit is
`libraryLayout.ts`. Shot log is listed only where it can run, on the desktop.

**Defaults follow the canvas, choices are remembered for its shape.** On 9:16
Export opens on TikTok, Reels and Shorts and Check on Social short; a title
takes the upper third, sized by width. A choice made for a vertical project
is kept apart from the one for other shapes, because one memory for both
would bring back the wrong preset at every switch.

**Commands get buttons where the need shows.** Punch-in cuts sits under
Remove silences and is offered when that ends; Angle switch under Sync audio;
Cut clips to beat on the Beat markers card. Each runs the agent's command
as one undo step. Cut clips to beat re-times the selected clips rather than
placing new ones, so their ids, grades and effects survive.

**Rare controls fold, they do not go.** Stretch, Tilt and Anchor are under
Advanced, open when a clip uses them. The J and L cuts are a fixed half
second; the roll tool sets any other length.

The chord for Save frame still writes a PNG; the button became a two-item
menu for JPEG.