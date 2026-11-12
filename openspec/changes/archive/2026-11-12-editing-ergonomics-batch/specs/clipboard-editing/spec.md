# Spec Delta

## ADDED Requirements

### Requirement: Lyrics-only clipboard

The editor SHALL keep a lyric clipboard separate from the note clipboard; neither overwrites the other. In lyrics mode, `Ctrl+C` SHALL copy the active verse over the range selection (or the cursor slot) as an ordered list, one entry per slot. `Ctrl+X` copies, then clears that range as a range clear does. Like the note clipboard, it is held outside the score, so copying creates no undo entry.

#### Scenario: Lyric copy leaves the note clipboard alone

- **WHEN** the user copies notes in select mode, then copies a lyric range in lyrics mode, then pastes in select mode
- **THEN** the notes copied earlier are pasted

#### Scenario: Copy records gaps and connector-only markers

- **WHEN** the copied range is four slots: `"A-"`, an empty hyphen marker, no syllable, and `"grace"`
- **THEN** the lyric clipboard holds four entries in that order, the third being an empty slot

### Requirement: Lyric paste maps slot for slot

`Ctrl+V` in lyrics mode SHALL write the lyric clipboard onto the active verse starting at the cursor slot, one clipboard entry per slot, every slot counted (rests and dots included). An entry with a syllable (including an empty hyphen/extend marker) overwrites the target slot. An empty entry clears it. Paste SHALL stop at the part's last slot without adding measures. It never changes notes, and it is one undo step.

#### Scenario: Paste onto another part's verse

- **WHEN** a four-slot range of Soprano verse 1 is copied and pasted at Alto measure 1 slot 1 with Alto verse 1 active
- **THEN** Alto's first four slots in verse 1 receive the four entries in order, and Alto's notes are unchanged

#### Scenario: An empty entry clears the target

- **WHEN** the clipboard's second entry is empty and the target's second slot already has `"la"`
- **THEN** after paste the target's second slot has no syllable

#### Scenario: Paste stops at the end of the part

- **WHEN** a six-entry clipboard is pasted three slots before the part's last slot
- **THEN** only the first three entries are written, no measure is appended, and the cursor lands on the last slot written
