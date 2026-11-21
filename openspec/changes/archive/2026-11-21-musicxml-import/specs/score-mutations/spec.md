# Spec Delta: score-mutations

## ADDED Requirements

### Requirement: Range octave shift

A pure mutation SHALL shift every note of a selected range by +1 or −1 octave, keeping each note's degree and accidental. It SHALL move each note's split pitches by the same amount. Rests and sustain dots SHALL be left as they are. It SHALL be one undo step.

#### Scenario: Range moves rigidly

- **WHEN** a range holds `5` (0 dots), `1` (1 dot above) and `3` (1 dot below), and it is lowered by one octave
- **THEN** they become `5` with 1 dot below, `1` with 0 dots and `3` with 2 dots below

#### Scenario: Divisi moves with its host

- **WHEN** a range note has a voice line 2 pitch at octave 0 and the range is raised
- **THEN** the host and the voice line 2 pitch both gain one octave

### Requirement: Range octave shift stops at the dot limit

The range shift SHALL be rejected, with no note changed and a message returned, when any note in the range that is within ±4 dots would leave that range. A note already beyond ±4 dots SHALL move freely, in either direction, and never blocks the shift.

#### Scenario: Shift blocked at the limit

- **WHEN** a range holds a note with 4 dots above and it is raised
- **THEN** the score is unchanged and the result carries a rejection message

#### Scenario: Out-of-range note moves back

- **WHEN** a range holds an imported note with 6 dots above and the rest within limits, and it is lowered
- **THEN** that note goes to 5 dots above and every other note drops one octave

### Requirement: Single-note octave shift never pulls a note toward the limit

The single-note octave toggle SHALL clamp a note within ±4 dots to ±4, as before. A note already beyond ±4 dots SHALL move by one octave in the requested direction and SHALL NOT be set to the limit. The same rule SHALL apply to the octave of a split pitch on voice line 2 or 3.

#### Scenario: Raising a note above the limit

- **WHEN** the cursor note has 6 dots above and the user raises its octave
- **THEN** it has 7 dots above, not 4

#### Scenario: Lowering a note above the limit

- **WHEN** the cursor note has 6 dots above and the user lowers its octave
- **THEN** it has 5 dots above

#### Scenario: Normal clamp unchanged

- **WHEN** the cursor note has 4 dots above and the user raises its octave
- **THEN** it stays at 4 dots above
