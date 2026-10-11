# Spec Delta

## ADDED Requirements

### Requirement: Files before 3.1 load with part-hiding off

A score at format version `3.0` SHALL load with no migration step, because `3.1` only adds optional fields (MINOR bump).

- Every part's missing `hideWhenEmpty` SHALL take `false`.
- A missing `displaySettings.showAllPartsOnFirstSystem` SHALL take `false`.

This applies to file open and localStorage hydration alike. The score renders exactly as it did before the fields existed.

#### Scenario: A 3.0 file opens unchanged

- **WHEN** a file saved at version `3.0` is opened
- **THEN** it loads without a migration step, every part has `hideWhenEmpty: false`, `showAllPartsOnFirstSystem` is `false`, and every part renders in every row

#### Scenario: New fields survive a round trip

- **WHEN** a score with Alto `hideWhenEmpty: true` and `showAllPartsOnFirstSystem: true` is saved and reopened
- **THEN** both values are preserved, and the file's version is `3.1`

#### Scenario: Wrong type is rejected at the IO boundary

- **WHEN** a file contains a part whose `hideWhenEmpty` is a string
- **THEN** schema validation fails for that score, following the existing two-tier failure model
