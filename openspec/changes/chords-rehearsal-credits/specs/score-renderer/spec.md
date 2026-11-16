# Spec Delta

## MODIFIED Requirements

### Requirement: Credits render on multiple lines

The lyricist, composer and arranger texts SHALL each render one header line per line of the stored text, in order, split at line breaks. Alignment per credit is unchanged: lyricist left, composer right, arranger right. The composer label prefix SHALL appear on the first line of the composer credit only. The arranger SHALL be drawn exactly as typed, with no automatic prefix. The composer and arranger lines SHALL use the same font size. An empty line inside a credit SHALL keep its height. Trailing empty lines SHALL be ignored.

#### Scenario: Two-line lyricist

- **WHEN** the lyricist text is `Words: A` on one line and `Translation: B` on the next
- **THEN** the header shows two left-aligned lines, `Words: A` above `Translation: B`

#### Scenario: Prefix only on the first line

- **WHEN** the composer label is `Music` and the composer text has two lines, `Jane` and `John`
- **THEN** the header shows `Music: Jane` and, below it, `John`, both right-aligned

#### Scenario: Arranger is drawn as typed

- **WHEN** the arranger text has two lines, `SATB by Jane` and `John`
- **THEN** the header shows `SATB by Jane` and, below it, `John`, both right-aligned, with no `Arr. ` added

#### Scenario: Old file loses the automatic prefix

- **WHEN** a file saved before this change has the arranger `Jane`
- **THEN** the header shows `Jane`, not `Arr. Jane`, and no migration rewrites the stored text

#### Scenario: Arranger and composer share a font size

- **WHEN** a score has both a composer and an arranger
- **THEN** the arranger lines are drawn at the same font size as the composer lines

#### Scenario: Single-line credits are unchanged

- **WHEN** no credit contains a line break
- **THEN** the lyricist and composer share one baseline and the arranger sits one line below the composer, as before

### Requirement: Layout engine — annotation bands above the staff

The layout engine SHALL reserve vertical space for annotations in two kinds of band per system
row, both positioned ABOVE note content (mirroring the per-part lyric bands that sit below):

- A full-width **system annotation band** at the top of the row, reserved when any `partId: null`
  annotation falls in that row. It holds score-wide annotations (`unis.`, `rit.`, modulation cues,
  score-wide tempo). Rehearsal marks are not part of it: they have their own band.
- A **per-part annotation band** above each visible part's note content, reserved when that part
  has annotations in the row. Each part's band adds to that part's above-baseline budget and
  pushes the part's top (and all subsequent parts) down.

`RowLayout` SHALL expose the band y-coordinates so the annotation render pass and the annotation
cursor can position text without re-deriving geometry — e.g. `systemAnnotationTop: number` and
`partAnnotationTops: Record<partId, number>`. It SHALL likewise expose the rehearsal band and
chord band positions when those bands are reserved.

The reserved top region SHALL compose with — not double-count — the rehearsal band, the
key-change label band, the volta band and the chord band, in a defined top-down order:
rehearsal band → key/meter-change label band → volta band → system annotation band → chord band →
first part's annotation band → first part's notes. Here "first part" is the row's first shown part.
The bar-number box is not a
row in this stack: it shares height with the stack in the left gutter (see "Barline renderer —
vertical lines across all visible parts"). Derived row
geometry (`partTops`, `partBaselines`, `rowContentBottom`, barline spans) SHALL account for the
inserted band heights.

A band SHALL reserve vertical space ONLY when it is populated by at least one annotation (or, for
the chord band, at least one shown chord) in that
row; an empty band SHALL reserve nothing. The layout SHALL NOT reserve any space for the annotation
cursor or the chord cursor — both are transient, non-printing overlays drawn on the fly (see the
annotation-renderer cursor requirement). Consequently, entering or exiting `annotation` mode or
Chord Mode SHALL
NOT change any row's geometry or the page pagination; row positions depend only on the annotations
and chords that actually exist, not on the editor mode.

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

#### Scenario: Full stack order

- **WHEN** a row has a rehearsal mark, a key-change label, a volta, a system `rit.`, chords and a soprano `mf`, with the soprano as the first shown part
- **THEN** from top to bottom the bands are rehearsal, key-change label, volta, system, chord, soprano annotation, then the soprano notes, none overlapping

#### Scenario: Rehearsal mark is not packed into the system band

- **WHEN** a row has a rehearsal mark and no other system annotation
- **THEN** the row reserves a rehearsal band and no system annotation band
