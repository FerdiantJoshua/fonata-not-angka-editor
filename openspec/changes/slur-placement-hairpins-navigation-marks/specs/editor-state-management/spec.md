## ADDED Requirements

### Requirement: Selected measure state

`EditorState` SHALL gain a transient field identifying the measure selected by clicking its barline
(or via the context menu's measure-properties entry). The field is transient UI state:

- It SHALL live outside the undo history (zundo continues to partialize on `score` only), so
  selecting a measure creates no undo entry while edits made from the measure panel remain undoable
  in the ordinary way.
- It SHALL be set only by barline hit resolution and by the context menu's measure-properties entry.
- It SHALL be cleared by `Escape`, by any cursor move, selection change, or mode change, and by a
  click on dead space.

This mirrors the existing selected-slur state exactly; the two behave identically apart from what
they identify.

#### Scenario: Selecting a measure creates no undo entry
- **WHEN** the user clicks a barline and then presses `Ctrl+Z`
- **THEN** the undo affects the last score change, not the measure selection

#### Scenario: Measure selection clears on cursor move
- **WHEN** a measure is selected and the user moves the note cursor with an arrow key
- **THEN** the selected-measure field is cleared

#### Scenario: Escape clears the measure selection
- **WHEN** a measure is selected and the user presses `Escape`
- **THEN** the selected-measure field is cleared

## MODIFIED Requirements

### Requirement: UI state shape

`uiState` SHALL contain at least the following fields:

- `leftPanelCollapsed: boolean` and `rightPanelCollapsed: boolean` — panel visibility.
- `panelMode: "score" | "note" | "slur" | "annotation" | "measure"` — which context the right panel
  shows. The `"measure"` context presents the properties of the measure selected by a barline click
  or the context menu's measure-properties entry.
- `shortcutsModalOpen: boolean` and `newScoreDialogOpen: boolean` — dialog visibility.
- `zoom: number` — canvas zoom factor.

#### Scenario: Panel collapse persists across renders

- **WHEN** the user collapses a side panel and `setUiState({ leftPanelCollapsed: true })` is called
- **THEN** the panel stays collapsed across subsequent re-renders because the flag lives in the store, not in component-local state

#### Scenario: Barline click switches the panel to its measure context

- **WHEN** the user clicks a barline
- **THEN** `panelMode` becomes `"measure"` and the right panel shows measure properties

#### Scenario: Slur context remains available

- **WHEN** the user clicks a slur arc
- **THEN** `panelMode` becomes `"slur"` and the panel shows the slur's properties, including its direction control
