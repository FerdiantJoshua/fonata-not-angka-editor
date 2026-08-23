# print-export — Delta Spec

## Purpose

Defines how a score becomes a print-ready page or PDF through the browser's print pipeline: which interface chrome is suppressed, how page geometry is controlled, and which print settings the user can adjust and have saved with the score.

## ADDED Requirements

### Requirement: Print output contains only the score

When the page is printed, the output SHALL contain the rendered score and nothing else from the application interface.

The following SHALL be absent from printed output:

- the top bar, toolbar, and any side panels,
- the editing cursor, selection highlight, and active-part indicator,
- any dialog, popover, tooltip or toast that happens to be open,
- part rows whose visibility is off.

The score itself SHALL render identically on screen and in print, preserving the WYSIWYG guarantee: the same layout engine and the same visual output, differing only in what surrounding interface is shown.

#### Scenario: Interface chrome is suppressed

- **WHEN** the user prints
- **THEN** the output shows the score without the top bar, toolbar or side panels

#### Scenario: Editing affordances are suppressed

- **WHEN** the user prints while a cursor is placed and a range is selected
- **THEN** neither the cursor nor the selection highlight appears in the output

#### Scenario: Hidden parts stay hidden

- **WHEN** a part has visibility off and the user prints
- **THEN** that part's row does not appear in the output

#### Scenario: Print matches screen

- **WHEN** the same score is viewed on screen and printed
- **THEN** note placement, spacing, overlines, slurs, lyrics and annotations are laid out identically

---

### Requirement: Page geometry follows the score's print settings

Printed output SHALL use the page size and margins stored in the score, so that the same score prints the same way on any machine.

- Page size SHALL be one of A4, Letter or A3, defaulting to A4.
- Margins SHALL be taken from the score's existing per-side margin settings, expressed in millimetres.
- Content SHALL break between system rows, never through the middle of one.

#### Scenario: Page size is honoured

- **WHEN** a score's print settings specify A3 and the user prints
- **THEN** the print output uses A3 page geometry

#### Scenario: Margins are honoured

- **WHEN** a score's margins are set to 20mm on each side and the user prints
- **THEN** the printed content is inset 20mm from each page edge

#### Scenario: Rows are not split across pages

- **WHEN** a system row would straddle a page boundary
- **THEN** it moves whole to the next page rather than being cut

---

### Requirement: Print settings dialog

The editor SHALL provide a print settings dialog, reached from the PDF export action, that lets the user review and adjust before printing:

- page size (A4, Letter, A3),
- page margins,
- score font size,
- measures per row,
- whether bar numbers are shown.

Adjusting any setting SHALL update the on-screen score immediately, so the dialog doubles as a print preview. Every setting in the dialog SHALL be stored on the score, so it persists with the file and is restored when the score is reopened.

Confirming the dialog SHALL invoke the browser's print flow, from which the user can save as PDF.

#### Scenario: Dialog opens seeded from the score

- **WHEN** the user triggers PDF export
- **THEN** the dialog opens with each control reflecting the score's current print settings

#### Scenario: Changes preview live

- **WHEN** the user changes measures per row in the dialog
- **THEN** the score on screen re-lays out immediately to match

#### Scenario: Settings persist with the file

- **WHEN** the user changes print settings, saves the score, and reopens it
- **THEN** the print settings are as they were left

#### Scenario: Confirming prints

- **WHEN** the user confirms the dialog
- **THEN** the browser's print flow opens, offering save-as-PDF

#### Scenario: Bar numbers can be turned off

- **WHEN** the user turns bar numbers off
- **THEN** bar number boxes disappear from both the on-screen score and the printed output
