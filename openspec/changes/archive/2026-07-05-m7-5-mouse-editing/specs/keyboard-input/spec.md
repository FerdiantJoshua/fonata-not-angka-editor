# Delta Spec: keyboard-input

## ADDED Requirements

### Requirement: Selected-slur key handling
When `EditorState.selectedSlurId` is set, the system SHALL handle `Delete`/`Backspace`/`Escape` as follows:
- `Delete`/`Backspace` SHALL remove that slur from `Score.slurs` (one undo step) and clear the selection. This branch SHALL run **before** the existing note delete-to-rest path, which is unchanged when no slur is selected.
- `Escape` SHALL clear `selectedSlurId` without any score change.
- Any cursor-moving key SHALL clear `selectedSlurId` as a side effect of the cursor change (per the editor-state-management delta).

#### Scenario: Delete removes the selected slur, not the note
- **WHEN** a slur is selected via arc click and the cursor happens to sit on a note, and the user presses `Delete`
- **THEN** only the slur is removed; the cursor note is not converted to a rest

#### Scenario: Delete without a selected slur is unchanged
- **WHEN** `selectedSlurId` is null and the user presses `Delete` on a note
- **THEN** the existing delete-to-rest behavior applies exactly as before
