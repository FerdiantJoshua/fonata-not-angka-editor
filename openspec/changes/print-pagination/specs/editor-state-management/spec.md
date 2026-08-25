# editor-state-management — Delta Spec

## ADDED Requirements

### Requirement: View mode is a per-user preference outside the score

The page/pageless view mode SHALL be stored as a per-user setting alongside `zoom` in the user view state persisted to localStorage. It SHALL NOT be part of `Score` and SHALL NOT be written into the `.notangka` file.

The default SHALL be page view. The setting SHALL survive a page reload.

#### Scenario: View mode persists across reloads

- **WHEN** the user switches to pageless view and reloads the application
- **THEN** the editor opens in pageless view

#### Scenario: View mode is absent from the score file

- **WHEN** a score is saved and the file is inspected
- **THEN** it contains no view-mode field

#### Scenario: View mode does not travel with a shared score

- **WHEN** a user opens a score saved by someone who was using a different view mode
- **THEN** the score opens in the opening user's own last-used mode

#### Scenario: Default is page view

- **WHEN** a user opens the editor for the first time
- **THEN** the view mode is page view

#### Scenario: Switching view mode is not undoable

- **WHEN** the user switches view mode and then triggers undo
- **THEN** the view mode is unchanged and the undo applies to the last score edit, because view mode is not part of `score`
