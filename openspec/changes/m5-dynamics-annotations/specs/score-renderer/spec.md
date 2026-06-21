## ADDED Requirements

### Requirement: Layout engine — annotation bands above the staff

The layout engine SHALL reserve vertical space for annotations in two kinds of band per system
row, both positioned ABOVE note content (mirroring the per-part lyric bands that sit below):

- A full-width **system annotation band** at the top of the row, reserved when any `partId: null`
  annotation falls in that row. It holds score-wide annotations (`unis.`, `rit.`, modulation cues,
  score-wide tempo).
- A **per-part annotation band** above each visible part's note content, reserved when that part
  has annotations in the row. Each part's band adds to that part's above-baseline budget and
  pushes the part's top (and all subsequent parts) down.

`RowLayout` SHALL expose the band y-coordinates so the annotation render pass and the annotation
cursor can position text without re-deriving geometry — e.g. `systemAnnotationTop: number` and
`partAnnotationTops: Record<partId, number>`.

The reserved top region SHALL compose with — not double-count — the existing bar-number box
reservation and the key-change label row, in a defined top-down order: system annotation band →
key-change / bar-number row → first part's annotation band → first part's notes. Derived row
geometry (`partTops`, `partBaselines`, `rowContentBottom`, barline spans) SHALL account for the
inserted band heights.

A band SHALL reserve vertical space ONLY when it is populated by at least one annotation in that
row; an empty band SHALL reserve nothing. The layout SHALL NOT reserve any space for the annotation
cursor — the cursor is a transient, non-printing overlay drawn on the fly (see the
annotation-renderer cursor requirement). Consequently, entering or exiting `annotation` mode SHALL
NOT change any row's geometry or the page pagination; row positions depend only on the annotations
that actually exist, not on the editor mode.

#### Scenario: System band reserved for an above-all-parts annotation

- **WHEN** a row contains a `partId: null` `rit.` annotation
- **THEN** the layout reserves a full-width system band at the row top and exposes `systemAnnotationTop`, pushing the first part's content down

#### Scenario: Per-part band reserved above a part's notes

- **WHEN** the Soprano part has a `mf` dynamic in a row
- **THEN** the layout reserves a Soprano annotation band above the Soprano notes (exposed via `partAnnotationTops`) and pushes Alto down

#### Scenario: A part with no annotations reserves no band

- **WHEN** a visible part has no annotations in a row
- **THEN** the layout reserves no per-part annotation height for that part

#### Scenario: Entering annotation mode does not change pagination

- **WHEN** the user enters or exits `annotation` mode on a score with empty top regions
- **THEN** no band space is reserved for the cursor, every row keeps its position, and no row shifts onto a different page

#### Scenario: Top region composes with bar number and key change

- **WHEN** a row has both a system annotation and a key-change label at its first measure
- **THEN** the system band, the key-change/bar-number row, and the first part's band are stacked in order without overlapping

### Requirement: Annotation render pass composed into the canvas

`ScoreCanvas` SHALL compose the annotation render pass (`renderAnnotations`) into the pipeline
after the lyric pass, memoized on `score.annotations` and the layout plan. The existing
`renderKeyChangeLabels` pass SHALL remain a separate pass driven by `Measure.keyChange`.

#### Scenario: Annotation pass is part of the pipeline

- **WHEN** `ScoreCanvas` assembles the render passes
- **THEN** the annotation pass output is included after the lyric pass, and key-change labels are still produced by their own pass
