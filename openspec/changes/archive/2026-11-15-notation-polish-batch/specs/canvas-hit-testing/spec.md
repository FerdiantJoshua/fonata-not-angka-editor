# Spec Delta

## ADDED Requirements

### Requirement: Running head and footer areas resolve to the header region

On every page, a click inside the page's left and right margins that falls above that page's first row or below that page's last row SHALL resolve to the `header` region. This covers the running head on pages after the first and the footer area (footer text, watermark, page number) on every page. A click outside the left or right margin SHALL stay dead space. The gap between two rows SHALL stay dead space.

#### Scenario: Click on a running head

- **WHEN** the user clicks the running head text on page 3
- **THEN** hit testing returns the `header` region

#### Scenario: Click on the footer

- **WHEN** the user clicks the footer text or the page number on any page
- **THEN** hit testing returns the `header` region

#### Scenario: Click below the last row of a short page

- **WHEN** the last page has two rows and the user clicks the empty area below them, inside the margins
- **THEN** hit testing returns the `header` region

#### Scenario: Gap between rows is still dead space

- **WHEN** the user clicks between two rows of the same page
- **THEN** hit testing returns dead space

#### Scenario: Score Settings reachable from any page

- **WHEN** the right panel shows note properties and the user clicks the footer on page 5
- **THEN** the right panel shows Score Settings
