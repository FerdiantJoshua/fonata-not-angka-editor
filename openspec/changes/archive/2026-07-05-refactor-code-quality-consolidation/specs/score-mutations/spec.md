# score-mutations — delta for refactor-code-quality-consolidation

## MODIFIED Requirements

### Requirement: Measure-level mutations

- `insertMeasureAfterCursor` SHALL insert a new pre-populated measure after the cursor's measure and place the cursor at its first note (`Ctrl+Enter`).
- `deleteMeasureAtCursor` SHALL remove the cursor's measure and place the cursor on a valid neighboring position (`Ctrl+Backspace`); a confirmation is required when the measure is non-empty (contains any non-rest note).
- `deleteMeasureAtCursor` SHALL keep index-anchored score data consistent with the shortened measure array, symmetric with the insert path's index shifting:
  - Every `Score.lineBreaks` entry greater than the deleted measure index SHALL be decremented by one; an entry equal to the deleted index SHALL be removed.
  - Every `Annotation.measureIndex` greater than the deleted measure index SHALL be decremented by one; an annotation whose `measureIndex` equals the deleted index SHALL be removed (its anchor measure no longer exists).
  - Every slur, annotation, and lyric syllable referencing a note ID belonging to the deleted measure (in any part) SHALL be detached, leaving no orphaned references in the model.

#### Scenario: Insert measure after cursor

- **WHEN** `insertMeasureAfterCursor` is called
- **THEN** a new pre-populated measure appears immediately after the current one and the cursor moves to its first note

#### Scenario: Delete non-empty measure requires confirmation

- **WHEN** `deleteMeasureAtCursor` targets a measure containing a non-rest note
- **THEN** the deletion proceeds only after user confirmation

#### Scenario: Deleting a measure shifts later annotation anchors

- **WHEN** an annotation is anchored at `measureIndex: 8` and `deleteMeasureAtCursor` removes measure 5
- **THEN** the annotation's `measureIndex` becomes 7, so annotation-mode slot matching (`findAnnotationAtSlot`) and layout band reservation continue to agree with the annotation's note position

#### Scenario: Deleting a measure shifts later line breaks

- **WHEN** `Score.lineBreaks` contains `[5, 9]` and `deleteMeasureAtCursor` removes measure 5
- **THEN** the resulting `lineBreaks` is `[8]` — the break at the deleted measure is dropped and the later break is decremented

#### Scenario: Deleting a measure detaches references to its notes

- **WHEN** a slur endpoint, a note-anchored annotation, or a lyric syllable references a note inside the deleted measure
- **THEN** that slur, annotation, or syllable entry is removed from the score along with the measure, leaving no orphaned note-ID references
