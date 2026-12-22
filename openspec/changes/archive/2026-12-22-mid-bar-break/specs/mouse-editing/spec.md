# Spec Delta

## MODIFIED Requirements

### Requirement: Right-click context menu on the canvas
Right-clicking the canvas SHALL run the same hit test and open a context menu offering: insert measure after, delete measure, duplicate measure, collapse to multi-rest / expand, force / remove line break after the bar, and force / remove page break after the bar. On a note, rest or dot it SHALL also offer the mid-bar items: force / remove line break after this note and force / remove page break after this note. The mid-bar items SHALL be hidden on the last note of the bar, where the after-bar items do the same job. On a note followed by a mid-bar break, a "Barline at this break" submenu SHALL offer None, Normal, Double, Final, Heavy and Double heavy, with the current one marked. Items SHALL call the existing M7 mutations (including `resolveCollapseAction` with its toast-reject feedback) against the clicked region, and SHALL be disabled when the region does not support them. Region identity SHALL be stored as `(partId, measureIndex)` identifiers, plus the note's id when the click landed on one, and re-validated through accessors before mutating. When the user activates "Collapse to multi-rest" and an active selection spans one or more measures in the clicked part with the right-clicked measure inside that range, the collapse SHALL target the selection's full measure range (same range resolution as the `Ctrl+Shift+M` / toolbar path); otherwise it SHALL target the single right-clicked measure.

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

#### Scenario: Add a mid-bar line break
- **WHEN** the user right-clicks the third quarter of a 4/4 bar and chooses "Force line break after this note"
- **THEN** the fourth beat starts a new row

#### Scenario: Remove it from the same note
- **WHEN** the user right-clicks that note again
- **THEN** the menu shows "Remove line break after this note" and the "Barline at this break" submenu

#### Scenario: Last note of the bar
- **WHEN** the user right-clicks the last note of a bar
- **THEN** the mid-bar items are not shown and the after-bar items are

#### Scenario: Break not allowed there
- **WHEN** the user chooses "Force line break after this note" where a break is not allowed
- **THEN** nothing changes and a toast gives the reason in plain words and what to do about it
