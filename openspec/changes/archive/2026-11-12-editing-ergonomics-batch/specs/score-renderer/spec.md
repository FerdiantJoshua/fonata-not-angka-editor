# Spec Delta

## MODIFIED Requirements

### Requirement: Barline renderer — vertical lines across all visible parts

Barlines SHALL span from `row.partTops[firstVisiblePartId]` to `row.partTops[lastVisiblePartId] + voiceRowHeight`, where the first and last part are taken from **that row's part set** (see "Each row has its own set of shown parts"). A part hidden in a row does not extend that row's barlines.

- Normal: single `<line>`, stroke `#1a1a1a`, stroke-width 1.
- Double: two parallel `<line>`, 2px apart.
- Final: thin + thick (stroke-width 3), 3px apart.
- Repeat open/close: thick line + dots.

Bar number boxes:
- A bordered rectangle with the measure number is drawn at the left of each system row, above the first part row, to the left of the part label area.
- The box SHALL NOT reserve vertical space of its own. It sits in the left gutter, where nothing else is drawn at that height, so it shares height with the row's top bands (key/meter-change label band, volta band, system annotation band, and the first part's annotation band):
  - The height reserved above the first part's note content (numerals, octave dots and articulations) SHALL be the larger of the box height and the combined band height, not their sum.
  - The bands SHALL sit at the bottom of that reserved region, directly above the notes, keeping their current distance to the notes.
  - The box SHALL sit at the top of that reserved region. So when the bands are at least as tall as the box, the box's top is level with the top of the highest band. When they are shorter, or absent, the box's bottom rests on the first part's note content.
  - The box SHALL never extend below the top of the first part's note content.
- Style: `fill: white`, `stroke: #1a1a1a`, `stroke-width: 0.75`. Text inside: `fontSize × 0.7`, fill `#1a1a1a`.
- Bar 1 is always shown. Subsequent system rows show their starting measure number (1-based).
- Bar number boxes SHALL be drawn only when `score.displaySettings.showBarNumbers` is true. When it is false, no bar number box is drawn on any row, and the horizontal space the boxes would have occupied SHALL be reclaimed by the score content rather than left blank — so turning bar numbers off widens the usable measure area rather than leaving a gap.
- The setting applies identically on screen and in print, preserving WYSIWYG.

#### Scenario: Barline spans all visible part rows
- **WHEN** two parts are visible
- **THEN** the barline `<line>` starts at the top of the first part's row and ends at the bottom of the second

#### Scenario: Barline spans only the row's shown parts
- **WHEN** Soprano, Alto and Bass are visible and Bass is hidden in row 3
- **THEN** row 3's barlines end at the bottom of Alto's band

#### Scenario: Normal barline is a single vertical line
- **WHEN** a measure has `barlineEnd: "normal"`
- **THEN** one `<line>` is drawn at the end of the measure

#### Scenario: Final barline is thin + thick
- **WHEN** a measure has `barlineEnd: "final"`
- **THEN** two `<line>` elements are drawn: one with stroke-width 1 and one with stroke-width 3

#### Scenario: Box is level with the top-most annotation
- **WHEN** a row has a volta band and a system annotation band, together at least as tall as the box, and bar numbers are shown
- **THEN** the bar-number box's top is level with the volta band's top, and the row is no taller than the same row with bar numbers hidden

#### Scenario: A short band does not push the box into the notes
- **WHEN** a row's only top band is the first part's single-line `mf` dynamic, shorter than the box
- **THEN** the box's bottom rests on the first part's note content, the `mf` sits in its usual place above its note, and the box does not overlap the notes

#### Scenario: Box sits above the notes when the row has no annotations
- **WHEN** a row has no key/meter label, no volta, and no annotations, and bar numbers are shown
- **THEN** the bar-number box sits directly above the first part's notes and articulations without overlapping them, and the row reserves only the box height above that content

