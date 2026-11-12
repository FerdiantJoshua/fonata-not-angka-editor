# lyric-input Specification

## Purpose
TBD - created by archiving change m4-lyrics. Update Purpose after archive.

## Requirements

### Requirement: Lyrics mode activation

The editor SHALL support a third editor mode `"lyrics"` alongside `"select"` and `"input"`. Pressing `Ctrl+Shift+L` SHALL enter lyrics mode by converting the current note cursor into a lyric cursor **at the same position** (the part, measure, and note currently under `cursorPosition`). Lyrics mode SHALL NOT reset the cursor to the start of the part.

If `Ctrl+Shift+L` is pressed while `cursorPosition` is `null`, the editor SHALL place the lyric cursor at the first slot (measure 0, slot 0) of the active part.

#### Scenario: Ctrl+Shift+L enters lyrics mode at the current note

- **WHEN** the editor is in `select` or `input` mode with `cursorPosition` on a note and the user presses `Ctrl+Shift+L`
- **THEN** `editorState.mode` becomes `"lyrics"` and the lyric cursor is positioned on that same note

#### Scenario: Ctrl+Shift+L with no cursor starts at the first slot

- **WHEN** the user presses `Ctrl+Shift+L` while `cursorPosition` is `null`
- **THEN** the lyric cursor is placed at the first slot of the active part

### Requirement: Lazy verse creation on entry

When lyrics mode is entered on a part whose `lyricLines` array is empty, the editor SHALL lazily create a first verse `LyricLine { verseNumber: 1, syllables: {} }` on that part before accepting input, and set `editorState.activeLyricLine` to that verse's index.

#### Scenario: Entering lyrics on a part with no verses creates verse 1

- **WHEN** the user presses `Ctrl+Shift+L` on a part with `lyricLines: []`
- **THEN** the part gains a single `LyricLine` with `verseNumber: 1` and `syllables: {}`, and `activeLyricLine` is `0`

### Requirement: Canvas keystream syllable entry

In lyrics mode, printable character keystrokes SHALL be appended to `editorState.lyricDraft` — the in-progress syllable for the slot under the lyric cursor. The draft SHALL NOT be written into `score` until a commit (see commit-and-advance). `Backspace` SHALL delete the last character of `lyricDraft` (end-caret editing only; there is no mid-string caret or text selection).

When the lyric cursor lands on a slot whose active verse already has a syllable, `lyricDraft` SHALL be initialized to that syllable's existing `text`, with the caret at the end.

#### Scenario: Typing builds the draft without touching the score

- **WHEN** the user types `d`, `o` in lyrics mode
- **THEN** `editorState.lyricDraft` is `"do"` and `score` is unchanged (no undo entry is created per keystroke)

#### Scenario: Backspace deletes the last draft character

- **WHEN** `lyricDraft` is `"don"` and the user presses `Backspace`
- **THEN** `lyricDraft` becomes `"do"`

#### Scenario: Landing on an existing syllable loads it into the draft

- **WHEN** the lyric cursor moves onto a slot whose active verse already holds the syllable `"sia"`
- **THEN** `lyricDraft` is initialized to `"sia"` with the caret at the end

### Requirement: Commit-and-advance keys

The following keys SHALL commit `lyricDraft` to the active verse's `Syllable.text` for the current slot's note ID and then advance the lyric cursor to the next slot:

- `Space` — commit with `connector: "none"`.
- `-` — commit with `connector: "hyphen"`.
- `_` — commit with `connector: "extend"`.

A commit SHALL write the syllable into `score` (a single undo step) and clear `lyricDraft` for the next slot. An empty draft committed with `connector: "extend"` SHALL be stored as `{ text: "", connector: "extend" }` (the melisma-continuation encoding).

#### Scenario: Space commits and advances

- **WHEN** `lyricDraft` is `"In"` and the user presses `Space`
- **THEN** the active verse's syllable for the current note becomes `{ text: "In", connector: "none" }`, the cursor advances one slot, and `lyricDraft` is cleared

#### Scenario: Hyphen commits with a word-internal break

- **WHEN** `lyricDraft` is `"do"` and the user presses `-`
- **THEN** the syllable is stored as `{ text: "do", connector: "hyphen" }` and the cursor advances

#### Scenario: Underscore on an empty draft stores a melisma continuation

- **WHEN** `lyricDraft` is empty and the user presses `_`
- **THEN** the syllable is stored as `{ text: "", connector: "extend" }` and the cursor advances

### Requirement: Advance over every slot including rests

The lyric cursor SHALL advance to the next slot in the active part's flat slot sequence, stopping on every slot — notes, dots, **and rests**. Rests left untyped carry no syllable. When the cursor would advance past the last slot of the part, it SHALL stop at the last slot (no wrap, no auto-append).

#### Scenario: Advance stops on a rest

