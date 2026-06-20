## ADDED Requirements

### Requirement: Range selection keys

`Shift+→` and `Shift+←` SHALL extend or contract the active selection range. On the first `Shift+arrow` press, the selection anchor is set to the current cursor position. Subsequent `Shift+arrow` presses move the cursor (extending or contracting the range) while the anchor stays fixed. `Shift+↑` and `Shift+↓` SHALL collapse the selection and move the cursor to the adjacent part (they do not extend the selection across parts). See slur-input for the full selection mechanics.

#### Scenario: Shift+→ begins a selection

- **WHEN** no selection is active and the user presses `Shift+→`
- **THEN** a selection is started from the current note; the cursor advances and `selection` contains both the anchor note and the new cursor note

#### Scenario: Shift+↑ collapses selection

- **WHEN** a selection is active and the user presses `Shift+↑`
- **THEN** the selection is collapsed and the cursor moves to the part row above

### Requirement: Slur toggle shortcut

`Ctrl+Shift+S` SHALL toggle a slur on or off over the current selection. See slur-input for the full toggle procedure (trim endpoints, remove-if-all-covered, else create). When no selection (or only a single-note cursor) is active, the shortcut is a no-op. This shortcut is active in both `"select"` and `"input"` mode.

#### Scenario: Ctrl+Shift+S applies a slur

- **WHEN** a multi-note selection is active and no existing slur covers all selected notes
- **THEN** a new slur is created from the first note to the last note in the trimmed selection

#### Scenario: Ctrl+Shift+S removes an existing slur

- **WHEN** a multi-note selection is active and every selected note is covered by an existing slur
- **THEN** that slur is removed from the score

## MODIFIED Requirements

### Requirement: Deferred and inert keys

The handler SHALL reserve but not implement the M7 shortcuts (`Ctrl+C`/`V`/`X`, `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`). `Space` SHALL be consumed (preventing page scroll) but perform no action in v1 (audio is v2). `?` SHALL open the keyboard shortcut reference overlay. `Shift+←` and `Shift+→` are **no longer** M7 no-ops — they are active in M3 for range selection (see Range selection keys requirement above).

#### Scenario: Space is inert but consumed

- **WHEN** the user presses `Space`
- **THEN** the page does not scroll and no score change occurs

#### Scenario: Question mark opens the shortcut overlay

- **WHEN** the user presses `?`
- **THEN** the keyboard shortcut reference modal opens
