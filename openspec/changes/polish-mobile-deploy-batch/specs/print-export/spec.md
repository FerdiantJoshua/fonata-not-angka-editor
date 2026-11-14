# Spec Delta

## ADDED Requirements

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
