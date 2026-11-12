# Spec Delta

## ADDED Requirements

### Requirement: Lyric text renders at the resolved lyric size

The lyric pass SHALL render syllable text, hyphens, extend lines, the draft and the caret at the resolved lyric font size: `displaySettings.lyricFontSize` when it is a number, else `fontSize × 0.82`. Hit targets for syllables SHALL scale with the same size. The setting SHALL apply identically on screen and in print.

#### Scenario: Custom lyric size renders on screen and in print

- **WHEN** `lyricFontSize` is 18 and `fontSize` is 16
- **THEN** syllables render at 18px while numerals stay at 16px, both on screen and in the printed output

### Requirement: Lyric range selection highlight

When a lyric range selection exists in lyrics mode, the renderer SHALL highlight the selected slots' lyric area on the active verse so the user can see what a copy, cut or clear will affect. The highlight is a screen-only overlay: it SHALL reserve no layout space and SHALL be excluded from print.

#### Scenario: Selected lyric slots are highlighted

- **WHEN** slots 2–4 are selected in lyrics mode on verse 1
- **THEN** verse 1's lyric area under those three slots is highlighted, and the row geometry is unchanged

#### Scenario: Highlight never prints

- **WHEN** the score is printed while a lyric range is selected
- **THEN** the printed output shows no highlight
