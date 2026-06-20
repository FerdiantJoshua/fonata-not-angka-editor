## ADDED Requirements

### Requirement: All-slots sequence helper

The mutations module SHALL export `resolveSlotSequence(score, partId, voice) → string[]` returning an ordered flat list of **every** slot's note ID for the given part and voice across all measures, including `type: "rest"` and `type: "dot"` notes. This sequence drives lyric-cursor advancement (which stops on every slot) and connector resolution (finding the next sung syllable). It is distinct from `resolveNoteSequence`, which is used for slur range selection.

The function follows the same purity rule as all mutations: it does not mutate inputs and does not touch the store.

#### Scenario: resolveSlotSequence includes rests and dots

- **WHEN** a part has a measure containing a note, a rest, and a dot
- **THEN** `resolveSlotSequence` returns all three IDs in left-to-right order

### Requirement: Lyric verse mutations

The mutations module SHALL export pure functions for managing a part's `lyricLines`:

- `ensureFirstVerse(score, partId) → { score, verseIndex }` — if the part has no `lyricLines`, append `LyricLine { verseNumber: 1, syllables: {} }`; return the index of the first verse (existing or newly created).
- `addVerse(score, partId) → { score, verseIndex }` — append a new empty `LyricLine` with the next `verseNumber`; return its index.
- `removeVerse(score, partId, verseIndex) → { score }` — remove the verse at the given index; remaining verses keep their relative order and `verseNumber` values are renumbered to stay contiguous from 1.

#### Scenario: ensureFirstVerse creates verse 1 when absent

- **WHEN** `ensureFirstVerse` is called on a part with `lyricLines: []`
- **THEN** the returned score's part has one `LyricLine` with `verseNumber: 1` and `verseIndex` is `0`

#### Scenario: addVerse appends with the next verse number

- **WHEN** `addVerse` is called on a part that already has verses 1 and 2
- **THEN** a third `LyricLine` with `verseNumber: 3` is appended and its index is returned

#### Scenario: removeVerse renumbers remaining verses

- **WHEN** `removeVerse` removes verse 1 of a part that had verses 1, 2, 3
- **THEN** the two remaining verses are renumbered to `verseNumber` 1 and 2

### Requirement: Syllable write mutation

The mutations module SHALL export `setSyllable(score, partId, verseIndex, noteId, text, connector) → { score }` which writes (or overwrites) the `Syllable` for `noteId` in the given verse. Writing an empty `text` with `connector: "extend"` SHALL store a melisma-continuation syllable `{ text: "", connector: "extend" }`. Writing an empty `text` with `connector: "none"` SHALL remove any existing syllable for that note in the verse.

This is the single commit path used by lyrics-mode commit-and-advance; it produces exactly one undo step per commit.

#### Scenario: setSyllable stores text and connector

- **WHEN** `setSyllable(score, partId, 0, noteId, "do", "hyphen")` is called
- **THEN** the verse's `syllables[noteId]` becomes `{ text: "do", connector: "hyphen" }`

#### Scenario: Empty text with none connector clears the syllable

- **WHEN** `setSyllable(score, partId, 0, noteId, "", "none")` is called on a note that had a syllable
- **THEN** the verse's `syllables` no longer contains an entry for `noteId`

#### Scenario: Empty text with extend connector stores a melisma continuation

- **WHEN** `setSyllable(score, partId, 0, noteId, "", "extend")` is called
- **THEN** the verse's `syllables[noteId]` becomes `{ text: "", connector: "extend" }`

### Requirement: Lyric cursor advancement helper

The mutations module SHALL export `lyricCursorStep(score, cursorPosition, direction: "next" | "prev") → CursorPosition` which returns the cursor position one slot forward or backward in the part's `resolveSlotSequence`, stopping on every slot (notes, rests, dots). At the sequence boundary it SHALL return the same (clamped) position — no wrap and no auto-append.

#### Scenario: Step advances over a rest

- **WHEN** `lyricCursorStep` is called with `direction: "next"` and the next slot is a rest
- **THEN** the returned position points at that rest slot

#### Scenario: Step clamps at the end of the part

- **WHEN** `lyricCursorStep` is called with `direction: "next"` on the last slot of the part
- **THEN** the returned position is unchanged (clamped to the last slot)
