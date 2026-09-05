## Purpose

Gives measure-boundary properties a mouse-reachable home: clicking a barline selects the measure it
closes and opens a panel for the settings that belong to that boundary, starting with navigation
marks and the line- and page-break toggles.

## ADDED Requirements

### Requirement: Clicking a barline selects the measure to its left

A barline SHALL be a click target. Clicking one SHALL select **the measure immediately to its left**
— the measure that owns that barline — and SHALL open the measure properties panel for it.

This left-hand ownership matches how the model already treats measure boundaries: a measure's
closing barline is stored on that measure, and the existing line-break marker is likewise presented
as a break *after* a given bar.

Clicking a barline SHALL NOT move the note cursor and SHALL NOT alter the current note selection.

#### Scenario: Barline click selects the preceding measure

- **WHEN** the user clicks the barline drawn between bar 8 and bar 9
- **THEN** bar 8 is selected and the measure properties panel opens showing bar 8

#### Scenario: Barline click leaves the note cursor untouched

- **WHEN** the note cursor is on a note in bar 3 and the user clicks the barline closing bar 12
- **THEN** the measure panel opens for bar 12 and the note cursor remains on its note in bar 3

#### Scenario: Collapsed multi-rest block resolves to its last measure

- **WHEN** the user clicks the closing barline of a collapsed multi-rest block covering bars 10 through 17
- **THEN** bar 17 is selected, because that is the measure whose boundary the barline represents

### Requirement: Barline click target has a forgiving corridor

Because a barline is drawn as a hairline, its clickable area SHALL be widened beyond its painted
ink so a near-miss click still resolves to the barline rather than falling through to whatever lies
behind it. The corridor SHALL be comparable in width to the one already used for slur arcs.

#### Scenario: Near-miss click still hits the barline

- **WHEN** the user clicks a few pixels to one side of a barline's painted ink, within its corridor
- **THEN** the barline is selected

#### Scenario: Click well clear of the barline falls through

- **WHEN** the user clicks well outside the corridor, over a note
- **THEN** the note is selected by the ordinary note hit path and the measure panel does not open

### Requirement: Measure properties panel contents

The measure properties panel SHALL present, for the selected measure:

- **Bar number** — read-only.
- **Navigation mark** — choose a template, enter free text, or clear the mark. This creates,
  replaces, or removes the navigation annotation anchored to this measure.
- **Line break after this bar** — a toggle over the score's line breaks.
- **Page break after this bar** — a toggle over the score's page breaks.

The panel SHALL NOT offer barline type editing, key-change editing, time-signature editing, or
multi-rest collapse. Barline type is deliberately out of scope for now; key and time-signature
changes already have their own dialogs; multi-rest collapse operates on a range of measures rather
than a single one.

#### Scenario: Panel shows the selected bar number

- **WHEN** bar 16 is selected via its barline
- **THEN** the panel identifies bar 16 and the number is not editable from the panel

#### Scenario: Placing a navigation mark from the panel

- **WHEN** the user chooses the `D.S. al Coda` template in the panel for bar 16
- **THEN** a navigation annotation anchored to bar 16 is created and rendered above that barline

#### Scenario: Clearing a navigation mark from the panel

- **WHEN** bar 16 already carries a navigation mark and the user clears it
- **THEN** that annotation is removed from the score

#### Scenario: Toggling a page break from the panel

- **WHEN** the user enables "Page break after this bar" for bar 16
- **THEN** the score's page breaks are updated with the same semantics as the existing context-menu command, as one undo step

#### Scenario: Panel omits out-of-scope controls

- **WHEN** the measure properties panel is open
- **THEN** it offers no barline-type control, no key-change editor, no time-signature editor, and no multi-rest collapse command

### Requirement: Context menu offers a second path to the panel

The measure context menu SHALL gain a **"Measure properties…"** entry as its **last** item. Choosing
it SHALL open the same panel, for the right-clicked measure, that a barline click opens.

#### Scenario: Context menu opens the measure panel

- **WHEN** the user right-clicks bar 12 and chooses "Measure properties…"
- **THEN** the measure properties panel opens showing bar 12, identically to clicking bar 12's closing barline

#### Scenario: Entry is the last item in the menu

- **WHEN** the measure context menu is opened
- **THEN** "Measure properties…" appears after all existing entries

### Requirement: Measure selection is transient and clears predictably

The selected-measure state SHALL be transient editor state, outside the undo history — selecting a
measure SHALL create no undo entry, while any edit made from the panel SHALL be undoable in the
ordinary way.

The selection SHALL be cleared by `Escape`, by any cursor move, by a selection change, by a mode
change, and by a click on dead space, mirroring how the selected-slur state already behaves.

#### Scenario: Selecting a measure creates no undo entry

- **WHEN** the user clicks a barline and then presses undo
- **THEN** the undo applies to the last score change, not to the measure selection

#### Scenario: Escape clears the measure selection

- **WHEN** a measure is selected and the user presses `Escape`
- **THEN** the measure selection is cleared and the panel leaves its measure context

#### Scenario: Panel edits are undoable

- **WHEN** the user places a navigation mark from the panel and then presses undo
- **THEN** the navigation annotation is removed
