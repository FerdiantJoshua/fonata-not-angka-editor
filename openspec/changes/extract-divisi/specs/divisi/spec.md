# Spec Delta

## ADDED Requirements

### Requirement: Extract divisi command

Each part's voice panel ⋯ menu SHALL offer "Extract divisi…". It SHALL open a dialog with:

- a target picker: **New part** first, then every other part
- a scope choice
- a live preview

Confirming SHALL move the **last voice line** of each split note in the source part to the target, as the target note's own pitch (line 1). Cancelling SHALL change nothing.

#### Scenario: Open from the menu

- **WHEN** the user opens Soprano's ⋯ menu and picks "Extract divisi…"
- **THEN** a dialog opens with Soprano as the source and a target picker that lists New part, then every part except Soprano

#### Scenario: Cancel

- **WHEN** the user closes the dialog without confirming
- **THEN** the score is unchanged, no part is created, and nothing is added to undo history

### Requirement: Default target

The target picker SHALL start on the part directly below the source when that part is all rests under at least half of the source's split notes. Otherwise it SHALL start on New part.

#### Scenario: Empty part below

- **WHEN** the dialog opens for Soprano and Alto is all rests under most of Soprano's split notes
- **THEN** the target picker starts on Alto

#### Scenario: Busy part below

- **WHEN** the dialog opens for Soprano and Alto has its own notes under most of Soprano's split notes
- **THEN** the target picker starts on New part

#### Scenario: Last part

- **WHEN** the dialog opens for the last part in part order
- **THEN** the target picker starts on New part

### Requirement: Extract into a new part

With New part as the target, confirming SHALL create a part right after the source in part order, then extract into it. The extraction and the new part SHALL be one undo step. The new part SHALL have:

- the source's name with ` (lower)` appended (`S` → `S (lower)`). If that name is taken, ` (lower 2)`, ` (lower 3)`, and so on. The source name is never parsed or changed.
- the source's color, visibility and hide settings
- full rests in every bar
- no lyrics

#### Scenario: New part after the source

- **WHEN** parts are S, A, T, B and the user extracts Tenor into New part
- **THEN** parts are S, A, T, T (lower), B and T (lower) holds Tenor's last voice lines

#### Scenario: Name ending in a number

- **WHEN** the user extracts `Soprano voice 1` into New part
- **THEN** the new part is named `Soprano voice 1 (lower)`

#### Scenario: Name taken

- **WHEN** a part named `S (lower)` already exists and the user extracts Soprano into New part
- **THEN** the new part is named `S (lower 2)`

#### Scenario: Every unit fits

- **WHEN** the target is New part
- **THEN** the preview shows no skipped units, since the new part is all rests

#### Scenario: Undo removes the part

- **WHEN** the user extracts into New part and presses undo once
- **THEN** the new part is gone and the source has its split pitches back

### Requirement: Only the last voice line moves

For each split note, extraction SHALL take only its last line: line 2 of a two-line note, or line 3 of a three-line note. The lines before it SHALL stay on the source note, unchanged. A note that has one line SHALL be left alone.

#### Scenario: Two-line note

- **WHEN** a Soprano note has lines `6`, `4` and it is extracted to an empty Alto
- **THEN** Soprano has the unsplit note `6` and Alto has `4` at the same position

#### Scenario: Three-line note

- **WHEN** a Soprano note has lines `1`, `6`, `4` and it is extracted
- **THEN** Soprano keeps lines `1`, `6` and Alto gets `4`

### Requirement: A unit is a note and its sustain dots

The unit extraction moves SHALL be the split note together with the sustain dots that follow it, including dots in later bars. The target SHALL get that same rhythm, with the moved pitch on the note and the same dots after it. Tuplet membership SHALL be kept.

#### Scenario: Sustain dot is copied

- **WHEN** Soprano has `6`/`4` as a quarter followed by an eighth sustain dot, and Alto is all rests there
- **THEN** Alto gets `4` as a quarter followed by an eighth sustain dot at the same ticks

#### Scenario: Unit crosses a barline

- **WHEN** a split note at the end of bar 97 is sustained by dots at the start of bar 98, and Alto is all rests over both parts
- **THEN** Alto gets the note in bar 97 and the dots in bar 98

#### Scenario: Tuplet is kept

- **WHEN** a split note is a triplet member and the target is all rests over the whole triplet
- **THEN** the target note is a triplet member with the same ratio and position

### Requirement: The target must be free over the whole unit

A unit SHALL move only when the target part holds nothing but rests over every tick the unit covers, in every bar it touches. A rest's sustain dot counts as rest. Otherwise the unit SHALL be skipped, and its split pitch SHALL stay on the source. A unit SHALL never move in part.

Where the target's rests are divided differently from the unit, the target's rests SHALL be re-divided so the unit fits. Leftover rest time before and after the unit SHALL stay as rests.

#### Scenario: Target has notes

- **WHEN** Bass already has a note under a split Tenor note
- **THEN** that unit is skipped, Tenor keeps its split pitch, and Bass is unchanged

#### Scenario: Fits inside a longer rest

