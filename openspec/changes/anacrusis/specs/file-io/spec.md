# Spec Delta

## ADDED Requirements

### Requirement: Files before 3.4 load with no partial bars

A score at format version `3.3` or earlier (same MAJOR) SHALL load with no migration step, because `3.4` only adds an optional field. Every `measureProperties` entry's missing `partialLength` SHALL take `null`. A `partialLength` that is present SHALL be validated at the IO boundary: positive integer `numerator`, `denominator` one of 2, 4, 8, 16, 32. Anything else fails schema validation under the two-tier failure model.

#### Scenario: A 3.3 file opens unchanged

- **WHEN** a file saved at version `3.3` is opened
- **THEN** it loads without a migration step, every bar has `partialLength: null`, numbering starts at 1, and the file renders exactly as before

#### Scenario: Pickup survives a round trip

- **WHEN** a score with bar 0 and the last bar at `partialLength: {2,4}` is saved and reopened
- **THEN** both values are preserved and the file's version is `3.4`

#### Scenario: Invalid partialLength is rejected

- **WHEN** a file has a `partialLength` of `{ numerator: 2, denominator: 3 }`
- **THEN** schema validation fails for that score
