# annotation-renderer Specification

## Purpose
TBD - created by archiving change m5-dynamics-annotations. Update Purpose after archive.
## Requirements
### Requirement: Annotation render pass

The renderer SHALL include a dedicated annotation pass (`src/renderer/annotation-renderer.tsx`)
that draws every `Annotation` in `score.annotations` whose `type` is `dynamic`, `text`,
`modulationCue`, or `tempoChange`. The pass SHALL be composed into `ScoreCanvas` after the lyric
pass. The pass SHALL NOT render `keyChange` — key changes are drawn by the existing
`renderKeyChangeLabels` pass from `Measure.keyChange`, and `keyChange` is not a valid
`AnnotationType`.

Each annotation SHALL be positioned horizontally at the x of its anchor note (resolved via
`measureIndex` + `noteId`) and vertically within its band: a `partId: null` annotation renders in
the full-width system band at the row top; a `partId`-bearing annotation renders in that part's
per-part annotation band. Band y-coordinates SHALL be read from `RowLayout` (see the
score-renderer layout requirement) rather than re-derived.

#### Scenario: Dynamics and text are rendered

- **WHEN** `score.annotations` contains a `dynamic` `mf` on a Soprano note and a `text` `rit.` with `partId: null`
- **THEN** the annotation pass emits SVG text for `mf` in the Soprano per-part band and for `rit.` in the system band

#### Scenario: Key change is not drawn by the annotation pass

- **WHEN** a measure has `keyChange: "Db"`
- **THEN** the annotation pass emits nothing for it; the key-change label is produced by `renderKeyChangeLabels`

### Requirement: Dynamic and text glyph styling

Dynamic annotations SHALL render in a bold-italic serif style consistent with standard music
engraving. Text and modulationCue annotations SHALL render italic when `Annotation.italic` is
`true` and upright otherwise. Annotations SHALL be horizontally aligned to their anchor note's x.

#### Scenario: Dynamic renders bold-italic

- **WHEN** an `f` dynamic is rendered
- **THEN** its glyph is bold-italic

#### Scenario: Text italic follows the model flag

- **WHEN** a `text` annotation has `italic: true`
- **THEN** it renders in italic; when `italic: false` it renders upright

### Requirement: tempoChange renders with a quarter-note prefix

A `tempoChange` annotation SHALL render with a `♩=` prefix prepended to its `value` (e.g.
`value: "120"` renders as `♩=120`). The prefix SHALL be presentation-only and SHALL NOT be stored
in `Annotation.value`.

#### Scenario: tempoChange shows the metronome prefix

- **WHEN** a `tempoChange` annotation with `value: "120"` is rendered
- **THEN** the displayed text is `♩=120`

### Requirement: Selection highlight and annotation cursor overlay

When the editor is in `annotation` mode, the renderer SHALL draw a cursor indicator at the active
annotation slot, and SHALL visually distinguish the annotation identified by
`editorState.selectedAnnotationId` (e.g. a highlight) so the user can see which annotation will be
edited or deleted.

The annotation cursor SHALL encode its target band by **extent and label**, not by vertical
position, so the system band and the top part's band remain distinguishable even when they share
the same y (empty top region):

- **System band** (`partId: null`): a **full-width** horizontal guide across the row, labeled
  `ALL`, reflecting that the annotation will sit above all parts.
- **Part band** (`partId` set): a **localized** caret at the active slot's note column, labeled
  with the part name (e.g. `S`, `A`).

The cursor SHALL be a transient overlay drawn each render at an on-the-fly y (system → row top;
part → just above that part's notes). It SHALL NOT reserve layout space, so toggling `↑` / `↓`
SHALL change the cursor's form and label without reflowing the score. The guide MAY be a thin,
subtle tint and MAY visually cross the key-change label or bar number near the row top (it is a
non-printing editing overlay).

#### Scenario: Selected annotation is highlighted

- **WHEN** `editorState.selectedAnnotationId` references an existing annotation in annotation mode
- **THEN** that annotation is rendered with a selection highlight distinct from unselected annotations

#### Scenario: System-band cursor is full-width and labeled ALL

- **WHEN** the annotation cursor is in the system band
- **THEN** a full-width horizontal guide labeled `ALL` is rendered at the row top

#### Scenario: Part-band cursor is a localized labeled caret

- **WHEN** the annotation cursor is in the Soprano band on a note slot
- **THEN** a localized caret labeled `S` is rendered at that slot's column, just above the Soprano notes

#### Scenario: Toggling target does not reflow the score

- **WHEN** the top part has no annotations and the user presses `↑` / `↓` to switch between the system and top-part targets
- **THEN** only the cursor's form and label change; no vertical space is reserved and row positions are unchanged

