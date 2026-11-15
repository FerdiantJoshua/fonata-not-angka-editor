# Spec Delta

## ADDED Requirements

### Requirement: Modulation cue numeral marks

A `modulationCue` annotation's value SHALL be read with the cue syntax. A numeral `1`–`7` with attached mark characters renders as that numeral with not-angka marks instead of the literal characters:

- `/` after the numeral: a sharp stroke through it. `\`: a flat stroke.
- One or two `.` after the numeral: that many dots above it.
- One or two `.` before the numeral: that many dots below it.

The strokes and dots SHALL use the same shapes as note accidentals and octave dots, scaled to the cue's font size. The stored value stays the raw text.

#### Scenario: Sharp stroke

- **WHEN** a modulation cue has the value `[5/=1]`
- **THEN** it renders `[`, a `5` with a sharp stroke through it, then `=1]`
- **AND** no `/` character is drawn

#### Scenario: Dots above

- **WHEN** a modulation cue has the value `1..`
- **THEN** it renders a `1` with two dots above it and no `.` characters

#### Scenario: Dots below

- **WHEN** a modulation cue has the value `[1=.5]`
- **THEN** the `5` renders with one dot below it

### Requirement: Cue marks combine and parse greedily

Marks SHALL combine on one numeral: dots below or dots above, plus one stroke. After the numeral, the stroke and the dots above MAY come in either order. The value SHALL be read left to right, and each numeral takes as many marks as it validly can. A mark character that cannot attach SHALL render as literal text. A numeral that already has dots below takes no dots above. At most two dots attach on a side.

#### Scenario: Low dot and stroke together

- **WHEN** a modulation cue has the value `.5/`
- **THEN** it renders a `5` with one dot below and a sharp stroke

#### Scenario: Stroke and high dots in either order

- **WHEN** two cues have the values `5/.` and `5./`
- **THEN** both render a `5` with a sharp stroke and one dot above

#### Scenario: Dots on both sides

- **WHEN** a modulation cue has the value `.5.`
- **THEN** it renders a `5` with one dot below, followed by a literal `.`

#### Scenario: Third dot is literal

- **WHEN** a modulation cue has the value `5...`
- **THEN** it renders a `5` with two dots above, followed by a literal `.`

### Requirement: Cue syntax leaves other text alone

The cue syntax SHALL apply only to `modulationCue` annotations and only to the numerals `1`–`7`. Every other character SHALL render as typed, including `0`, `8`, `9`, `#`, letters, brackets and `=`. A mark character with no numeral next to it SHALL render as typed. `text`, `tempoChange`, `dynamic` and `navigation` annotations SHALL NOT be parsed.

#### Scenario: Existing cues are unchanged

- **WHEN** a modulation cue has the value `[1#=1]` or `[5=3]`
- **THEN** it renders exactly those characters, as before

#### Scenario: Zero is not a target

- **WHEN** a modulation cue has the value `0/`
- **THEN** it renders the literal characters `0/`

#### Scenario: Text annotations are not parsed

- **WHEN** a `text` annotation has the value `5. rit`
- **THEN** it renders the literal characters `5. rit`

### Requirement: Cue marks keep annotation geometry consistent

A cue's selection highlight, hit target and right-hand extent SHALL use the width of what is drawn, not the raw text. A cue's italic and bold flags SHALL apply to its text and numerals as before. Marks SHALL NOT overlap another stacked annotation or the note content below the band.

#### Scenario: Highlight matches the drawn cue

- **WHEN** the cue `[5/=1]` is selected in annotation mode
- **THEN** the highlight is as wide as the drawn cue, which is narrower than the raw text `[5/=1]`

#### Scenario: Low dots clear the content below

- **WHEN** a cue with dots below sits above a note that has overlines, or above another stacked annotation
- **THEN** the dots do not touch the overlines or the other annotation
