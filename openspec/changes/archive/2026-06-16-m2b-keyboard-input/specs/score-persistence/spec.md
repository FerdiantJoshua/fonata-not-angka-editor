## ADDED Requirements

### Requirement: Debounced localStorage auto-save

The editor SHALL persist the current `score` to localStorage automatically on every change, debounced by 2 seconds (spec §3.18, §4.6). Only the `score` slice is persisted — `editorState` and `uiState` are not. A burst of rapid edits SHALL result in a single write after activity settles.

#### Scenario: Edit triggers a debounced save

- **WHEN** the user makes a score change and then makes no further change for 2 seconds
- **THEN** the score is written to localStorage exactly once

#### Scenario: Rapid edits coalesce into one write

- **WHEN** the user makes several score changes within a 2-second window
- **THEN** only one localStorage write occurs, after the last change plus the debounce interval

### Requirement: Hydration on load

On application start, the editor SHALL attempt to load a previously saved `score` from localStorage and use it as the initial store value. If no saved score exists or it fails to parse, the editor SHALL fall back to the default starting score.

#### Scenario: Restores a saved score

- **WHEN** the app starts and a valid saved score exists in localStorage
- **THEN** the store initializes with that saved score and the canvas renders it

#### Scenario: Falls back when nothing is saved

- **WHEN** the app starts and no saved score (or an unparseable one) exists in localStorage
- **THEN** the store initializes with the default score without error
