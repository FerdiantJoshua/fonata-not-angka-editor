# lyric-renderer Specification

## Purpose
TBD - created by archiving change m4-lyrics. Update Purpose after archive.

## Requirements

### Requirement: Lyric render pass

The renderer SHALL include a lyric pass, `renderLyrics(plan, score, editorState) → React.ReactElement[]`, composed in `ScoreCanvas` after the note pass. Because lyric content occupies a band **below** the note baseline (disjoint from overlines, articulations, and slurs, which sit above the baseline), the lyric `<g>` group MAY be placed anywhere among the lower layers; the slur group SHALL remain the topmost layer.

The pass SHALL render, for each visible part and each of its `lyricLines`, the syllable text and connectors for every note that has a `Syllable` in that verse.

#### Scenario: Lyric group does not displace the slur group

- **WHEN** the SVG is rendered with both lyrics and slurs present
- **THEN** the slur `<g>` group is still the last child of the root SVG group, and the lyric group appears below it in DOM order

#### Scenario: A part with no lyric lines renders no lyric elements

- **WHEN** a visible part has `lyricLines: []`
- **THEN** the lyric pass emits no elements for that part

### Requirement: Syllable text centered on the notehead

Each syllable's `text` SHALL be rendered as an SVG `<text>` element horizontally **centered on its note's center x** (`NoteLayout.x`), on the lyric baseline for that part and verse. Because the layout already widens each `TickSlot` to fit the widest syllable and draws the note at the slot center, centering on the note center is equivalent to centering in the slot and SHALL NOT overlap neighboring syllables.

#### Scenario: Syllable is centered under its note

- **WHEN** a note at center x = 120 carries the syllable `"do"`
- **THEN** the `"do"` text element is centered at x = 120 on that part's verse-1 lyric baseline

### Requirement: Hyphen connector rendering

For a syllable with `connector: "hyphen"`, the renderer SHALL draw hyphen glyph(s) on the lyric baseline in the horizontal gap between this syllable's right edge and the next **sung** syllable's left edge (the next slot along the part whose `Syllable.text` is non-empty):

- A narrow gap SHALL render a single `-` centered in the gap.
- A wide gap SHALL render multiple `-` glyphs distributed evenly across the gap. The count SHALL be `clamp(floor(gap / HYPHEN_GAP_SPACING), 1, …)` for a tunable spacing constant `HYPHEN_GAP_SPACING`.

#### Scenario: Narrow gap renders one centered hyphen

- **WHEN** two hyphenated syllables are adjacent with a small gap
- **THEN** a single `-` is rendered centered between them on the lyric baseline

#### Scenario: Wide gap renders multiple distributed hyphens

- **WHEN** a `connector: "hyphen"` syllable is followed by the next sung syllable across a wide gap exceeding `HYPHEN_GAP_SPACING` several times over
- **THEN** multiple `-` glyphs are rendered evenly distributed across the gap

### Requirement: Extend (melisma) line rendering

For a syllable held across multiple notes — a sung syllable followed by one or more `connector: "extend"` (empty-text) slots — the renderer SHALL draw a horizontal line on/just below the lyric baseline starting at the right edge of the sung syllable and running to **just before the next sung syllable's left edge** (filling the entire held duration). When no further sung syllable follows, the line SHALL end at the right edge of the last `extend` slot.

A run of consecutive `extend` slots SHALL render as **one continuous line**, not one segment per slot. The extent of each extended note SHALL be its full held duration: from the note's own horizontal position to the position where the part's next note begins. It SHALL NOT be limited to the width of the note's first tick column, because tick columns are shared by all parts, and a part with shorter notes splits that column into narrower pieces.

The line SHALL break only where the run crosses a system row or page boundary. Each row's piece then runs to that row's right content edge and resumes at the next row's first extended note. Crossing a barline inside a row SHALL NOT break the line.

The extend line SHALL be drawn as a **dotted line of round dots**, on screen and in print. No structural line in the score (overlines, barlines and other rules) is dotted, so a melisma line is never mistaken for a separator between parts. It SHALL NOT be dashed, because a dashed line reads as the hyphen connectors between syllables. The dots SHALL be large enough to stay clearly visible on screen at 100% zoom.

#### Scenario: Extend line fills to the next sung syllable

- **WHEN** a sung syllable is followed by two `connector: "extend"` slots and then another sung syllable
- **THEN** a horizontal line is drawn from the sung syllable's right edge to just before the next sung syllable's left edge

#### Scenario: Trailing melisma ends at the last extend slot

- **WHEN** a sung syllable is followed by `extend` slots with no further sung syllable in the part
- **THEN** the extend line ends at the right edge of the last `extend` slot

#### Scenario: Finer subdivision in another part does not split the line

- **WHEN** a part with lyrics holds a syllable across four quarter notes with `extend` slots
- **AND** another part in the same system has eight eighth notes over the same span
- **THEN** a single unbroken extend line is drawn under the full held duration
- **AND** there is no gap under the second half of any quarter note

#### Scenario: Melisma crossing a barline stays continuous

- **WHEN** an `extend` run starts in one measure and continues into the next measure on the same row
- **THEN** one unbroken line is drawn across the barline

#### Scenario: Extend line is dotted

- **WHEN** an extend line is rendered, on screen or in print
- **THEN** it is drawn as a row of round dots, not a solid or dashed line
- **AND** it looks different from the solid overlines and barlines in the same row

#### Scenario: Dotted line doesn't break the continuity rule

- **WHEN** a dotted extend run covers several notes on one row
- **THEN** the dots run evenly from start to end as one line, with no larger gap where one note ends and the next begins

#### Scenario: Melisma crossing a row break splits per row

- **WHEN** an `extend` run starts on one system row and continues onto the next row
- **THEN** the first row's line runs to that row's right content edge
- **AND** a second line starts at the next row's first extended note and continues to the end of the run

### Requirement: Multi-verse vertical stacking

When a part has multiple `lyricLines`, the renderer SHALL stack them vertically within that part's lyric band, verse 1 closest to the notes and each subsequent verse one `LYRIC_LINE_H` below the previous. Each verse SHALL render on the lyric baseline provided by the layout for that part and verse index.

#### Scenario: Verses stack in order under the part

- **WHEN** a part has 2 verses
- **THEN** verse 1 renders on the upper lyric baseline and verse 2 renders one `LYRIC_LINE_H` below it, both under that part's notes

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
