# score-persistence Specification

## Purpose
Specifies debounced localStorage auto-save and hydration-on-load for the current score.

## Requirements

### Requirement: Debounced localStorage auto-save

The editor SHALL persist the current `score` to localStorage automatically on every change, debounced by 2 seconds (spec §3.18, §4.6). Only the `score` slice is persisted — `editorState` and `uiState` are not. A burst of rapid edits SHALL result in a single write after activity settles.

#### Scenario: Edit triggers a debounced save

- **WHEN** the user makes a score change and then makes no further change for 2 seconds
- **THEN** the score is written to localStorage exactly once

#### Scenario: Rapid edits coalesce into one write

- **WHEN** the user makes several score changes within a 2-second window
- **THEN** only one localStorage write occurs, after the last change plus the debounce interval

### Requirement: Hydration on load

On application start, the editor SHALL attempt to load a previously saved `score` from localStorage and use it as the initial store value. If no saved score exists, the editor SHALL fall back to the default starting score.

Hydration SHALL run through the same parse, shape-recognition, version-gate and validation pipeline as opening a file (see the `file-io` capability), so that a score entering the application from browser storage and a score entering from disk are subject to identical treatment and cannot diverge in behaviour.

When the stored content fails that pipeline, hydration SHALL NOT resolve the outcome silently, because a silent fallback lets the next autosave overwrite the user's only copy:

- A **hard failure** — content that cannot be read as a score at all — SHALL start the editor on the default starting score and open the saved-score recovery dialog (see "Saved-score recovery dialog").
- A **soft failure** — content that parses but violates the score schema — SHALL load the partly valid score and open the same recovery dialog, with the extra choice to keep editing it.
- Legacy shapes accepted on file open, including the bare-score shape and a legacy string `Measure.keyChange`, SHALL be accepted here identically.

#### Scenario: Restores a saved score

- **WHEN** the app starts and a valid saved score exists in localStorage
- **THEN** the store initializes with that saved score and the canvas renders it

#### Scenario: Falls back when nothing is saved

- **WHEN** the app starts and no saved score exists in localStorage
- **THEN** the store initializes with the default score without error and no dialog opens

#### Scenario: Hydration applies migrations

- **WHEN** the app starts and the stored score is at an older format version with a migration path
- **THEN** the migrations are applied and the store initializes with the score at the current version

#### Scenario: Unparseable saved score opens the recovery dialog

- **WHEN** the app starts and the stored content is a hard failure (for example, not valid JSON)
- **THEN** the editor shows the default score behind the recovery dialog
- **AND** the stored content has not been overwritten

#### Scenario: Hydration does not block on a schema violation

- **WHEN** the app starts and the stored score parses but violates the score schema
- **THEN** the partly valid score is loaded behind the recovery dialog
- **AND** the dialog offers "Keep editing", so the user can carry on editing that score with a single choice instead of losing it

#### Scenario: Hydration and file open agree

- **WHEN** the same score content is loaded once from localStorage and once from a file
- **THEN** both produce the same resulting `Score`

### Requirement: Autosave stamps the current format version

Every autosave SHALL write the score with the application's current format version, so that a score edited under a newer version of the editor is not later mistaken for an older one on hydration.

#### Scenario: Version is stamped on autosave

- **WHEN** a score loaded from an older format version is edited and autosaved
- **THEN** the stored score carries the current format version

#### Scenario: Autosave remains debounced

- **WHEN** version stamping is in effect
- **THEN** the existing 2-second debounce and single-write coalescing behaviour is unchanged

### Requirement: Raw data is backed up before recovery

When hydration hits a hard or soft failure, the editor SHALL copy the exact stored string to a separate recovery storage key before anything else can write to storage. The recovery key SHALL NOT be cleared by any choice in the recovery dialog. It is replaced only by the next failed hydration.

#### Scenario: Backup exists before the dialog appears

- **WHEN** hydration fails, either hard or soft
- **THEN** the recovery key holds the exact stored string by the time the recovery dialog is visible

#### Scenario: Backup survives a reset

- **WHEN** the user chooses "Start a new score" in the recovery dialog
- **THEN** the recovery key still holds the original stored string

### Requirement: Autosave pauses until recovery is resolved

While the recovery dialog is unresolved, autosave SHALL NOT write the score to localStorage. This applies to every store change, including cursor and UI-state changes. Autosave SHALL resume only after the user picks "Start a new score" or "Keep editing".

#### Scenario: Interaction during recovery does not overwrite storage

- **WHEN** the recovery dialog is open and more than 2 seconds pass after any store change
- **THEN** the original stored content in the main storage key is unchanged

#### Scenario: Autosave resumes after a choice

- **WHEN** the user picks "Start a new score" or "Keep editing" and then edits the score
- **THEN** the debounced autosave writes the score as usual

### Requirement: Saved-score recovery dialog

On a hydration failure the editor SHALL show a blocking dialog that explains the saved score could not be fully loaded and states the reason. It SHALL offer:

- **Download raw data**: saves the exact stored string as a `.json` file and keeps the dialog open.
- **Start a new score**: replaces the current score with a new empty score and closes the dialog.
- **Keep editing**: offered only for a soft failure. Keeps the partly valid score and closes the dialog.

The dialog SHALL NOT be dismissible by Escape or by clicking outside it.

#### Scenario: Hard failure offers two choices

- **WHEN** the recovery dialog opens for a hard failure
- **THEN** it offers "Download raw data" and "Start a new score", and not "Keep editing"

#### Scenario: Soft failure offers three choices

- **WHEN** the recovery dialog opens for a soft failure
- **THEN** it offers "Download raw data", "Start a new score" and "Keep editing"

#### Scenario: Download keeps the dialog open

- **WHEN** the user clicks "Download raw data"
- **THEN** a `.json` file containing the exact stored string is downloaded
- **AND** the dialog stays open so the user can still choose how to continue

#### Scenario: Dialog cannot be dismissed without a choice

- **WHEN** the recovery dialog is open and the user presses Escape or clicks outside it
- **THEN** the dialog stays open
