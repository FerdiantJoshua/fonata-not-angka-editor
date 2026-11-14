# Spec Delta

## ADDED Requirements

### Requirement: Files before 3.6 load with default change-label styles

A score at format version `3.5` or earlier (same MAJOR) SHALL load with no migration step, because `3.6` only adds optional fields. Key changes and time signature changes without `italic` / `bold` SHALL load as they are and render with the default style for their kind. When present, `italic` and `bold` SHALL be validated at the IO boundary as booleans. Anything else fails schema validation under the two-tier failure model.

#### Scenario: A 3.5 file opens unchanged

- **WHEN** a file saved at version `3.5` with a key change and a meter change is opened
- **THEN** it loads without a migration step and both labels render exactly as before

#### Scenario: Styles survive a round trip

- **WHEN** a score with a key change at `italic: false, bold: true` is saved and reopened
- **THEN** both values are preserved and the file's version is `3.6`

#### Scenario: Invalid style is rejected

- **WHEN** a file has a key change with `bold: "yes"`
- **THEN** schema validation fails for that score

### Requirement: Credits keep their line breaks through save and load

Line breaks inside the lyricist, composer and arranger texts SHALL be preserved exactly by save, open, autosave and hydration. No format version change is involved: these fields were already free text.

#### Scenario: Multi-line credit round trip

- **WHEN** a score with a two-line lyricist is saved and reopened
- **THEN** the lyricist still has the same two lines
