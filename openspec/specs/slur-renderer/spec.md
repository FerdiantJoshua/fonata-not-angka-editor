# slur-renderer Specification

## Purpose
TBD - created by archiving change m3-slur-input-renderer. Update Purpose after archive.

## Requirements

### Requirement: Pass 8 — Slur renderer

A new renderer pass `renderSlurs(plan, score) → ReactElement[]` in `src/renderer/slur-renderer.tsx` SHALL produce Bézier arc SVG elements for every `Slur` in `score.slurs`. This pass runs after Pass 7 (cursor) so slur arcs sit above all other content in the SVG DOM.

For each `Slur { startNoteId, endNoteId, partId, direction }`:
1. Resolve `startNoteId` and `endNoteId` to their `NoteLayout` entries in `plan`.
2. Determine which `RowLayout` each endpoint belongs to by scanning `plan.rows[r].measures` for the measure indices.
3. If both endpoints are on the same row → render one Bézier arc (see arc geometry below).
4. If the endpoints are on different rows → render split arc segments (see row-split geometry below).

The pass outputs only `<path>` elements (no groups with internal state). `ScoreCanvas` composes the pass output after Pass 7.

#### Scenario: Slur in score.slurs is rendered

- **WHEN** `score.slurs` contains one `Slur` and both `startNoteId`/`endNoteId` resolve to note layouts in the same row
- **THEN** `renderSlurs` returns one `<path>` element representing the arc

#### Scenario: Empty slurs list produces no elements

- **WHEN** `score.slurs` is empty
- **THEN** `renderSlurs` returns an empty array

#### Scenario: Slur pass is rendered last in the SVG DOM

- **WHEN** the SVG is rendered
- **THEN** the slur `<g>` element appears after the cursor `<g>` in the SVG DOM

### Requirement: Single-row slur arc geometry

When both the start and end notes are on the same row, the arc SHALL be a single quadratic or cubic Bézier `<path>`:

- **Horizontal span:** from the horizontal center of the start note's slot (`NoteLayout.x`) to the horizontal center of the end note's slot.
- **Direction:** `"above"` (M3 only) — arc bulges upward; the apex is above the note numerals.
- **Vertical placement:** the arc baseline (the two endpoint y-coordinates) is set at `slurBandTop` for the row — the y below which the arc is guaranteed to clear all above-stack content (overlines, articulations, octave dots) under the slur's horizontal span, derived from the per-row slur band computed in the layout pass.
- **Arc shape:** the apex of the arc sits at `arcApexY = slurBandTop − arcHeight`, where `arcHeight` grows with the horizontal span of the arc (minimum 6px; grows linearly up to a cap).
- **Stroke:** thin solid stroke (1px), no fill, same color as note numerals.

#### Scenario: Arc endpoints align to note centers

- **WHEN** a slur connects notes at x-positions 100 and 250
- **THEN** the arc path's start and end x-coordinates are 100 and 250 respectively

#### Scenario: Arc apex is above the above-stack content

- **WHEN** a slur spans notes that have two overlines above them
- **THEN** the arc apex y is above the topmost overline y, with a clearance gap

### Requirement: Row-split arc geometry

When a slur's start and end notes are on different rows, the arc SHALL be split into two or more per-row segments. Each segment SHALL look like part of one in-row slur:

- **Start-row segment:** the first half of a normal dome. It starts at the start note, on the same baseline an in-row slur would use, and ends open at the row's right content edge, level with the dome's highest point (lowest point for a `below` slur). The open end is flat: it does not turn back toward the notes.
- **End-row segment:** the mirror shape. It starts open at the row's left content edge and lands on the end note.
- **Middle-row segments (3+ row spans, slurs only):** a full-width dome from the row's left content edge to its right content edge.

Every segment's baseline SHALL clear all notes of the slur's part that it passes over in its row, the same way an in-row slur does. A segment SHALL be at least a minimum width: when the note is too close to the row edge, the open end extends past the content edge instead of drawing a tiny curl.

The segments are rendered as individual `<path>` elements, each in its own row's page.

#### Scenario: Slur crossing a row break produces two arc segments

- **WHEN** a slur's `startNoteId` is in row 0 and `endNoteId` is in row 1
- **THEN** `renderSlurs` produces two `<path>` elements — one ending open at row 0's right edge, one starting open at row 1's left edge

#### Scenario: Start-row arc terminates at the row content edge

- **WHEN** the start-row segment is rendered
- **THEN** its rightmost x-coordinate is at or beyond the right content edge of the start row

#### Scenario: Open end is flat, not hooked

- **WHEN** a `below` slur's start-row segment is rendered
- **THEN** its open end is its lowest point and the curve's direction there is horizontal
- **AND** the curve never bends back upward before the row edge

#### Scenario: End note first in its row

- **WHEN** the end note is the first note of its row
- **THEN** the end-row segment is at least the minimum width, starting left of the row's content edge if needed

#### Scenario: Segment clears taller notes

- **WHEN** an `above` slur's start-row segment passes over a later note with two overlines
- **THEN** the segment's baseline sits above that note's overlines, as it would for an in-row slur over the same notes

#### Scenario: Split and in-row slurs match

- **WHEN** the same slur is drawn once inside a row and once split by a row break
- **THEN** the start-row segment begins at the same point and with the same initial direction as the in-row arc for an arc twice the segment's width

### Requirement: Tie arc row-split fix

The existing `renderTieArc` function in `src/renderer/note-renderer.tsx` SHALL be extended to handle tie arcs that span a row break. The row-split logic is the same as for slurs (2-segment split only, since ties always connect two adjacent notes):

- If both tied notes are on the same row → current single-Bézier behavior is unchanged.
- If they are on different rows → split into a start-row segment (note center → row right content edge) and an end-row segment (row left content edge → note center).

The function needs the `LayoutPlan` (already threaded through `renderNotes`) to determine row membership.

#### Scenario: Tie within one row is unchanged

- **WHEN** two tied notes are in the same row
- **THEN** `renderTieArc` produces one Bézier arc (existing behavior preserved)

#### Scenario: Tie crossing a row break produces two segments

- **WHEN** a note has `tied: true` and the next note is in the following row
- **THEN** `renderTieArc` produces two arc segments clamped to their respective row edges

### Requirement: Per-row slur band reservation in the layout pass

The layout pass (`src/renderer/layout.ts`) SHALL compute a per-row, per-part **slur band height** that is added to `aboveSpaceForNote` when determining row height. The slur band for a part-row in a given score row is:

`slurBandHeight = max(aboveStack(note) for notes under any slur span in this row) + SLUR_CLEARANCE_GAP + ARC_STROKE_THICKNESS`

Where `aboveStack(note)` = the existing above-space computation (numeral cap + octave dots + overlines + tuplet bracket + articulations) and `SLUR_CLEARANCE_GAP` is a fixed constant (minimum 4px).

If no slur spans any notes in a given row, the slur band height is 0 and row height is unchanged.

The computed `slurBandTop` per row (the y at which slur arcs begin) SHALL be stored in `RowLayout` so the slur renderer can read it directly.

#### Scenario: Row with no slurs has no extra height

- **WHEN** no slur in the score spans any note in a given row
- **THEN** that row's height is the same as if the slur band requirement did not exist

#### Scenario: Row with a slur is taller

- **WHEN** a slur spans notes in a row that already has tall above-stack content (e.g. articulations above tuplets)
- **THEN** that row's height is increased by `SLUR_CLEARANCE_GAP + ARC_STROKE_THICKNESS` above the existing maximum above-stack height, and `slurBandTop` reflects this increase
