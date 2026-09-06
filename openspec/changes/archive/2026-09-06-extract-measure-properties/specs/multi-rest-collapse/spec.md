## MODIFIED Requirements

### Requirement: Collapse is a measure-column operation with an all-rest precondition
`collapseMeasures(score, startIndex, count)` SHALL set `collapsed: true` on the measure property entries `startIndex … startIndex+count-1`, and `collapseGroupSize: count` on the first entry of the group, only when the precondition holds:
- every voice-1 note of every part in the range is a rest,
- no measure in the range carries a `keyChange` or `timeSignatureChange`,
- no measure in the range except the last has a non-`regular` `barlineEnd`.

Because collapse state lives once per measure index in `Score.measureProperties` rather than once per part, the mutation writes a single entry per measure and no longer fans out across parts. The precondition still inspects every part, since it is the *notes* — which remain per-part — that must all be rests.

If the precondition fails, the mutation SHALL be a no-op and the user SHALL be informed with a toast. Per-part collapse (collapsing a range in one part while another part plays) SHALL NOT be possible — Mode A aligned barlines make it geometrically impossible, and the data model no longer permits it to be expressed.

#### Scenario: Valid all-rest column collapses
- **WHEN** the user collapses 6 measures that are rest-only in every part
- **THEN** `measureProperties[startIndex … startIndex+5].collapsed` are all `true` and the first has `collapseGroupSize: 6`

#### Scenario: Range with a playing part is rejected
- **WHEN** the user attempts to collapse a range where the Tenor part has notes
- **THEN** the score is unchanged and a toast explains the range must be all rests in every part

#### Scenario: Range containing a key change is rejected
- **WHEN** a measure property entry inside the range carries `keyChange`
- **THEN** the collapse is rejected with a toast

#### Scenario: Collapse writes no part data
- **WHEN** a valid range is collapsed in a four-part score
- **THEN** `score.parts` is unchanged and only `score.measureProperties` differs

### Requirement: Expand clears the collapse flags
`expandMeasures(score, startIndex)` SHALL clear `collapsed` and `collapseGroupSize` on every measure property entry of the group containing `startIndex`, restoring normal rendering of the underlying rest measures (which were never removed from the model).

#### Scenario: Expand restores individual measures
- **WHEN** the user expands a 6-measure collapsed group
- **THEN** all 6 rest measures render individually again and the model content is identical to before the collapse

#### Scenario: Expand is unaffected by part visibility
- **WHEN** the user expands a collapsed group while `score.parts[0]` is hidden
- **THEN** the group expands exactly as it would with that part visible
