## Purpose

Lets a writer draw crescendo and decrescendo hairpins — the `<` and `>` wedge lines of standard
engraving — over a range of notes, as a graphical alternative to the existing `cresc.` and
`decresc.` text annotations.

## ADDED Requirements

### Requirement: Hairpin is a span annotation

A hairpin SHALL be stored as an `Annotation` whose `type` is `"hairpin"` and whose `endNoteId` is
non-null. Its `value` SHALL be `"cresc"` (opening wedge) or `"dim"` (closing wedge). `value` is a
discriminator interpreted by the renderer, not literal display text — the same treatment
`tempoChange` already receives.

A hairpin's `startNoteId` (the annotation's `noteId`) and `endNoteId` SHALL reference notes in the
same part, and the end SHALL NOT precede the start in that part's note sequence. A hairpin MAY be
placed on the system band (`partId: null`) or on a part band, following the same band rules as any
other annotation.

#### Scenario: Hairpin is stored as a span annotation

- **WHEN** a crescendo hairpin is placed over four notes
- **THEN** `score.annotations` gains one entry with `type: "hairpin"`, `value: "cresc"`, `noteId` set to the first note, and `endNoteId` set to the fourth

#### Scenario: Hairpin value is a discriminator, not display text

- **WHEN** a hairpin with `value: "cresc"` is rendered
- **THEN** an opening wedge is drawn and the literal text `cresc` is never displayed

#### Scenario: Reversed endpoints are normalised

- **WHEN** a hairpin would be created with its end preceding its start in the part's note sequence
- **THEN** the two endpoints are swapped so the stored span reads start-before-end

#### Scenario: Cross-part span is refused

- **WHEN** a hairpin creation would span notes belonging to two different parts
- **THEN** no hairpin is created and the score is unchanged

### Requirement: Single-note hairpins are permitted

A hairpin SHALL be valid when `startNoteId` and `endNoteId` reference the same note. A crescendo
across one sustained note is ordinary notation, so the two-note minimum that applies to slurs SHALL
NOT apply to hairpins.

#### Scenario: Hairpin over a single note is created

- **WHEN** the user selects exactly one note and inserts a hairpin
- **THEN** a hairpin annotation is created with `noteId` and `endNoteId` referencing that same note

#### Scenario: Single-note hairpin renders a visible wedge

- **WHEN** a single-note hairpin is rendered
- **THEN** a wedge is drawn spanning that note's full horizontal extent, not a zero-width mark

### Requirement: Hairpin creation is annotation-mode-first

Hairpins SHALL be created from within `annotation` mode: the user enters annotation mode, selects a
note range, and then inserts the hairpin either from the toolbar or by keyboard shortcut. The
toolbar control SHALL sit between the dynamics palette's last entry (`sfz`) and the text-annotation
control. The keyboard shortcut SHALL be `Ctrl+Shift+H`.

Insertion SHALL default to a crescendo; the direction is changed afterwards from the properties
panel rather than by a second shortcut.

#### Scenario: Hairpin inserted from the toolbar

- **WHEN** the user is in annotation mode with a note range selected and clicks the hairpin toolbar control
- **THEN** a crescendo hairpin spanning that range is added to `score.annotations`

#### Scenario: Hairpin inserted by shortcut

- **WHEN** the user is in annotation mode with a note range selected and presses `Ctrl+Shift+H`
- **THEN** a crescendo hairpin spanning that range is added

#### Scenario: Insertion without a selection is a no-op

- **WHEN** the user triggers hairpin insertion in annotation mode with no range selection and no note under the cursor
- **THEN** no annotation is created and the score is unchanged

### Requirement: Hairpin direction is switched from the properties panel

When a hairpin is selected, the properties panel SHALL present a dedicated hairpin editor offering a
crescendo/decrescendo switch. Switching SHALL rewrite the annotation's `value` between `"cresc"` and
`"dim"` in place, preserving the annotation's id, anchors, and band.

#### Scenario: Switching to decrescendo

- **WHEN** a crescendo hairpin is selected and the user switches it to decrescendo
- **THEN** the annotation's `value` becomes `"dim"` while its id, `noteId`, `endNoteId`, and `partId` are unchanged

#### Scenario: Panel shows the hairpin editor for hairpins only

- **WHEN** a hairpin annotation is selected
- **THEN** the properties panel shows the hairpin editor rather than the plain text/value editor used by other annotation types

### Requirement: Wedge geometry leans outward

A hairpin wedge SHALL span the full horizontal extent of its note range: the mouth boundary at the
start SHALL sit at the **left** edge of the start note's glyph, and the boundary at the end SHALL sit
at the **right** edge of the end note's glyph.

This is deliberately the **inverse** of the slur endpoint rule, which leans inward so an arc attaches
between noteheads. A hairpin covers its notes; a slur connects them. The two rules SHALL NOT be
unified into a single shared behavior.

A crescendo SHALL be drawn as two lines meeting at the start and opening toward the end; a
decrescendo SHALL be drawn as two lines opening at the start and meeting at the end.

#### Scenario: Crescendo opens left to right

- **WHEN** a hairpin with `value: "cresc"` is rendered
- **THEN** its two lines converge at the span's left boundary and are furthest apart at the right boundary

#### Scenario: Decrescendo closes left to right

- **WHEN** a hairpin with `value: "dim"` is rendered
- **THEN** its two lines are furthest apart at the span's left boundary and converge at the right boundary

#### Scenario: Wedge covers the full note extent

- **WHEN** a hairpin spans notes whose glyphs occupy x-ranges starting at the first note's left edge and finishing at the last note's right edge
- **THEN** the wedge's horizontal extent matches those outer edges, not the notes' centres

### Requirement: Hairpins split across a row break

A hairpin whose start and end notes fall on different rows SHALL be rendered as one segment per row,
in the same manner as a row-split slur: a start-row segment running from the start note to the row's
right content edge, an end-row segment from the row's left content edge to the end note, and a
full-width segment on each interior row.

The mouth opening SHALL be **proportional** to the fraction of the total span consumed at each row
boundary, so the wedge reads as one continuous shape across the break rather than restarting.

#### Scenario: Hairpin crossing one row break produces two segments

- **WHEN** a hairpin's start note is on row 0 and its end note is on row 1
- **THEN** two wedge segments are rendered, one clamped to row 0's right content edge and one starting at row 1's left content edge

#### Scenario: Mouth opening is continuous across the break

- **WHEN** a crescendo hairpin has consumed 60% of its horizontal span at the row break
- **THEN** the start-row segment's mouth at the right edge and the end-row segment's mouth at the left edge are the same opening, being 60% of the way from the closed to the fully open width

#### Scenario: Interior rows are fully spanned

- **WHEN** a hairpin spans three or more rows
- **THEN** each interior row carries a full-width wedge segment from its left to its right content edge
