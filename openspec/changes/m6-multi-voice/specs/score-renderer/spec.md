# score-renderer Delta Spec (m6-multi-voice)

## ADDED Requirements

### Requirement: Active voice row highlight

The cursor overlay pass SHALL render a colored left-border indicator for the active part (`editorState.activePart`): a short vertical bar (approximately 3px wide) in the part's `color`, placed at the left margin of each row, spanning vertically the active part's band within that row (from the part's top to the next part's top, or to the row content bottom for the last part). Hidden parts are never highlighted.

The highlight is a transient editor overlay: it SHALL reserve no layout space, so changing the active part never reflows the score (same principle as the M5 annotation cursor).

#### Scenario: Active part shows the border in every row

- **WHEN** Alto is the active part and the score spans 3 rows
- **THEN** each of the 3 rows shows a colored vertical bar at the left margin spanning Alto's band, in Alto's part color

#### Scenario: Switching parts moves the highlight without reflow

- **WHEN** the user presses `↓` moving the cursor (and `activePart`) from Soprano to Alto
- **THEN** the highlight moves to Alto's band and no slot position, row height, or page break changes

## MODIFIED Requirements

### Requirement: Layout engine — per-part lyric bands

The layout engine SHALL reserve vertical space for lyrics **per part**, directly below that part's note content, rather than as a single block at the bottom of the row. For each visible part, after its note content (its below-baseline budget), the layout SHALL reserve `part.lyricLines.length × LYRIC_LINE_H` (plus a gap) and advance the next part's top by that amount, so each part's verses sit immediately under its own notes and push subsequent parts down.

`RowLayout` SHALL expose per-part lyric baselines so the lyric pass and the editing caret can position text without re-deriving geometry — e.g. a `partLyricTops: Record<partId, number>` (or equivalent), where verse *v* of a part renders at `partLyricTops[partId] + v × LYRIC_LINE_H`.

Derived row geometry SHALL be recomputed from the per-part bands: `partTops`, `partBaselines`, `rowContentBottom`, and barline spans (barlines run from the first visible part's top to `rowContentBottom`) all account for the inserted lyric height. Horizontal lyric handling is unchanged: `TickSlot` widths already incorporate syllable widths (see the existing layout requirements).

This replaces the M1 simplification of a single row-bottom lyric block. Per-part lyric bands are the **final** lyric placement model: the formerly reserved `displaySettings` hook for grouping all parts' lyrics under the bottom-most part has been dropped along with shared lyrics (M6 decision) — users achieve carrier-style layouts by entering lyrics only under the part of their choice.

#### Scenario: Each part's lyrics sit under its own notes

- **WHEN** a row has Soprano (with one verse) above Alto, and Soprano carries lyrics
- **THEN** the Soprano verse renders between the Soprano notes and the Alto notes, and Alto is pushed down to make room

#### Scenario: Verse count drives reserved height per part

- **WHEN** a part has 2 verses
- **THEN** the layout reserves `2 × LYRIC_LINE_H` (plus gap) below that part's notes before the next part's top

#### Scenario: Barline span accounts for lyric bands

- **WHEN** a part above another carries lyric lines
- **THEN** `rowContentBottom` and the barline bottom extend below the lower part's content, with the per-part lyric height included in the row height

#### Scenario: A part with no verses reserves no lyric height

- **WHEN** a visible part has `lyricLines: []`
- **THEN** the layout reserves no lyric height for that part and the next part follows immediately below its note content
