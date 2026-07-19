# select-mode-editing Specification

## Purpose
TBD - created by archiving change select-mode-editing-and-layout-fixes. Update Purpose after archive.
## Requirements
### Requirement: Select-mode pitch replace

In select mode, keys `1`–`7` SHALL replace the pitch of the note under the cursor **in place** via `replaceInPlaceAtCursor`:

- The slot's `duration`, `tuplet`, and `voice` are preserved; only the pitch identity (`type`, `degree`) changes, and the note receives a fresh id.
- Existing `octave`, `accidental`, `articulations`, and `tied` are preserved from the slot being replaced.
- `0` SHALL replace the cursor note with a rest of the same slot duration, the exact dual of `1`–`7`.
- The cursor SHALL NOT move after the replacement.
- With no cursor, or with the cursor on a collapsed multi-rest block, the block-expand-first rule of the multi-rest-collapse capability applies before the edit, same as input-mode entry.

#### Scenario: Pitch replace keeps the slot's duration

- **WHEN** the cursor sits on an eighth note of degree 3 in select mode and the user presses `5`
- **THEN** the slot becomes an eighth note of degree 5, the measure's tick sum is unchanged, and the cursor stays on the same slot

#### Scenario: Pitch replace on a tuplet member is safe

- **WHEN** the cursor sits on a member of a triplet in select mode and the user presses `2`
- **THEN** only that member's pitch changes; its `tuplet` ratio/position and duration are untouched and the group's structure is intact

#### Scenario: Zero replaces with a rest

- **WHEN** the cursor sits on a quarter note in select mode and the user presses `0`
- **THEN** the slot becomes a quarter rest and the cursor stays put

### Requirement: Select-mode duration re-place

In select mode, changing the duration (via `Shift+1`–`6` or a toolbar duration button) SHALL re-place the note under the cursor at the new duration using the same tick-consume/rest-fill resolution as note insertion (`placeSequence`, including beat-crossing dot decomposition and whole/half expansion):

- The re-placed head note keeps the original note's identity — `degree`, `octave`, `accidental`, `articulations`, `tied` — only its duration changes; a rest re-places as a rest of the new duration.
- Lengthening consumes following ticks exactly as an insert of that duration would; shortening rest-fills the freed remainder.
- The cursor SHALL NOT move after the re-place.
- The operation applies to the cursor note only. An active multi-note range selection SHALL NOT be batch-edited; the edit still targets the note at the cursor.
- On a `type: "dot"` slot the operation SHALL be a no-op with a toast explaining that the head note, not its sustain dot, must be selected.
- On a tuplet member the operation SHALL route through the bounded tuplet-group entry path (`insertIntoTupletGroup` semantics), never growing the group; overflow rejects with the existing `tuplet-overflow` warning.
- An `over-wide` rejection from `placeSequence` SHALL surface as a toast and leave the score unchanged.

#### Scenario: Lengthening consumes the following note

- **WHEN** a measure contains quarter notes C D E F, the cursor is on C in select mode, and the user presses `Shift+2` (half)
- **THEN** C is re-placed as a half-duration figure (quarter head + sustain dot per the whole/half expansion rules), D is consumed, E and F are untouched, and the cursor stays on C's slot

#### Scenario: Shortening rest-fills the remainder

- **WHEN** the cursor is on a quarter note in select mode and the user presses `Shift+4` (eighth)
- **THEN** the note becomes an eighth with the same pitch and an eighth rest fills the freed half-beat, and the cursor stays put

#### Scenario: Duration change in input mode stays deferred

- **WHEN** the editor is in input mode and the user presses `Shift+4`
- **THEN** no existing note changes; `activeDuration` becomes eighth and applies to the next inserted note (unchanged input-mode behavior)

### Requirement: Toolbar acts as a note inspector in select mode

In select mode with a note or rest under the cursor, the toolbar's duration, octave, accidental, articulation, and tie controls SHALL reflect that note's actual state and SHALL apply their mutation immediately on click:

- Duration buttons highlight the note's `duration`; clicking performs the select-mode duration re-place.
- Accidental buttons highlight the note's `accidental`; clicking toggles it via `toggleAccidentalOnNote`, identical to `Shift+S` / `Shift+F` / `N`.
- Articulation buttons highlight membership in the note's `articulations`; clicking toggles via `toggleArticulationOnNote`, identical to `Shift+A` / `Shift+D` / `Shift+E`.
- The octave-up button is active when the note's `octave > 0` and octave-down when `< 0`; clicking shifts the note's octave via `shiftOctaveOnNote`, identical to `Ctrl+↑` / `Ctrl+↓` in select mode.
- The tie button reflects the note's `tied` and toggles it, identical to `-`.
- Pitch-only controls (octave, accidental, tie, articulation) SHALL be disabled when the cursor is on a rest or a `type: "dot"` slot; duration buttons SHALL be disabled on a `type: "dot"` slot.
- With no cursor note at all, the note controls SHALL be disabled.

In input mode, the duration buttons SHALL keep reflecting and setting the sticky `activeDuration` (applied at the next insert), while the accidental, articulation, octave, and tie buttons SHALL apply to the cursor note immediately — identical to their keyboard shortcuts, which already behave this way in input mode.

#### Scenario: Toolbar reflects the cursor note

- **WHEN** the cursor in select mode sits on a sixteenth note carrying a sharp and a staccato
- **THEN** the sixteenth duration button, the sharp button, and the staccato button all render active

#### Scenario: Toolbar click equals shortcut

- **WHEN** the user clicks the flat button with the cursor on a note in either select or input mode
- **THEN** the score mutation is identical to pressing `Shift+F` — the note's `accidental` toggles to/from flat immediately, in one undo step

#### Scenario: Controls disabled on a rest

- **WHEN** the cursor in select mode sits on a rest
- **THEN** the accidental, octave, tie, and articulation buttons are disabled while the duration buttons remain enabled (a rest can be re-placed at a new duration)

### Requirement: Properties panel note editing

`handleNotePropertyChange` in `App.tsx` SHALL be implemented: the note form's property edits (degree, duration, octave, accidental, articulations, tie) dispatch through the same single App-level dispatcher the toolbar uses, resolving the selected note id to a cursor position and calling the same mutations. Panel edits and toolbar clicks SHALL be indistinguishable at the mutation layer.

#### Scenario: Panel edit mutates the note

- **WHEN** the user changes the degree in the note properties form from 3 to 6
- **THEN** the cursor note's pitch is replaced in place (same mutation as pressing `6` in select mode) and the canvas re-renders the new numeral

#### Scenario: Panel and toolbar share one dispatch path

- **WHEN** the same accidental toggle is performed once from the panel and once from the toolbar
- **THEN** both produce identical score mutations and identical undo entries

