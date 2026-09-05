## ADDED Requirements

### Requirement: Range selection in annotation mode

`annotation` mode SHALL support building a note range selection with `Shift+←` / `Shift+→`, so a
span annotation can be given both of its endpoints before it is inserted. Until now annotation mode
consumed these keypresses without effect.

The selection SHALL behave exactly as it does in select mode and SHALL be recorded in the same
editor-state fields, so the existing on-canvas selection highlight applies without a separate
annotation-mode variant. It SHALL stay within one part and one voice, as range selection does
everywhere else.

An unshifted `←` / `→` SHALL continue to move the annotation cursor one slot and SHALL collapse any
active range, matching select mode. The shifted and unshifted arrows SHALL walk the **same** ordered
slot sequence, so a range built with `Shift` covers exactly the slots the plain arrows visit.

`Escape` SHALL clear an active range selection before it exits annotation mode, so the first press
tidies the selection and a second press leaves the mode.

#### Scenario: Shift+arrow builds a range in annotation mode

- **WHEN** the user is in annotation mode and presses `Shift+→` twice
- **THEN** a range selection covering three consecutive slots is active, in the same editor-state fields select mode uses

#### Scenario: Selected range is visible

- **WHEN** a range selection is active in annotation mode
- **THEN** the canvas shows the same selection highlight it shows for a range built in select mode

#### Scenario: Plain arrow collapses the range

- **WHEN** a range selection is active in annotation mode and the user presses `→` without `Shift`
- **THEN** the range collapses and the annotation cursor moves one slot

#### Scenario: Shifted and unshifted arrows agree on the slot sequence

- **WHEN** the user walks five slots with `→` and then repeats the walk with `Shift+→` from the same start
- **THEN** the resulting range covers exactly the slots the unshifted walk visited

#### Scenario: Range selection stays within one part

- **WHEN** a range selection is being extended and the extension would cross into another part
- **THEN** the selection does not cross; it stays within the anchor's part and voice

#### Scenario: Escape clears the range before leaving the mode

- **WHEN** a range selection is active in annotation mode and the user presses `Escape`
- **THEN** the range is cleared and the editor remains in annotation mode; a second `Escape` returns to select mode

## MODIFIED Requirements

### Requirement: Annotation selection and deletion

The currently selected annotation SHALL be tracked in `editorState.selectedAnnotationId`. In
`annotation` mode, navigating onto a slot that has an annotation SHALL select it. Pressing
`Delete` or `Backspace` SHALL remove the selected annotation from `score.annotations`. After
the deletion, the handler SHALL re-resolve the current slot and band against the post-delete
score: if one or more annotations remain at that slot/band, the top-of-stack member (the last
matching entry in `score.annotations`) SHALL become the new `selectedAnnotationId`; only when
none remain does `selectedAnnotationId` become `null`.

When a range selection is **also** active — which is now possible, since annotation mode supports
`Shift+←/→` — the delete SHALL resolve **annotation-first**: the selected annotation is removed and
the range selection is left untouched. A range in annotation mode exists only to supply endpoints
for a span annotation, so it SHALL never be interpreted as a delete target. When no annotation is
selected, `Delete` SHALL do nothing rather than falling through to a note-deleting path.

#### Scenario: Delete the selected annotation

- **WHEN** an annotation is selected, it is the only annotation at its slot/band, and the user presses `Delete`
- **THEN** that annotation is removed from `score.annotations` and `selectedAnnotationId` becomes `null`

#### Scenario: Delete from a stack auto-selects the next member

- **WHEN** two annotations are stacked at the same slot/band, the selected one is deleted
- **THEN** the remaining annotation at that slot/band is selected immediately, so a second `Delete` removes it without any cursor movement

#### Scenario: Annotation wins over an active range selection

- **WHEN** both an annotation and a note range are selected in annotation mode and the user presses `Delete`
- **THEN** the annotation is removed and the notes in the range are left untouched

#### Scenario: Delete with a range but no annotation is inert

- **WHEN** a range selection is active in annotation mode, no annotation is selected, and the user presses `Delete`
- **THEN** nothing is removed and the score is unchanged
