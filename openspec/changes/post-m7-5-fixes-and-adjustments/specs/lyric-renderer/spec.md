# lyric-renderer — Delta

## MODIFIED Requirements

### Requirement: Active-slot draft and caret overlay

While the editor is in lyrics mode, for the slot under the lyric cursor in the active verse, the renderer SHALL display `editorState.lyricDraft` in place of the committed `Syllable.text`, followed by a caret (a thin SVG element) at the end of the draft. All other syllables SHALL render their committed text. The pass SHALL re-render when `editorState.lyricDraft`, `cursorPosition`, `activeLyricLine`, or `mode` change. When the active slot's row has NO reserved lyric band for the part (the row contains no committed syllables, so the layout provides no baseline), the draft and caret SHALL still be drawn as a transient overlay at the would-be verse baseline — the part's content bottom in that row plus the standard first-baseline gap — WITHOUT reserving any layout space (no reflow on typing; the overlay may transiently overlap the following part's content until the first syllable is committed, at which point the band is reserved and the layout reflows as before).

#### Scenario: The active slot shows the live draft with a caret

- **WHEN** the lyric cursor is on a slot and `lyricDraft` is `"si"`
- **THEN** that slot renders `"si"` with a caret at the end, while other slots render their committed syllables

#### Scenario: Draft is visible in a row with no committed lyrics

- **WHEN** the user enters lyrics mode on a row where the part has no committed syllables and types `"In"` without committing
- **THEN** `"In"` and the caret are visible at the slot's would-be lyric baseline, and row heights/note positions are unchanged (no layout space reserved)

#### Scenario: Committing the first syllable reserves the band

- **WHEN** the user commits that first draft syllable (space/hyphen/underscore)
- **THEN** the lyric band is reserved as before this change, the layout reflows, and the syllable renders at its final baseline

#### Scenario: Caret appears only in lyrics mode

- **WHEN** the editor is not in lyrics mode
- **THEN** no caret is rendered and every slot shows its committed syllable text
