# Spec Delta

## ADDED Requirements

### Requirement: Key change dialog sets the label style

The key change dialog SHALL offer an Italic toggle and a Bold toggle for that change's label. When the dialog opens on a measure that already has a key change, the toggles SHALL show that change's style. For a new key change they SHALL start at the default: italic on, bold off. Applying SHALL store both values on the key change, in the same undo step as the key itself.

#### Scenario: New key change starts at the default style

- **WHEN** the user opens the key change dialog on a measure without a key change
- **THEN** Italic is on and Bold is off

#### Scenario: Style is stored with the change

- **WHEN** the user turns Bold on, turns Italic off and applies
- **THEN** the measure's key change carries `italic: false` and `bold: true`
- **AND** one undo removes the whole key change

#### Scenario: Editing shows the stored style

- **WHEN** the user reopens the dialog on a key change stored with `bold: true`
- **THEN** the Bold toggle is on

#### Scenario: Older key change shows the default

- **WHEN** the dialog opens on a key change that has no style values
- **THEN** Italic is on and Bold is off, matching how that label already renders
