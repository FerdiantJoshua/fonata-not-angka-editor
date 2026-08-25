# mouse-editing — Delta Spec

## ADDED Requirements

### Requirement: Annotation drag works across a page boundary

Dragging an annotation to re-anchor it SHALL work when the drag begins on one page and ends on another.

Throughout such a drag:

- The drop target SHALL be resolved from the pointer's true position, not from the page where the drag started.
- The drag ghost SHALL remain visible for the whole drag, including while the pointer is over a page other than the one the drag began on.
- Cancelling the drag SHALL leave the annotation unmoved, as it does within a single page.

#### Scenario: Dragging an annotation to the next page re-anchors it there

- **WHEN** the user drags an annotation from a measure on page 1 to a measure on page 2 and releases
- **THEN** the annotation is re-anchored to the measure under the pointer on page 2

#### Scenario: The ghost stays visible across the boundary

- **WHEN** the pointer crosses from one page to the next during an annotation drag
- **THEN** the drag ghost continues to follow the pointer and does not disappear

#### Scenario: Cancelling a cross-page drag changes nothing

- **WHEN** the user drags an annotation onto another page and cancels with Escape
- **THEN** the annotation stays where it was and no mutation is recorded

#### Scenario: Below-threshold press still selects

- **WHEN** the user presses an annotation and releases without exceeding the drag threshold
- **THEN** the annotation is selected, exactly as before pagination

#### Scenario: Same-page drag is unchanged

- **WHEN** an annotation is dragged within a single page
- **THEN** the behaviour is identical to the pre-pagination behaviour
