## Purpose

Lets a writer place the repeat-and-jump directions of standard engraving — Segno, Coda,
`D.S. al Coda`, `Fine` and their relatives — above a barline, so a score can express its own
performance order in print.

## ADDED Requirements

### Requirement: Navigation mark is a system annotation at a measure boundary

A navigation mark SHALL be stored as an `Annotation` whose `type` is `"navigation"`, with
`partId: null` (the system band) and `noteId: null` (measure-anchored). Its `measureIndex` SHALL
identify the measure whose **right-hand** boundary the mark sits above.

No new anchoring field is introduced: the mark reuses the existing system band and the existing
measure-anchored resolution path. Only its horizontal alignment differs (see the right-edge
alignment requirement).

#### Scenario: Navigation mark is stored as a system annotation

- **WHEN** the user places `D.S. al Coda` at bar 16
- **THEN** `score.annotations` gains an entry with `type: "navigation"`, `partId: null`, `noteId: null`, and `measureIndex` identifying bar 16

#### Scenario: Navigation marks carry no jump semantics

- **WHEN** a score contains navigation marks
- **THEN** they affect rendering only; no measure order, repeat expansion, or playback behavior is derived from them

### Requirement: Navigation mark template vocabulary

The editor SHALL offer a template list when placing a navigation mark. The list SHALL include at
minimum:

- **Segno** — rendered as the segno sign
- **Coda** — rendered as the coda sign
- **To Coda**
- **D.S. al Coda**
- **D.S. al Fine**
- **D.C. al Coda**
- **D.C. al Fine**
- **Fine**

In addition to the templates, the user SHALL be able to enter **free text**, so an unlisted
direction can still be written. The template list is a convenience, not a closed set of permitted
values.

#### Scenario: Template places a mark

- **WHEN** the user chooses the `Fine` template at a measure
- **THEN** a navigation annotation is created whose rendered output reads `Fine`

#### Scenario: Free text is accepted

- **WHEN** the user enters a direction that is not in the template list
- **THEN** a navigation annotation is created carrying that text and it renders as entered

#### Scenario: Sign templates render as signs

- **WHEN** the user chooses the Segno or Coda template
- **THEN** the corresponding musical sign is rendered rather than the literal words "Segno" or "Coda"

### Requirement: Navigation marks are right-aligned at the measure's right edge

A navigation mark SHALL be positioned horizontally at the **right edge** of its anchor measure and
rendered right-aligned, so it sits above the barline that closes that measure.

Every other annotation type resolves to a left-edge anchor (a note's slot x, or the measure's first
slot). Navigation marks are the sole exception, and the alignment SHALL be a property of the type,
not a user-editable setting.

#### Scenario: Mark sits above the closing barline

- **WHEN** a navigation mark is anchored to bar 16
- **THEN** it is rendered right-aligned so its right end reaches bar 16's right edge, placing it above the barline between bars 16 and 17

#### Scenario: Other annotation types keep left alignment

- **WHEN** a `text` annotation and a navigation mark are both anchored to the same measure on the system band
- **THEN** the text annotation is left-aligned at the measure's first slot and the navigation mark is right-aligned at the measure's right edge

### Requirement: Left- and right-aligned system annotations stack independently

Co-located annotation stacking SHALL account for horizontal alignment. Two system-band annotations
anchored to the same measure but with opposite alignment do not visually overlap, and SHALL
therefore occupy the same vertical slot rather than being stacked apart.

#### Scenario: A right-aligned mark and a left-aligned text do not stack

- **WHEN** a `Fine` navigation mark and a `rit.` text annotation are both anchored to bar 16 on the system band
- **THEN** they render at the same vertical level, one at each end of the bar, rather than one above the other

#### Scenario: Two right-aligned marks at one measure do stack

- **WHEN** two navigation marks are anchored to the same measure
- **THEN** they stack vertically, because they contend for the same horizontal position

### Requirement: Navigation marks render in upright bold

A navigation mark SHALL render in a bold upright (roman) face. `Annotation.italic` SHALL be forced
to `false` for this type regardless of the stored value, mirroring the way `dynamic` forces italic
to `true`. Italic SHALL NOT be offered as an editable property for navigation marks.

#### Scenario: Navigation mark ignores a stored italic flag

- **WHEN** a navigation annotation is stored with `italic: true`
- **THEN** it still renders upright

#### Scenario: Italic control is absent for navigation marks

- **WHEN** a navigation mark is selected
- **THEN** the editor offers no italic toggle for it
