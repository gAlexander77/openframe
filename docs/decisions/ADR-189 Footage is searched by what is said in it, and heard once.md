# ADR-189: Footage is searched by what is said in it, and heard once

2026-12-25. Accepted. Builds on [[ADR-145 The shot log is a second transcript written locally]]
and [[ADR-188 Captions hear which language is spoken, and can translate it]].

## Context

Premiere, Resolve and Final Cut find a clip by a word spoken in it. Here the Media
search looked at file names only, the Shot log searched one video at a time, and
nothing searched speech, although the app can hear any language.

What was heard was also lost: words lived in memory, so closing the app, or opening
another project, meant listening to the same recording again. An hour of speech
takes minutes. A search over all footage is only worth having if that happens once.

## Decision

**One field.** The Media and Audio search shows, under the files whose name matches,
the sentences that say it and the shot log moments that show it. A click opens the
Source monitor there with In and Out set. The panel's other filters narrow both.

**Listening is asked for.** Files not heard yet are counted on a button with their
length ("Listen to 12 files (1h 4m)"). Typing never starts it. A file that cannot be
read is named and the rest go on. Music, effects and stickers are left out.

**A sentence is found** by its words, without Latin accents and with numbers written
either way (5000, 5,000). The word as typed counts most, then one that begins with it,
so it works while typing, then another form of it. Words are weighed by how rare they
are in the footage: "the budget" finds the sentences about the budget and not every
"the". A sentence needs a third of the weight, so a last word half typed does not empty
the list. Quoted words must stand together, whatever punctuation or breath is between them.
Languages written without spaces are searched by their words, wherever they are in the
sentence. "don't", "e-mail" and "l'eau" are one word each, found as "dont", "email" and
"eau" too, and letters are found as people type them (ß as ss, ı as i, ł as l, Arabic
without its article). The panel shows the best 30
and says how many there are.

**What was heard is kept on this computer, by file and by how it was heard.** It is in
the app's own storage (IndexedDB, the last 300 hearings) and not in the project, so
projects stay small and a recording is heard once for every project it is in. The file
is known by its name, its size and a hash of eight 8 KB pieces spread over it:

- A path fails on the web, where every import gets a new one, and on the desktop when
  footage is moved.
- A name with a size and a length is not enough: recorders split long takes into
  files of one length and restart their numbering on each card. The wrong words would
  be shown for a file, without any sign of it.
- Content alone is not enough either: two speakers' tracks of one call can be silent
  in all eight places.

Each language and model has its own hearing. With one for each file, two clips heard in
Spanish by an agent replaced an hour heard in English. The search reads the language
chosen in Captions, or the one an agent last named for the file. A canceled hour goes on
from where it stopped.

**Minutes are joined in a pause.** Whisper cuts a word at the edge of what it is given, or
stamps it on the other side of the edge the next time. Joined at the second itself, 5 of
10 places in a real recording lost a word. The join is in the longest pause of the last
four seconds now, the next part is given three seconds of lead-in, and a word both sides
heard counts once: none of 20 places lost or doubled one.

**Agents** search with `get_transcript` and `query`. It reads only what was heard, and
names what was not, so a question never turns into an hour of listening.

## Consequences

- Ten hours of speech (90,000 words) are searched in 2 to 8 ms a key press, and 83 ms
  the first time, on the development machine.
- Edit by transcript shows a recording's words again after a restart.
- Deleting a project does not delete what was heard in its recordings.
- It finds words, not meanings: "money" does not find "budget". That needs a model
  that compares sentences.
- Shot logs are made one video at a time, in the desktop app; the search reads those
  there are.
- What an agent heard in a language it named is found in later sessions only when that
  language is chosen or named again.
- A file that is renamed is heard again. Two recordings of one name and size that differ
  only between the eight pieces would be taken for one.
