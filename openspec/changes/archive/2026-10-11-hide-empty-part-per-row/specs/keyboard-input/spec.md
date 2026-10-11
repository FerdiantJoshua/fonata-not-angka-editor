# Spec Delta

## ADDED Requirements

### Requirement: Vertical navigation skips parts hidden in the cursor's row

Moving to the part above or below SHALL skip any part that is not in the part set of the row containing the cursor's measure (see score-renderer). This applies to `↑`/`↓` in select and input modes, and to band navigation in annotation mode. If no shown part exists in that direction, the cursor stays put.

#### Scenario: Down skips a hidden part

- **WHEN** the cursor is on Soprano in row 3, Alto is hidden in row 3, and the user presses `↓`
- **THEN** the cursor moves to Tenor, and `activePart` becomes Tenor

#### Scenario: No shown part below

- **WHEN** the cursor is on Alto in row 3, the only part below is Bass, Bass is hidden in row 3, and the user presses `↓`
- **THEN** the cursor does not move

#### Scenario: Annotation band navigation skips the hidden part

- **WHEN** in annotation mode the cursor is in Soprano's band in row 3, Alto is hidden in row 3, and the user presses `↓`
- **THEN** the annotation cursor moves to Tenor's band

### Requirement: Horizontal navigation skips rows where the cursor's part is hidden

Any move along the cursor's own part SHALL jump past measures where that part is hidden. It lands at the nearest position in the direction of travel where the part is shown, or stays put if there is none. This covers:

- `←`/`→`
- `Tab`/`Shift+Tab`
- `Shift+←`/`Shift+→` selection extension
- annotation-mode and lyrics-mode slot stepping

#### Scenario: Right arrow jumps over a hidden row

- **WHEN** the cursor is on Alto's last note in row 2, Alto is hidden in row 3 and shown in row 4, and the user presses `→`
- **THEN** the cursor lands on Alto's first note in row 4

#### Scenario: Left arrow lands on the last shown note

- **WHEN** the cursor is on Alto's first note in row 4, Alto is hidden in row 3, and the user presses `←`
- **THEN** the cursor lands on Alto's last note in row 2

#### Scenario: Nothing shown ahead

- **WHEN** Alto is hidden in every row after row 2 and the user presses `→` on Alto's last note in row 2
- **THEN** the cursor does not move

#### Scenario: Selection extension skips the hidden row but still covers it

- **WHEN** the anchor is in Alto row 2, Alto is hidden in row 3, and the user presses `Shift+→` from Alto's last note in row 2
- **THEN** the cursor lands in row 4, and the selection includes the hidden row-3 notes in between

### Requirement: Auto-advance after entry skips hidden rows

When entering a note, rest or paste advances the cursor into a measure where the cursor's part is hidden, the cursor SHALL continue to the next position where the part is shown, using the same rule as horizontal navigation. If there is none, the cursor stays at the last position of the edit.

#### Scenario: Entering the last note of a row

- **WHEN** the user enters Alto's last note of row 2 and Alto is hidden in row 3
- **THEN** the cursor advances to Alto's first note in row 4

### Requirement: Cursor is kept when an edit hides its part

If an edit leaves the cursor's part empty in the cursor's row while that part has `hideWhenEmpty: true`, the part SHALL hide immediately and `cursorPosition` SHALL be left unchanged. The cursor is simply not drawn (see score-renderer). The same holds when the flag is turned on while the cursor sits in such a row.

Input at that position works as usual. Once the part has content there again, it reappears with the cursor.

#### Scenario: Delete then retype

- **WHEN** the cursor is on Alto's only note in row 3 (flag on), the user deletes it, then types `5`
- **THEN** after the delete Alto disappears from row 3 and no cursor is drawn. After typing, Alto reappears in row 3 with the new note and a visible cursor.

#### Scenario: Undo brings the part back

- **WHEN** an edit hid Alto in row 3 as above and the user presses `Ctrl+Z`
- **THEN** the note is restored, and Alto and the cursor are visible in row 3 again

#### Scenario: Moving away makes the spot unreachable

- **WHEN** Alto is hidden in row 3 with the cursor there, and the user presses `↑`
- **THEN** the cursor moves to a shown part. Alto's row-3 position can only be reached again by unchecking "Hide part when empty in row".
