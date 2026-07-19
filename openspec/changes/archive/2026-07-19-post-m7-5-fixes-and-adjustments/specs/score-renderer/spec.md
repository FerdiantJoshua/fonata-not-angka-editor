# score-renderer — Delta

## ADDED Requirements

### Requirement: Layout and overline grouping honor the effective time signature

The layout engine SHALL compute an effective time signature per measure index by walking `Measure.timeSignatureChange` marks from measure 0 (a shared accessor SHALL provide this walk; `computeInvalidMeasures`, `createMeasure`-based construction paths, and `addPart` SHALL consume the same accessor instead of private copies). Beat-boundary computation for the TickSlot grid and overline beam grouping SHALL use each measure's effective time signature, not the score-level default — a measure under a 3/4 change groups overlines on 3 quarter-beat boundaries. `MeasureLayout` / `MeasureOverlineData` SHALL carry the effective time signature for the measure so downstream passes need no re-derivation. This closes the M1 limitation where the score-level `timeSignature` was used for all measures.

#### Scenario: Overlines regroup under a mid-score meter change

- **WHEN** a score in 4/4 has a `timeSignatureChange` to 3/4 at measure 17 with eighth-note content
- **THEN** measure 17's overline beam groups break on 3/4 beat boundaries (3 groups per measure of continuous eighths), while measures before 17 group on 4/4 boundaries

#### Scenario: Reverting change restores the original grouping

- **WHEN** measure 18 carries a `timeSignatureChange` back to 4/4
- **THEN** measure 18 onward group overlines on 4/4 boundaries again

### Requirement: Inline time signature change label

For each measure whose `timeSignatureChange` is non-null, the renderer SHALL draw a meter label (numerator and denominator, e.g. `3/4`) at that measure's start, alongside the existing inline key change labels (same pass and font conventions as `renderKeyChangeLabels`). When a measure carries both a `keyChange` and a `timeSignatureChange`, both labels SHALL render side by side without overlapping (key label first). The label appears in print output (it is score content, not a screen-only aid).

#### Scenario: Meter label at the change measure

- **WHEN** measure 17 has `timeSignatureChange: { numerator: 3, denominator: 4 }`
- **THEN** a `3/4` label renders at measure 17's start, on screen and in print

#### Scenario: Key change and meter change on the same measure

- **WHEN** a measure carries both `keyChange: "Db"` and a `timeSignatureChange` to 3/4
- **THEN** both the key label and the `3/4` label render side by side without overlap
