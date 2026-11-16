# Spec Delta

## MODIFIED Requirements

### Requirement: Shortcuts reference has a Modes section

The shortcuts reference SHALL show one **Modes** section before every other section. It SHALL have one row per editor mode: Select, Input, Lyrics, Annotation and Chord. Each row SHALL show:

- the keys that enter the mode
- the keys that leave it
- a short phrase saying what the mode is for
- which section of the reference to read for that mode's keys

Activating a row SHALL bring that section into view. Mode-entry and mode-exit bindings SHALL be listed in the Modes section and SHALL NOT be repeated in other groups, except in the Essentials group.

#### Scenario: All four modes in one place

- **WHEN** the user opens the shortcuts reference
- **THEN** the first section is "Modes" with rows for Select, Input, Lyrics and Annotation
- **AND** each row shows its enter keys and its leave keys

#### Scenario: All five modes in one place

- **WHEN** the user opens the shortcuts reference
- **THEN** the first section is "Modes" with rows for Select, Input, Lyrics, Annotation and Chord
- **AND** each row shows its enter keys and its leave keys

#### Scenario: Mode keys are not scattered

- **WHEN** the user reads the Navigation, Lyrics, Annotations and Chords groups
- **THEN** none of them lists a binding whose only effect is entering or leaving a mode

#### Scenario: Row leads to the mode's keys

- **WHEN** the user activates the Lyrics row
- **THEN** the Lyrics section scrolls into view

#### Scenario: Chord row

- **WHEN** the user reads the Chord row
- **THEN** it shows `Ctrl+Alt+C` to enter, `Enter` / `Escape` to leave, a phrase about typing chord names above the notes, and leads to the Chords section

## ADDED Requirements

### Requirement: Enter Chord Mode shortcut

The global keyboard handler SHALL bind `Ctrl+Alt+C` to enter Chord Mode from any mode, following the `Ctrl+Alt+<letter>` mode-entry convention. Leaving lyrics mode this way SHALL commit the lyric draft first, as other mode switches do.

#### Scenario: Ctrl+Alt+C enters Chord Mode

- **WHEN** the editor is in `select` mode and the user presses `Ctrl+Alt+C`
- **THEN** `editorState.mode` becomes `"chord"` and the chord cursor is at the tick where the current note starts

#### Scenario: From lyrics mode

- **WHEN** the user has typed `"la"` in lyrics mode and presses `Ctrl+Alt+C`
- **THEN** `"la"` is committed to the verse and the editor is in Chord Mode

### Requirement: Chord Mode key bindings

In Chord Mode the global keyboard handler SHALL branch on the mode before any note-entry handling, so note-entry keys do not fire:

| Key | Binding |
|---|---|
| printable character, including `-` and `_` | append to the chord draft |
| `Backspace` | delete the draft's last character |
| `Delete` | clear the chords in the range, or at the cursor |
| `Space` | save the draft, advance to the next chord slot |
| `←` / `→` | save the draft, move to the previous / next chord slot |
| `Shift+←` / `Shift+→` | save the draft, extend / shrink a chord-slot range |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | copy / cut / paste chords (chord clipboard) |
| `↑` / `↓` / `Tab` / `Shift+Tab` | consumed, no effect |
| `Enter` / `Escape` | save the draft, return to `select` mode |

Undo and redo keep their global bindings. Each binding's behavior is specified by the chord-symbols capability.

#### Scenario: Digits build the draft, not notes

- **WHEN** the editor is in Chord Mode and the user presses `7`
- **THEN** `"7"` is appended to the chord draft and no note is entered

#### Scenario: Hyphen is text, not a tie

- **WHEN** the editor is in Chord Mode and the user presses `-`
- **THEN** `"-"` is appended to the chord draft, no tie is toggled and the cursor does not move

### Requirement: Shortcuts reference lists Chord Mode keys

The shortcuts reference SHALL have a Chords section, labelled for Chord mode only, listing every Chord Mode binding above except entry and exit. It SHALL note that `-` and `_` are typed as text, and that `b` / `#` after a root are drawn as flat / sharp signs.

#### Scenario: Chords section is present

- **WHEN** the user opens the shortcuts reference
- **THEN** a Chords section carries a "Chord" mode label and lists `Space`, the arrow keys, `Shift+←/→`, `Delete`, and `Ctrl+C` / `Ctrl+X` / `Ctrl+V`
