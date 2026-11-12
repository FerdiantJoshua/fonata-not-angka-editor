# Spec Delta

## MODIFIED Requirements

### Requirement: ScoreDisplaySettings captures per-score print settings

`Score.displaySettings: ScoreDisplaySettings` SHALL exist and hold all settings that affect the printed/PDF layout of the score. It is persisted in the `.notangka` file.

Default values:
- `fontSize`: 16
- `lineSpacing`: 6
- `voiceRowHeight`: 32
- `voiceLabelWidth`: 28
- `margins`: `{ top: 15, right: 15, bottom: 15, left: 15 }` (in mm)
- `pageSize`: `"A4"` — one of `"A4" | "Letter" | "A3"`. Controls printed page geometry.
- `showBarNumbers`: `true` — when false, bar number boxes are omitted from both the on-screen score and printed output.
- `showAllPartsOnFirstSystem`: `false` — when true, the first system row shows every visible part, even parts whose `hideWhenEmpty` flag would hide them there (see score-renderer).
- `lyricFontSize`: `null` — lyric text size in px. `null` means "follow the score font": the lyric size is `fontSize × 0.82`, so it keeps tracking the global font-size setting. A number sets the lyric size independently of `fontSize`.

`pageSize` and `showBarNumbers` were introduced in format version `1.1` and are optional on read: a score saved at version `1.0` omits them and SHALL take the defaults above.

`showAllPartsOnFirstSystem` was introduced in format version `3.1` and is optional on read: a score saved at version `3.0` or earlier omits it and SHALL take the default above.

`lyricFontSize` was introduced in format version `3.3` and is optional on read: a score saved at version `3.2` or earlier omits it and SHALL take the default above, so its lyrics render at exactly the size they had before.

#### Scenario: Display settings persist with the file
- **WHEN** a score is saved to `.notangka` and reloaded
- **THEN** `displaySettings` values are preserved unchanged

#### Scenario: Zoom is NOT in the file
- **WHEN** a score file is inspected
- **THEN** there is no `zoom` field — zoom lives only in `UserViewState` in localStorage

#### Scenario: Version 1.0 scores take defaults for the new fields
- **WHEN** a score saved at format version `1.0` is loaded
- **THEN** `pageSize` is `"A4"` and `showBarNumbers` is `true`

#### Scenario: New print fields survive a round-trip
- **WHEN** a score with `pageSize: "A3"` and `showBarNumbers: false` is saved and reloaded
- **THEN** both values are preserved unchanged

#### Scenario: Version 3.0 scores take the first-system default
- **WHEN** a score saved at format version `3.0` is loaded
- **THEN** `showAllPartsOnFirstSystem` is `false`

#### Scenario: Version 3.2 scores keep their lyric size
- **WHEN** a score saved at format version `3.2` is loaded
- **THEN** `lyricFontSize` is `null` and lyrics render at `fontSize × 0.82`

#### Scenario: Null lyric size follows the global font size
- **WHEN** `lyricFontSize` is `null` and the user changes `fontSize` from 16 to 20
- **THEN** the lyric text size changes from 13.12px to 16.4px

#### Scenario: Explicit lyric size is independent of the global font size
- **WHEN** `lyricFontSize` is 14 and the user changes `fontSize` from 16 to 20
- **THEN** lyric text stays at 14px and survives a save/reload unchanged
