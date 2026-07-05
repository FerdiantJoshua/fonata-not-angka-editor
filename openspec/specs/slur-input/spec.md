# slur-input Specification

## Purpose
TBD - created by archiving change m3-slur-input-renderer. Update Purpose after archive.
## Requirements
### Requirement: Range selection via Shift+arrow

The editor SHALL support contiguous range selection using `Shift+→` and `Shift+←`. On the first `Shift+arrow` keypress, `editorState.selectionAnchor` is set to the current `cursorPosition`. The `selection: string[]` array is repopulated with the note IDs of all notes in the contiguous range `[min(anchor, cursor) .. max(anchor, cursor)]` within the same part and voice as the anchor. The cursor continues to move on each `Shift+arrow`; the anchor stays fixed until the selection is collapsed.

- A plain (non-shift) `←` / `→` / `↑` / `↓` or `Tab` / `Shift+Tab` navigation key SHALL collapse the selection: `selectionAnchor` is set to `null` and `selection` becomes `null` (cursor note only).
- Note entry (pitches `1–7`, `0` for rest) SHALL collapse the selection first, then perform normal entry on the cursor position.
- `Shift+arrow` is valid in both `"select"` and `"input"` mode.

#### Scenario: First Shift+→ sets the anchor

- **WHEN** no selection is active and the user presses `Shift+→`
- **THEN** `selectionAnchor` is set to the current `cursorPosition`, the cursor advances one note, and `selection` contains the IDs of the anchor note and the new cursor note

#### Scenario: Extending the selection rightward

- **WHEN** a selection is active with anchor at note A and cursor at note B (B > A), and the user presses `Shift+→`
- **THEN** the cursor advances one note to C and `selection` contains IDs of all notes from A through C

#### Scenario: Extending the selection leftward contracts a right-ward extension

- **WHEN** a selection spans [A..C] (cursor at C, anchor at A) and the user presses `Shift+←`
- **THEN** the cursor moves back to B and `selection` contains IDs of all notes from A through B

#### Scenario: Plain arrow collapses the selection

- **WHEN** a selection is active and the user presses `→` without Shift
- **THEN** `selectionAnchor` becomes `null`, `selection` becomes `null`, and the cursor moves normally

#### Scenario: Note entry collapses before writing

- **WHEN** a selection is active and the user presses a pitch key (e.g. `3`)
- **THEN** the selection is collapsed first and then the note is entered at the cursor position

### Requirement: Selection scope is one part and one voice

The selection SHALL be constrained to notes within the same `partId` and the same `Note.voice` value as the anchor. `Shift+↑` and `Shift+↓` SHALL not extend the selection into a different part row — they SHALL behave as plain `↑` / `↓` (collapse the selection and move the cursor to the adjacent part).

#### Scenario: Shift+↑ collapses rather than extending to another part

- **WHEN** a selection is active and the user presses `Shift+↑`
- **THEN** the selection is collapsed and the cursor moves to the corresponding note in the part row above

### Requirement: Slur toggle via Ctrl+Shift+S

`Ctrl+Shift+S` SHALL apply or remove a slur over the current selection. The toggle procedure is:

1. Trim the selection's leading and trailing notes inward to the first `type:"note"` at each end, skipping `type:"rest"` and `type:"dot"` entries.
2. If fewer than 2 `type:"note"` entries remain after trimming → no-op; the score is unchanged.
3. If every note in the trimmed range already falls within an existing `Slur` on the same `partId` → remove that slur from `score.slurs`.
4. Otherwise → add a new `Slur { id: uuid(), partId, startNoteId, endNoteId, direction: "above" }` to `score.slurs`.

When no selection is active (selection is `null` or contains exactly one note) → no-op.

#### Scenario: Ctrl+Shift+S creates a slur over the selection

- **WHEN** notes A B C D are selected (all `type:"note"`) and no existing slur covers them
- **THEN** a new `Slur` with `startNoteId: A.id` and `endNoteId: D.id` is added to `score.slurs`

#### Scenario: Selection that begins/ends on a rest is trimmed

- **WHEN** the selection is `[rest, noteA, noteB, rest]`
- **THEN** the slur is created from `noteA.id` to `noteB.id`, ignoring the bounding rests

#### Scenario: Fewer than 2 notes after trim is a no-op

- **WHEN** the selection contains only rests (or only one note after trimming)
- **THEN** `Ctrl+Shift+S` has no effect and the score is unchanged

#### Scenario: Ctrl+Shift+S removes an existing slur

- **WHEN** notes A B C are selected and there is already a `Slur` whose span covers all three
- **THEN** that slur is removed from `score.slurs`

#### Scenario: No-op when selection is absent

- **WHEN** no selection is active (only a cursor) and the user presses `Ctrl+Shift+S`
- **THEN** the score is unchanged

### Requirement: Toolbar Slur button wired to real toggle

The toolbar Slur button SHALL invoke `Ctrl+Shift+S` semantics: apply/remove a slur over the current selection. Its active (highlighted) state SHALL reflect whether every note in the current selection is already inside a slur on the active part. The stale `isSlurActive` local flag in `src/App.tsx` and the "Real slur creation is M4" comment SHALL be removed.

#### Scenario: Toolbar slur button is highlighted when selection is inside a slur

- **WHEN** the selection contains notes that all fall within an existing slur
- **THEN** the toolbar Slur button appears in its active/highlighted state

#### Scenario: Toolbar slur button triggers toggle

- **WHEN** the user clicks the toolbar Slur button with a valid selection
- **THEN** the same toggle logic as `Ctrl+Shift+S` is applied

### Requirement: Slur arc click selection and deletion
Clicking a slur arc SHALL select that slur (`EditorState.selectedSlurId`), and the selected arc SHALL render in the selection color. With a slur selected, `Delete`/`Backspace` SHALL remove the slur from `Score.slurs` (one undo step) without touching any notes. This is the mouse path specified by product spec §3.7 ("click the slur arc and press `Delete`"); the existing `Ctrl+Shift+S` toggle-off path is unchanged.

#### Scenario: Select and delete a slur by mouse
- **WHEN** the user clicks a slur arc and presses `Delete`
- **THEN** the slur is removed, the notes it covered are unchanged, and `Ctrl+Z` restores the slur

#### Scenario: Deselect with Escape
- **WHEN** a slur is selected and the user presses `Escape`
- **THEN** `selectedSlurId` clears and a subsequent `Delete` applies to the cursor note as usual

