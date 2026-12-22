# Spec Delta

## MODIFIED Requirements

### Requirement: Print output contains only the score

When the page is printed, the output SHALL contain the rendered score and nothing else from the application interface.

The following SHALL be absent from printed output:

- the top bar, the toolbar, and any side panels — including their container elements, not merely the controls inside them, so that no empty band or residual border is printed where a hidden control used to sit,
- the editing cursor, the selection highlight, and the active-part indicator,
- the annotation drag ghost, if a drag happens to be in progress,
- any dialog, popover, context menu, dropdown menu (including the top bar's File/Edit/View menus), tooltip or toast that happens to be open, including a modal's backdrop overlay as well as its content — these portal outside the top bar's own container, so hiding the top bar does not hide them on its own,
- screen-only editing affordances such as line-break markers, page-break markers, the page-separation hairline, and the measure-duration validation border (the orange outline flagging a measure with the wrong number of beats),
- part rows whose visibility is off.

With Custom layout off, the score itself SHALL render identically on screen and in print, preserving the WYSIWYG guarantee: the same layout engine and the same visual output, differing only in what surrounding interface is shown. With Custom layout on (see `custom-print-layout`), the printed score SHALL differ from the canvas only in the ways that capability lists.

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

- **WHEN** the same score is viewed on screen and printed with Custom layout off
- **THEN** note placement, spacing, overlines, slurs, lyrics and annotations are laid out identically

### Requirement: Page settings are edited in the score properties panel

Page-level settings SHALL be adjustable from the score section of the properties panel — the same place that already exposes the score's other document-wide settings — rather than from the print dialog. The print dialog holds only settings that take effect at print time (see `custom-print-layout`).

The score section SHALL expose:

- page size (A4, Letter, A3),
- page margins, in millimetres, per side,
- score font size,
- measures per row,
- whether bar numbers are shown.

Every one of these SHALL be stored on the score, so each persists with the file and is restored when the score is reopened. Adjusting any of them SHALL update the on-screen score immediately; because the editor renders the score in paginated page view, the editing canvas itself is the print preview for these settings and no separate preview surface is required.

**Rationale for the panel over a dialog.** After pagination, these settings govern what the document *is* on screen, not merely how it is printed — page size determines where every page break falls while editing. Housing them behind the print action would imply they take effect only at print time. Four of the five controls already live in the score properties panel; adding the remaining two there keeps one source of truth rather than two surfaces writing the same score fields.

**Reachability.** These settings have no entry point of their own. Today the score section of the properties panel is reachable only by clicking the score header, and only while no note, lyric or annotation has focus. The score settings panel SHALL therefore also be reachable from a deliberate control in the top bar, so that page settings can be opened at any time regardless of what currently has focus.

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

- **WHEN** the user opens the print dialog
- **THEN** the page settings have no second surface there: it shows no page size, margin, font size, measures-per-row or bar-number control, because those were already applied to the visible score

### Requirement: Printing is reachable from the File menu

Printing SHALL be available as a "Print / Export PDF" item in the File menu, positioned after Save and before the MusicXML import/export items — grouped with the other ways of getting the score out of the editor, rather than with the note-editing tools in the toolbar. Invoking it SHALL open the print dialog (see `custom-print-layout`). Its Print button SHALL open the browser's print flow, from which the user can print or save as PDF.

#### Scenario: File menu action prints

- **WHEN** the user activates "Print / Export PDF" from the File menu
- **THEN** the print dialog opens, and its Print button opens the browser's print flow, offering save-as-PDF

#### Scenario: Menu and top-bar button agree

- **WHEN** the user prints from the File menu and from the top bar's Export PDF button
- **THEN** both open the same print dialog and produce the same output through the same code path
