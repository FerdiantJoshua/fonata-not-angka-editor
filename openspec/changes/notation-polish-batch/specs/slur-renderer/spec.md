# Spec Delta

## MODIFIED Requirements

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
