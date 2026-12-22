# Spec Delta

## MODIFIED Requirements

### Requirement: A system row is never split across a page boundary

No system row SHALL be divided between two pages. When a row's bottom edge would fall below the current page's content area, the row SHALL be placed at the top of the next page's content area instead, leaving the remaining space on the previous page empty.

The page's content area is the page bounded by the score's top and bottom margins.

#### Scenario: A row that would overflow moves to the next page

- **WHEN** the next row's height would carry it past the current page's content bottom
- **THEN** that row begins at the next page's content top, and the space it would have occupied is left empty

#### Scenario: A row that fits stays put

- **WHEN** the next row's height keeps it within the current page's content bottom
- **THEN** it follows the previous row directly with no added space, except when printing with Fill page height on (see `custom-print-layout`), which adds space between rows but never moves a row to another page

#### Scenario: Rows are never sliced

- **WHEN** a score of any length is printed
- **THEN** every system row appears whole on exactly one page, with no row's notes, lyrics or annotations divided between two pages
