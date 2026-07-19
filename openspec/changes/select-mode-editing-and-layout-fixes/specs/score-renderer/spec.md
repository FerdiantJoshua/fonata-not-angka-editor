# score-renderer — Delta Spec

## MODIFIED Requirements

### Requirement: Inline key change annotation — modality-aware format

The annotation SHALL use format `(<modeLabel> = <tonic>)` via `formatKeyLabel`, formatted with the key change's **own** `tonicMode` (from the `KeyChange` object on the measure), not `score.tonicMode`. Italic, `fontSize × 0.75`. Position: `measure_x`, `row.partTops[firstPartId] − 4`.

#### Scenario: Key change label is modality-aware
- **WHEN** measure 5 has `keyChange: { key: "Eb", tonicMode: "la" }`
- **THEN** the label above measure 5 reads `(La = C)` (C minor is the relative minor of Eb major), regardless of `score.tonicMode`

#### Scenario: Key change label format matches header format
- **WHEN** both the header and a key-change annotation use the same `tonicMode`
- **THEN** both use the same `<modeLabel>` string for that `tonicMode`

#### Scenario: A localized key change does not relabel the header
- **WHEN** `score.tonicMode` is `"do"` and a mid-score key change carries `tonicMode: "la"`
- **THEN** the header still reads `Do = <tonic>` while only the inline label reads `(La = …)`

## ADDED Requirements

### Requirement: Layout engine — key/meter-change label band

The layout engine SHALL reserve vertical space for inline key-change and time-signature-change labels so they can never overlap note content (overline stacks, tuplet brackets, octave dots):

- The reservation is per row and conditional, following the annotation-band pattern: a row reserves the label band ONLY when at least one measure in that row carries a `keyChange` or a `timeSignatureChange`. Rows without such labels SHALL be pixel-identical to the same layout without this feature.
- One shared band serves both label kinds (key-change and meter-change labels already render side by side on one baseline; a single band height clears both).
- The band height derives from the label font size (`fontSize × KEY_CHANGE_FONT_SCALE`) plus a clearance gap, and is folded into the first part's above-baseline budget the same way the system annotation band is — sitting between the bar-number box row and the system annotation band. When a row has both the label band and system annotations, the system annotation band shifts down below the label band.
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
