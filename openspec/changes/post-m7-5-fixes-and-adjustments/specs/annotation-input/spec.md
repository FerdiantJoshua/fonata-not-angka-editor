# annotation-input — Delta

## MODIFIED Requirements

### Requirement: Annotation selection and deletion

The currently selected annotation SHALL be tracked in `editorState.selectedAnnotationId`. In
`annotation` mode, navigating onto a slot that has an annotation SHALL select it. Pressing
`Delete` or `Backspace` SHALL remove the selected annotation from `score.annotations`. After
the deletion, the handler SHALL re-resolve the current slot and band against the post-delete
score: if one or more annotations remain at that slot/band, the top-of-stack member (the last
matching entry in `score.annotations`) SHALL become the new `selectedAnnotationId`; only when
none remain does `selectedAnnotationId` become `null`.

#### Scenario: Delete the selected annotation

- **WHEN** an annotation is selected, it is the only annotation at its slot/band, and the user presses `Delete`
- **THEN** that annotation is removed from `score.annotations` and `selectedAnnotationId` becomes `null`

#### Scenario: Delete from a stack auto-selects the next member

- **WHEN** two annotations are stacked at the same slot/band, the selected one is deleted
- **THEN** the remaining annotation at that slot/band is selected immediately, so a second `Delete` removes it without any cursor movement

## ADDED Requirements

### Requirement: Annotation stack cycling via Alt+Arrow

In `annotation` mode, `Alt+↑` and `Alt+↓` SHALL cycle `selectedAnnotationId` through the
co-located annotations at the current slot and band (same `partId`, `measureIndex`, `noteId`),
in stack order, with wrap-around at both ends. The stack order is the order of appearance in
`score.annotations` (first = rendered closest to the notes). `Alt+↑/↓` SHALL never change the
annotation band — plain `↑/↓` retains its existing band-navigation behavior. When the slot has
zero or one annotation, `Alt+↑/↓` SHALL be a no-op (beyond keeping the single annotation
selected). A supporting accessor SHALL return the ordered annotation list for a slot/band so
the keyboard handler and any future consumer share one definition of stack order.

#### Scenario: Cycle to a non-top stack member

- **WHEN** three annotations are stacked at the current slot, the top one is selected, and the user presses `Alt+↓`
- **THEN** the middle annotation becomes selected (editable in the properties panel and deletable), and the band and cursor position are unchanged

#### Scenario: Wrap-around

- **WHEN** the bottom (closest-to-notes) member of a stack is selected and the user presses `Alt+↓`
- **THEN** the selection wraps to the top-of-stack member

#### Scenario: Plain arrows still navigate bands

- **WHEN** the user presses `↓` without `Alt` while a stacked annotation is selected
- **THEN** the annotation cursor moves to the next band exactly as before this change
