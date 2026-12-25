# Agent playbook

<!-- Generated from src/lib/mcpGuide.ts by
     `UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts` in openframe-application/;
     npm test fails when this file is out of date. Do not edit by hand. -->

How an AI model should make a video with OpenFrame's MCP tools. A model gets the same text three ways: the `help` tool (topics `ad`, `epic_edit`, `documentary`, `voiceover`, `social_short`, `design`), the MCP prompts `make_ad`, `epic_edit`, `documentary` and `social_short`, and the resources `guide://...`. Every tool is in [[MCP tools]]; connecting is in [[Automation]].

## Design rules

- Hook: the product or the most striking image in the first 1-2 s, the proposition within 3 s, the brand within 5 s (TikTok's and YouTube's creative guides).
- Pacing: social ads 1-3 s a shot, brand spots 2-5 s; epic edits cut on the beat, every 2-4 beats in a build and every beat after the drop.
- Words: one idea per title, 2-6 words for a headline, on screen long enough to read twice (0.4 s a word, 1.5 s at least); lower thirds 3-6 s; captions at most 20 characters a second, two lines.
- Type: at most two font families, a bold one for headlines and a clean sans for the rest. style.size is in pixels of a 1080-tall canvas. 16:9: headlines 90-160 (one- or two-word slams up to 240), nothing under 49. 9:16: hooks 70-110, other titles 50-90, 2-4 words a line, nothing under 31. Nothing under 49 on 1:1 or 43 on 4:5.
- Place: inside the 90% title-safe area (align_clips margin 0.05); on 9:16 clear of the bottom 35% and the right 19%, where the apps' buttons sit.
- Contrast: text over footage needs a 2-3 px outline (style.stroke) or a box (style.background); a soft shadow barely helps over a bright sky. Aim for 4.5:1; check_project measures it on the rendered picture.
- Color: one grade over every shot, so the piece reads as one film: add_adjustment_clip over the whole length, then set_color on it. Titles and shapes added without track_id land above it and keep their own colors.
- A region: set_mask on an adjustment clip limits what it does to that part (a circle over a face with add_effect blur; a feathered band over the sky with set_color adjust exposure; invert treats everything outside).
- Motion: titles get an in and an out animation (set_animation); push slowly into stills (frame_region); do not move everything at once; a whip transition follows the direction of motion.
- Screen recordings: the parts are small. preview_media with one time and grid true shows a frame with tenths ruled on it: read the control's region there. frame_region pushes in on it and moves between controls; add_callout rings it as the voice names it, dims the rest and glides to the next with to (sound true clicks on arrival); add_text anchor pins a label to it. Look for a ring carried off screen in check_project.
- Flashes: never more than three in any one second (WCAG 2.3.1; UK ad rules test for it).
- Sound: voice first, music 10-15 dB under it (duck_under_speech); a whoosh on fast transitions; an impact on a reveal, with a riser that peaks on it (add_sound_effect end_at) and a beat of silence before the biggest hit; silent footage gets its place's own sound, low (add_ambience); music fades out over 1-2 s (set_fades). Listen with preview_audio before exporting.
- Loudness: online -14 LUFS with true peak at most -1 dBTP; EU broadcast -23 LUFS / -1 dBTP (EBU R128); US broadcast -24 LKFS / -2 dBTP (ATSC A/85).
- End: logo, product, one call to action and where to go, held 2-3 s.
- Check: preview_frames over the whole piece, preview_frames with start around cuts and moves, then check_project; fix, check again, export.

## The shot log, a second transcript

Desktop app only. A local vision model describes the picture (a 2.9 GB download the first time) and ffmpeg measures the shots and sound; everything runs on this computer.
1. analyze_footage {asset_id} reads a video; speech true also hears it. It takes minutes: follow it with job_status. A canceled run keeps what it described, and the same call continues it.
2. get_shot_log {asset_id, from, to} reads the picture, on-screen text, cuts, sound and words heard; detail brief skims a long file. get_shot_log {query} searches every analyzed video for an action or on-screen text ("quoted" words must match). get_shot_log {asset_id, time, question} looks at one moment again.
3. Before cutting ranges out, call_tool suggest_edit_points {asset_id, ranges} answers better In and Out points and how to join them (cut, dissolve, punch-in, J or L cut). They are hints: look at each range with preview_media first.

