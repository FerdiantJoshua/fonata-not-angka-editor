## MODIFIED Requirements

### Requirement: Annotations stored at Score level

`Score.annotations` SHALL be `Annotation[]`. No `dynamic` or `textAbove` on Note. The
`AnnotationType` union SHALL be `"dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" |
"navigation"`. It SHALL NOT include `"keyChange"`: key changes are measure-boundary events stored on
`Measure.keyChange`, not as free-floating, note-anchored annotations.

`Annotation` SHALL carry `endNoteId: string | null`. The field is **general to every annotation
type**, not specific to any one of them:

- `endNoteId: null` marks a **point** annotation — the existing behavior, anchored at a single slot.
- A non-null `endNoteId` marks a **span** annotation, covering the range from `noteId` to
  `endNoteId` inclusive. Both endpoints SHALL reference notes in the same part, and `endNoteId`
  SHALL NOT precede `noteId` in that part's note sequence.

Keeping `endNoteId` general rather than tying it to hairpins leaves later span-shaped directions —
such as a dashed `rit.` or `accel.` extension line — expressible without another model change.

`Annotation.value` SHALL continue to be a per-type field interpreted by the renderer, not
necessarily literal display text. `tempoChange` already stores a bare number rendered with a
prepended prefix; `hairpin` stores `"cresc"` or `"dim"` as a direction discriminator; `navigation`
stores a template identifier or free text.

#### Scenario: Dynamic marking on a specific note
- **WHEN** an `mf` dynamic is placed at the start of bar 5
- **THEN** `Score.annotations` has `{ type: "dynamic", value: "mf", measureIndex: 4, partId: <id> , noteId: <id>}`

#### Scenario: Global tempo change annotation
- **WHEN** a tempo annotation `rit.` appears above all parts
- **THEN** `Score.annotations` contains an entry with `partId: null`

#### Scenario: Key change is not an annotation type
- **WHEN** a key change is set at a measure
- **THEN** it is stored on `Measure.keyChange` and `Score.annotations` contains no entry of type `keyChange` (no such `AnnotationType` value exists)

#### Scenario: Point annotation has a null end anchor
- **WHEN** a `dynamic` annotation is created at a slot
- **THEN** its `endNoteId` is `null`, marking it as a point annotation

#### Scenario: Span annotation carries both anchors
- **WHEN** a hairpin is created over a range of notes
- **THEN** its `noteId` holds the first note's id and its `endNoteId` holds the last note's id

#### Scenario: endNoteId is available to every annotation type
- **WHEN** the `Annotation` type is inspected
- **THEN** `endNoteId` is declared once on the interface rather than on a hairpin-specific variant

## ADDED Requirements

### Requirement: Slur direction is a stored, honoured field

`Slur.direction` SHALL be `"above" | "below"`, SHALL be persisted with the score, and SHALL default
to `"above"` for newly created slurs. Every code path that creates a slur — selection toggle and
clipboard paste alike — SHALL carry a direction, and every path that copies or relocates a slur
SHALL preserve the existing value rather than resetting it.

The field SHALL be read by the renderer; a stored `"below"` SHALL produce a below-the-notes arc. A
direction that is stored but ignored is not a satisfying implementation of this requirement.

#### Scenario: New slur defaults to above
- **WHEN** a slur is created from a selection
- **THEN** its `direction` is `"above"`

#### Scenario: Pasted slur carries a direction
- **WHEN** a copied run containing a slur is pasted
- **THEN** the resulting slur has a `direction` value rather than an absent field

#### Scenario: Duplicated measure preserves slur direction
- **WHEN** a measure containing a below-facing slur is duplicated
- **THEN** the duplicate's slur is still `"below"`

#### Scenario: Stored direction changes the rendered arc
- **WHEN** a slur's `direction` is changed from `"above"` to `"below"`
- **THEN** the rendered arc moves from above the notes to below them

### Requirement: Demo score exercises slur direction, hairpins, and navigation marks

The demo score SHALL be extended so every feature introduced by this change is visible when the
application first opens, consistent with the existing rule that the demo exercises all rendering
features. It SHALL include at minimum:

- At least one slur with `direction: "below"`, alongside the existing above-facing slurs
- At least one slur whose interior notes carry more overlines than its endpoints, exercising
  span-wide arc clearance
- At least one crescendo hairpin and one decrescendo hairpin
- At least one hairpin spanning a row break
- At least one single-note hairpin
- At least two navigation marks, including one sign template and one text template

The demo score and its exported sample file SHALL remain in sync with one another. Pre-existing
features that the demo does not already cover are out of scope here — this requirement governs only
the features this change introduces.

#### Scenario: Demo score contains a below-facing slur
- **WHEN** `DEMO_SCORE.slurs` is inspected
- **THEN** at least one entry has `direction: "below"`

#### Scenario: Demo score contains both hairpin directions
- **WHEN** `DEMO_SCORE.annotations` is inspected
- **THEN** at least one entry has `type: "hairpin"` with `value: "cresc"` and at least one with `value: "dim"`

#### Scenario: Demo score contains navigation marks
- **WHEN** `DEMO_SCORE.annotations` is inspected
- **THEN** at least two entries have `type: "navigation"`, at least one of which uses a sign template

#### Scenario: Demo score and sample file agree
- **WHEN** the demo score and the exported sample file are compared
- **THEN** they describe the same score, including the newly added fixtures
