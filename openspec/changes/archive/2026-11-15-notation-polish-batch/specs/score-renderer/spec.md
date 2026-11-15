# Spec Delta

## MODIFIED Requirements

### Requirement: Inline key change annotation — modality-aware format

The annotation SHALL use format `(<modeLabel> = <tonic>)` via `formatKeyLabel`, formatted with the key change's **own** `tonicMode` (from the `KeyChange` object on the measure), not `score.tonicMode`. Font style follows the key change's own style (see "Change labels follow their per-change style"), `fontSize × 0.75`. Position: `measure_x`, `row.partTops[firstPartId] − 4`.

#### Scenario: Key change label is modality-aware
- **WHEN** measure 5 has `keyChange: { key: "Eb", tonicMode: "la" }`
- **THEN** the label above measure 5 reads `(La = C)` (C minor is the relative minor of Eb major), regardless of `score.tonicMode`

#### Scenario: Key change label format matches header format
- **WHEN** both the header and a key-change annotation use the same `tonicMode`
- **THEN** both use the same `<modeLabel>` string for that `tonicMode`

#### Scenario: A localized key change does not relabel the header
- **WHEN** `score.tonicMode` is `"do"` and a mid-score key change carries `tonicMode: "la"`
- **THEN** the header still reads `Do = <tonic>` while only the inline label reads `(La = …)`

## ADDED Requirements

### Requirement: Change labels follow their per-change style

An inline key change label and an inline meter change label SHALL each render italic and bold according to the style stored on that change. A missing value SHALL fall back to the default for that label kind:

- key change: italic, not bold
- meter change: italic and bold

When both labels sit on one measure, the gap between them SHALL be measured with the key label's actual style, so they never overlap.

#### Scenario: Styled key change

- **WHEN** a key change carries `italic: false` and `bold: true`
- **THEN** its label renders upright and bold

#### Scenario: Unstyled changes keep today's look

- **WHEN** a key change and a meter change carry no style values
- **THEN** the key label renders italic and not bold, and the meter label renders italic and bold

#### Scenario: Bold key label does not run into the meter label

- **WHEN** one measure has a bold key change label and a meter change label
- **THEN** the meter label starts after the full width of the bold key label plus the usual gap

#### Scenario: Print matches the screen

- **WHEN** a score with styled change labels is printed
- **THEN** the labels print with the same italic and bold as on screen

### Requirement: Credits render on multiple lines

The lyricist, composer and arranger texts SHALL each render one header line per line of the stored text, in order, split at line breaks. Alignment per credit is unchanged: lyricist left, composer right, arranger right. The composer label prefix and the `Arr. ` prefix SHALL appear on the first line of their credit only. An empty line inside a credit SHALL keep its height. Trailing empty lines SHALL be ignored.

#### Scenario: Two-line lyricist

- **WHEN** the lyricist text is `Words: A` on one line and `Translation: B` on the next
- **THEN** the header shows two left-aligned lines, `Words: A` above `Translation: B`

#### Scenario: Prefix only on the first line

- **WHEN** the arranger text has two lines, `Jane` and `John`
- **THEN** the header shows `Arr. Jane` and, below it, `John`, both right-aligned

#### Scenario: Single-line credits are unchanged

- **WHEN** no credit contains a line break
- **THEN** the lyricist and composer share one baseline and the arranger sits one line below the composer, as before

### Requirement: Arranger follows the composer block

The arranger's first line SHALL sit directly below the composer's last line. With no composer, the arranger SHALL start on the first credits line.

#### Scenario: Arranger below a two-line composer

- **WHEN** the composer text has two lines and an arranger is set
- **THEN** the arranger's first line is the third line of the right-hand column

### Requirement: Header height counts every credit line

The header's reserved height SHALL cover the taller of the two credit columns: the lyricist lines on the left, and the composer lines plus arranger lines on the right. The key / time / tempo block SHALL start below that taller column, and the first system row SHALL start below the header with no overlap. This applies identically on screen and in print.

#### Scenario: Composer plus arranger

- **WHEN** a score has a one-line composer and a one-line arranger
- **THEN** the header reserves two credit lines, and the key line sits below the arranger line

#### Scenario: Long left column

- **WHEN** the lyricist has three lines and the composer has one
- **THEN** the key / time / tempo block starts below the lyricist's third line

#### Scenario: No credits

- **WHEN** lyricist, composer and arranger are all empty
- **THEN** the header reserves no credit lines
