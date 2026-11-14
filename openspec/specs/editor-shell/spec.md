# editor-shell Specification

## Purpose
Defines the application chrome around the score canvas (top bar, toolbar, side panels and dialogs): how readable its text must be in the dark theme, and how it must behave on narrow viewports without breaking the page.

## Requirements

### Requirement: Secondary UI text meets a minimum contrast

All UI text outside the score canvas SHALL meet a contrast ratio of at least 4.5:1 against the surface it sits on. This includes muted text such as labels, part names, captions and hints. Text SHALL NOT be dimmed by lowering its opacity. Dimming SHALL come from the muted text color, which itself meets the minimum.

#### Scenario: Muted text is readable on the main background

- **WHEN** muted text is shown on the main application background
- **THEN** its contrast ratio against that background is at least 4.5:1

#### Scenario: Muted text is readable on panels

- **WHEN** muted text is shown on a side panel or toolbar surface
- **THEN** its contrast ratio against that surface is at least 4.5:1

### Requirement: Editor UI uses a loaded sans-serif font

All UI text outside the score canvas SHALL render in a sans-serif typeface that the app loads itself, so it looks the same whatever fonts the computer has installed. The font list SHALL end with the system sans-serif fonts, so a failed download falls back to sans-serif and never to the browser's default serif. The score canvas SHALL keep its own serif score font, on screen and in print.

#### Scenario: UI text is sans-serif on a computer without the font installed

- **WHEN** the editor loads on a computer that doesn't have the UI font installed
- **THEN** toolbar, panel and dialog text renders in the loaded sans-serif font

#### Scenario: Font download fails

- **WHEN** the UI font can't be downloaded
- **THEN** UI text falls back to a system sans-serif font, not a serif one

#### Scenario: Score canvas keeps its serif font

- **WHEN** the score canvas renders, on screen or in print
- **THEN** numerals, lyrics and header text still use the score's serif font

### Requirement: Collapsed side panels show what they contain

When a side panel is collapsed to its narrow strip, the strip SHALL show an icon for that panel together with the expand arrow, so it's clear which panel will open. The icon SHALL also appear in the same panel's expanded header, so the two states are recognisably the same panel. The strip's expand control SHALL have a text label for hover and for screen readers, such as "Show voices" or "Show properties".

The collapsed properties strip SHALL show one fixed icon, not one that changes with what is selected.

#### Scenario: Collapsed voices panel shows its icon

- **WHEN** the voices panel is collapsed
- **THEN** its strip shows the voices panel icon and the expand arrow
- **AND** the expanded voices header shows the same icon

#### Scenario: Collapsed properties panel shows its icon

- **WHEN** the properties panel is collapsed
- **THEN** its strip shows the properties icon and the expand arrow
- **AND** the icon stays the same whatever is selected in the score

#### Scenario: Expand control is labelled

- **WHEN** the user hovers the expand control of a collapsed strip, or a screen reader reaches it
- **THEN** it is announced or shown as "Show voices" or "Show properties"

### Requirement: Disabled controls stay legible

Disabled controls outside the score canvas SHALL remain legible, with a contrast ratio of at least 3:1 between their label or icon and the surface behind them. They SHALL still look different from enabled controls.

#### Scenario: Disabled button label is legible

- **WHEN** a toolbar button is disabled
- **THEN** its label or icon has a contrast ratio of at least 3:1 against the toolbar surface

### Requirement: Minimum UI text size

UI text outside the score canvas SHALL be at least 12px. Keyboard key caps in the shortcuts reference are included.

#### Scenario: No UI text below 12px

- **WHEN** any editor UI surface outside the canvas is rendered
- **THEN** no text in it has a computed font size below 12px

### Requirement: Narrow viewports cause no page-level horizontal overflow

At any viewport width down to 360px, the page itself SHALL NOT be wider than the viewport. The browser SHALL therefore never need to zoom out to fit the page. Content wider than the viewport SHALL scroll inside its own container instead: the toolbar and the top bar scroll sideways within their row, and the score canvas scrolls within the editor area.

#### Scenario: Phone width fits without zooming out

- **WHEN** the editor loads at a 375px-wide viewport
- **THEN** the document's scroll width equals the viewport width

#### Scenario: Toolbar scrolls inside its row

- **WHEN** the toolbar's controls are wider than the viewport
- **THEN** the toolbar scrolls sideways within its own row and the rest of the page does not move

### Requirement: Top bar groups never overlap

The top bar's groups (left, center and right) SHALL never overlap each other at any viewport width. When there isn't room, they SHALL scroll or hide secondary items instead of drawing on top of one another.

#### Scenario: Narrow top bar has no overlap

- **WHEN** the editor loads at a 375px-wide viewport
- **THEN** no two top-bar groups occupy the same horizontal space

### Requirement: Side panels start collapsed on mobile widths

When the editor starts at a mobile-width viewport, both the parts panel and the properties panel SHALL start collapsed, so the score canvas has the editor area's width. The user SHALL still be able to expand either panel. On wider viewports the initial panel state is unchanged.

#### Scenario: Phone starts with panels collapsed

- **WHEN** the editor loads at a 375px-wide viewport
- **THEN** both side panels are collapsed and the canvas area is visible

#### Scenario: Desktop keeps its panels

- **WHEN** the editor loads at a desktop-width viewport
- **THEN** the side panels start in their usual state
