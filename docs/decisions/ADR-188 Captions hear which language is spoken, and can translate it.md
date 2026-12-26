# ADR-188: Captions hear which language is spoken, and can translate it

2026-12-25. Accepted. Builds on [[ADR-007 Auto captions run Whisper on the user's machine]]
and [[ADR-130 Film tools share speech and preserve readable layouts]].

## Context

**"Detect automatically" detected nothing.** The library that runs Whisper
(transformers.js 4.3.1) leaves the language out of what it asks the model, and
where none is named it writes English, without a word. Spanish speech came out as
"Milenio Hadras, Uno Mreshamado".

**Everything else that listens knew only English.** Edit by transcript,
`get_transcript`, highlights, clips and shorts used the English model whatever was
spoken. Only captions had a language to pick.

## Measured

130 recordings of read speech in 13 languages (FLEURS, Google, CC BY 4.0), ten in
each, with the app's own worker. The score is chrF, the share of letter groups the
text has in common with what was said: 100 is the same text.

| whisper-base | es | fr | de | it | pt | nl | ja | ko | zh | hi | ar | ru | en |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Language not told, before | 27 | 26 | 18 | 31 | 28 | 24 | 0 | 0 | 0 | 0 | 0 | 1 | 89 |
| Told by ear, now | 92 | 75 | 90 | 85 | 87 | 74 | 60 | 68 | 43 | 0 | 68 | 88 | 89 |

The language was right in 129 of 130 whole recordings. The base model writes no
usable Hindi; the larger one is needed there.

**A short stretch is hard to tell.** Speech is heard in pieces of up to 28 s, and
the last one of a minute is often a few seconds long.

| Heard | Language right | Wrong, of those with a share of 0.7 or more |
|---|---|---|
| First 1.5 s of speech | 101 of 130 | 2 |
| First 3 s | 124 | 2 |
| First 6 s | 129 | 1 |

**Translation to English**, against the English the recordings were read from, six
in each language:

| | es | fr | de | it | pt | nl | ja | ko | zh | hi | ar | ru |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base | 52 | 40 | 39 | 46 | 49 | 53 | 20 | 20 | 25 | 34 | 15 | 41 |
| small | 56 | 56 | 59 | 50 | 64 | 56 | 36 | 29 | 37 | 43 | 46 | 50 |

Read beside the original, the European ones say the same thing with slips ("thousands
of years ago" became "millennium behind"). The Japanese, Korean, Hindi and Arabic
ones often say something else.

Translated words have times too, though no word of the original matches them. In
recordings joined with a second between them, the English sentence began within half
a second of its voice in 15 of 20 cases, 0.18 s away at the median.

**Where nobody speaks** the model writes anyway, and each language has its own stock
phrase: "¡Adiós!", "SWR 2020", "TV GELDERLAND", the thanks for watching of a Japanese
video. Some windows became one word for 40 s, and one with nothing at all made the
library throw, which lost the whole job. The model's own share for "no speech", read
in the same step as the language:

| Share over 0.5 | base | small | base.en |
|---|---|---|---|
| 17 sounds without speech, 20 to 24 s | 6 | 12 | 11 |
| Whole recordings, half of them under music as loud | 0 of 260 | 0 of 260 | 0 of 20 |
| One line of 3 s in 24 s of music | 0 of 130 | 1 of 130 | 7 of 10 |
| Speech of 1.5 s alone | 56 of 130 | 61 of 130 | 2 of 10 |

**The library could listen for ever.** Whisper writes times between its words, and
goes on from the last one. OpenAI's own decoder forbids a time earlier than the one
before it; the library leaves the rule out. The last 8 s of an Arabic recording, heard
as Chinese, closed its first segment where it had opened, at 0.00, and began again
there: no error, no end, and everything else waiting for the model. Other stretches
wrote one word until there was no room left, 42 s of work for 6 s of sound.

**Chinese, Japanese and Thai came out with spaces.** The words are given in pieces
there, and the pieces were joined as English words are: "公 园 里". It was in captions,
in transcripts and in what the search looked through.

## Decision

**The app asks for the language itself.** The first thing Whisper writes is a
language's token, so one step of the decoder gives every language's share.

**An unsure stretch keeps the last sure language.** Under a share of 0.7 the guess is
used only when nothing was heard for sure before it in the same listening. Tried on
nine stretches that had been told wrong: alone they came out in Polish, Arabic, English
or Korean, and after a sure stretch in their own language.

**A long stretch where nobody speaks is not written.** From 10 s and with a share over
0.5, for the models of any language. The English one would lose single lines, and a
short stretch scores as silence does, so both keep the filter on the text. That filter
knows the phrases above now, and cuts a loop of six or more to three. Captions made with
the button go through it too, which only an agent's did. Of 14 languages by six made
sounds, 10 of 84 windows still give words, all of them applause; it was nearly all
before. The limits were chosen on the same sounds.

**One choice of language, for all that listens.** It is made in the Captions tab, kept
between sessions, and English until changed. Changing it forgets what was heard in the
other language. Agents name one in `auto_captions` and `get_transcript`, or `auto`, and
the answer says which it was. A file heard in a language stays in it for the tools that
follow. Voices made by the app are heard as English, which they are.

**Translate to English is a switch, with the larger model only.** The tab says that it is
a first draft and names the languages where it often gets the meaning wrong. A translation
is not kept as the file's transcript: cutting by words needs the words that were said.

**Two rules while it writes** (`lib/whisperRules.ts`): a time never goes back and no
segment is without length, and a word or phrase written eight times in a row is not
written a ninth time. A stretch where that happens more than six times, or that goes on
from itself more often than it has seconds, is ended. The recording that never ended
takes 22 to 30 s on a busy machine, and the stretch of one word 8 s instead of 42. In 72
recordings of the table above, six in each language but English, every text is letter
for letter what it was.

The first version of the second rule ended the stretch at the eighth time, and with it
went everything said after it: of ten recordings in which a word or sentence is said
nine or ten times, seven lost the sentence that follows. Without that one word the model
goes on with the next, and all ten keep it. The library alone loses one of them, which
laughs, to 37 s of "ha".

**One function writes words out** (`writeOut` in `lib/captions.ts`), for captions,
transcripts, the search and agents. It puts a space where the language has one, keeps
those between the phrases of Thai, and joins a Latin name that came in pieces. Sentences also end at 。！？؟ and ।, and a
Chinese or Japanese letter counts as two when a line is measured. Where nothing parts
the words, a caption has no word times and no word highlight: a highlight could not say
which letters it means.

## Consequences

- English costs and gives what it did: the same English model, never asked for a language.
- Two languages in one piece of up to 28 s are written in the first one's.
- To any language but English there is no translation. That takes a second model.
- `scripts/drive/captions-languages.js` checks the tab, the transcript and an agent's call
  on a real recording. It needs the internet once.
