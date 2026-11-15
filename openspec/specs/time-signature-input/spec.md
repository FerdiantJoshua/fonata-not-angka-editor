# time-signature-input Specification

## Purpose
TBD - created by archiving change post-m7-5-fixes-and-adjustments. Update Purpose after archive.

## Requirements

### Requirement: Time signature change mutation writes the measure field across all parts

A pure mutation `setMeasureTimeSignatureChange(score, measureIndex, timeSignature | null)` SHALL write (or clear, when `null`) `Measure.timeSignatureChange` at the given measure index across EVERY part (measures are mirrored across parts), and SHALL never touch `score.annotations` or any note content. Existing notes in and after the re-metered measures are NOT reflowed or re-barred; measures whose tick sums no longer match their effective time signature are flagged by the existing measure-validation capability and remain fully editable. The mutation is one undo step.

#### Scenario: Set a change

- **WHEN** `setMeasureTimeSignatureChange(score, 10, { numerator: 3, denominator: 4 })` is applied to a 4-part score
- **THEN** measure 10 of all 4 parts carries the change, and note content everywhere is byte-identical to before

#### Scenario: Clear a change

- **WHEN** the mutation is called with `null` on a measure that carries a change
- **THEN** `timeSignatureChange` becomes `null` on that measure in every part, and following measures fall back to the previous effective time signature

#### Scenario: Content mismatch is flagged, not blocked

- **WHEN** a 4/4 measure full of notes receives a `timeSignatureChange` to 3/4
- **THEN** the mutation succeeds and the measure is flagged by the existing invalid-measure validation (orange border), staying editable

### Requirement: Time signature dialog

A time signature dialog (structural twin of the key-change dialog) SHALL be opened via `Ctrl+Shift+K` (captured with `preventDefault`; inactive in lyrics mode) at the cursor's measure, and via any future UI affordances that set the same `UiState` fields. `UiState` SHALL gain `timeSignatureDialogOpen: boolean` and `timeSignatureMeasureIndex: number`. The dialog SHALL offer numerator and denominator selection (numerator at least 2–12; denominator 2, 4, 8), an Apply action calling `setMeasureTimeSignatureChange`, and — when the target measure already carries a change — a Remove action clearing it. The binding is provisional (the preferred `Ctrl+T` is browser-reserved for new-tab and cannot be captured).

#### Scenario: Open, apply

- **WHEN** the user presses `Ctrl+Shift+K` with the cursor in measure 10, selects 3/4, and applies
- **THEN** the dialog closes and measure 10 carries `timeSignatureChange: { numerator: 3, denominator: 4 }` in every part (one undo step)

#### Scenario: Remove an existing change

- **WHEN** the user opens the dialog on a measure that already carries a change and chooses Remove
- **THEN** the change is cleared across all parts and the meter label disappears

#### Scenario: Inactive in lyrics mode

- **WHEN** the editor is in lyrics mode and the user presses `Ctrl+Shift+K`
- **THEN** the dialog does not open (the keystroke is handled by lyrics input rules)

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
