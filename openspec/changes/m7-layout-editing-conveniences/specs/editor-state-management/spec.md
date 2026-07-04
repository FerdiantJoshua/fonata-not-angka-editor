# editor-state-management (delta)

## ADDED Requirements

### Requirement: Clipboard lives outside the store
The internal clipboard SHALL be held in a module-level singleton (`src/model/clipboard.ts`), not in the Zustand store: no rendering depends on clipboard contents, clipboard operations must create no undo entries, and the clipboard must not be persisted to localStorage. Copy/cut/paste mutations of `score` remain undoable through the normal `setScore` path.

#### Scenario: Copy creates no undo entry
- **WHEN** the user copies a selection and then presses `Ctrl+Z`
- **THEN** the undo affects the last score mutation, not the copy — and the clipboard still holds the payload

#### Scenario: Clipboard not persisted
- **WHEN** the page reloads
- **THEN** the internal clipboard is empty (the best-effort system-clipboard mirror may still allow cross-reload paste per the clipboard-editing capability)

### Requirement: Cursor position on a collapsed block
`cursorPosition` on a collapsed block SHALL be represented as the group's first measure index, note index 0. Navigation helpers SHALL skip the remaining hidden measures so the block behaves as a single stop, and the cursor overlay SHALL render across the block's full width so the user sees the block as the selected unit.

#### Scenario: Cursor overlay spans the block
- **WHEN** the cursor lands on a collapsed block
- **THEN** the cursor rectangle covers the block's x-extent in the active part's band
