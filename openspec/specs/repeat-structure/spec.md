# repeat-structure Specification

## Purpose
Defines how a score expresses repeated passages: repeat start and end marks, how many times a
passage is played, and volta brackets (1st/2nd endings) that select different material on different
passes. Covers the data model, its invariants, how the marks render, and how a user creates and
edits them.

## Requirements

### Requirement: Repeat marks are booleans on the measure, not barline values

A repeat start and a repeat end SHALL each be a boolean on the measure's property entry —
`repeatStart` and `repeatEnd` — and SHALL NOT be values of any barline vocabulary.

`repeatStart` on measure *i* means the repeat opens at the **left** edge of measure *i*.
`repeatEnd` on measure *i* means the repeat closes at the **right** edge of measure *i*.

A boolean pair makes the position of each mark structural rather than conventional, so the two
cannot be confused with one another or attached to the wrong edge.

#### Scenario: Repeat opens before the measure it is set on
- **WHEN** `repeatStart` is set on measure 4
- **THEN** the open-repeat mark renders at the left edge of measure 4, before its first note, and no mark is added at measure 3's right edge

#### Scenario: Repeat closes after the measure it is set on
- **WHEN** `repeatEnd` is set on measure 9
- **THEN** the close-repeat mark renders at the right edge of measure 9, after its last note

#### Scenario: Both marks on one measure
- **WHEN** a single measure carries both `repeatStart` and `repeatEnd`
- **THEN** an open mark renders at its left edge and a close mark at its right edge — a one-measure repeat

### Requirement: A repeat end may declare a repetition count

A measure carrying `repeatEnd` MAY carry `repetitionCount: number | null` stating how many times
the passage is played in total. `null` means the conventional two passes and SHALL render no label.

A repetition count is a property of the repeat mark, **not** of any volta bracket: a repeat with no
volta at all can still be played three times.

When a count is present, the system SHALL render it as the count followed by a lowercase `x`
(for example `3x`), positioned above the closing repeat mark.

A `repetitionCount` on a measure without `repeatEnd` SHALL have no visible effect and SHALL NOT be
offered for editing.

#### Scenario: Count renders above the closing mark
- **WHEN** measure 9 has `repeatEnd` and `repetitionCount: 3`
- **THEN** the label `3x` renders above the close-repeat mark at measure 9's right edge

#### Scenario: Count with no volta present
- **WHEN** a score has a repeat with a count of 4 and no volta brackets anywhere
- **THEN** `4x` still renders — the count does not depend on a volta

#### Scenario: Absent count renders nothing
- **WHEN** measure 9 has `repeatEnd` and `repetitionCount: null`
- **THEN** no count label renders

#### Scenario: Count without a repeat end is inert
- **WHEN** a measure has `repetitionCount: 2` but `repeatEnd` is false
- **THEN** nothing renders for it and the editing surface does not expose the count

### Requirement: Voltas are score-level spans, not per-measure flags

Volta brackets SHALL be stored as `Score.voltas`, a collection of span objects each carrying a
stable id, an inclusive `startIndex` and `endIndex` measure range, and editable `text`.

They SHALL NOT be stored as a per-measure flag whose grouping is derived from contiguity. Two
volta brackets are frequently adjacent — a 1st ending immediately followed by a 2nd ending — and a
contiguity rule cannot tell one bracket from the next.

Volta ranges SHALL NOT overlap one another. A `startIndex` SHALL be less than or equal to its
`endIndex`.

This follows the same storage split the score already uses: facts belonging to a single measure
index live on that measure's property entry, and spans covering a measure range live on the score.

#### Scenario: Adjacent brackets stay distinct
- **WHEN** one volta covers measures 5-6 and another covers measures 7-8
- **THEN** two separate brackets render, each with its own text, and neither absorbs the other despite the ranges touching

#### Scenario: Overlapping ranges are rejected
- **WHEN** the user attempts to create a volta over measures 6-9 while an existing volta covers 5-7
- **THEN** the score is unchanged and the user is told the ranges overlap

#### Scenario: A volta may cover one measure
- **WHEN** a volta is created with `startIndex` equal to `endIndex`
- **THEN** it is accepted and renders as a single-measure bracket

### Requirement: Volta text defaults to the next ordinal and is freely editable

When a volta is created without explicit text, the system SHALL default its text to the ordinal
following the number of voltas already in the score — the first volta created defaults to `1.`, the
second to `2.`, and so on.

The text SHALL then be freely editable to any string, since real scores use forms such as `1.`,
`1., 3.`, and `2.-4.` that no numbering rule can produce.

Editing one volta's text SHALL NOT renumber any other volta.

