## ADDED Requirements

### Requirement: Slur direction mutation — setSlurDirection

A pure mutation SHALL set a slur's direction: given a score, a slur id, and a direction, it returns
a new score in which that slur's `direction` is the given value and everything else is unchanged.

The mutation SHALL preserve the slur's `id`, `partId`, `startNoteId`, and `endNoteId`. It SHALL be a
no-op returning the score unchanged when no slur matches the id. It SHALL NOT update editor state.

#### Scenario: Direction is set

- **WHEN** the mutation is called with an existing slur id and `"below"`
- **THEN** the returned score has that slur with `direction: "below"` and no other change

#### Scenario: Identity is preserved

- **WHEN** a slur's direction is set
- **THEN** its `id`, `partId`, `startNoteId`, and `endNoteId` are unchanged

#### Scenario: Unknown slur id is a no-op

- **WHEN** the mutation is called with an id that matches no slur
- **THEN** the same score is returned unchanged

## MODIFIED Requirements

### Requirement: Measure-level mutations

- `insertMeasureAfterCursor` SHALL insert a new pre-populated measure after the cursor's measure and place the cursor at its first note (`Ctrl+Enter`).
- `deleteMeasureAtCursor` SHALL remove the cursor's measure and place the cursor on a valid neighboring position (`Ctrl+Backspace`); a confirmation is required when the measure is non-empty (contains any non-rest note).
- `deleteMeasureAtCursor` SHALL keep index-anchored score data consistent with the shortened measure array, symmetric with the insert path's index shifting:
  - Every `Score.lineBreaks` entry greater than the deleted measure index SHALL be decremented by one; an entry equal to the deleted index SHALL be removed.
  - Every `Annotation.measureIndex` greater than the deleted measure index SHALL be decremented by one; an annotation whose `measureIndex` equals the deleted index SHALL be removed (its anchor measure no longer exists).
  - Every slur, **point** annotation, and lyric syllable referencing a note ID belonging to the deleted measure (in any part) SHALL be detached, leaving no orphaned references in the model.
  - A **span** annotation (one with a non-null `endNoteId`) SHALL instead be **clamped** rather than
    detached, so a span survives a trim at either of its ends:
    - When only its end anchor is deleted, `endNoteId` SHALL move to the last surviving note within
      the original span.
    - When only its start anchor is deleted, `noteId` SHALL move to the first surviving note within
      the original span.
    - When every note the span covered is deleted, the annotation SHALL be removed, since there is
      nothing left to anchor to.

  Clamping rather than deleting is deliberate: losing a hairpin because a bar at one end of it was
  trimmed is surprising, and the user's intent — an expression mark over this passage — survives the
  edit even when one endpoint does not.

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

- **WHEN** a slur endpoint, a note-anchored point annotation, or a lyric syllable references a note inside the deleted measure
- **THEN** that slur, annotation, or syllable entry is removed from the score along with the measure, leaving no orphaned note-ID references

#### Scenario: Span annotation clamps when its end is deleted

- **WHEN** a span annotation covers notes across bars 4 through 7 and bar 7 is deleted
- **THEN** the annotation survives with its `endNoteId` moved to the last surviving note of the original span, and its start anchor unchanged

#### Scenario: Span annotation clamps when its start is deleted

- **WHEN** a span annotation covers notes across bars 4 through 7 and bar 4 is deleted
- **THEN** the annotation survives with its `noteId` moved to the first surviving note of the original span, and its end anchor unchanged

#### Scenario: Span annotation is removed when fully deleted

- **WHEN** every note a span annotation covered is deleted
- **THEN** the annotation is removed from the score, leaving no orphaned note-ID references