#### Scenario: Box does not add to a tall band stack
- **WHEN** a row has a volta band and a system annotation band whose combined height exceeds the box height
- **THEN** the height above the first part's notes equals the band stack alone; the box adds nothing

#### Scenario: Bar number box on first measure of each row
- **WHEN** a new system row begins and `showBarNumbers` is true
- **THEN** a `<rect>` + `<text>` combination appears at the left margin showing the measure number

#### Scenario: Bar numbers hidden when the setting is off
- **WHEN** `score.displaySettings.showBarNumbers` is false
- **THEN** no bar number box is drawn on any system row

#### Scenario: Hiding bar numbers reclaims the space
- **WHEN** `showBarNumbers` is switched from true to false
- **THEN** measure content shifts left to use the reclaimed width, leaving no empty gutter

#### Scenario: Setting applies in print
- **WHEN** `showBarNumbers` is false and the score is printed
- **THEN** the printed output also has no bar number boxes

### Requirement: Layout engine — annotation bands above the staff

The layout engine SHALL reserve vertical space for annotations in two kinds of band per system
row, both positioned ABOVE note content (mirroring the per-part lyric bands that sit below):

- A full-width **system annotation band** at the top of the row, reserved when any `partId: null`
  annotation falls in that row. It holds score-wide annotations (`unis.`, `rit.`, modulation cues,
  score-wide tempo).
- A **per-part annotation band** above each visible part's note content, reserved when that part
  has annotations in the row. Each part's band adds to that part's above-baseline budget and
  pushes the part's top (and all subsequent parts) down.

`RowLayout` SHALL expose the band y-coordinates so the annotation render pass and the annotation
cursor can position text without re-deriving geometry — e.g. `systemAnnotationTop: number` and
`partAnnotationTops: Record<partId, number>`.