#### Scenario: First volta defaults to the first ordinal
- **WHEN** the user creates a volta in a score that has none
- **THEN** its text is `1.`

#### Scenario: Second volta defaults to the next ordinal
- **WHEN** the user creates a second volta
- **THEN** its text is `2.`

#### Scenario: Text accepts arbitrary content
- **WHEN** the user sets a volta's text to `1., 3.`
- **THEN** that exact string is stored and rendered

#### Scenario: Renaming one volta leaves others alone
- **WHEN** the user changes the first volta's text from `1.` to `1., 3.`
- **THEN** the second volta's text is unchanged

### Requirement: Every volta bracket closes with an end hook

Every volta bracket SHALL render as a horizontal line with a downward hook at its right end, and a
downward hook at its left end where the bracket begins.

The system SHALL NOT vary the end hook by whether the bracket coincides with a repeat mark. A
single, uniform bracket shape keeps the appearance predictable and removes a derived-state rule the
user cannot see or control.

#### Scenario: Bracket ending at a repeat close
- **WHEN** a volta's last measure carries `repeatEnd`
- **THEN** the bracket renders with a downward end hook

#### Scenario: Final bracket with no repeat after it
- **WHEN** a volta's last measure carries no repeat mark
- **THEN** the bracket still renders with a downward end hook

### Requirement: A volta spanning a row or page break splits into segments

When a volta's measure range crosses a row or page boundary, the system SHALL render one bracket
segment per row the range touches, each spanning that row's portion of the range.

The text SHALL render only on the first segment. Each segment SHALL close with a downward hook per
the uniform-hook requirement.

#### Scenario: Volta split across two rows
- **WHEN** a volta covers measures 7-10 and a row break falls between measures 8 and 9
- **THEN** one bracket segment renders over measures 7-8 carrying the text, and a second segment renders over measures 9-10 without repeating the text

#### Scenario: Volta wholly inside one row
- **WHEN** a volta's range lies entirely within a single row
- **THEN** exactly one bracket segment renders

### Requirement: Repeat and volta marks occupy dedicated vertical space

The system SHALL reserve a volta band above the topmost part's content, positioned above any
annotation band and vertically level with the bar-number box, so brackets never overlap notes,
annotations, or bar numbers.

The band SHALL be reserved only on rows that a volta actually touches, and SHALL require space for
exactly one bracket, since voltas cannot overlap.

The repetition-count label SHALL be positioned from the same band, so it and the brackets never
collide.

#### Scenario: Row with no volta reserves no band
- **WHEN** a row contains no measure covered by any volta
- **THEN** no volta band height is added and the row's vertical spacing is unchanged

#### Scenario: Band clears the annotation band
- **WHEN** a row carries both a volta and system annotations
- **THEN** the bracket renders above the annotations without overlapping them

#### Scenario: Band does not collide with the bar-number box
- **WHEN** a row's first measure is covered by a volta and bar numbers are shown
- **THEN** the bracket and the bar-number box both render legibly without overlapping

### Requirement: Repeat marks combine at a shared measure boundary

A measure's closing mark and the next measure's opening mark occupy the same horizontal position.
The system SHALL resolve the pair into a single rendered form rather than drawing two glyphs that
collide.

When `repeatEnd` on measure *i* meets `repeatStart` on measure *i+1*, the system SHALL render the
conventional combined back-to-back repeat form.

When such a combined boundary coincides with a row break, it SHALL render as a closing mark at the
end of the earlier row and an opening mark at the start of the following row.

#### Scenario: Back-to-back repeats mid-row
- **WHEN** measure 6 has `repeatEnd` and measure 7 has `repeatStart`, both in the same row
- **THEN** one combined back-to-back repeat renders at their shared boundary, not two separate overlapping marks

#### Scenario: Combined boundary split by a row break
- **WHEN** measure 6 has `repeatEnd`, measure 7 has `repeatStart`, and a row break falls between them
- **THEN** a closing mark renders at the end of measure 6's row and an opening mark at the start of measure 7's row

#### Scenario: Repeat start at the beginning of a row
- **WHEN** the first measure of a row carries `repeatStart`
- **THEN** the opening mark renders at that row's content start, replacing the plain row-opening line

### Requirement: A repeat mark supersedes the measure's barline type without discarding it

While `repeatEnd` is true on a measure, its `barlineEnd` value SHALL NOT render — the repeat mark
takes that position.

The stored `barlineEnd` value SHALL be preserved rather than cleared, and the editing surface SHALL
present it as disabled rather than reset. Turning `repeatEnd` off SHALL restore the previously
chosen barline.

