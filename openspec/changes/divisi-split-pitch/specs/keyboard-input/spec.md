# Spec Delta

## ADDED Requirements

### Requirement: Voice-line keys

In `select` and `input` mode, `Alt+↓` and `Alt+↑` (with no other modifier) SHALL move the cursor's voice line down and up within the cursor's note, as the `divisi` capability defines. The handler SHALL call `preventDefault()` for them. In `annotation` mode the same keys SHALL keep cycling stacked annotations. In `lyrics` mode they SHALL do nothing.

#### Scenario: Select mode

- **WHEN** the editor is in select mode with the cursor on a pitched note and the user presses `Alt+↓`
- **THEN** the cursor's voice line becomes 2 and the note cursor position is unchanged

#### Scenario: Annotation mode is unchanged

- **WHEN** the editor is in annotation mode and the user presses `Alt+↓`
- **THEN** the stacked-annotation selection cycles as before and no voice line changes

#### Scenario: Plain arrows are unchanged

- **WHEN** the user presses `↓` without `Alt`
- **THEN** the cursor moves to the part below, on line 1

### Requirement: Pitch, octave, accidental and delete keys are line-aware

When the cursor's voice line is 2 or 3, the handler SHALL route `1`–`7`, the octave keys, the accidental keys, `Delete` and `Backspace` to that line's split pitch as the `divisi` capability defines, and SHALL ignore `0`. All other bindings SHALL be unaffected by the voice line. When the voice line is 1, every binding SHALL behave exactly as before.

#### Scenario: Digit on line 2

- **WHEN** the cursor is on line 2 and the user presses `3`
- **THEN** the split pitch on line 2 is set to `3` and no note is inserted or advanced

#### Scenario: Duration key on line 2

- **WHEN** the cursor is on line 2 and the user presses `Shift+4`
- **THEN** the note's duration changes as it would on line 1

#### Scenario: Line 1 regression

- **WHEN** the cursor is on line 1 of any note
- **THEN** every key behaves as it did before this capability existed
