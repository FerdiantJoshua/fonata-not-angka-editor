# Spec Delta

## MODIFIED Requirements

### Requirement: Score header renderer — modality-aware key line

The score header SHALL appear above the first system row and render the following elements:

- **Title**: centered horizontally. Font: `EB Garamond`, size `fontSize × 2.2`, weight bold. Fill: `#1a1a1a`.
- **Subtitle**: centered, below title. Font size `fontSize × 1.1`, not bold.
- **Lyricist** (if not null): left-aligned below subtitle. Font size `fontSize × 0.85`.
- **Composer** (if not null): right-aligned, same baseline as lyricist. Format: `<composerLabel> <composer>` (if `composerLabel` is null, show only `composer`).
- **Arranger** (if not null): right-aligned, one line below composer. Font size `fontSize × 0.85`.
- **Key / time / tempo block**: left-aligned below the composer block, rendered as **two lines**:
  - Line 1 (key and meter): `<modeLabel> = <tonic>` followed by whitespace and `<numerator>/<denominator>`, for example `Do = G    4/4`.
  - Line 2 (tempo): `♩ = <bpm>`, followed by whitespace and `<tempoLabel>` when `score.tempo.label` is not null, for example `♩ = 120  Moderato`. When the label is null, line 2 is just `♩ = <bpm>`.
  - The two lines SHALL be separated only by whitespace and line position. No `|` separator characters SHALL appear, since in a numeral score they read as barlines.
  - The header's total height SHALL include both lines, so the first system row starts below line 2.

**Header key display algorithm:**
1. Resolve the major key tonic name from `score.keySignature` using the bidirectional lookup table.
2. If `score.tonicMode === "do"`: display `"Do = <major_tonic>"` (e.g., `"Do = G"`).
3. If `score.tonicMode === "la"`: compute the relative minor tonic (major tonic is 3 semitones above the minor tonic) and display `"La = <minor_tonic>"` (e.g., for C major → `"La = A"`).
4. Other `tonicMode` values: fall back to `"Do = <major_tonic>"` for M1.

This logic SHALL be implemented as a pure function `formatKeyLabel(keySignature: KeySignature, tonicMode: TonicMode): string` to enable reuse and future extension.

Footer (if set): centered, bottom of last page, `fontSize × 0.75`, fill `#555`.

#### Scenario: Title is centered
- **WHEN** the score has `title: "Indonesia Pusaka"`
- **THEN** a centered `<text>` element with that value appears in the header

#### Scenario: Do mode shows major tonic
- **WHEN** `keySignature = { type: "fifths", value: 1 }` and `tonicMode = "do"`
- **THEN** key line starts with `"Do = G"`

#### Scenario: La mode shows relative minor
- **WHEN** `keySignature = { type: null, value: 0 }` and `tonicMode = "la"`
- **THEN** key line starts with `"La = A"`

#### Scenario: Header with no subtitle skips subtitle line
- **WHEN** `subtitle` is `null`
- **THEN** no subtitle `<text>` element is rendered and the spacing adjusts accordingly

#### Scenario: Key and meter share line 1, tempo sits on line 2
- **WHEN** the score is in Do = G, 4/4, with tempo 120 and label "Moderato"
- **THEN** line 1 reads `Do = G` and `4/4` with no `|` between them
- **AND** line 2, directly below, reads `♩ = 120` followed by `Moderato`

#### Scenario: Tempo without a label
- **WHEN** `score.tempo.label` is null
- **THEN** line 2 reads only `♩ = <bpm>`

#### Scenario: First row clears the two-line block
- **WHEN** the header renders its key/time/tempo block
- **THEN** the first system row's top lies below the tempo line, with no overlap
