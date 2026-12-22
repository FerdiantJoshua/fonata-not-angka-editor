# Spec Delta

## MODIFIED Requirements

### Requirement: Line and page breaks

A measure index in `lineBreaks` SHALL start with `<print new-system="yes"/>`. A measure index in `pageBreaks` SHALL start with `<print new-page="yes"/>`. Every included part SHALL carry these marks. A mid-bar break SHALL NOT write a `<print>` mark: the bar exports as one whole `<measure>`, and the row or page break is dropped.

#### Scenario: Forced line break

- **WHEN** `lineBreaks` holds 8
- **THEN** measure index 8 of every part starts with `<print new-system="yes"/>`

#### Scenario: Mid-bar break

- **WHEN** bar 8 has a mid-bar page break
- **THEN** bar 8 exports as one `<measure>` with all its notes and no `<print>` mark for that break

## ADDED Requirements

### Requirement: Barline at a mid-bar break

A mid-bar break in effect whose barline is not None SHALL export as `<barline location="middle">` at the break's position in every included part. Bar styles SHALL match those of ordinary barlines, with Normal as `regular`.

#### Scenario: Double barline inside a bar

- **WHEN** bar 8 has a mid-bar break after beat 3 with a double barline
- **THEN** each part's bar 8 has `<barline location="middle">` with `<bar-style>light-light</bar-style>` between its beat 3 and beat 4 notes

#### Scenario: Break without a barline

- **WHEN** the break's barline is None
- **THEN** no middle barline is written
