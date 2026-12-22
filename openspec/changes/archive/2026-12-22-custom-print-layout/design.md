# Design: print finishing

## Context

- See `proposal.md` for the why.
- Every render pass, hit test and cursor move reads note and bar positions from `LayoutPlan`. Moving things in the plan moves them everywhere, so editing works with no extra code.

## Goals / Non-Goals

**Goals:**

- The canvas and the print come from the same plan.
- Same bars on the same rows and pages, whatever is switched on.
- No slowdown the user can feel.

**Non-Goals:** see `proposal.md`.

## Decisions

### D1. A separate step after `computeLayout`

`applyPrintFinishing(plan, score, viewMode): LayoutPlan` in `src/renderer/print-finishing.ts`. Pure. `useLayoutPlan` always calls it. With nothing switched on it returns the same plan object.

- "Same rows and pages" holds by construction: packing and paging are finished before it runs.
- `computeLayout` isn't touched, so a score with everything off can't regress.
- Rejected: options inside `computeLayout`. One-line header or a freed label column would change packing, so turning a setting on could move bars to another row.

Order inside the step:

1. Left edge: free the label column when labels and verse numbers are both off.
2. Columns: group rows, find shared widths, fall back when a group is too wide.
3. Stretch: rewrite `x`, `width`, `tickSlots`, `slotX`, `slotWidth` and note `x`.
4. Header: move page 1 rows up by the freed line.
5. Fill: add the gap per page.

Steps 4 and 5 use one `shiftRowY(row, dy)` helper. It must move **every** absolute y in `RowLayout` and `NoteLayout`, including the nullable bands.

### D2. Width maths

- `available` = right margin − row's left edge.
- Extra width goes to tick slots in proportion to slot width. Bar pads stay fixed. A collapsed block just gets wider.
- Aligned group: column N = widest column N in the group. If the sum passes `available`, the group isn't aligned. With Stretch on, leftover is shared between columns in proportion to their width.
- Both parts of a bar share one slot grid, so notes stay in line across parts.

### D3. Groups

Walk the rows once. Start a new group when the column count changes, or when a boundary rule from the spec holds.

Where a row's closing barline comes from:

- Row ends with a whole bar or a tail: the bar's `barlineEnd`.
- Row ends with a head: the mid-bar break, read through `activeMidBarBreaks`.

### D4. Drawing differences

Each pass reads `score.displaySettings`. No extra props.

| Toggle | Pass | Change |
|---|---|---|
| Hide part labels | 6 | Skip `renderPartLabels` |
| Key and tempo on one line | 6 | `renderHeader` puts the tempo on the key line |
| Verse numbers | 10 | New `renderVerseNumbers`, right-aligned just left of `contentX`, on `partLyricTops` baselines |
| Stretch rows | 11 | Text annotations end at the right margin at the latest |

The freed line height comes from the same constants `estimateHeaderHeight` uses, exported from `layout.ts`. Two copies would drift.

### D5. Settings

Six booleans in `ScoreDisplaySettings`, `.default(false)` in the file schema.

- They change what the score looks like, like font size does. So they belong with the score's settings, not in `exportPrefs`.
- No main switch. It was needed only while the toggles defaulted to on.

### D6. Cost while editing

Measured in a production build: splitting a quarter into two eighths at up to 40 places per score.

| Score | All off | All on |
|---|---|---|
| Demo Score (4 parts, 5 pages) | 13 ms | 19 ms |
| God of Our Praise (156 bars) | 26 ms | 33 ms |
| John the Revelator (7 parts, 22 pages) | 59 ms | 66 ms |

- Speed is fine. The visible cost is movement: with Stretch rows on, notes in the edited row shift sideways (3 to 14 px on average, 72 px at worst).
- So the panel says to leave these until the notes are done, and the Stretch rows switch says what it does while typing.

### D7. Panel layout

- Sections go from first needed to last. Print Finishing is last and closed.
- Open/closed state lives in `PropertiesPanel`, because the form unmounts whenever a note is selected.
- Rejected: a separate tab or a button next to Export PDF. A second place for score settings is harder to find than one more heading.

### D8. Maximum gap

`PRINT_MAX_ROW_GAP_PX` is 32, tuned by eye on two scores:

- Mazmur 90 fills its page.
- A three-row page doesn't look torn apart.

## Risks / Trade-offs

- **[A y field missed in `shiftRowY`]** → Test: shift a plan with every band present and compare each field.
- **[Verse numbers wider than the label column, e.g. `10.`]** → They extend into the left margin. Check at the 20px label width Mazmur uses.
- **[Notes shift while typing with Stretch rows on]** → Off by default, with a hint on the switch.
- **[Settings saved by the v0.44 dialog are ignored]** → Accepted. It was never released.
