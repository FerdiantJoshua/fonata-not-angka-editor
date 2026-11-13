# Spec Delta

## MODIFIED Requirements

### Requirement: Collapse is a measure-column operation with an all-rest precondition
`collapseMeasures(score, startIndex, count)` SHALL set `collapsed: true` on the measure property entries `startIndex … startIndex+count-1`, and `collapseGroupSize: count` on the first entry of the group, only when the precondition holds:
- every voice-1 note of every part in the range is a rest,
- no measure in the range carries a `keyChange` or `timeSignatureChange`,
- no measure in the range except the last has a non-`regular` `barlineEnd`,
- no measure in the range carries `repeatStart` or `repeatEnd`,
- no measure in the range has a non-null `partialLength`,
- no volta in `Score.voltas` overlaps the range.

Repeat marks and volta brackets are structural events for the same reason key and meter changes
are: a collapsed block renders as one fixed-width bar with no internal boundaries, so any mark that
belongs to a specific measure inside the range would be silently dropped from view while remaining
in the data.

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

#### Scenario: Range containing a repeat mark is rejected
- **WHEN** a measure property entry inside the range carries `repeatStart` or `repeatEnd`
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Range overlapping a volta is rejected
- **WHEN** any volta in `Score.voltas` covers a measure inside the range
- **THEN** the collapse is rejected with a toast reporting a structural event in the range

#### Scenario: Range containing a partial bar is rejected
- **WHEN** the range includes bar 0 and bar 0 has `partialLength: {2,4}`
- **THEN** the collapse is rejected with a toast and the score is unchanged

#### Scenario: Collapse writes no part data
- **WHEN** a valid range is collapsed in a four-part score
- **THEN** `score.parts` is unchanged and only `score.measureProperties` differs
