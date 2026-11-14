# measure-validation Specification

## Purpose
TBD - created by archiving change m6-multi-voice. Update Purpose after archive.

## Requirements

### Requirement: Per-measure tick-sum completeness check

The layout engine SHALL compute, for every (visible part, measure) pair, whether the measure's notes sum to the expected tick total for its effective time signature. The expected total is `numerator × (4 × division / denominator)` where `division` is the measure's computed division. The effective time signature is the score-level `timeSignature` unless a `timeSignatureChange` on that measure or an earlier measure overrides it — the check SHALL walk `timeSignatureChange` marks even though layout does not otherwise render them, so mid-score meter changes do not produce false flags.

When the measure's `Score.measureProperties` entry has a non-null `partialLength`, the expected total SHALL instead be that fraction of a whole note in ticks (`4 × division × numerator / denominator`). This is how a pickup bar and its closing bar pass the check.

The result SHALL be exposed on the layout plan (e.g. a set of invalid `(partId, measureIndex)` pairs) for render passes to consume. Incomplete measures are NOT errors: editing remains fully functional; the check only drives the visual flag.

#### Scenario: Complete measure passes

- **WHEN** a 4/4 measure contains four quarter notes
- **THEN** the measure is not flagged

#### Scenario: Under-full measure is flagged

- **WHEN** a 4/4 measure's notes sum to 3 quarter-note beats
- **THEN** that (part, measure) pair is flagged as invalid

#### Scenario: Time signature change respected

- **WHEN** measure 5 carries `timeSignatureChange: 3/4` and measures 5+ of a part each sum to 3 quarter-note beats
- **THEN** none of those measures are flagged, even though the score-level time signature is 4/4

#### Scenario: Flag is per part

- **WHEN** Soprano's measure 4 is complete but Alto's measure 4 is under-full
- **THEN** only Alto's measure 4 is flagged

#### Scenario: Pickup and closing bar pass
- **WHEN** a 4/4 score has bar 0 with `partialLength: {2,4}` holding two quarter beats and the last bar with `partialLength: {2,4}` holding two quarter beats
- **THEN** neither bar is flagged

#### Scenario: Partial bar is judged by its own length
- **WHEN** bar 0 has `partialLength: {2,4}` but holds four quarter beats
- **THEN** bar 0 is flagged

### Requirement: Orange border flag rendering

The barline render pass SHALL draw an orange border rectangle around every flagged (part, measure) region: horizontally spanning the measure's layout extent (`MeasureLayout.x` to `x + width`), vertically spanning that part's band within the row (from the part's content top — `RowLayout.partContentTops`, which for the top-most part excludes the reserved top-band region (bar-number box, key/meter label, volta and system annotation bands) — to the next part's top, or to the row content bottom for the last part). The border SHALL be a stroke-only rectangle (no fill) so the underlying notation stays fully legible, and SHALL NOT affect layout geometry.

#### Scenario: Flagged measure shows an orange border

- **WHEN** the layout plan flags Alto measure 4 as invalid
- **THEN** the canvas shows a stroke-only orange rectangle around Alto's measure-4 region, and no other measure is outlined

#### Scenario: Flag never reflows

- **WHEN** a measure transitions between valid and invalid
- **THEN** slot positions, row heights, and pagination are unchanged — only the border appears or disappears
