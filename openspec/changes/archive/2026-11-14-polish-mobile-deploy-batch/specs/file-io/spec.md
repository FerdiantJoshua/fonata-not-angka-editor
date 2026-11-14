# Spec Delta

## ADDED Requirements

### Requirement: Unsaved changes guard page unload

While the score has unsaved changes, the editor SHALL ask the browser to confirm before the page unloads, whether through tab close, window close, browser exit, reload or navigation away. The browser's own generic confirmation SHALL be used, because browsers do not allow custom text. When there are no unsaved changes, the page SHALL unload without any prompt.

This guard is best effort. Browsers that ignore the unload confirmation, such as some mobile browsers, are an accepted limitation.

#### Scenario: Closing with unsaved changes asks first

- **WHEN** the score has unsaved changes and the user closes the tab
- **THEN** the browser shows its leave-page confirmation before closing

#### Scenario: Cancelling keeps the editor open

- **WHEN** the leave-page confirmation is shown and the user cancels
- **THEN** the editor stays open with the score and its unsaved state unchanged

#### Scenario: No prompt after saving

- **WHEN** the user saves the score and then closes the tab without further edits
- **THEN** the tab closes with no confirmation

#### Scenario: No prompt on a clean start

- **WHEN** the app has just loaded and no edit has been made
- **THEN** closing the tab shows no confirmation
