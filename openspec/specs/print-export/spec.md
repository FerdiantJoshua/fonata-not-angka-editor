# print-export Specification

## Purpose
Defines how a score reaches paper or PDF through the browser's print pipeline: which interface chrome is suppressed, how the application shell releases its screen-oriented layout so that every page is printable, where the user adjusts page-level settings, and what is deliberately left outside the editor's control.

**Relationship to `print-pagination`.** Page geometry — page size in pixels, millimetre margins converted at the layout boundary, `@page` sizing, one `<svg>` per page, and the guarantee that a system row is never split across a page boundary — is owned entirely by the `print-pagination` capability. This capability does not restate those rules; it depends on them. What belongs here is everything between that paginated canvas and the printed sheet.

## Requirements

### Requirement: Print output contains only the score

When the page is printed, the output SHALL contain the rendered score and nothing else from the application interface.

The following SHALL be absent from printed output:

- the top bar, the toolbar, and any side panels — including their container elements, not merely the controls inside them, so that no empty band or residual border is printed where a hidden control used to sit,
- the editing cursor, the selection highlight, and the active-part indicator,
- the annotation drag ghost, if a drag happens to be in progress,
- any dialog, popover, context menu, dropdown menu (including the top bar's File/Edit/View menus), tooltip or toast that happens to be open, including a modal's backdrop overlay as well as its content — these portal outside the top bar's own container, so hiding the top bar does not hide them on its own,
- screen-only editing affordances such as line-break markers, page-break markers, the page-separation hairline, and the measure-duration validation border (the orange outline flagging a measure with the wrong number of beats),
- part rows whose visibility is off.

The score itself SHALL render identically on screen and in print, preserving the WYSIWYG guarantee: the same layout engine and the same visual output, differing only in what surrounding interface is shown.

#### Scenario: Interface chrome is suppressed

- **WHEN** the user prints
- **THEN** the output shows the score without the top bar, toolbar or side panels

#### Scenario: No residual band where chrome was

- **WHEN** the user prints
- **THEN** no empty strip or leftover border appears where the toolbar or top bar would have been — their containers are hidden, not just their buttons

#### Scenario: Editing affordances are suppressed

- **WHEN** the user prints while a cursor is placed, a range is selected and a part is active
- **THEN** none of the cursor, the selection highlight or the active-part indicator appears in the output

#### Scenario: Transient overlays are suppressed

- **WHEN** a toast, popover or modal dialog is open and the user prints
- **THEN** neither the overlay content nor any backdrop dimming appears in the output

#### Scenario: An open top bar menu is suppressed

- **WHEN** the user opens the File menu and prints (for example, by selecting "Print / Export PDF" itself, or via Ctrl+P while the menu happens to still be open)
- **THEN** the menu's items do not appear in the output

#### Scenario: Hidden parts stay hidden

- **WHEN** a part has visibility off and the user prints
- **THEN** that part's row does not appear in the output

#### Scenario: Print matches screen

- **WHEN** the same score is viewed on screen and printed
- **THEN** note placement, spacing, overlines, slurs, lyrics and annotations are laid out identically

---

### Requirement: The application shell releases its screen layout for print

The editor's on-screen shell is a fixed-height, viewport-filling layout: the outermost container is one viewport tall and the row holding the canvas clips its own overflow, so that only the canvas scrolls. This arrangement is correct on screen and fatal in print — a viewport-height document is one page tall, so every page after the first is discarded before the print pipeline ever sees it.

In print, therefore, every ancestor of the score canvas SHALL release the constraints that bound it to one viewport:

- no ancestor SHALL retain a viewport-relative or otherwise fixed height; each SHALL size to its content,
- no ancestor SHALL clip overflow,
- ancestors that participate in a flex layout SHALL NOT size the canvas container by flex distribution — releasing the container's own height is insufficient while a flex parent still assigns it,
- ancestors laid out as flex containers SHOULD become block containers, because flex containers fragment unreliably across page boundaries in several engines.

The observable consequence is that the printable document's height SHALL equal the total height of all pages, not the height of one viewport.

**Note for implementers.** This cannot be achieved by stylesheet alone. The affected ancestors are styled with generated utility classes and carry no stable hook, so the print rules have nothing reliable to select. Stable class names must be added to the shell elements in the editor's root component first. A print stylesheet that targets only the canvas container will appear to work, change nothing, and leave the defect in place.

#### Scenario: Every page reaches the print output

- **WHEN** a score paginates to three pages and the user prints
- **THEN** all three pages appear in the print preview, not only the first

#### Scenario: Printable height matches content height

- **WHEN** the score's pages total more than one viewport in height and print styles are active
- **THEN** the document's scrollable height equals the combined height of all pages

#### Scenario: Releasing the canvas container alone is not sufficient

- **WHEN** the canvas container's own height and overflow are released but an ancestor still bounds it
- **THEN** the output is still truncated — the requirement is met only when the whole ancestor chain is released

---

### Requirement: Page settings are edited in the score properties panel

Page-level settings SHALL be adjustable from the score section of the properties panel — the same place that already exposes the score's other document-wide settings — rather than from a dedicated dialog reached from the print action.

The score section SHALL expose:

- page size (A4, Letter, A3),
- page margins, in millimetres, per side,
- score font size,
- measures per row,
- whether bar numbers are shown.

Every one of these SHALL be stored on the score, so each persists with the file and is restored when the score is reopened. Adjusting any of them SHALL update the on-screen score immediately; because the editor renders the score in paginated page view, the editing canvas itself is the print preview and no separate preview surface is required.

**Rationale for the panel over a dialog.** After pagination, these settings govern what the document *is* on screen, not merely how it is printed — page size determines where every page break falls while editing. Housing them behind the print action would imply they take effect only at print time. Four of the five controls already live in the score properties panel; adding the remaining two there keeps one source of truth rather than two surfaces writing the same score fields.

**Reachability.** With the dialog gone, these settings have no entry point of their own. Today the score section of the properties panel is reachable only by clicking the score header, and only while no note, lyric or annotation has focus. The score settings panel SHALL therefore also be reachable from a deliberate control in the top bar, so that page settings can be opened at any time regardless of what currently has focus.

#### Scenario: Score settings are reachable at any time

- **WHEN** the user has a note selected and activates the top bar's settings control
- **THEN** the properties panel shows the score settings section, without requiring the user to first click the score header

#### Scenario: Page size is adjustable

- **WHEN** the user changes page size in the score properties panel
- **THEN** the canvas immediately repaginates to the new page geometry

#### Scenario: Bar numbers can be turned off

- **WHEN** the user turns bar numbers off
- **THEN** bar number boxes disappear from both the on-screen score and the printed output, and measure content reclaims the freed width

#### Scenario: Changes preview live

- **WHEN** the user changes measures per row
- **THEN** the score on screen re-lays out immediately to match

#### Scenario: Settings persist with the file

- **WHEN** the user changes page settings, saves the score, and reopens it
- **THEN** the page settings are as they were left

#### Scenario: No print-time settings surface

- **WHEN** the user triggers printing
- **THEN** printing begins directly — no settings dialog is interposed, because the settings were already applied to the visible score

---

### Requirement: Printing is reachable from the File menu

Printing SHALL be available as a "Print / Export PDF" item in the File menu, positioned after Save and before the MusicXML import/export items — grouped with the other ways of getting the score out of the editor, rather than with the note-editing tools in the toolbar. Invoking it SHALL open the browser's print flow, from which the user can print or save as PDF.

Because the score's page settings are applied continuously to the visible canvas, the action requires no intermediate confirmation step.

#### Scenario: File menu action prints

- **WHEN** the user activates "Print / Export PDF" from the File menu
- **THEN** the browser's print flow opens, offering save-as-PDF

#### Scenario: Menu and top-bar button agree

- **WHEN** the user prints from the File menu and from the top bar's Export PDF button
- **THEN** both produce the same output through the same code path

---

### Requirement: Final page geometry is subject to the browser's print dialog

The editor controls the score's pagination; it does not control the browser's print dialog. The user's chosen scale factor, paper size, and browser-supplied headers and footers sit outside the application and SHALL NOT be presumed to match the score's settings.

For v1 this is an accepted limitation rather than a defect:

- at a print scale other than 100%, or when the paper selected in the print dialog differs from the score's page size, a page box may exceed its sheet and fragment,
- when it does, it fragments visibly and uniformly starting at the first page rather than drifting progressively down the document, because page assignment is structural — decided by the document's page containers, not by a coordinate within one continuous image (see `print-pagination`),
- browser-injected headers and footers are the user's to disable in their own print dialog.

Eliminating this dependence would require generating the PDF directly rather than delegating to the print pipeline, which is explicitly out of scope for v1.

#### Scenario: Scale mismatch degrades predictably

- **WHEN** the user prints at a scale other than 100%
- **THEN** the same rows still fall on the same pages, because page assignment is structural rather than geometric

#### Scenario: Paper mismatch is visible immediately

- **WHEN** the paper selected in the print dialog is smaller than the score's page size
- **THEN** the overflow is apparent on the first page rather than appearing only on later pages

### Requirement: Print document title follows the score title

While printing, the document title SHALL be the score's title with surrounding whitespace trimmed, so the browser's save-as-PDF suggests that name. When the trimmed title is empty, the document title SHALL be `Fonata`. When printing ends, whether by save, print or cancel, the document title SHALL return to its previous value.

This SHALL apply to every way of starting a print: the File menu item, the top bar's Export PDF button, and the browser's own print shortcut.

#### Scenario: PDF name suggests the score title

- **WHEN** the score's title is "Bagimu Negeri" and the user starts printing
- **THEN** the document title during printing is "Bagimu Negeri"

#### Scenario: Empty title falls back

- **WHEN** the score's title is empty or only whitespace and the user starts printing
- **THEN** the document title during printing is "Fonata"

#### Scenario: Title is restored after the dialog closes

- **WHEN** the user closes the print dialog, by saving or by cancelling
- **THEN** the document title returns to what it was before printing started

#### Scenario: Browser print shortcut is covered

- **WHEN** the user starts printing with the browser's own print shortcut instead of the editor's controls
- **THEN** the document title during printing is the score title, the same as from the Export PDF button
