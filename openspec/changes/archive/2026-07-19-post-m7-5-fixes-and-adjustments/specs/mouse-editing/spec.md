# mouse-editing — Delta

## MODIFIED Requirements

### Requirement: Right-click context menu on the canvas
Right-clicking the canvas SHALL run the same hit test and open a context menu offering: insert measure after, delete measure, duplicate measure, collapse to multi-rest / expand, and force / remove line break. Items SHALL call the existing M7 mutations (including `resolveCollapseAction` with its toast-reject feedback) against the clicked region, and SHALL be disabled when the region does not support them. Region identity SHALL be stored as `(partId, measureIndex)` identifiers and re-validated through accessors before mutating. When the user activates "Collapse to multi-rest" and an active selection spans one or more measures in the clicked part with the right-clicked measure inside that range, the collapse SHALL target the selection's full measure range (same range resolution as the `Ctrl+Shift+M` / toolbar path); otherwise it SHALL target the single right-clicked measure.

#### Scenario: Duplicate via context menu
- **WHEN** the user right-clicks a measure and chooses "Duplicate measure"
- **THEN** the measure column is duplicated with the same semantics and single undo step as `Ctrl+D`

#### Scenario: Collapse honors an active multi-measure selection
- **WHEN** the user selects a rest-only range spanning measures 4–7, right-clicks measure 5, and chooses "Collapse to multi-rest"
- **THEN** measures 4–7 collapse into one multi-rest block, identical to pressing `Ctrl+Shift+M` with that selection

#### Scenario: Right-click outside the selection falls back to single measure
- **WHEN** a selection spans measures 4–7 but the user right-clicks measure 9 and chooses "Collapse to multi-rest"
- **THEN** only measure 9 is targeted for collapse (subject to the all-rest precondition)

#### Scenario: Collapse rejected via context menu
- **WHEN** the user right-clicks and chooses "Collapse to multi-rest" but some part has non-rest content in the range
- **THEN** no mutation occurs and the existing collapse-reject toast is shown

#### Scenario: Stale region after score change
- **WHEN** the score changes between menu open and item activation such that the stored measure index no longer exists
- **THEN** the handler no-ops and shows a toast instead of mutating

## ADDED Requirements

### Requirement: Canvas suppresses native browser text selection

The score canvas (the SVG and its scroll container) SHALL disable native browser text selection (`user-select: none`), so that mouse gestures on the canvas — in particular `Shift+Click` range selection — never paint the browser's blue text-selection overlay over score text elements. Editor-drawn selection highlights are unaffected. Text selection SHALL remain available in ordinary UI panels outside the canvas.

#### Scenario: Shift+Click leaves no text-selection overlay

- **WHEN** the user clicks a note and then `Shift+Click`s another note
- **THEN** the editor range selection updates as specified and no browser text-selection highlight appears on any score text

#### Scenario: Panels are unaffected

- **WHEN** the user selects text inside the properties panel or a dialog
- **THEN** native text selection works normally there
