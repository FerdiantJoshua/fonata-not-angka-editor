# chord-symbols Specification

## Purpose
A score-wide chord line: chord names typed slot by slot in Chord Mode, anchored to a beat position rather than to any one part, and drawn above the top part of each row.

## Requirements

### Requirement: Chords are stored as one score-wide list

The score SHALL hold chords in one score-level list, not on parts or notes. Each chord SHALL have an id, a measure index, a tick offset and its text. A tick offset is the chord's position in time from the start of its measure, in one fixed unit for the whole score. That unit is the smallest one in which every allowed tuplet position is a whole number, and it never changes with the measure's content, so adding or removing a tuplet never moves a chord. Chord text SHALL be non-empty. No two chords SHALL share the same measure index and tick offset.

#### Scenario: A chord belongs to no part

- **WHEN** the user types `G7` on beat 3 of measure 5
- **THEN** the score's chord list gains one entry at measure index 4 and the tick offset of beat 3
- **AND** no part, measure or note in the score changes

#### Scenario: Adding a tuplet does not move a chord

- **WHEN** a chord sits on beat 3 of a measure and the user turns beat 1 into a septuplet
- **THEN** the chord's stored tick offset is unchanged and it is still drawn on beat 3

#### Scenario: One chord per position

- **WHEN** a chord `C` exists at a position and the user saves `Am` at that same position
- **THEN** the existing chord's text becomes `Am` and no second chord is created there

### Requirement: Chord slots are the score-wide note positions

A chord slot SHALL exist at every tick in a measure where at least one visible part starts a note, a dot or a rest. Parts hidden in a row by hide-when-empty still count, because hiding is vertical only. Parts whose visible flag is off do not count. Chord slots SHALL be ordered by measure, then by tick.

#### Scenario: Movement in a lower part creates a slot

- **WHEN** the soprano holds a half note while the alto plays two quarter notes over it
- **THEN** there are chord slots at both alto quarter-note positions, including the one where the soprano starts nothing

#### Scenario: Rests and dots are slots

- **WHEN** every part has a rest on beat 2
- **THEN** beat 2 is a chord slot

### Requirement: A chord keeps its slot after its notes change

A tick that holds a chord SHALL stay a chord slot even when no part starts a note there any more. Once that chord is removed, the slot SHALL disappear, unless a part again starts a note at that exact tick. The layout SHALL give such a slot its own position in the measure, so the chord is drawn where it was.

#### Scenario: Notes are rewritten under a chord

- **WHEN** a chord `F` sits on the "and" of beat 1, and the user replaces the only eighth notes there with quarter notes
- **THEN** `F` is still drawn and is still reachable in Chord Mode at that position

#### Scenario: Removing the orphaned chord removes the slot

- **WHEN** the user clears `F` from that position in Chord Mode and moves on
- **THEN** that position is no longer a chord slot, and the chord cursor skips over it

#### Scenario: A new note brings the slot back

- **WHEN** a part later gets a note starting at that exact tick
- **THEN** the position is a chord slot again

### Requirement: Chords follow measure edits

Chords SHALL follow their measure through measure edits:
- inserting a measure shifts the measure index of every chord after it,
- deleting a measure deletes its chords and shifts later ones back,
- duplicating a measure copies its chords to the copy.

A change to a measure's expected length (meter change or partial bar) SHALL delete that measure's chords whose tick offset is at or past the new length.

#### Scenario: Insert shifts chords

- **WHEN** a chord is at measure index 6 and the user inserts a measure before measure index 3
- **THEN** the chord is at measure index 7

#### Scenario: Delete removes the measure's chords

- **WHEN** the user deletes measure index 2, which holds two chords
- **THEN** both chords are gone, and chords after it move back one measure

#### Scenario: Shortening a measure drops chords past its end

- **WHEN** a 4/4 measure has a chord on beat 4 and the user changes that measure's meter to 3/4
- **THEN** the beat-4 chord is deleted and the other chords in that measure stay

### Requirement: Chord Mode entry and exit

The editor SHALL provide a Chord Mode. `Ctrl+Alt+C` and the toolbar's Chord button SHALL enter it from any mode. The chord cursor SHALL start at the chord slot where the note under the current cursor starts. With no cursor, it starts at the first slot of the score. `Enter` or `Escape` SHALL save the draft and return to select mode. Leaving by any other mode switch SHALL also save the draft first.

