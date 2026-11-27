# multi-rest-collapse Specification

## Purpose
TBD - created by archiving change m7-layout-editing-conveniences. Update Purpose after archive.

## Requirements

### Requirement: Collapse is a measure-column operation with an all-rest precondition
`collapseMeasures(score, startIndex, count)` SHALL set `collapsed: true` on the measure property entries `startIndex … startIndex+count-1`, and `collapseGroupSize: count` on the first entry of the group, only when the precondition holds:
- every voice-1 note of every part in the range is a rest,
- no measure in the range except the first carries a `keyChange` or `timeSignatureChange`,
- no `tempoChange` annotation falls in the range, except one on the first measure anchored to that measure's first note (or measure-anchored, `noteId: null`),
- no measure in the range except the last has a non-`regular` `barlineEnd`,
- no measure in the range carries `repeatStart` or `repeatEnd`,
- no measure in the range has a non-null `partialLength`,
- no volta in `Score.voltas` overlaps the range,
- no measure in the range except the first carries a rehearsal mark,
- no chord in `Score.chords` falls in the range.

Repeat marks and volta brackets are structural events for the same reason key and meter changes
are: a collapsed block renders as one fixed-width bar with no internal boundaries, so any mark that
belongs to a specific measure inside the range would be silently dropped from view while remaining
in the data. A rehearsal mark on the first measure of the range is allowed: it sits at the block's
left edge, which is that measure's left edge. The same holds for a key or time signature change on the first
measure (its label sits at the block's left edge) and a tempo change at the very start of the
first measure (drawn just inside the block's left barline). Chords are rejected anywhere in the range because a
collapsed block has no chord slots to draw them on.

Because collapse state lives once per measure index in `Score.measureProperties` rather than once per part, the mutation writes a single entry per measure and no longer fans out across parts. The precondition still inspects every part, since it is the *notes* — which remain per-part — that must all be rests.

If the precondition fails, the mutation SHALL be a no-op and the user SHALL be informed with a toast. A rejection caused by a rehearsal mark SHALL name the mark and its bar number and tell the user to collapse each side separately, in one short sentence (e.g. `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.`). Per-part collapse (collapsing a range in one part while another part plays) SHALL NOT be possible — Mode A aligned barlines make it geometrically impossible, and the data model no longer permits it to be expressed.

#### Scenario: Valid all-rest column collapses
- **WHEN** the user collapses 6 measures that are rest-only in every part
- **THEN** `measureProperties[startIndex … startIndex+5].collapsed` are all `true` and the first has `collapseGroupSize: 6`

#### Scenario: Range with a playing part is rejected
- **WHEN** the user attempts to collapse a range where the Tenor part has notes
- **THEN** the score is unchanged and a toast explains the range must be all rests in every part

#### Scenario: Range containing a key change is rejected
- **WHEN** a measure property entry inside the range, other than the first, carries `keyChange`
- **THEN** the collapse is rejected with a toast

#### Scenario: Key change on the first measure is allowed
- **WHEN** the user collapses an all-rest range whose first measure carries `keyChange`
- **THEN** the range collapses and the key label is drawn at the block's left edge

#### Scenario: Tempo change at the start of the range is allowed
- **WHEN** the user collapses an all-rest range with a `tempoChange` on the first note of its first measure
- **THEN** the range collapses and the tempo mark is drawn just inside the block's left barline

#### Scenario: Tempo change elsewhere in the range is rejected
- **WHEN** a `tempoChange` sits on a later note of the first measure, or on any later measure of the range
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Time signature change on the first measure is allowed
- **WHEN** the user collapses an all-rest range whose first measure carries `timeSignatureChange`
- **THEN** the range collapses and the meter label is drawn at the block's left edge

#### Scenario: Time signature change on a later measure is rejected
- **WHEN** a measure property entry inside the range, other than the first, carries `timeSignatureChange`
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Range containing a repeat mark is rejected
- **WHEN** a measure property entry inside the range carries `repeatStart` or `repeatEnd`
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Range overlapping a volta is rejected
- **WHEN** any volta in `Score.voltas` covers a measure inside the range
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Range containing a partial bar is rejected
- **WHEN** the range includes bar 0 and bar 0 has `partialLength: {2,4}`
- **THEN** the collapse is rejected with a toast and the score is unchanged

#### Scenario: Collapse writes no part data
- **WHEN** a valid range is collapsed in a four-part score
- **THEN** `score.parts` is unchanged and only `score.measureProperties` differs

#### Scenario: Rehearsal mark inside the range is rejected
- **WHEN** the user collapses bars 9–16 and bar 12 has rehearsal mark `B`
- **THEN** the score is unchanged and the toast reads `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.`

#### Scenario: Rehearsal mark on the first measure is allowed
- **WHEN** the user collapses bars 9–16, all rests, and only bar 9 has a rehearsal mark
- **THEN** the range collapses and the mark is drawn at the block's left edge

#### Scenario: Chords in the range are rejected
- **WHEN** an all-rest range holds a chord on any of its measures
- **THEN** the collapse is rejected with a toast saying the range has chords

### Requirement: Expand clears the collapse flags
`expandMeasures(score, startIndex)` SHALL clear `collapsed` and `collapseGroupSize` on every measure property entry of the group containing `startIndex`, restoring normal rendering of the underlying rest measures (which were never removed from the model).

#### Scenario: Expand restores individual measures
- **WHEN** the user expands a 6-measure collapsed group
- **THEN** all 6 rest measures render individually again and the model content is identical to before the collapse

#### Scenario: Expand is unaffected by part visibility
- **WHEN** the user expands a collapsed group while `score.parts[0]` is hidden
- **THEN** the group expands exactly as it would with that part visible

### Requirement: Collapsed group renders as a single fixed-width block
The layout engine SHALL treat a collapsed group as one pseudo-measure of fixed width (a constant on the order of two base measure widths) that counts as one measure for row packing and never splits across rows. Hidden measures SHALL produce no TickSlots. The renderer SHALL draw, for each visible part band, a thick horizontal bar spanning the block interior, with the group's measure count displayed above the first part's band, and normal barlines at both edges. Bar numbering SHALL continue counting through the hidden measures.

#### Scenario: Block renders with count
- **WHEN** measures 10–15 are collapsed
- **THEN** one block of fixed width renders with a thick bar per part and the number 6 above it, and the next row's bar-number box correctly shows the post-group measure number

#### Scenario: No slots inside a block
- **WHEN** a group is collapsed
- **THEN** the layout plan contains no TickSlots for the hidden measures and no note, lyric, or annotation content renders inside the block

### Requirement: Collapsed group interacts predictably with line breaks and validation
For row packing, a collapsed group SHALL count as one measure toward `measuresPerRow`. A `Score.lineBreaks` entry pointing at a measure inside a group SHALL be treated as pointing at the group's first measure. `computeInvalidMeasures` SHALL skip collapsed measures.

#### Scenario: Line break inside a group snaps to the group start
- **WHEN** `lineBreaks` contains an index in the middle of a collapsed group
- **THEN** the row break occurs before the whole block, not inside it

### Requirement: Cursor treats a collapsed block as a single stop and edits auto-expand
Horizontal cursor navigation SHALL land on a collapsed block exactly once (positioned at the group's first measure, first note) and the next step SHALL move past the entire group. Any content-changing key pressed while the cursor is on a collapsed block SHALL first expand the group (one undo step) and then apply the edit normally (a second undo step).

#### Scenario: Arrow keys skip through the block
- **WHEN** the cursor is on the note before a collapsed group and the user presses `→` twice
- **THEN** the first press lands on the block (single stop) and the second lands on the first note after the group

#### Scenario: Typing a pitch on the block expands first
- **WHEN** the cursor is on a collapsed block and the user presses `3`
- **THEN** the group expands, the pitch is entered at the group's first slot, and two undo steps exist (expand, then entry)

### Requirement: Collapse and expand are reachable keyboard-first
A keyboard shortcut (`Ctrl+Shift+M`) and a toolbar button SHALL trigger collapse when the current selection spans one or more complete rest-only measure columns, and expand when the cursor is on a collapsed block. The right-click context-menu path is deferred to M7.5.

#### Scenario: Shortcut collapses the selected range
- **WHEN** the selection covers measures 10–15 (all rest-only columns) and the user presses `Ctrl+Shift+M`
- **THEN** the range collapses into one block

#### Scenario: Shortcut expands from the block
- **WHEN** the cursor is on a collapsed block and the user presses `Ctrl+Shift+M`
- **THEN** the group expands

### Requirement: Mouse interaction with a collapsed block
On a collapsed multi-rest block, the system SHALL handle single and double clicks as follows:
- A single click SHALL select the block — cursor on the group head, `mode: "select"`, `activePart` set to the clicked part — the mouse twin of the keyboard's single navigation stop.
- A double click SHALL expand the block (one undo step), the mouse twin of `Ctrl+Shift+M` on the block. Double click SHALL NOT enter input mode directly; after the expand, editing proceeds on the restored measures.
- The right-click context menu on a block SHALL offer "Expand".

#### Scenario: Single click selects the block
- **WHEN** the user clicks a collapsed 8-measure block in the Tenor band
- **THEN** the cursor sits on the block's group head in select mode with Tenor active, shown by the block-spanning cursor rect

#### Scenario: Double click expands
- **WHEN** the user double-clicks a collapsed block
- **THEN** the block expands into its individual rest measures in exactly one undo step and no input mode is entered
