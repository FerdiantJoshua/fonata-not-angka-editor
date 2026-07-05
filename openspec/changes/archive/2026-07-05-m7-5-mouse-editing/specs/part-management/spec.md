# Delta Spec: part-management

## ADDED Requirements

### Requirement: Part drag-and-drop reorder
The voice panel's grip handle SHALL support drag-and-drop reordering of parts:
- A new pure mutation `reorderParts(score, partId, toIndex)` SHALL splice `score.parts` only. Part IDs are stable, so `cursorPosition`, `selection`, `activePart`, slurs, annotations, and lyrics remain valid without repair.
- Layout consequences follow array order automatically: the first part carries the bar-number box and the system annotation band, and part bands stack in the new order on the next render.
- A drop indicator SHALL show the insertion position during the drag; dropping outside the list cancels.
- The reorder SHALL be one undo step.

#### Scenario: Drag Tenor above Alto
- **WHEN** the user drags the Tenor row's grip handle above Alto and drops it
- **THEN** `score.parts` order becomes S, T, A, B, every row re-renders with the new band order, and the cursor still points at the same note it did before

#### Scenario: Reorder moves the first-part adornments
- **WHEN** the user drags Alto to the top position
- **THEN** the bar-number box and system annotation band render above Alto's band in every row

#### Scenario: Cancelled drop
- **WHEN** the user drags a part row and releases outside the voice list
- **THEN** the part order is unchanged and no undo entry is created