#### Scenario: Enter at the current note

- **WHEN** the cursor is on the alto's second note in measure 3 and the user presses `Ctrl+Alt+C`
- **THEN** the editor is in Chord Mode with the chord cursor at the tick where that alto note starts

#### Scenario: Leaving keeps the draft

- **WHEN** the user has typed `Dm` in Chord Mode and presses `Escape`
- **THEN** `Dm` is saved at the cursor's slot and the editor is in select mode

### Requirement: Chord draft typing

In Chord Mode, printable keys, including `-` and `_`, SHALL be appended to the chord draft. The draft SHALL live outside the score, so typing creates no undo entries. `Backspace` SHALL delete the draft's last character. When the cursor lands on a slot that has a chord, the draft SHALL start as that chord's text.

#### Scenario: Hyphen and underscore are text

- **WHEN** the user types `C`, `m`, `7`, `-`, `5` in Chord Mode
- **THEN** the draft is `Cm7-5` and the cursor has not moved

#### Scenario: Typing makes no undo entries

- **WHEN** the user types five characters and then presses `Ctrl+Z` before saving
- **THEN** the score is unchanged by the undo, because nothing was saved yet

### Requirement: Space saves and advances

In Chord Mode, `Space` SHALL save the draft at the cursor's slot as one undo step and move the cursor to the next chord slot. A non-empty draft creates or replaces the chord there. An empty draft removes the chord there, if any. `Space` on the score's last slot SHALL save and stay. Only `Space` advances: no other character key moves the cursor.

#### Scenario: Type a progression

- **WHEN** the user types `C`, `Space`, `Am`, `Space` starting at beat 1 of a measure with four quarter-note slots
- **THEN** beat 1 holds `C`, beat 2 holds `Am`, and the cursor is on beat 3

#### Scenario: Empty save clears

- **WHEN** the cursor is on a slot holding `G`, the user backspaces the draft to empty and presses `Space`
- **THEN** that slot has no chord and the cursor is on the next slot

### Requirement: Arrow keys move between chord slots

In Chord Mode, `←` and `→` SHALL save the draft and move the cursor to the previous or next chord slot, crossing measure and row boundaries. `↑`, `↓` and `Tab` SHALL do nothing in Chord Mode, and SHALL NOT fall through to note entry or other modes. A collapsed multi-rest block holds no chord slots, so the cursor SHALL skip it.

#### Scenario: Arrow crosses into the next measure

- **WHEN** the cursor is on the last slot of measure 2 and the user presses `→`
- **THEN** the cursor is on the first slot of measure 3

#### Scenario: Up arrow is consumed

- **WHEN** the user presses `↑` in Chord Mode
- **THEN** the cursor, the active part and the score are unchanged

### Requirement: The note cursor follows the chord cursor

Chord Mode SHALL use the editor's one cursor. While in Chord Mode, the note cursor SHALL stay on the active part's note that is sounding at the chord cursor's tick: the note that starts at or before that tick and is still held there. Leaving Chord Mode SHALL leave the note cursor on that note.

#### Scenario: Soprano holds while the alto moves

- **WHEN** the active part is the soprano, holding a half note on beats 1–2, and the chord cursor moves to beat 2 (an alto-only slot)
- **THEN** the note cursor stays on the soprano's half note

#### Scenario: No jump on exit

- **WHEN** the chord cursor is on beat 3 of measure 4 and the user presses `Escape`
- **THEN** the note cursor is on the active part's note sounding on beat 3 of measure 4

### Requirement: Chord range selection and clear

In Chord Mode, `Shift+←` and `Shift+→` SHALL extend a range of chord slots from a fixed anchor to the cursor. A plain arrow SHALL collapse the range. `Delete` SHALL remove every chord in the range, or the chord at the cursor when there is no range, as one undo step.

#### Scenario: Clear a range

- **WHEN** the user selects four chord slots with `Shift+→` and presses `Delete`
- **THEN** the four slots have no chords, in one undo step

### Requirement: Chord clipboard

Chord Mode SHALL have its own clipboard, separate from the note and lyric clipboards. `Ctrl+C` SHALL copy the range (or the cursor slot) as an ordered list, one entry per slot, with an empty entry for a slot without a chord. `Ctrl+X` SHALL copy, then clear. `Ctrl+V` SHALL write the entries slot for slot from the cursor: an entry overwrites its slot, and an empty entry clears it. Paste SHALL stop at the score's last slot. Paste SHALL be one undo step.

