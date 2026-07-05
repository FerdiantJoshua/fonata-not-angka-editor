# Delta Spec: slur-input

## ADDED Requirements

### Requirement: Slur arc click selection and deletion
Clicking a slur arc SHALL select that slur (`EditorState.selectedSlurId`), and the selected arc SHALL render in the selection color. With a slur selected, `Delete`/`Backspace` SHALL remove the slur from `Score.slurs` (one undo step) without touching any notes. This is the mouse path specified by product spec §3.7 ("click the slur arc and press `Delete`"); the existing `Ctrl+Shift+S` toggle-off path is unchanged.

#### Scenario: Select and delete a slur by mouse
- **WHEN** the user clicks a slur arc and presses `Delete`
- **THEN** the slur is removed, the notes it covered are unchanged, and `Ctrl+Z` restores the slur

#### Scenario: Deselect with Escape
- **WHEN** a slur is selected and the user presses `Escape`
- **THEN** `selectedSlurId` clears and a subsequent `Delete` applies to the cursor note as usual
