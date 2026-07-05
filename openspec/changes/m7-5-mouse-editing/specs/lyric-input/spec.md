# Delta Spec: lyric-input

## ADDED Requirements

### Requirement: Syllable click enters lyrics mode
Clicking a rendered lyric syllable SHALL enter lyrics mode with the lyric cursor at that syllable's slot, `activeLyricLine` set to the clicked verse, and `activePart` set to the syllable's part — the mouse twin of `Ctrl+Alt+L` plus navigation. Existing lyrics-mode behavior (entry, commit-and-advance, exit) is unchanged.

#### Scenario: Click a syllable in a lower verse
- **WHEN** two verses exist under Soprano and the user clicks a verse-2 syllable mid-phrase
- **THEN** the editor is in lyrics mode at that slot with verse 2 active and Soprano as the active part

#### Scenario: Editing continues from the clicked slot
- **WHEN** the user clicks a syllable and types replacement text followed by Space
- **THEN** the syllable at the clicked slot is replaced and the lyric cursor advances to the next slot, identical to keyboard-only lyrics editing
