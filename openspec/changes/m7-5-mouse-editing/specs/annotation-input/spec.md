# Delta Spec: annotation-input

## ADDED Requirements

### Requirement: Mouse selects and edits existing annotations only
Clicking a rendered annotation glyph SHALL select it (`selectedAnnotationId`) and enter annotation mode with the annotation cursor at its slot and band. Mouse interaction SHALL NOT create annotations: annotation bands reserve no vertical space when unpopulated, so there is no reliable empty-band click target — creation remains keyboard-first (`Ctrl+Alt+K` + toolbar palette / panel editor). This supersedes the pre-M5 product-spec wording "Click in annotation zone: place an annotation" (§5.2), which is rewritten in the v21 refinement.

#### Scenario: Click-select an annotation
- **WHEN** the user clicks a `cresc.` text annotation in the Alto band
- **THEN** the editor enters annotation mode with that annotation selected and the right panel shows its editor form

#### Scenario: No click-to-create
- **WHEN** the user clicks empty space where an annotation band would appear if populated
- **THEN** no annotation is created; the click resolves to the underlying region (note slot, empty measure space, or dead space)

### Requirement: Drag re-anchors an annotation by slot and band
Dragging an annotation glyph (pointer movement beyond a ~4px threshold from pointerdown; below the threshold the gesture is a click-select) SHALL re-anchor it on drop:
- Horizontally: snapped to the slot grid — the slot whose x-range contains the drop point (the mouse twin of `←`/`→` re-anchoring). Free-pixel `xOffset` positioning remains out of scope for v1.
- Vertically: the drop y selects the band — the system band or a part's band — the mouse twin of `↑`/`↓` re-banding.
- The re-anchor SHALL be one undo step, applied on drop only; during the drag a transient ghost follows the pointer without reflowing the layout. `Escape` or dropping on dead space cancels.

#### Scenario: Drag to a new slot in the same band
- **WHEN** the user drags a dynamic mark two slots to the right within its part band and releases
- **THEN** the annotation is anchored to the slot under the drop point, in one undo step

#### Scenario: Drag from part band to system band
- **WHEN** the user drags a text annotation upward and drops it at the system band's height
- **THEN** the annotation becomes a system annotation (`partId: null`) at the slot under the drop x

#### Scenario: Cancelled drag
- **WHEN** the user starts dragging an annotation and presses `Escape` before releasing
- **THEN** the annotation keeps its original anchor and no undo entry is created
