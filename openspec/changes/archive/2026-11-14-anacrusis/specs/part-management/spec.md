# Spec Delta

## MODIFIED Requirements

### Requirement: Add voice — measure skeleton cloning

Adding a part SHALL create a new `Part` whose `measures` match the existing parts in count only. For every measure index, the new part's measure SHALL contain fresh rest-filled `notes` per the §3.1 pre-population rule (respecting each measure's expected length: its `partialLength` when set, else its effective time signature), with freshly generated note IDs.

The new part SHALL NOT copy `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, or `collapseGroupSize` from any existing part, because those attributes are no longer stored per part. They live once per measure index in `Score.measureProperties` (see score-data-model) and therefore apply to the new part automatically, with nothing to copy and nothing to keep in sync.

There is likewise no `index` to copy: a measure's index is its position in `Part.measures`.

#### Scenario: New part inherits a key change

- **WHEN** the score has a key change to Db at measure 9, and the user adds a voice
- **THEN** the key change still applies at measure 9 for every part including the new one, and no key change data was written during the add

#### Scenario: New part inherits barlines

- **WHEN** measure 7 ends with a `repeatClose` barline and the last measure ends with `final`, and the user adds a voice
- **THEN** those barlines render unchanged across the new part, read from `measureProperties[7]` and the last entry

#### Scenario: New part inherits collapsed blocks

- **WHEN** the score contains a collapsed 6-measure multi-rest block and the user adds a voice
- **THEN** the block remains collapsed and the new part is included in it, with no collapse flags written during the add

#### Scenario: New part's notes are fresh rests

- **WHEN** a voice is added to a 4/4 score whose existing parts contain music
- **THEN** every measure of the new part contains exactly 4 quarter rests with note IDs that appear nowhere else in the score

#### Scenario: New part follows a pickup
- **WHEN** a 4/4 score has bar 0 and the last bar at `partialLength: {2,4}`, and the user adds a voice
- **THEN** the new part's bar 0 and last bar each contain two quarter rests, every other bar four, and none is flagged

#### Scenario: Adding a part leaves measure properties untouched

- **WHEN** a voice is added to any score
- **THEN** `score.measureProperties` is unchanged, and its length still equals the new part's measure count
