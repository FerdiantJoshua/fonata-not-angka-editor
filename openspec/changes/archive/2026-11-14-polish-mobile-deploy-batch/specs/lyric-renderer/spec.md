# Spec Delta

## MODIFIED Requirements

### Requirement: Extend (melisma) line rendering

For a syllable held across multiple notes — a sung syllable followed by one or more `connector: "extend"` (empty-text) slots — the renderer SHALL draw a horizontal line on/just below the lyric baseline starting at the right edge of the sung syllable and running to **just before the next sung syllable's left edge** (filling the entire held duration). When no further sung syllable follows, the line SHALL end at the right edge of the last `extend` slot.

A run of consecutive `extend` slots SHALL render as **one continuous line**, not one segment per slot. The extent of each extended note SHALL be its full held duration: from the note's own horizontal position to the position where the part's next note begins. It SHALL NOT be limited to the width of the note's first tick column, because tick columns are shared by all parts, and a part with shorter notes splits that column into narrower pieces.

The line SHALL break only where the run crosses a system row or page boundary. Each row's piece then runs to that row's right content edge and resumes at the next row's first extended note. Crossing a barline inside a row SHALL NOT break the line.

The extend line SHALL be drawn as a **dotted line of round dots**, on screen and in print. No structural line in the score (overlines, barlines and other rules) is dotted, so a melisma line is never mistaken for a separator between parts. It SHALL NOT be dashed, because a dashed line reads as the hyphen connectors between syllables. The dots SHALL be large enough to stay clearly visible on screen at 100% zoom.

#### Scenario: Extend line fills to the next sung syllable

- **WHEN** a sung syllable is followed by two `connector: "extend"` slots and then another sung syllable
- **THEN** a horizontal line is drawn from the sung syllable's right edge to just before the next sung syllable's left edge

#### Scenario: Trailing melisma ends at the last extend slot

- **WHEN** a sung syllable is followed by `extend` slots with no further sung syllable in the part
- **THEN** the extend line ends at the right edge of the last `extend` slot

#### Scenario: Finer subdivision in another part does not split the line

- **WHEN** a part with lyrics holds a syllable across four quarter notes with `extend` slots
- **AND** another part in the same system has eight eighth notes over the same span
- **THEN** a single unbroken extend line is drawn under the full held duration
- **AND** there is no gap under the second half of any quarter note

#### Scenario: Melisma crossing a barline stays continuous

- **WHEN** an `extend` run starts in one measure and continues into the next measure on the same row
- **THEN** one unbroken line is drawn across the barline

#### Scenario: Extend line is dotted

- **WHEN** an extend line is rendered, on screen or in print
- **THEN** it is drawn as a row of round dots, not a solid or dashed line
- **AND** it looks different from the solid overlines and barlines in the same row

#### Scenario: Dotted line doesn't break the continuity rule

- **WHEN** a dotted extend run covers several notes on one row
- **THEN** the dots run evenly from start to end as one line, with no larger gap where one note ends and the next begins

#### Scenario: Melisma crossing a row break splits per row

- **WHEN** an `extend` run starts on one system row and continues onto the next row
- **THEN** the first row's line runs to that row's right content edge
- **AND** a second line starts at the next row's first extended note and continues to the end of the run