#### Scenario: Paste a progression elsewhere

- **WHEN** the user copies the four slots `C`, empty, `F`, `G` and pastes at measure 9 beat 1
- **THEN** measure 9's first four slots hold `C`, nothing, `F`, `G` in that order

#### Scenario: Clipboards stay separate

- **WHEN** the user copies notes in select mode, then copies chords in Chord Mode, then pastes in select mode
- **THEN** the notes copied earlier are pasted

### Requirement: Chords can be hidden score-wide

A score-wide Show chords setting SHALL control whether chords are drawn. When it is off, no chord is drawn and no chord band is reserved, on screen and in print. The chords SHALL stay in the score. While it is off, entering Chord Mode SHALL be refused with a short message that tells the user to turn on Show chords. The setting SHALL sit in the score settings panel and default to on.

#### Scenario: Hiding removes the chord band

- **WHEN** a score has chords and the user turns Show chords off
- **THEN** no chords are drawn, rows that only had extra height for chords get shorter, and the chord list is unchanged

#### Scenario: Chord Mode refused while hidden

- **WHEN** Show chords is off and the user presses `Ctrl+Alt+C`
- **THEN** the mode does not change and a message says chords are hidden and how to show them

### Requirement: Chord line sits above the row's top part

Chords SHALL be drawn once per row, above the row's top part: the first part drawn in that row. The chord band SHALL sit below the system annotation band and above the top part's own annotation band. A row SHALL reserve chord band height only when it holds at least one chord. Entering or leaving Chord Mode SHALL NOT change any row's height.

#### Scenario: Band order

- **WHEN** a row has a system `rit.`, chords, and a soprano `mf`, with the soprano as the top part
- **THEN** from top to bottom the row shows `rit.`, then the chords, then `mf`, then the soprano notes

#### Scenario: Top part changes per row

- **WHEN** the soprano is hidden in row 3 by hide-when-empty, so the alto is row 3's top part
- **THEN** row 3's chords are drawn above the alto

#### Scenario: Entering Chord Mode does not reflow

- **WHEN** the user enters Chord Mode in a row without chords
- **THEN** every row keeps its position and pagination is unchanged

### Requirement: Chord text is placed on its slot and widens it

Each chord SHALL be drawn upright (not italic), with its left edge at the left edge of the slot's numeral. A slot SHALL be at least as wide as its chord text plus a small gap, so neighbouring chords never touch. The widening SHALL apply in every part, as the lyric widening does.

#### Scenario: Long chord widens its slot

- **WHEN** a slot holding a single eighth note has the chord `F#m7b5`
- **THEN** the slot is wide enough that `F#m7b5` ends before the next slot's chord begins

### Requirement: Flat and sharp signs in chord text

Chord text SHALL be drawn with a `#` shown as a sharp sign. A lowercase `b` SHALL be shown as a flat sign when it directly follows an uppercase root letter `A`–`G` or directly precedes a digit. Every other character SHALL be drawn as typed. The stored text SHALL stay as typed.

#### Scenario: Flat root and flat extension

- **WHEN** the chord text is `Bbm7b5`
- **THEN** it is drawn as B, flat sign, `m7`, flat sign, `5`, and the stored text is still `Bbm7b5`

#### Scenario: Other letters untouched

- **WHEN** the chord text is `Csus4/Eb`
- **THEN** only the final `b` becomes a flat sign

### Requirement: Chord cursor and draft are shown on the chord band

In Chord Mode, the cursor SHALL be drawn at the chord band's position over the cursor's slot, and the current draft SHALL be drawn there in place of the stored chord, with a caret at its end. The range SHALL be highlighted on the chord band. None of these SHALL reserve height or print.

#### Scenario: Draft shows in place

- **WHEN** the cursor is on a slot holding `C` and the user types `7`
- **THEN** the chord band shows `C7` with a caret after it at that slot

### Requirement: Clicking a chord enters Chord Mode

Clicking a drawn chord SHALL enter Chord Mode with the cursor on that chord's slot. Clicking SHALL NOT create chords.

#### Scenario: Click to edit

- **WHEN** the user clicks the chord `Am` in select mode
- **THEN** the editor is in Chord Mode with the cursor on that slot and the draft is `Am`
