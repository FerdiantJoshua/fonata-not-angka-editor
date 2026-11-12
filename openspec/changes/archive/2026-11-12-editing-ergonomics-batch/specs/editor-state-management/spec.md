# Spec Delta

## ADDED Requirements

### Requirement: Toolbar mode buttons

The toolbar SHALL show four mode buttons — Select, Input, Annotation, Lyrics — with the current mode shown as pressed. They replace the read-only mode indicator. A button SHALL produce the same state as that mode's keyboard entry, through the same shared logic. That includes cursor placement, verse creation, the annotation band, and the panel. Clicking a button SHALL NOT move keyboard focus off the score, so arrow keys keep driving the score cursor.

#### Scenario: Button and keyboard agree

- **WHEN** the same editor state is switched to annotation mode once with the toolbar button and once with `Ctrl+Alt+K`
- **THEN** both produce identical editor state, UI state and score

#### Scenario: Leaving lyrics mode by button keeps the draft

- **WHEN** the user has typed `"glo"` in lyrics mode and clicks the Select button
- **THEN** `"glo"` is committed to the active verse before the mode changes, exactly as `Escape` would commit it

#### Scenario: Entering lyrics mode by button creates verse 1

- **WHEN** the active part has no verses and the user clicks the Lyrics button
- **THEN** verse 1 is created and the lyric cursor sits at the note cursor's position

#### Scenario: Arrow keys still move the score cursor after a click

- **WHEN** the user clicks the Input button and then presses `→`
- **THEN** the score cursor moves one slot and the mode buttons do not change
