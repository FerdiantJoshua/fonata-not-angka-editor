# Spec Delta

## ADDED Requirements

### Requirement: Time signature dialog sets the label style

The time signature dialog SHALL offer an Italic toggle and a Bold toggle for that change's label. When the dialog opens on a measure that already has a time signature change, the toggles SHALL show that change's style. For a new change they SHALL start at the default: italic on, bold on. Applying SHALL store both values on the time signature change, in the same undo step.

#### Scenario: New change starts at the default style

- **WHEN** the user opens the time signature dialog on a measure without a change
- **THEN** Italic is on and Bold is on

#### Scenario: Style is stored with the change

- **WHEN** the user turns Bold off and applies 3/4
- **THEN** the measure's time signature change is 3/4 with `italic: true` and `bold: false`

#### Scenario: Older change shows the default

- **WHEN** the dialog opens on a time signature change that has no style values
- **THEN** Italic is on and Bold is on, matching how that label already renders

### Requirement: Label style does not affect the meter

The style values on a time signature change SHALL NOT change the bar's expected length, overline grouping, or any other meter behaviour. Two changes with the same numerator and denominator SHALL behave as the same meter whatever their style.

#### Scenario: Restyling keeps the bars valid

- **WHEN** the user changes only the Bold toggle on an existing 3/4 change and applies
- **THEN** no bar's length check changes and no notes move
