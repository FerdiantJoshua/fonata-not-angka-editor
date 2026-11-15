# annotation-input Specification

## Purpose
TBD - created by archiving change m5-dynamics-annotations. Update Purpose after archive.

## Requirements

### Requirement: Annotation mode entry and exit

The editor SHALL provide a dedicated `annotation` editor mode for keyboard-first creation and
editing of dynamics and text annotations. Pressing `Ctrl+Alt+K` SHALL enter `annotation` mode.
Entry SHALL be contextual: the annotation cursor begins at the slot under the current note
cursor (`cursorPosition`) in the active part's annotation band, NOT at the start of the score.
If there is no current cursor, the annotation cursor SHALL begin at the first slot of the active
part in the first row.

Pressing `Enter` or `Escape` SHALL exit `annotation` mode and return to `select` mode. On exit,
any annotation being edited SHALL be committed (no draft is discarded).

#### Scenario: Enter annotation mode at the current cursor

- **WHEN** the editor is in `select` or `input` mode with the cursor on a note in the Soprano part and the user presses `Ctrl+Alt+K`
- **THEN** `editorState.mode` becomes `"annotation"` and the annotation cursor is positioned at the slot under that note in the Soprano annotation band

#### Scenario: Exit annotation mode

- **WHEN** the editor is in `annotation` mode and the user presses `Enter` or `Escape`
- **THEN** `editorState.mode` becomes `"select"`

### Requirement: Annotation cursor band navigation

In `annotation` mode the cursor SHALL navigate between annotation slots and bands:

- `←` / `→` SHALL move the annotation cursor to the previous / next slot within the current band, following the same ordered slot sequence used for note/lyric navigation (including rests).
- `↑` / `↓` SHALL move the cursor between bands: the full-width **system band** (which sets `partId: null`) and each visible part's **per-part band** (which sets that part's `partId`).

The band the cursor occupies SHALL determine the `partId` written on any annotation created at that
position. There SHALL be no separate "span all parts" toggle — moving into the system band IS the
mechanism for creating `partId: null` annotations.

The annotation cursor SHALL be positioned on the fly (computed each render): the system-band cursor
at the row top, a part-band cursor just above that part's note content. It SHALL NOT reserve any
vertical space — entering or exiting `annotation` mode SHALL NOT reflow the score or change
pagination (vertical space is reserved only when a real annotation exists; see the score-renderer
layout requirement). Because the empty system band and the empty top-part band share the same y,
the cursor SHALL make its current target unambiguous (see the annotation-renderer cursor
requirement: full-width form + `ALL` label for the system band; localized caret + part label for a
part band), so the user can always tell which `partId` will be written.

#### Scenario: Horizontal navigation moves between slots

- **WHEN** the annotation cursor is on the first slot of a measure and the user presses `→`
- **THEN** the cursor advances to the next slot in that band

#### Scenario: Vertical navigation moves into the system band

- **WHEN** the annotation cursor is in the Soprano per-part band and the user presses `↑` to reach the system band
- **THEN** annotations created at the cursor are stored with `partId: null`

#### Scenario: Per-part band sets the part id

- **WHEN** the annotation cursor is in the Alto per-part band and the user creates an annotation
- **THEN** the annotation is stored with `partId` equal to the Alto part's id

#### Scenario: Entering annotation mode does not reflow the score

- **WHEN** the user enters `annotation` mode in a row whose top part has no annotations yet
- **THEN** no vertical space is reserved for the empty bands and the row positions (and pagination) are identical to before entering the mode

#### Scenario: Cursor target is unambiguous when system and top-part bands overlap

- **WHEN** the top part has no annotations and the user toggles the cursor between the system band and the top part's band with `↑` / `↓`
- **THEN** the cursor's form and label change (full-width `ALL` vs localized part caret) even though its y is unchanged, so the target `partId` is always clear

### Requirement: Dynamic placement via palette

