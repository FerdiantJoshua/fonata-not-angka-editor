# mouse-editing Specification

## Purpose
TBD - created by archiving change m7-5-mouse-editing. Update Purpose after archive.

## Requirements

### Requirement: Single click selects, double click enters input mode
On the score canvas, the system SHALL handle note/rest clicks as follows:
- A single click on a note or rest SHALL move the cursor to it, set `mode: "select"`, set `activePart` to the clicked part, collapse any existing selection, and set `panelMode: "note"`.
- A double click on a note or rest SHALL additionally enter `mode: "input"` at that position. Single-click effects apply first and compose with the upgrade — no click-delay debouncing.
- A click on empty measure space SHALL move the cursor to the slot under the click x (clamped to the measure's last note per canvas-hit-testing) and enter `mode: "input"`.

#### Scenario: Single click on a note
- **WHEN** the user single-clicks a note in the Alto part
- **THEN** the cursor moves to that note in select mode, `activePart` becomes Alto, any previous selection is collapsed, and the right panel shows note properties

#### Scenario: Double click on a rest
- **WHEN** the user double-clicks a rest
- **THEN** the editor is in input mode with the cursor on that rest, ready for pitch entry to overwrite it

#### Scenario: Click on empty measure space
- **WHEN** the user clicks inside a measure between the last note slot and the end barline
- **THEN** the cursor lands on that measure's last note in the clicked part and the editor enters input mode

### Requirement: Shift+Click range selection stays within one part
`Shift+Click` on a note SHALL extend the selection from the current anchor to the clicked note using the existing single-part contiguous selection model. When the clicked note is in a different part than the anchor, the selection SHALL remain unchanged and a toast SHALL inform the user that cross-part selection is not supported yet.

#### Scenario: Range selection within a part
- **WHEN** the user clicks a note and then Shift+Clicks a later note in the same part
- **THEN** the selection covers the contiguous range between them, identical to `Shift+→` repetition

#### Scenario: Cross-part Shift+Click rejected
- **WHEN** the selection anchor is in Soprano and the user Shift+Clicks a note in Tenor
- **THEN** the selection is unchanged and a toast explains cross-part selection is not supported yet

### Requirement: Score header click re-selects score settings
A click resolving to the `header` region SHALL set `panelMode: "score"` (and clear any note selection), making score settings reachable again after focus has moved elsewhere. The legacy behavior — any canvas click firing `onNoteClick("", -1, "")` — SHALL be removed along with the dead `handleCanvasClick`.

#### Scenario: Reselecting score settings
- **WHEN** the right panel shows note properties and the user clicks the score title block
- **THEN** the right panel shows score settings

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

### Requirement: Lyric syllable click enters lyrics mode
Clicking a rendered lyric syllable SHALL enter lyrics mode at that syllable's slot and verse — the mouse twin of `Ctrl+Alt+L` followed by navigation.

#### Scenario: Click a verse-2 syllable
- **WHEN** the user clicks a syllable in the Soprano part's second verse
- **THEN** the editor enters lyrics mode with the lyric cursor on that slot, `activeLyricLine` on verse 2, and `activePart` on Soprano

### Requirement: Line-break marker click removes the break
Clicking a `↵` line-break marker SHALL immediately toggle that manual line break off (one undo step). No confirmation or selection step is required; the action is undoable.

#### Scenario: Remove a line break by clicking its marker
- **WHEN** the user clicks the `↵` marker at a measure's start barline
- **THEN** the entry is removed from `Score.lineBreaks`, the rows reflow, and `Ctrl+Z` restores it

### Requirement: Canvas suppresses native browser text selection

The score canvas (the SVG and its scroll container) SHALL disable native browser text selection (`user-select: none`), so that mouse gestures on the canvas — in particular `Shift+Click` range selection — never paint the browser's blue text-selection overlay over score text elements. Editor-drawn selection highlights are unaffected. Text selection SHALL remain available in ordinary UI panels outside the canvas.

#### Scenario: Shift+Click leaves no text-selection overlay

- **WHEN** the user clicks a note and then `Shift+Click`s another note
- **THEN** the editor range selection updates as specified and no browser text-selection highlight appears on any score text

#### Scenario: Panels are unaffected

- **WHEN** the user selects text inside the properties panel or a dialog
- **THEN** native text selection works normally there

### Requirement: Annotation drag works across a page boundary

Dragging an annotation to re-anchor it SHALL work when the drag begins on one page and ends on another.

Throughout such a drag:

- The drop target SHALL be resolved from the pointer's true position, not from the page where the drag started.
- The drag ghost SHALL remain visible for the whole drag, including while the pointer is over a page other than the one the drag began on.
- Cancelling the drag SHALL leave the annotation unmoved, as it does within a single page.

#### Scenario: Dragging an annotation to the next page re-anchors it there

- **WHEN** the user drags an annotation from a measure on page 1 to a measure on page 2 and releases
- **THEN** the annotation is re-anchored to the measure under the pointer on page 2

#### Scenario: The ghost stays visible across the boundary

- **WHEN** the pointer crosses from one page to the next during an annotation drag
- **THEN** the drag ghost continues to follow the pointer and does not disappear

#### Scenario: Cancelling a cross-page drag changes nothing

- **WHEN** the user drags an annotation onto another page and cancels with Escape
- **THEN** the annotation stays where it was and no mutation is recorded

#### Scenario: Below-threshold press still selects

- **WHEN** the user presses an annotation and releases without exceeding the drag threshold
- **THEN** the annotation is selected, exactly as before pagination

#### Scenario: Same-page drag is unchanged

- **WHEN** an annotation is dragged within a single page
- **THEN** the behaviour is identical to the pre-pagination behaviour
