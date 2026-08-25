# score-persistence — Delta Spec

## MODIFIED Requirements

### Requirement: Hydration on load

On application start, the editor SHALL attempt to load a previously saved `score` from localStorage and use it as the initial store value. If no saved score exists or it fails to parse, the editor SHALL fall back to the default starting score.

Hydration SHALL run through the same parse, shape-recognition, version-gate and validation pipeline as opening a file (see the `file-io` capability), so that a score entering the application from browser storage and a score entering from disk are subject to identical treatment and cannot diverge in behaviour.

Because storage content is not user-selected, hydration resolves the pipeline's outcomes without prompting:

- A hard failure SHALL fall back to the default starting score rather than surfacing a blocking error.
- A soft failure — content that parses but violates the score schema — SHALL load anyway, since the alternative is silently discarding the user's only copy of their work. The problem SHALL be surfaced non-blockingly rather than as a modal.
- Legacy shapes accepted on file open, including the bare-score shape and a legacy string `Measure.keyChange`, SHALL be accepted here identically.

#### Scenario: Restores a saved score

- **WHEN** the app starts and a valid saved score exists in localStorage
- **THEN** the store initializes with that saved score and the canvas renders it

#### Scenario: Falls back when nothing is saved

- **WHEN** the app starts and no saved score (or an unparseable one) exists in localStorage
- **THEN** the store initializes with the default score without error

#### Scenario: Hydration applies migrations

- **WHEN** the app starts and the stored score is at an older format version with a migration path
- **THEN** the migrations are applied and the store initializes with the score at the current version

#### Scenario: Hydration does not block on a schema violation

- **WHEN** the app starts and the stored score parses but violates the score schema
- **THEN** the score is loaded anyway and the problem is surfaced without a modal that must be dismissed before editing

#### Scenario: Hydration and file open agree

- **WHEN** the same score content is loaded once from localStorage and once from a file
- **THEN** both produce the same resulting `Score`

## ADDED Requirements

### Requirement: Autosave stamps the current format version

Every autosave SHALL write the score with the application's current format version, so that a score edited under a newer version of the editor is not later mistaken for an older one on hydration.

#### Scenario: Version is stamped on autosave

- **WHEN** a score loaded from an older format version is edited and autosaved
- **THEN** the stored score carries the current format version

#### Scenario: Autosave remains debounced

- **WHEN** version stamping is in effect
- **THEN** the existing 2-second debounce and single-write coalescing behaviour is unchanged
