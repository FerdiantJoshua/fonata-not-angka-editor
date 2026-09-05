## ADDED Requirements

### Requirement: Slur direction flip

A selected slur SHALL be flippable between `"above"` and `"below"`. The flip SHALL be available in
two places, both acting on the slur identified by the current slur selection:

- The **properties panel**, when it is showing a selected slur. The panel SHALL offer an explicit
  flip control. This fills the slur panel context, which until now has had a heading but no content.
- The **`x` key**, pressed while a slur is selected.

The flip SHALL be a single undoable score change that rewrites only `Slur.direction`, preserving the
slur's id, part, and both endpoints. There SHALL be no toolbar control for the flip — the panel and
the shortcut are the two intended paths.

The flip SHALL be inert when no slur is selected, so `x` does not interfere with other modes.

#### Scenario: Flip from the properties panel

- **WHEN** an above-facing slur is selected and the user activates the panel's flip control
- **THEN** the slur's `direction` becomes `"below"` and the arc is redrawn beneath the notes

#### Scenario: Flip with the keyboard

- **WHEN** a slur is selected and the user presses `x`
- **THEN** the slur's direction is flipped, identically to using the panel control

#### Scenario: Flip is a single undo step

- **WHEN** the user flips a slur's direction and then presses undo
- **THEN** the slur returns to its previous direction in one step, with its id and endpoints unchanged

#### Scenario: Flip preserves slur identity

- **WHEN** a slur is flipped
- **THEN** its `id`, `partId`, `startNoteId`, and `endNoteId` are unchanged

#### Scenario: `x` with no slur selected does nothing

- **WHEN** no slur is selected and the user presses `x`
- **THEN** no slur changes direction and the keypress does not otherwise alter the score

#### Scenario: No toolbar control for flipping

- **WHEN** a slur is selected
- **THEN** the toolbar offers no flip-direction button; the panel and the `x` key are the only paths
