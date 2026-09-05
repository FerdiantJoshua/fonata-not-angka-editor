## MODIFIED Requirements

### Requirement: Annotation render pass

The renderer SHALL include a dedicated annotation pass (`src/renderer/annotation-renderer.tsx`)
that draws every `Annotation` in `score.annotations` whose `type` is `dynamic`, `text`,
`modulationCue`, `tempoChange`, `hairpin`, or `navigation`. The pass SHALL be composed into
`ScoreCanvas` after the lyric pass. The pass SHALL NOT render `keyChange` — key changes are drawn by
the existing `renderKeyChangeLabels` pass from `Measure.keyChange`, and `keyChange` is not a valid
`AnnotationType`.

Each **point** annotation (`endNoteId: null`) SHALL be positioned horizontally at the x of its
anchor note (resolved via `measureIndex` + `noteId`), except for `navigation`, which resolves to its
anchor measure's right edge and renders right-aligned. Each **span** annotation (`endNoteId`
non-null) SHALL be positioned across the horizontal extent from its start anchor to its end anchor.

Vertically, a `partId: null` annotation renders in the full-width system band at the row top; a
`partId`-bearing annotation renders in that part's per-part annotation band. Band y-coordinates
SHALL be read from `RowLayout` (see the score-renderer layout requirement) rather than re-derived.

#### Scenario: Dynamics and text are rendered

- **WHEN** `score.annotations` contains a `dynamic` `mf` on a Soprano note and a `text` `rit.` with `partId: null`
- **THEN** the annotation pass emits SVG text for `mf` in the Soprano per-part band and for `rit.` in the system band

#### Scenario: Key change is not drawn by the annotation pass

- **WHEN** a measure has `keyChange: "Db"`
- **THEN** the annotation pass emits nothing for it; the key-change label is produced by `renderKeyChangeLabels`

#### Scenario: Span annotation is drawn across its extent

- **WHEN** an annotation has a non-null `endNoteId`
- **THEN** it is rendered across the horizontal extent between its two anchors rather than at a single slot x

#### Scenario: Navigation mark resolves to the measure's right edge

- **WHEN** a `navigation` annotation is rendered
- **THEN** its horizontal position is the right edge of its anchor measure and it is right-aligned there

## ADDED Requirements

### Requirement: Span annotations render in a separate lane

Annotations SHALL be laid out in **two lanes** within the annotation band:

- A **point lane** for annotations with `endNoteId: null`, retaining the existing stacking behavior
  in which annotations collide only when they occupy the identical slot.
- A **span lane** for annotations with a non-null `endNoteId`, stacked by **interval overlap**: two
  spans SHALL occupy different vertical levels when their horizontal ranges overlap, and SHALL share
  a level when they do not. Sharing is required, not merely permitted — several spans in one bar
  that cover disjoint note ranges all render on the **same** line, and the lane grows a level only
  where spans genuinely contend.

  Each span SHALL be placed at the **lowest** level on which it does not overlap an already-placed
  span, so a row of disjoint spans never drifts upward. Placement order SHALL be stable for a given
  score so the same score always renders identically.

  Two spans SHALL be treated as overlapping when they share **any** note, including when one ends on
  the same note the next begins on. Because span ends lean outward to the glyph's outer edges, two
  spans meeting on a shared note would otherwise draw across that note's full width and intersect.
  Writing a swell therefore places the two hairpins on adjacent but distinct notes, which does not
  overlap and so renders on one line.

Slot-equality stacking is unsuitable for spans. Two spans that overlap but begin at different slots
would be judged non-colliding under it and would be drawn through one another. Keeping the two lanes
separate lets spans be stacked correctly without altering how point annotations already stack.

The layout pass SHALL reserve band height for both lanes, sizing the span lane by the greatest
interval-overlap depth present in a row.

A consequence of separate lanes, accepted deliberately: a point annotation and a span annotation
never share a vertical level, even where they would fit.

#### Scenario: Overlapping spans are stacked

- **WHEN** one span covers slots 1 through 4 and another covers slots 3 through 6
- **THEN** the two are drawn at different vertical levels within the span lane

#### Scenario: Non-overlapping spans share a level

- **WHEN** one span covers slots 1 through 3 and another covers slots 5 through 7
- **THEN** both are drawn at the same vertical level

#### Scenario: Several disjoint spans in one bar all share one level

- **WHEN** a bar contains three hairpins whose note ranges do not overlap one another
- **THEN** all three render on the same line and the span lane reserves height for a single level

#### Scenario: Spans sharing an endpoint note are stacked

- **WHEN** one hairpin ends on the same note the next hairpin begins on
- **THEN** they are treated as overlapping and drawn at different vertical levels, so their outward-leaning ends do not intersect across that note

#### Scenario: Placement uses the lowest free level

- **WHEN** a span is placed into a lane where level 0 is occupied by an overlapping span but level 1 is free
- **THEN** it is placed at level 1 rather than any higher level

#### Scenario: Point stacking is unaffected by spans

- **WHEN** a row contains both stacked point annotations and a span annotation
- **THEN** the point annotations stack exactly as they did before span annotations existed

#### Scenario: Band height accounts for the span lane

- **WHEN** a row contains spans nested two deep
- **THEN** the reserved annotation band height accommodates both span levels in addition to the point lane

### Requirement: Stacking accounts for horizontal alignment

Co-located stacking SHALL treat horizontal alignment as part of an annotation's position. Two
annotations anchored to the same measure and band but rendered with opposite alignment — one
left-aligned, one right-aligned — do not overlap on screen and SHALL NOT be stacked apart from each
other.

Without this, a right-aligned navigation mark and a left-aligned system text annotation in the same
bar would be pushed onto separate vertical levels despite sitting at opposite ends of that bar,
wasting band height and reading as a stack that is not there.

#### Scenario: Opposite alignments share a level

- **WHEN** a right-aligned navigation mark and a left-aligned text annotation are anchored to the same measure on the system band
- **THEN** both render at the same vertical level

#### Scenario: Same alignment still stacks

- **WHEN** two right-aligned navigation marks are anchored to the same measure
- **THEN** they are stacked at different vertical levels