#### Scenario: Repeat hides the barline type
- **WHEN** a measure has `barlineEnd: "double"` and `repeatEnd` is turned on
- **THEN** the close-repeat mark renders and no double barline renders

#### Scenario: Barline returns when the repeat is removed
- **WHEN** `repeatEnd` is turned off again on that measure
- **THEN** the double barline renders again, because the value was never discarded

#### Scenario: Barline control is disabled, not blanked
- **WHEN** a measure with `repeatEnd` is selected in the properties panel
- **THEN** the barline control shows `double` and is disabled

### Requirement: Repeat and volta editing is reachable from the panel, the toolbar, and the keyboard

Selecting a measure SHALL expose controls for its `repeatStart`, `repeatEnd`, `repetitionCount`,
and `barlineEnd`. Selecting a volta bracket SHALL expose controls for its text and its measure
range.

Volta creation and removal SHALL be available both as a toolbar action and as a single keyboard
shortcut, and both SHALL resolve the intended action through one shared rule so they can never
disagree.

The action SHALL be a toggle: when the cursor or selection lies inside an existing volta, it
removes that volta; otherwise it creates one.

The measure range for a new volta SHALL be derived from the current note selection — the lowest
through highest measure index containing a selected note — falling back to the cursor's measure when
there is no selection. The system SHALL NOT require a separate measure-range selection mode.

#### Scenario: Create a volta from a note selection
- **WHEN** notes spanning measures 5 and 6 are selected and the volta action is invoked
- **THEN** a volta covering measures 5-6 is created with default text

#### Scenario: Create a volta from the cursor alone
- **WHEN** there is no selection, the cursor is in measure 5, and the volta action is invoked
- **THEN** a volta covering only measure 5 is created

#### Scenario: The action removes an existing volta
- **WHEN** the cursor lies inside an existing volta and the volta action is invoked
- **THEN** that volta is removed

#### Scenario: Toolbar and shortcut agree
- **WHEN** the same cursor and selection state is acted on via the toolbar button and via the keyboard shortcut
- **THEN** both produce the identical resulting score

#### Scenario: Action unavailable with no cursor and no selection
- **WHEN** there is neither a cursor nor a selection
- **THEN** the toolbar control is disabled and the shortcut does nothing

#### Scenario: Adjusting a volta's range without measure selection
- **WHEN** a volta bracket is selected and its end measure is changed through the panel
- **THEN** the volta's range updates, subject to the non-overlap rule

### Requirement: Clicking a volta bracket selects it

A rendered volta bracket SHALL be clickable and SHALL resolve to that volta, so the user can edit it
directly rather than locating it through a measure.

Clicking a shared measure boundary SHALL continue to resolve to the measure on the boundary's left,
including where a combined back-to-back repeat renders there.

#### Scenario: Clicking a bracket opens its editor
- **WHEN** the user clicks a volta bracket on the canvas
- **THEN** that volta is selected and its text and range become editable

#### Scenario: Clicking a combined repeat boundary
- **WHEN** the user clicks a boundary rendering a combined back-to-back repeat between measures 6 and 7
- **THEN** measure 6 is selected

### Requirement: Repeat and volta state does not leak across scores or duplicated measures

Creating a new score SHALL produce an empty volta collection and default repeat state on every
measure, with none of the previous score's repeat or volta data surviving.

Duplicating a measure SHALL NOT copy `repeatStart`, `repeatEnd`, or `repetitionCount` onto the
duplicate. Duplicating a bar copies its music, not the repeat structure attached to it.

Volta ranges SHALL be treated as pure index bookkeeping, identically to inserting a measure: a
range is shifted or widened only because measure indices moved, never because the duplicated
measure's volta membership was copied.

#### Scenario: New Score clears voltas
- **WHEN** the user creates a new score while the current score has three voltas and several repeat marks
- **THEN** the new score has no voltas and no measure carries a repeat mark

#### Scenario: Duplicated measure carries no repeat marks
- **WHEN** measure 9 carries `repeatEnd` and `repetitionCount: 3` and is duplicated
- **THEN** the new measure at index 10 has `repeatEnd` false and `repetitionCount: null`, and measure 9 keeps both

#### Scenario: Duplicating before a volta shifts it
- **WHEN** measure 2 is duplicated while a volta covers measures 5-7
- **THEN** the volta covers measures 6-8, shifted by one, exactly as an insert at the same point would shift it

#### Scenario: Duplicating inside a volta widens it by index bookkeeping only
- **WHEN** measure 6 is duplicated while a volta covers measures 5-7
- **THEN** the volta covers measures 5-8 — the same result inserting a measure at that point produces — and no second volta is created
