# print-pagination Specification

## Purpose
Defines how a score is divided into pages for printing and on-screen proofing: where page breaks fall, what each page carries, and the guarantee that a system row is never split across a page boundary.

## Requirements

### Requirement: A system row is never split across a page boundary

No system row SHALL be divided between two pages. When a row's bottom edge would fall below the current page's content area, the row SHALL be placed at the top of the next page's content area instead, leaving the remaining space on the previous page empty.

The page's content area is the page bounded by the score's top and bottom margins.

#### Scenario: A row that would overflow moves to the next page

- **WHEN** the next row's height would carry it past the current page's content bottom
- **THEN** that row begins at the next page's content top, and the space it would have occupied is left empty

#### Scenario: A row that fits stays put

- **WHEN** the next row's height keeps it within the current page's content bottom
- **THEN** it follows the previous row directly with no added space, except with Fill page height on (see `print-finishing`), which adds space between rows but never moves a row to another page

#### Scenario: Rows are never sliced

- **WHEN** a score of any length is printed
- **THEN** every system row appears whole on exactly one page, with no row's notes, lyrics or annotations divided between two pages

### Requirement: A row taller than one page overflows rather than looping

A single row whose height exceeds an entire page's content area SHALL be placed at the top of a page and allowed to overflow past the content bottom. The layout SHALL NOT attempt to relocate it repeatedly.

#### Scenario: Oversize row is placed and allowed to overflow

- **WHEN** a row is taller than the page content area — for example many parts each carrying several lyric verses
- **THEN** it starts at a page's content top and its excess extends past the content bottom, clipped by the page

#### Scenario: Oversize row does not hang the layout

- **WHEN** an oversize row is laid out
- **THEN** layout completes and the score renders, rather than retrying placement indefinitely

---

### Requirement: Page breaks survive the browser's print scale

The division of content into pages SHALL be structural — determined by the document's own page containers — rather than by where the browser happens to crop a continuous image of the score.

When the user prints at a scale below 100%, or with a shrink-to-fit setting, each page SHALL render smaller on its sheet while carrying **exactly the same content** it carries at 100%.

#### Scenario: Printing at reduced scale preserves page contents

- **WHEN** a multi-page score is printed at 80% scale
- **THEN** each sheet carries exactly the rows assigned to that page, rendered smaller, with the remaining sheet area blank

#### Scenario: Later pages do not drift

- **WHEN** a score of six or more pages is printed at a reduced scale
- **THEN** the last page carries the same rows as it would at 100% — page assignment does not accumulate error down the document

#### Scenario: Content larger than the sheet fails visibly

- **WHEN** the print scale exceeds 100%, or the paper size does not match the score's page size, so that a page cannot fit its sheet
- **THEN** every page overflows in the same way, visible on the first page, rather than the first pages appearing correct while later pages are progressively mis-split

---

### Requirement: Manual page breaks

The user SHALL be able to force a page break before a chosen measure, independently of automatic pagination. A measure carrying a forced page break SHALL begin a new page even when the current page has room.

Forced page breaks SHALL persist with the score.

#### Scenario: A forced page break starts a new page

- **WHEN** the user forces a page break before measure 17 and the current page has room for that row
- **THEN** the row containing measure 17 begins a new page

#### Scenario: Forced page breaks survive a round-trip

- **WHEN** a score with forced page breaks is saved and reopened
- **THEN** the same measures still begin new pages

#### Scenario: Automatic pagination still applies elsewhere

- **WHEN** a score has one forced page break
- **THEN** rows after it continue to break automatically when they would overflow

---

### Requirement: Page furniture on every page

Each page SHALL carry the following:

- The **full title block** (title, subtitle, composer, lyricist, arranger, key/meter/tempo line) on the first page only.
- A **running head** on every page after the first — a shorter heading identifying the score, distinct from the full title block.
- The **footer text** at the bottom of every page, not only the last.
- A **page number** on each page.

#### Scenario: Title block appears once

- **WHEN** a three-page score is rendered
- **THEN** the full title block appears on page 1 and on no other page

#### Scenario: Continuation pages carry a running head

- **WHEN** a score runs to more than one page
- **THEN** pages 2 and beyond each show a running head at the top

#### Scenario: Footer repeats on every page

- **WHEN** a score with footer text runs to three pages
- **THEN** the footer text appears at the bottom of all three

#### Scenario: Pages are numbered

- **WHEN** a multi-page score is rendered
- **THEN** each page shows its own page number

---

### Requirement: Page and pageless view modes

The editor SHALL offer two on-screen view modes:

- **Page view** — the score is divided into pages exactly as it will print, with page boundaries visibly drawn so the empty space before a page break reads as a page edge rather than a gap.
- **Pageless view** — the score is presented as one continuous run of rows with no page division, matching the pre-pagination presentation.

Page view SHALL be the default. The chosen mode SHALL be a per-user preference stored outside the score file, so it never travels between users or machines with a score. Printing SHALL always produce paginated output regardless of the mode being viewed.

#### Scenario: Page view shows page boundaries

- **WHEN** the user is in page view and a page break falls mid-score
- **THEN** a page boundary is drawn, so the empty space is legible as the end of a page

#### Scenario: Pageless view is continuous

- **WHEN** the user switches to pageless view
- **THEN** rows follow one another with no page gaps and no page boundaries

#### Scenario: Printing ignores the view mode

- **WHEN** the user is in pageless view and prints
- **THEN** the output is paginated exactly as page view would show it

#### Scenario: View mode is not part of the score

- **WHEN** a score is saved and opened by another user
- **THEN** each user sees their own last-used view mode, and the saved file contains no view-mode field

---

### Requirement: Print output geometry follows the score's page settings

Printed pages SHALL use the page size and margins stored in the score, and margins SHALL be interpreted as true millimetres.

#### Scenario: Page size is honoured

- **WHEN** a score's page size is A3 and it is printed
- **THEN** page breaks fall according to A3 page height and the output uses A3 geometry

#### Scenario: Margins are true millimetres

- **WHEN** a score's margins are 15mm
- **THEN** printed content is inset 15 millimetres from each page edge, measured on the physical page

#### Scenario: Changing page size re-paginates

- **WHEN** the user changes the page size from A4 to Letter
- **THEN** the score re-paginates and rows redistribute across pages to fit the new page height
