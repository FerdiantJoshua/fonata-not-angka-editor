# Spec Delta

## ADDED Requirements

### Requirement: Range selection in lyrics mode

In lyrics mode, `Shift+←` / `Shift+→` SHALL first commit the current draft, then extend or shrink a range selection over the active part's slot sequence. It is the same slot sequence plain `←` / `→` walk, rests and dots included. Selection stays within one part and one voice, as in the other modes. A plain arrow, `Tab`, or leaving lyrics mode clears the range.

#### Scenario: Extend a lyric range

- **WHEN** the lyric cursor is on slot 3 with draft `"ma"` and the user presses `Shift+→` twice
- **THEN** `"ma"` is committed to slot 3 and slots 3–5 are selected

#### Scenario: Plain arrow clears the range

- **WHEN** a lyric range is selected and the user presses `→`
- **THEN** the range is cleared and the cursor moves one slot

### Requirement: Clear lyrics over a range

With a lyric range selected, `Delete` or `Backspace` SHALL remove the active verse's syllable from every slot in the range — text, hyphen and extend markers alike — in one undo step. Notes, other verses, and other parts SHALL be left unchanged. Afterwards the range is cleared and the cursor stays on the range's first slot.

#### Scenario: Range clear touches only the active verse

- **WHEN** verse 2 is active, slots 1–4 are selected, and both verse 1 and verse 2 have syllables there, and the user presses Delete
- **THEN** verse 2's four syllables are removed, verse 1's remain, and no note changes

#### Scenario: Range clear removes connector-only markers

- **WHEN** a selected slot holds an extend marker with empty text
- **THEN** that marker is removed along with the other syllables in the range

#### Scenario: One undo restores the range

- **WHEN** a range clear removed six syllables and the user presses `Ctrl+Z`
- **THEN** all six syllables return
