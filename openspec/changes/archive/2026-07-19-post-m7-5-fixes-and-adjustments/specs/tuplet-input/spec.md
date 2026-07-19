# tuplet-input Specification

## Purpose

Selection-first keyboard flow for creating and removing tuplets, implementing product spec §3.5 (shortcut table) and §3.4.1 (coalesce/expansion rules). Tuplet rendering (brackets, unbroken overlines) already exists; this capability adds the mutations and keyboard wiring that produce and remove `Note.tuplet` data.

## ADDED Requirements

### Requirement: Tuplet shortcut binding with capturability spike

Tuplet toggling SHALL be bound to `Ctrl+2`–`Ctrl+7` (per product spec §3.5) IF a spike confirms those keystrokes are deliverable to the page and `preventDefault`-able in Chromium browsers (where `Ctrl+digit` natively switches tabs). If they are not capturable, the binding SHALL fall back to `Alt+2`–`Alt+7`, and the product spec §3.5 table SHALL be updated to the binding actually shipped. The digit selects `ratio.actual` (2–7).

#### Scenario: Binding verified before wiring

- **WHEN** implementation of this capability begins
- **THEN** the first task is a browser spike proving or disproving `Ctrl+2`–`Ctrl+7` capturability, and the shipped binding follows the spike's outcome

### Requirement: Selection-first tuplet creation with coalescing

With a selection active, pressing the tuplet shortcut for `actual = N` SHALL invoke a pure mutation `toggleTupletOnSelection(score, selection, actual)` that converts the selected run into one tuplet group. Validation — the mutation SHALL reject (returning the original score plus a typed reject reason, surfaced as a toast) when:

- the selection is not a contiguous run of notes/rests/dots in a single part and voice,
- the selection crosses a measure boundary,
- after coalescing, the member count does not equal `actual`,
- any selected note already belongs to a tuplet group with a different ratio.

Coalescing per §3.4.1: each `[note, dot…]` run in the selection becomes a single member — `[quarter + 1 dot]` coalesces to `duration: "half"`, `[quarter + 3 dots]` to `duration: "whole"` (the only paths producing half/whole, preserving the tuplet-only carve-out invariant). Each member receives `tuplet: { position, ratio: { actual, normal } }` with `position` assigned first/middle/last and `normal` from the §3.5 table (2 for actual 2–3; 4 for actual 4–7; the septuplet `normal: 6` variant is out of scope). The tick space freed by the ratio (members now occupy `normal/actual` of their nominal ticks) SHALL be rest-filled so the measure remains tick-complete, one undo step total.

#### Scenario: Quarter-note triplet

- **WHEN** the user selects three consecutive quarter notes in one measure and presses the tuplet shortcut for 3
- **THEN** the three notes gain `tuplet: { ratio: { actual: 3, normal: 2 } }` with positions first/middle/last, the measure is rest-filled back to tick-completeness, and the bracket + numeral 3 render over an unbroken overline group

#### Scenario: Half-note triplet via coalescing

- **WHEN** the user enters six entries as three `[quarter, dot]` pairs, selects all six, and presses the shortcut for 3
- **THEN** each pair coalesces into a single `duration: "half"` member and the result is a 3-member half-note triplet (the only legal source of `duration: "half"`)

#### Scenario: Member count mismatch rejected

- **WHEN** the user selects four quarter notes and presses the shortcut for 3
- **THEN** no mutation occurs and a toast explains the selection must coalesce to exactly 3 members

#### Scenario: Cross-measure selection rejected

- **WHEN** the selection spans a measure boundary
- **THEN** no mutation occurs and a toast explains tuplets cannot cross barlines

### Requirement: Un-tuplet re-expands members

Pressing the tuplet shortcut whose `actual` equals the ratio of an existing group — with the group fully selected, or with no selection and the cursor on a group member — SHALL remove the tuplet: every member's `tuplet` becomes `null`, and members with `duration: "half"` / `"whole"` re-expand into their quarter-plus-dot runs (restoring the non-tuplet invariant). The notes then reoccupy their nominal ticks; the measure SHALL be rebalanced by consuming following rests through the existing tick-consume engine, and the operation SHALL reject with a toast if the expansion cannot fit the measure. Pressing a DIFFERENT ratio's shortcut on an existing group SHALL reject with a toast (un-tuplet first). The whole un-tuplet is one undo step.

#### Scenario: Toggle off a triplet

- **WHEN** the cursor is on a member of a quarter-note triplet with no selection and the user presses the shortcut for 3
- **THEN** all three members lose their `tuplet`, the following rests are consumed to fit their nominal durations, and `Ctrl+Z` restores the triplet in one step

#### Scenario: Half-note tuplet re-expansion

- **WHEN** a half-note triplet is un-tupleted
- **THEN** each `duration: "half"` member becomes a `[quarter, dot]` run and no `half`/`whole` duration remains outside a tuplet

#### Scenario: Different ratio on an existing group rejected

- **WHEN** the user presses the shortcut for 5 while a triplet group is selected
- **THEN** no mutation occurs and a toast explains the group must be un-tupleted first
