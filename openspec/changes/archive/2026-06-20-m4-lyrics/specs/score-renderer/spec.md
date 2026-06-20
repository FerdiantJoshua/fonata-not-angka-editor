## ADDED Requirements

### Requirement: Layout engine — per-part lyric bands

The layout engine SHALL reserve vertical space for lyrics **per part**, directly below that part's note content, rather than as a single block at the bottom of the row. For each visible part, after its note content (its below-baseline budget), the layout SHALL reserve `part.lyricLines.length × LYRIC_LINE_H` (plus a gap) and advance the next part's top by that amount, so each part's verses sit immediately under its own notes and push subsequent parts down.

`RowLayout` SHALL expose per-part lyric baselines so the lyric pass and the editing caret can position text without re-deriving geometry — e.g. a `partLyricTops: Record<partId, number>` (or equivalent), where verse *v* of a part renders at `partLyricTops[partId] + v × LYRIC_LINE_H`.

Derived row geometry SHALL be recomputed from the per-part bands: `partTops`, `partBaselines`, `rowContentBottom`, and barline spans (barlines run from the first visible part's top to `rowContentBottom`) all account for the inserted lyric height. Horizontal lyric handling is unchanged: `TickSlot` widths already incorporate syllable widths (see the existing layout requirements).

This replaces the M1 simplification of a single row-bottom lyric block. A `displaySettings` hook MAY be reserved for a future mode that groups all parts' lyrics under the bottom-most part, but that mode is NOT implemented here (deferred to M6 alongside `sharedLyricsWith`).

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