- **WHEN** Alto has notes on beats 1–3 and a quarter rest on beat 4, and Soprano splits on beat 4 as two eighths
- **THEN** both eighths move into Alto's beat 4 and Alto's beats 1–3 are unchanged

#### Scenario: Different rest division

- **WHEN** Alto is four quarter rests and the Soprano unit is a quarter plus an eighth sustain dot
- **THEN** Alto gets the note and dot, then an eighth rest, and the bar still has the right length

#### Scenario: Partly blocked across a barline

- **WHEN** a unit's first bar is free in the target but its sustain dots land on a target note in the next bar
- **THEN** the whole unit is skipped

### Requirement: What the moved note carries

The moved note SHALL copy from the source note:

- the pitch (degree, octave, accidental) of the extracted line
- the duration and tuplet
- the articulations

The tie SHALL be copied only when the source note's tie target also moves with the same pitch. Slurs, lyrics and chords SHALL NOT be copied. The source note SHALL keep its own tie, slurs, articulations and lyrics.

#### Scenario: Lyrics stay

- **WHEN** a split Soprano note with a syllable is extracted
- **THEN** Soprano keeps the syllable and the Alto note has none

#### Scenario: Tie kept for a tied pair

- **WHEN** a tied split note and the note it ties to both have the same last-line pitch, and both units move
- **THEN** the Alto copy is tied too

#### Scenario: Tie dropped when the pitch changes

- **WHEN** a tied split note's tie target has a different last-line pitch
- **THEN** the Alto copy is not tied

### Requirement: Copy unison notes

The dialog SHALL offer a **Copy unison notes** checkbox, checked by default. A **phrase** is a run of the source's notes and dots between two rests, crossing barlines.

When the box is checked, an unsplit note SHALL be copied to the target as a **unison** when its phrase holds at least one split note in scope.

- The unit is the note and its sustain dots, the same as for a split note.
- The target gets the note's own pitch.
- The source note SHALL stay unchanged.
- Unison units SHALL follow the same free-slot and copy rules as split notes.

When the box is unchecked, unsplit notes SHALL be left alone.

#### Scenario: Unison inside a split phrase

- **WHEN** a raw-import part `Soprano voice 1` has bar 32 `2[5_] 1[5_] 0 5_ 1[5_]` and the box is checked
- **THEN** the target gets `5_ 5_ 0 5_ 5_` in bar 32, and the source's lone `5_` is unchanged

#### Scenario: Solo phrase stays solo

- **WHEN** a phrase of `Bass voice 1` in bar 13 has no split note
- **THEN** none of its notes are copied, whether or not the box is checked

#### Scenario: Box unchecked

- **WHEN** the box is unchecked
- **THEN** only last voice lines of split notes move, and bar 32's lone `5_` leaves a rest in the target

#### Scenario: Tied unison

- **WHEN** a unison note is tied to a split note, and the split note's last line has the same pitch
- **THEN** the target copy is tied, following the same tie rule as split notes

### Requirement: Extraction scope

The dialog SHALL offer two scopes:

- **Whole part.** This is the default.
- **Selected bars only.** It is available only when a range selection exists. It covers the bars the selection touches.

A unit SHALL be in scope when its split note is in scope, even if its sustain dots run past the scope.

#### Scenario: Selected bars

- **WHEN** bars 75–80 are selected and the user picks "Selected bars only"
- **THEN** only split notes in bars 75–80 are considered

#### Scenario: No selection

- **WHEN** there is no range selection
- **THEN** "Selected bars only" is disabled and "Whole part" is chosen

### Requirement: Preview and result

Before confirming, the dialog SHALL show:

- how many split pitches will move
- how many unison notes will be copied, when Copy unison notes is checked
- how many split pitches will be skipped (they stay stacked on the source)
- the first five bar numbers with a skipped split pitch

A unison that doesn't fit SHALL NOT count as skipped. The source keeps that note anyway, so nothing is lost.

The preview SHALL update when the target, scope or checkbox changes. The confirm button SHALL be disabled when nothing would move. Confirming SHALL apply the whole extraction as one undo step. It SHALL then show a toast with the moved and skipped counts.

#### Scenario: Preview counts

- **WHEN** 61 units fit and 3 are blocked in bars 90 and 94
- **THEN** the dialog shows 61 to move and 3 skipped in bars 90, 94

#### Scenario: Raw import preview

- **WHEN** the dialog opens for `Soprano voice 1` in `sample/I Give You Praise (raw import result).fonata` with the target `Soprano voice 2`
- **THEN** it shows 205 split pitches to move and 0 skipped

#### Scenario: Busy target under a unison

- **WHEN** an unsplit note in a split phrase sits over a target note (raw import bar 90: `Soprano voice 2` has its own `6 . 5#`)
- **THEN** the unison is not copied, the target note is unchanged, and the skipped count doesn't include it

#### Scenario: Nothing to move

- **WHEN** the source part has no split notes in scope, or every unit is blocked
- **THEN** the confirm button is disabled, the dialog says why, and no new part is created

#### Scenario: One undo

- **WHEN** the user confirms and then presses undo once
- **THEN** the source and target parts are back exactly as before
