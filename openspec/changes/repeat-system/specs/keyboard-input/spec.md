## ADDED Requirements

### Requirement: Volta toggle shortcut

`Ctrl+Shift+B` SHALL add or remove a volta bracket, resolving its action through the same shared
resolver the toolbar control uses, so the two can never disagree.

The binding sits in the `Ctrl+Shift` family because that family is this editor's convention for
"act on the current selection or range, and toggle" — it already holds collapse/expand, slur, and
hairpin. `B` stands for bracket. `Ctrl+Shift+V` was rejected despite the better mnemonic: it reads
as a variant of paste, which the editor already binds.

The handler SHALL prevent the browser's default action for this combination.

#### Scenario: Shortcut creates a volta over the selection
- **WHEN** notes spanning measures 5 and 6 are selected and `Ctrl+Shift+B` is pressed
- **THEN** a volta covering measures 5-6 is created

#### Scenario: Shortcut toggles an existing volta off
- **WHEN** the cursor lies inside an existing volta and `Ctrl+Shift+B` is pressed
- **THEN** that volta is removed

#### Scenario: Shortcut is inert with nothing to act on
- **WHEN** there is neither a cursor nor a selection and `Ctrl+Shift+B` is pressed
- **THEN** the score is unchanged

#### Scenario: Browser default is suppressed
- **WHEN** `Ctrl+Shift+B` is pressed while the canvas has focus
- **THEN** the browser's own binding for that combination does not fire

### Requirement: The shortcuts reference matches the implemented bindings

The in-app keyboard shortcuts reference SHALL list every binding the global key handler implements,
and SHALL list none that it does not.

It SHALL be treated as part of the keyboard-input contract rather than as incidental documentation:
a binding added, changed, or removed without updating the reference is an incomplete change.

The reference SHALL be corrected for the following known divergences, each of which currently
misinforms the user:

- Duration keys are documented under a note-value scheme (`Shift+4` quarter, `Shift+8` eighth,
  `Shift+6` sixteenth). The implemented scheme is sequential — `Shift+1` through `Shift+6` map
  whole, half, quarter, eighth, sixteenth, thirtysecond. The reference was never updated when that
  decision landed.
- `Ctrl+N` is listed as New Score but is not handled at all.
- The sustain dot key is described as toggling a dotted note, which contradicts the data model —
  a dot is an independent note, and there is no dotted-note flag.

The reference SHALL additionally cover the bindings it currently omits: the remaining duration keys,
the accidental alternates, the key-change and time-signature-change shortcuts, collapse/expand, the
annotation-mode entry and its stack navigation, the hairpin shortcut, selected-slur direction flip
and removal, part-to-part selection movement, note-mode entry and escape, the redo alternate, the
lyrics-mode melisma and verse-navigation keys, and the volta toggle above.

#### Scenario: Duration keys are documented as implemented
- **WHEN** the user opens the shortcuts reference and reads the duration section
- **THEN** it lists `Shift+1` through `Shift+6` mapped to whole through thirtysecond, matching what the keys actually do

#### Scenario: No unimplemented binding is listed
- **WHEN** every binding in the reference is pressed
- **THEN** each one performs the action the reference describes

#### Scenario: No implemented binding is missing
- **WHEN** the global key handler's bindings are compared against the reference
- **THEN** every binding the handler implements appears in the reference

#### Scenario: Sustain dot is described per the data model
- **WHEN** the user reads the sustain dot entry
- **THEN** it describes inserting an independent dot note, not toggling a dotted-note flag

#### Scenario: Volta shortcut is listed
- **WHEN** the user opens the shortcuts reference
- **THEN** `Ctrl+Shift+B` is listed with its add/remove volta description
