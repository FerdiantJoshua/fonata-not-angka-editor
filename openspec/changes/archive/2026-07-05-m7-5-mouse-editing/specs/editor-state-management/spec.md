# Delta Spec: editor-state-management

## ADDED Requirements

### Requirement: Selected slur state
`EditorState` SHALL gain `selectedSlurId: string | null` — the slur selected by clicking its arc. The field is transient UI state:
- It SHALL live outside the undo history (zundo continues to partialize on `score` only).
- It SHALL be set only by slur-arc click resolution.
- It SHALL be cleared by `Escape`, by any cursor move, selection change, or mode change, and after the selected slur is deleted.

#### Scenario: Selection survives unrelated UI changes only
- **WHEN** a slur is selected and the user moves the cursor with an arrow key
- **THEN** `selectedSlurId` is cleared

#### Scenario: No undo entries from slur selection
- **WHEN** the user clicks a slur arc and then presses `Ctrl+Z`
- **THEN** the undo affects the last score change, not the slur selection
