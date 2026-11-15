# Spec Delta

## ADDED Requirements

### Requirement: Shortcuts reference has a Modes section

The shortcuts reference SHALL show one **Modes** section before every other section. It SHALL have one row per editor mode: Select, Input, Lyrics and Annotation. Each row SHALL show:

- the keys that enter the mode
- the keys that leave it
- a short phrase saying what the mode is for
- which section of the reference to read for that mode's keys

Activating a row SHALL bring that section into view. Mode-entry and mode-exit bindings SHALL be listed in the Modes section and SHALL NOT be repeated in other groups, except in the Essentials group.

#### Scenario: All four modes in one place

- **WHEN** the user opens the shortcuts reference
- **THEN** the first section is "Modes" with rows for Select, Input, Lyrics and Annotation
- **AND** each row shows its enter keys and its leave keys

#### Scenario: Mode keys are not scattered

- **WHEN** the user reads the Navigation, Lyrics and Annotations groups
- **THEN** none of them lists a binding whose only effect is entering or leaving a mode

#### Scenario: Row leads to the mode's keys

- **WHEN** the user activates the Lyrics row
- **THEN** the Lyrics section scrolls into view

### Requirement: Shortcut sections show the modes they apply to

Each section of the shortcuts reference below Modes SHALL show a label for every mode its bindings work in. The labels SHALL use the same mode names as the Modes section.

#### Scenario: Lyrics section is labelled

- **WHEN** the user looks at the Lyrics section heading
- **THEN** it carries a "Lyrics" mode label and no other mode label

#### Scenario: Shared section shows several modes

- **WHEN** a section's bindings work in both Select and Input mode
- **THEN** its heading carries both labels

### Requirement: Shortcuts reference lists annotation-mode keys and cue syntax

The shortcuts reference SHALL list the annotation-mode keys: moving the annotation cursor between slots and between bands, removing the selected annotation, and the stack-cycling keys. It SHALL also list the modulation cue syntax (`5/`, `5\`, `5.`, `.5`) with what each draws, marked as text typed into a modulation cue and not as a key binding.

#### Scenario: Annotation-mode keys are present

- **WHEN** the user reads the section labelled for Annotation mode
- **THEN** it lists the arrow keys for slots and bands, and `Delete` for removing the selected annotation

#### Scenario: Cue syntax is documented

- **WHEN** the user reads the annotation section
- **THEN** it shows that `5/` draws a sharp stroke, `5\` a flat stroke, `5.` a dot above and `.5` a dot below, inside a modulation cue