The reserved top region SHALL compose with — not double-count — the key-change label band and the
volta band, in a defined top-down order: key/meter-change label band → volta band → system
annotation band → first part's annotation band → first part's notes. The bar-number box is not a
row in this stack: it shares height with the stack in the left gutter (see "Barline renderer —
vertical lines across all visible parts"). Derived row
geometry (`partTops`, `partBaselines`, `rowContentBottom`, barline spans) SHALL account for the
inserted band heights.

A band SHALL reserve vertical space ONLY when it is populated by at least one annotation in that
row; an empty band SHALL reserve nothing. The layout SHALL NOT reserve any space for the annotation
cursor — the cursor is a transient, non-printing overlay drawn on the fly (see the
annotation-renderer cursor requirement). Consequently, entering or exiting `annotation` mode SHALL
NOT change any row's geometry or the page pagination; row positions depend only on the annotations
that actually exist, not on the editor mode.

#### Scenario: System band reserved for an above-all-parts annotation

- **WHEN** a row contains a `partId: null` `rit.` annotation
- **THEN** the layout reserves a full-width system band at the row top and exposes `systemAnnotationTop`, pushing the first part's content down

#### Scenario: Per-part band reserved above a part's notes

- **WHEN** the Soprano part has a `mf` dynamic in a row
- **THEN** the layout reserves a Soprano annotation band above the Soprano notes (exposed via `partAnnotationTops`) and pushes Alto down

#### Scenario: A part with no annotations reserves no band

- **WHEN** a visible part has no annotations in a row
- **THEN** the layout reserves no per-part annotation height for that part

#### Scenario: Entering annotation mode does not change pagination

- **WHEN** the user enters or exits `annotation` mode on a score with empty top regions
- **THEN** no band space is reserved for the cursor, every row keeps its position, and no row shifts onto a different page

#### Scenario: Top region composes with bar number and key change

- **WHEN** a row has both a system annotation and a key-change label at its first measure
- **THEN** the key-change label band, the system band, and the first part's band are stacked in that order without overlapping, and the bar-number box sits beside the stack in the gutter, its top level with the key-change label band's top when the stack is at least as tall as the box

### Requirement: Layout engine — key/meter-change label band

The layout engine SHALL reserve vertical space for inline key-change and time-signature-change labels so they can never overlap note content (overline stacks, tuplet brackets, octave dots):

- The reservation is per row and conditional, following the annotation-band pattern: a row reserves the label band ONLY when at least one measure in that row carries a `keyChange` or a `timeSignatureChange`. Rows without such labels SHALL be pixel-identical to the same layout without this feature.
- One shared band serves both label kinds (key-change and meter-change labels already render side by side on one baseline; a single band height clears both).
- The band height derives from the label font size (`fontSize × KEY_CHANGE_FONT_SCALE`) plus a clearance gap, and is folded into the first part's above-baseline budget the same way the system annotation band is — sitting at the top of the band stack, above the volta band and the system annotation band. The bar-number box no longer occupies a row of its own above this band; it shares height with the band stack (see "Barline renderer — vertical lines across all visible parts"). When a row has both the label band and system annotations, the system annotation band shifts down below the label band.
- The reservation applies identically on screen and in print (the labels are part of the printed score, not a screen-only aid), preserving WYSIWYG.

#### Scenario: Tall overlines no longer collide with a label

- **WHEN** a row contains a measure with a `timeSignatureChange` and the first part's notes in that row carry double overlines and a tuplet bracket
- **THEN** the label band pushes the note content down far enough that the `3/4` label and the overline/bracket tops do not overlap

#### Scenario: Label-free rows are unchanged

- **WHEN** a row contains no measure with a `keyChange` or `timeSignatureChange`
- **THEN** that row's part tops, baselines, and height are identical to the layout produced before this change

#### Scenario: Reservation appears in print

- **WHEN** a score with a mid-score key change is printed
- **THEN** the printed row reserves the same label band as the screen rendering — the label is present and un-overlapped in both

### Requirement: Layout engine — per-part lyric bands

The layout engine SHALL reserve vertical space for lyrics **per part**, directly below that part's note content, rather than as a single block at the bottom of the row. For each visible part, after its note content (its below-baseline budget), the layout advances the next part's top by the part's reserved lyric-band height, so each part's verses sit immediately under its own notes and push subsequent parts down.

Which verses count toward that reserved height is governed by `Part.hideEmptyVerses` (`boolean | null`; see the score-data-model spec):

- **`false`** (the default for a newly-created part): all-or-nothing per row. If **any** verse of the part has a syllable (text or connector) on some note in this row, the layout reserves height for **every** verse (`part.lyricLines.length × LYRIC_LINE_H`, plus a gap); if none do, it reserves nothing.
- **`true`**: per-verse. The layout reserves height only for the verses that individually have a syllable on some note in this row — a verse with no content anywhere in the row is hidden for that row and reserves no height.
- **`null`** never reaches the layout engine — a score read from a file has already been normalized to a concrete boolean by `normalizeHideEmptyVerses` before rendering (see score-data-model spec).

`RowLayout` SHALL expose per-part, per-verse lyric baselines so the lyric pass and the editing caret can position text without re-deriving geometry — e.g. a `partLyricTops: Record<partId, Record<verseIndex, number>>` (or equivalent), where a verse absent from the inner map is hidden in this row. Baselines are assigned in verse order, but compacted: the *n*-th non-hidden verse (0-indexed) of a part renders at `firstBaseline + n × LYRIC_LINE_H`, so hidden verses leave no gap.

`LYRIC_LINE_H` and the gap from a part's content bottom to its first verse baseline SHALL scale with the resolved lyric font size (`displaySettings.lyricFontSize`, or `fontSize × 0.82` when it is `null`). At the default size (`fontSize` 16, `lyricFontSize: null`) they keep today's values, and they SHALL never drop below today's values, so no existing score gets tighter verse spacing. Syllable widths used for slot widths SHALL be measured at the same resolved lyric size the lyric pass renders at. Today they are measured smaller than they render, so scores with lyrics get slightly wider slots where a syllable is wider than its note.

Derived row geometry SHALL be recomputed from the per-part bands: `partTops`, `partBaselines`, `rowContentBottom`, and barline spans (barlines run from the first visible part's top to `rowContentBottom`) all account for the inserted lyric height. Horizontal lyric handling is unchanged: `TickSlot` widths already incorporate syllable widths (see the existing layout requirements).

This replaces the M1 simplification of a single row-bottom lyric block. Per-part lyric bands are the **final** lyric placement model: the formerly reserved `displaySettings` hook for grouping all parts' lyrics under the bottom-most part has been dropped along with shared lyrics (M6 decision) — users achieve carrier-style layouts by entering lyrics only under the part of their choice.

#### Scenario: Each part's lyrics sit under its own notes

- **WHEN** a row has Soprano (with one verse) above Alto, and Soprano carries lyrics
- **THEN** the Soprano verse renders between the Soprano notes and the Alto notes, and Alto is pushed down to make room

#### Scenario: Larger lyric size widens verse spacing

- **WHEN** a part has 2 verses with lyrics in a row and `lyricFontSize` is raised from `null` (13.12px at `fontSize` 16) to 20
- **THEN** the distance between the two verse baselines grows in proportion, so the verses never overlap, and the row height grows to match

#### Scenario: Default lyric size keeps verse spacing

- **WHEN** a score has `fontSize` 16 and `lyricFontSize: null`
- **THEN** the gap from each part's content bottom to its first verse, and between verses, is identical to the layout produced before `lyricFontSize` existed

#### Scenario: Measured syllable width matches rendered width

- **WHEN** a syllable is wider than its note at the resolved lyric size
- **THEN** its slot is at least as wide as the rendered syllable plus side margins, so neighbouring syllables never touch

#### Scenario: Verse count drives reserved height per part

- **WHEN** a part has 2 verses, both with a syllable somewhere in this row
- **THEN** the layout reserves `2 × LYRIC_LINE_H` (plus gap) below that part's notes before the next part's top, regardless of `hideEmptyVerses`

#### Scenario: hideEmptyVerses off — one populated verse keeps every verse's band reserved

- **WHEN** a part has `hideEmptyVerses: false`, verse 1 has lyrics in this row, and verse 2 has no syllable on any note in this row (though verse 2 has content elsewhere in the score)
- **THEN** the layout still reserves `2 × LYRIC_LINE_H` for the row — `partLyricTops[partId]` has an entry for both verse indices — matching the pre-toggle behavior

#### Scenario: hideEmptyVerses on — a verse with no content anywhere in the row is hidden for that row

- **WHEN** a part has `hideEmptyVerses: true`, verse 1 has lyrics in this row, and verse 2 has no syllable on any note in this row (though verse 2 has content elsewhere in the score)
- **THEN** the layout reserves height for verse 1 only, `partLyricTops[partId]` has an entry for verse 1's index but not verse 2's, and the next part's top follows immediately after verse 1's line — verse 2 leaves no blank line in this row

#### Scenario: Editing an empty, hidden verse still shows a draft caret without reflowing the row

- **WHEN** the user places the lyrics cursor on a note whose verse is hidden in the current row (no reserved baseline) — only possible with `hideEmptyVerses: true`
- **THEN** the lyric pass computes a fallback baseline for the draft text — stacked directly below the part's last reserved verse line if any verses are reserved, otherwise below the next part's top — without changing the row's committed layout

#### Scenario: Barline span accounts for lyric bands

- **WHEN** a part above another carries lyric lines
- **THEN** `rowContentBottom` and the barline bottom extend below the lower part's content, with the per-part lyric height included in the row height

#### Scenario: A part with no verses reserves no lyric height

- **WHEN** a visible part has `lyricLines: []`
- **THEN** the layout reserves no lyric height for that part and the next part follows immediately below its note content