- **WHEN** the next slot after a commit is a `type: "rest"` note
- **THEN** the lyric cursor lands on the rest with an empty `lyricDraft`

#### Scenario: Advance halts at the end of the part

- **WHEN** the cursor is on the last slot of the part and the user presses `Space`
- **THEN** the syllable is committed and the cursor remains on the last slot

### Requirement: Verse and part navigation in lyrics mode

In lyrics mode, navigation keys SHALL commit the current draft and then move, as follows:

- `←` / `→` SHALL commit the draft and move the lyric cursor to the previous / next slot without typing.
- `↑` / `↓` SHALL commit the draft and switch the active verse (`activeLyricLine`) to the previous / next `LyricLine` on the same part, keeping the same slot.
- `Tab` / `Shift+Tab` SHALL commit the draft and move the lyric cursor to the next / previous part's lyrics, clamping `activeLyricLine` to that part's verse count and lazily creating verse 1 if the target part has none.

#### Scenario: Down arrow switches to the next verse

- **WHEN** the active part has 2 verses, `activeLyricLine` is `0`, and the user presses `↓`
- **THEN** `activeLyricLine` becomes `1` and the cursor stays on the same slot

#### Scenario: Tab moves to the next part and clamps the verse index

- **WHEN** `activeLyricLine` is `1` and the user presses `Tab` to a part that has only 1 verse
- **THEN** the cursor moves to that part's lyrics and `activeLyricLine` is clamped to `0`

### Requirement: Exiting lyrics mode

`Enter` and `Escape` SHALL commit the current `lyricDraft` and return the editor to `select` mode. Lyrics-mode keys SHALL be handled before note-entry keys so that `-`, `.`, and digit keys never trigger tie, dot, or pitch entry while in lyrics mode.

#### Scenario: Escape commits and exits

- **WHEN** `lyricDraft` is `"sia"` and the user presses `Escape`
- **THEN** the syllable is committed to the active verse and `editorState.mode` becomes `"select"`

#### Scenario: Lyrics-mode keys do not collide with note entry

- **WHEN** the editor is in lyrics mode and the user presses `-`
- **THEN** the key commits a hyphen-connector syllable and does NOT toggle a tie

### Requirement: Syllable click enters lyrics mode
Clicking a rendered lyric syllable SHALL enter lyrics mode with the lyric cursor at that syllable's slot, `activeLyricLine` set to the clicked verse, and `activePart` set to the syllable's part — the mouse twin of `Ctrl+Alt+L` plus navigation. Existing lyrics-mode behavior (entry, commit-and-advance, exit) is unchanged.

#### Scenario: Click a syllable in a lower verse
- **WHEN** two verses exist under Soprano and the user clicks a verse-2 syllable mid-phrase
- **THEN** the editor is in lyrics mode at that slot with verse 2 active and Soprano as the active part

#### Scenario: Editing continues from the clicked slot
- **WHEN** the user clicks a syllable and types replacement text followed by Space
- **THEN** the syllable at the clicked slot is replaced and the lyric cursor advances to the next slot, identical to keyboard-only lyrics editing

### Requirement: Range selection in lyrics mode

In lyrics mode, `Shift+←` / `Shift+→` SHALL first commit the current draft, then extend or shrink a range selection over the active part's slot sequence. It is the same slot sequence plain `←` / `→` walk, rests and dots included. Selection stays within one part and one voice, as in the other modes. A plain arrow, `Tab`, or leaving lyrics mode clears the range.

#### Scenario: Extend a lyric range

- **WHEN** the lyric cursor is on slot 3 with draft `"ma"` and the user presses `Shift+→` twice
- **THEN** `"ma"` is committed to slot 3 and slots 3–5 are selected

#### Scenario: Plain arrow clears the range

- **WHEN** a lyric range is selected and the user presses `→`
- **THEN** the range is cleared and the cursor moves one slot

### Requirement: Clear lyrics over a range

With a lyric range selected, `Delete` or `Backspace` SHALL remove the active verse's syllable from every slot in the range — text, hyphen and extend markers alike — in one undo step. Notes, other verses, and other parts SHALL be left unchanged. Afterwards the range is cleared and the cursor stays on the range's first slot.

#### Scenario: Range clear touches only the active verse

- **WHEN** verse 2 is active, slots 1–4 are selected, and both verse 1 and verse 2 have syllables there, and the user presses Delete
- **THEN** verse 2's four syllables are removed, verse 1's remain, and no note changes

#### Scenario: Range clear removes connector-only markers

- **WHEN** a selected slot holds an extend marker with empty text
- **THEN** that marker is removed along with the other syllables in the range

#### Scenario: One undo restores the range

- **WHEN** a range clear removed six syllables and the user presses `Ctrl+Z`
- **THEN** all six syllables return
