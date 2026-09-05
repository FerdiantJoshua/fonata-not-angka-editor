## ADDED Requirements

### Requirement: Barline click opens measure properties

Clicking a barline SHALL select the measure the barline closes — the measure immediately to its left
— and SHALL switch the right panel to its measure context.

The click SHALL NOT move the note cursor, SHALL NOT change the note selection, and SHALL NOT enter
input mode. It behaves like the existing slur-arc click: a selection gesture over an overlay
element, not a navigation gesture.

A click on dead space SHALL clear the measure selection along with the other transient selections it
already clears.

#### Scenario: Barline click selects the measure and opens its panel

- **WHEN** the user clicks the barline closing bar 8
- **THEN** bar 8 becomes the selected measure and the right panel shows its measure context

#### Scenario: Barline click does not disturb the note cursor

- **WHEN** the note cursor sits on a note in bar 3 and the user clicks the barline closing bar 12
- **THEN** the cursor remains where it was and no note selection changes

#### Scenario: Dead-space click clears the measure selection

- **WHEN** a measure is selected via its barline and the user clicks a page margin
- **THEN** the measure selection is cleared and the panel returns to its empty state

## MODIFIED Requirements

### Requirement: Right-click context menu on the canvas
Right-clicking the canvas SHALL run the same hit test and open a context menu offering: insert measure after, delete measure, duplicate measure, collapse to multi-rest / expand, force / remove line break, and — as the **last** entry — **"Measure properties…"**, which opens the same measure panel that clicking the measure's barline opens. Items SHALL call the existing M7 mutations (including `resolveCollapseAction` with its toast-reject feedback) against the clicked region, and SHALL be disabled when the region does not support them. Region identity SHALL be stored as `(partId, measureIndex)` identifiers and re-validated through accessors before mutating. When the user activates "Collapse to multi-rest" and an active selection spans one or more measures in the clicked part with the right-clicked measure inside that range, the collapse SHALL target the selection's full measure range (same range resolution as the `Ctrl+Shift+M` / toolbar path); otherwise it SHALL target the single right-clicked measure.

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

#### Scenario: Measure properties opens the panel
- **WHEN** the user right-clicks bar 12 and chooses "Measure properties…"
- **THEN** bar 12 becomes the selected measure and the right panel shows its measure context, identically to clicking bar 12's closing barline

#### Scenario: Measure properties is the last menu entry
- **WHEN** the context menu is opened on a measure
- **THEN** "Measure properties…" appears after every other entry