The system SHALL let the user place a dynamic while in `annotation` mode by selecting a value from
the toolbar palette (`pp`, `p`, `mp`, `mf`, `f`, `ff`, `sfz`). Selecting a value SHALL create a
`dynamic` annotation at the cursor slot, anchored by the slot's `measureIndex` and `noteId`, with
`partId` derived from the current band. If a `dynamic` annotation already exists at that slot for
that `partId`, selecting a palette value SHALL replace its `value` rather than create a duplicate.

#### Scenario: Place a dynamic at the cursor

- **WHEN** the annotation cursor is on a note slot in the Soprano band and the user clicks `mf` in the dynamics palette
- **THEN** `score.annotations` gains `{ type: "dynamic", value: "mf", partId: <soprano>, measureIndex, noteId }`

#### Scenario: Replacing an existing dynamic

- **WHEN** a `p` dynamic already exists at the cursor slot and the user selects `f`
- **THEN** the existing annotation's `value` becomes `"f"` and no second dynamic annotation is created at that slot

### Requirement: Text annotation creation and editing

While in `annotation` mode, the user SHALL be able to create and edit `text`, `modulationCue`,
and `tempoChange` annotations. The value SHALL be entered in the right panel's `annotation`
context (a text field plus presets `cresc.`, `decresc.`, `a tempo`, `rit.`, `unis.`, `div.`), with
an italic toggle bound to `Annotation.italic`. The annotation is anchored at the cursor slot with
`partId` derived from the current band. A `tempoChange` annotation stores the bare tempo text in
`value` (e.g. `"120"`); the `♩=` prefix is added by the renderer, not stored.

#### Scenario: Create a text annotation from a preset

- **WHEN** the annotation cursor is in the system band and the user selects the `rit.` preset in the right panel
- **THEN** `score.annotations` gains `{ type: "text", value: "rit.", partId: null, measureIndex, noteId }`

#### Scenario: Edit an annotation's value and italic

- **WHEN** a selected `text` annotation's value is changed to `cresc.` and italic is toggled on
- **THEN** the annotation's `value` becomes `"cresc."` and `italic` becomes `true`

#### Scenario: tempoChange stores bare text

- **WHEN** the user enters `120` for a `tempoChange` annotation
- **THEN** `score.annotations` stores `value: "120"` (without the `♩=` prefix)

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

### Requirement: Key change dialog writes the measure field

A key change SHALL be created or edited via a dialog opened with `Ctrl+K`. The dialog SHALL offer
a combined key + `tonicMode` selector and SHALL write the resulting key name to
`Measure.keyChange` of the measure at the cursor — NOT to `score.annotations`. The `Ctrl+K`
binding SHALL call `preventDefault()` to override the browser's default behavior; the binding is
provisional and may be rebound later.

#### Scenario: Set a key change at a measure

- **WHEN** the cursor is at measure index 9 and the user presses `Ctrl+K`, selects `Db`, and confirms
- **THEN** `score.parts[*].measures[9].keyChange` is set to `"Db"` and no `keyChange` annotation is created

#### Scenario: Key change is not an annotation

- **WHEN** any key change is set
- **THEN** it is stored only on `Measure.keyChange` and `score.annotations` contains no entry representing it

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

### Requirement: Key change dialog sets the label style

The key change dialog SHALL offer an Italic toggle and a Bold toggle for that change's label. When the dialog opens on a measure that already has a key change, the toggles SHALL show that change's style. For a new key change they SHALL start at the default: italic on, bold off. Applying SHALL store both values on the key change, in the same undo step as the key itself.

#### Scenario: New key change starts at the default style

- **WHEN** the user opens the key change dialog on a measure without a key change
- **THEN** Italic is on and Bold is off

#### Scenario: Style is stored with the change

- **WHEN** the user turns Bold on, turns Italic off and applies
- **THEN** the measure's key change carries `italic: false` and `bold: true`
- **AND** one undo removes the whole key change

#### Scenario: Editing shows the stored style

- **WHEN** the user reopens the dialog on a key change stored with `bold: true`
- **THEN** the Bold toggle is on

#### Scenario: Older key change shows the default

- **WHEN** the dialog opens on a key change that has no style values
- **THEN** Italic is on and Bold is off, matching how that label already renders