## Stream clips, from a long VOD to a batch of shorts

1. import_media the recording.
2. find_highlights {asset_id, count: 10, min_length: 15, max_length: 60}. chat_file adds the chat replay, which often beats sound alone; times adds moments viewers clipped (source seconds). Videos up to two hours also get their scenes read; ask scenes true on a longer one.
3. preview_media {asset_id, times: [one highlight], grid: true}: read the facecam's rectangle (x, y, w, h, fractions of the picture).
4. create_clips {asset_id, clips: the highlights, template: {layout: "stream", facecam: {x, y, w, h}, captions: {words: 2, look: "pop"}, hook: true, credit: {name, handle, platform}, loudness: -14}} makes one project a clip: facecam over gameplay, captions (look takes any other, such as boldPunch or pill), an opening hook, the streamer's credit.
5. open_project one of them, preview_frames and check_project {kind: "social_short"}; fix its hook, captions and framing. They are ordinary clips.
6. export_video {project_ids: [], loudness: -14} exports every clip made this session (folder chooses where); follow it with job_status. ratios adds other shapes.
Credit the streamer in every clip and work with permission. A bare re-upload is not a finished clip: captions, a hook and deliberate framing are. Check the platform's current rules before publishing.

## A professional ad

Making an ad (15, 30 or 60 s):
1. new_project {name, width, height}: 1920x1080 for YouTube and TV, 1080x1920 for Reels, TikTok and Shorts, 1080x1080 or 1080x1350 for feeds.
2. import_media the shots, the logo (PNG with transparency), the music and the brand's font files (each answers the family to name). preview_media each video to see what is in it. set_brand {name, primary, accent, background, text, heading_font, body_font, logo, url, tagline}: every title role and ad element draws from it.
3. Script it in beats: hook (0-3 s), problem or desire, the product, proof (a feature, a number, a demo), offer, call to action. Short lines.
4. add_voiceover {lines: [{text}], read_as: "ad"} (help topic voiceover to direct it): voice and captions land at their real lengths, and the answer says where. review_voiceover hears it back; retake_voiceover fixes a line. Then cut the picture to the voice.
5. A shot under each line: add_media_clip {asset_id, start, duration, in, fit: "fill"}. frame_region pushes in on stills and details; set_picture canvas_fill blurs behind footage that does not fill the frame; set_speed 0.5 slows a hero shot. A screen recording needs its parts large: help topic design, Screen recordings.
6. The look: add_adjustment_clip over the whole ad, then set_color on it ({filter: {type: "teal", intensity: 0.6}} or a lut). set_transition between shots, or plain cuts.
7. Words: add_text with a role (headline, subhead, label, cta, badge) for each idea, then set_animation in (wordPop, letterRise, typewriter) and out. add_ad_element offer_badge for the offer, cta_button for the ask, lower_third for a name; add_text counter counts a proof number up ({n}); text_behind_subject puts the hero title behind the person. set_caption_look {look, y} styles the captions (boldPunch, pill or boxed read well on social) and moves them clear of what a callout points at.
8. Sound: music on an audio track (add_media_clip, or generate_music with its final hit on the end card), fit_music to end it with the video, duck_under_speech {track_id: the music's} under the voice, add_sound_effect on reveals, set_fades at the end.
9. add_ad_element {element: "end_card", start, headline, cta}: the logo, the button and the url, held 2-3 s.
10. preview_frames over the whole ad, preview_audio across the hook and the last line, check_project {kind: "ad"}, measure_loudness {spec: "online", loudness: -14}. Fix what they find and check again.
11. export_video {loudness: -14}; export_video {frame_at, format: "jpg"} for the thumbnail. Other shapes and lengths: export_versions {ratios: ["16:9", "9:16", "1:1"], durations: [15, 6], textless: true, loudness: -14, check: true} answers one sheet of them all; fix a version with its own overrides or focus (check_times shows the same moment again), then call it without check. A version that needs work by hand: save_projects true, open_project it, fix, export_video.

## An epic edit

Making an epic edit (a hype video, a montage, a music-synced velocity edit):
1. new_project; import_media the clips and one strong track with a clear beat and a drop. No track? generate_music {style: "launch" or "cinematic", sections: [{name: "intro"}, {name: "build"}, {name: "drop", at: the climax}, {name: "outro", end_at: the length}], markers: ["beats", "bars", "drop"]} (their bars are chosen to land on those times; plan_only true tries a form first), then go to step 4.
2. add_media_clip the track, then analyze_music {clip_id, markers: ["beats", "bars", "drop"]}: tempo, bars, sections and the drop in timeline seconds, as markers that follow the music. When the bars fall between the kicks or the drop is wrong, correct it with what you know: analyze_music {clip_id, correct: true, bpm, first_downbeat, cues: [{at, label: "drop"}]}, in the file's seconds.
3. fit_music {clip_id, drop_at} puts the drop at the climax, often 25-40% in. cut_music takes whole bars out of a song that is too long, or repeats them in one too short. No drop? delete_clips {start, end} the beat before a bar about a third in, for a breath of silence, and edit_markers add label "Drop" at that bar.
4. preview_media each clip with shots: true for its shots and their impacts, then cut_to_beats {media: [{asset_id, in}, {asset_id, hit: an impact}, ...], grid: "beats", pattern: [4, 4, 2, 2, 1, 1]} lays them end to end, every cut on the beat, and with hit the action too. Shape it to the song: wide shots and the title in the intro (every 4 beats), faster in the build (2), every beat on the drop, slow motion in the breakdown. One call a section with start and end, or one pattern for all.
5. Speed: set_speed {clip_id, ramp: {at: a beat, moment: "slow"}} lands a slow moment on a hit without moving the cuts. Add optical_flow: true to anything slowed, so it glides instead of stepping.
6. Hits: add_beat_hits {effects: ["flash", "zoom"], marker_label: "Drop"}, or at_cuts true; it keeps flashes to 3 a second. set_transition whipLeft, whipRight, zoomPunch or spinBlur at a few cuts, in the direction of the motion.
7. The look: add_adjustment_clip over everything with set_color {clip_ids, filter: {type: "teal", intensity: 0.6}, adjust: {grain: 0.15}} on it; add_cinematic_bars; set_picture {motion_blur: {on: true}, edge: "mirror"} on clips that punch or whip, so no black shows at the edges, and wiggle for a shake on the drop.
8. Titles: big, short, bold words (one face, size 160-240, a dark style.stroke over bright shots) with set_animation pop or zoomIn; text_behind_subject for the hero shot.
9. Sound design: add_sound_effect rise with end_at on the drop, impact or subDrop on it, whoosh on the whips; set_sound filter lowpass with a sweep that opens on the drop. fit_music {clip_id, end: "bar", fade_out: 1.5, trim_picture: true} ends the song on a bar and the picture with it.
10. preview_frames {start, end} around the drop shows the cuts beside the beats; check_project {kind: "epic_edit"}; measure_loudness; export_video {loudness: -14}.

## An interview or documentary

Making an interview-led piece (a documentary short, a testimonial, a talking head with cutaways):
1. new_project; import_media the interviews, the b-roll and the music. preview_media {asset_id, shots: true} on every reel before using it: each shot between its own cuts, with source seconds. A dissolve is not found as a cut, and a title can come and go inside a shot: look closer (times a second apart) at the stretch you will use. Do it for the interviews too: which sentences show the speaker, and the name and title burned in.
2. add_media_clip each interview on the main track, then get_transcript {clip_id}: its sentences with source seconds and the pause after each. Choose the lines and their order before cutting: a strong first line, one idea a line, the ending last.
3. Cut the talk: cut_ranges {clip_id, ranges} removes what is not used, in source seconds (so one transcript stays right through every cut), from one kept sentence's end to the next one's start. remove_silences {clip_id, fillers: true} tightens what is left. move_clip {clip_id, start, mode: "insert"} reorders lines. Cut in the breath between words; preview_audio hears each join.
4. When the cuts are final, smooth the joins: jl_cut {clip_id, by: 0.6} lets a line finish over the next picture (negative: the next voice starts before its face). set_crossfade softens a sound join. Two pieces of one take cut together jump: cover the join (step 5) or punch_in_cuts, which draws every other piece a little larger. A second camera: sync_audio it to the first, then switch_angles.
5. Cover with b-roll: edit_track {action: "add", kind: "video"} once, then add_media_clip {track_id, asset_id, start, duration, in, fit: "fill", volume: 0} over the words each shot illustrates, 2-5 s each, from inside one shot of its reel. Start about half a second before a join it hides. Show the speaker when they first speak and on the lines that matter most. frame_region moves slowly over photos.
6. auto_captions: whole lines for a documentary, words_per_caption 2 or 3 for a short. Its answer lists any title a caption lands on, with the move that clears it. set_caption_look replace_text corrects a misheard name.
7. add_ad_element {element: "lower_third", start, headline: name, subline: role} on each speaker's first appearance, 3-6 s, only while they are on screen. add_text counter counts a number as it is said. edit_markers add with chapter true marks the parts of a longer piece.
8. Sound: set_sound {clip_ids: the talk, cleanup: "dialog_cleanup"} and normalize_loudness on the same clips. Music low under it: a song, or generate_music {style: "ambient", sections: [{name: "intro", seconds: 8}, {name: "verse"}, {name: "outro", end_at: the length}], fx: false} (no drop: a hit under a line fights the voice). duck_under_speech {track_id}, with open_at where it may rise between parts; add_ambience under silent b-roll; set_fades at the end.
9. Picture: match_color {reference_clip_id, clip_ids} brings every angle and cutaway to one shot, then one look on an adjustment clip (add_adjustment_clip, set_color). clean_up_clip fix shake steadies a cutaway.
10. End: add_ad_element {element: "end_card", headline, subline, cta: ""} for a headline and a line with no button; add_credits rolls credits over black.
11. preview_frames with no times (the middle of every shot), preview_frames {start, end} at the joins, preview_audio, check_project {kind: "documentary"}, measure_loudness {spec: "online", loudness: -14, by_track: true}; fix, then export_video {loudness: -14, chapters: true} and export_video {frame_at, format: "jpg"} for the cover.

## A directed voiceover

Voicing a video so it sounds read by a person (add_voiceover, review_voiceover, retake_voiceover):
1. Cast: af_heart is the most natural and the default; am_michael is the US man to cast first, bf_emma and bm_george the British pair (list_catalog section voices has them all). Two speakers are lines with different voices in one call. "af_heart:70,af_bella:30" mixes two.
2. Write for the ear: one breath a line (8-16 words), short words, numbers as they are said, with caption for how they are written ({text: "twenty percent off", caption: "20% off"}). pronounce respells what the voice gets wrong ({"MCP": "M C P"}). No mark stresses a word: write it last in its phrase, or put [pause 0.2] before it.
3. Pace: leave speed out. read_as sets the band, in words a second, and each line is read again until it lands: narration 2.3-2.8 (default), ad 2.6-3.1, social 2.8-3.4. pace slow or fast on a line moves its band half a word a second; words_per_second [lowest, highest] is held as given. Long words are never rushed past 5 syllables a second (pace_note says when that moved a band).
4. Breathe: a comma rests 0.25-0.35 s, a sentence 0.5-0.8 s; paragraph true or pause_after gives more. [pause 0.4] before a reveal and [beat] before a punchline, at most one every four to six words. at puts a line on a beat or a cut, and the lines after it follow.
5. Captions come with it, one a line; caption_words 2 or 3 makes a short's pop captions, each word timed to the voice. finish natural (default) is mixed and ready; clean or raw when it is processed elsewhere.
6. Listen back: review_voiceover after every voiceover and retake answers each line's verdict, and the tool and arguments that fix it; advice alone does not fail a line. retake_voiceover {clip_id, ...} fixes one line in place (ripple true when it grows). The same input reads the same way, so change the text, voice, pronounce or pace. "likely recognizer" needs no retake; when a respelling did not help, reword the line. Then cut the picture to the lines' final times (describe_project).
7. Mix: the voice 12 LU over the music (10-15 for a promo, never under 8): duck_under_speech {track_id: the music's, voice_above_music_lu: 12, min_line_lu: 10}. min_line_lu holds every line up, max_line_lu (15) keeps the music from emptying under a quiet one. Pauses under min_gap (1.1 s) stay down so the music does not pump; open_at ["Drop"] brings it up on a drop between lines. A retake ducks its line again by itself. Level the lines with normalize_loudness (review_voiceover flags one 1.5 LU off) and measure with measure_loudness by_track.
8. Recorded speech: set_sound cleanup dialog_cleanup on its clips, or with track_id on its whole track. A voice filtered to a radio or a phone loses 2-4 LU: set_sound filter keep_loudness true makes it up.

## A short for TikTok, Reels or Shorts

Making a vertical short from a talking-head clip or a screen recording:
1. import_media, then get_transcript {asset_id, words: false} to choose the best 15-45 s, the strongest line first.
2. make_short {asset_id, start, end, style, hook, highlight_words, cues} (parts instead of start and end when the best lines are apart) does the rest in one call, in a new project: frames the speaker, cuts pauses and fillers, punches in on the key words, captions, lays your cutaways on the phrases they belong to, adds a hook title, a look, sounds and music under the voice, sets the levels and checks it. The style argument says what each of the seven is for. For a voiced video out of several shots, build_video takes the whole plan.
3. Look at the sheet it answers with, then preview_frames where a cutaway or a title sits. Wrong style: apply_edit_style another, which takes the first one's place. Fix single things with the tools below; everything it made is an ordinary clip.
4. check_project {kind: "social_short"}; fix and check again; export_video {loudness: -14}, and export_video {frame_at, format: "jpg"} for the cover.

By hand, step by step, when the one call does not fit:
1. new_project {name, width: 1080, height: 1920}; add_media_clip {asset_id, start: 0, in, duration} the part you chose.
2. Frame it while it is one clip, so every piece keeps the framing: auto_reframe {ratio: "9:16"} finds the speaker and follows them (a timeline of many shots takes the same one call; check only its look_at); frame_region frames the part of a screen that matters. Then cut_ranges the lines you leave out, remove_silences {clip_id, fillers: true} on each piece left (added_clips names the new ones), and punch_in_cuts to hide the jump cuts.
3. Captions a few words at a time: auto_captions {words_per_caption: 2, look: "boldPunch"} for recorded speech (pill and pop too; quiet makes one word a caption); add_voiceover {caption_words: 2} captions itself. set_caption_look {highlight_words: {words: [...]}} colors the one or two words a sentence that matter; replace_text fixes a misheard one; y and size move and size them all, y between -0.3 and 0.06: lower, a second line is under the apps' buttons.
4. A hook title in the first second: add_text {text, start: 0, duration: 2.5, x: -0.04, y: -0.16, style: {size: 72, maxWidth: 0.59, background: {color: "#000000b3", padding: 18, radius: 12}}}, up to 6 words, then set_animation pop. Its box clears the apps' tabs and side buttons there.
5. Extras on punchlines, a few: add_sticker, add_sound_effect, add_text counter for a number; add_progress_bar for a list or a tutorial. set_transition whipUp, whipDown or flashCut, a few in the whole video; add_effect stepTime for the stop-motion look.
6. Sound: normalize_loudness on the talk; music low under it (add_media_clip or generate_music, then duck_under_speech {track_id}, set_fades).

Formats made in one call, on a short made either way: add_social_card comment for a video that answers a comment, add_ranked_list with each item at the second it is said, add_chat for a story told in messages, add_name_card to freeze on a person and name them, add_before_after for a change.

## Prompts

- `make_ad`: Plan and edit a professional ad from the media given, following the ad playbook. Arguments: product (required), length, shape, media.
- `epic_edit`: Cut a music-synced montage or hype edit from the clips and track given. Arguments: theme (required), length, media.
- `documentary`: Cut an interview-led story with cutaways from the footage given, following the documentary playbook. Arguments: story (required), length, media.
- `social_short`: Turn a talking-head clip or screen recording into a captioned 9:16 short. Arguments: media (required), length.
