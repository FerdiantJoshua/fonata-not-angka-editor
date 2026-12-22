# Design: custom print layout

## Context

- See `proposal.md` for the why.
- Export PDF is one call: `window.print()` (`src/App.tsx:1296`).
- `useLayoutPlan` already re-runs layout when `beforeprint` fires, to force page view.
- Every render pass reads note and bar positions from `LayoutPlan`. Moving things in the plan moves them everywhere.

## Goals / Non-Goals

**Goals:**

- Zero cost and zero change while editing.
- Same bars on the same rows and pages as the canvas.

**Non-Goals:** see `proposal.md`.

## Decisions

### D1. A separate step after `computeLayout`

`applyPrintLayout(plan, score, settings): LayoutPlan` in `src/renderer/print-layout.ts`. Pure. `useLayoutPlan` calls it only when printing with the main switch on.

- "Same rows and pages" holds by construction: packing and paging are finished before it runs.
- `computeLayout` isn't touched, so the editor can't regress.
- Rejected: options inside `computeLayout`. One-line header or a freed label column would change packing, and rows would then break differently from the canvas.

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

Walk the rows once. Start a new group when the column count changes or a boundary rule from the spec holds. The row's closing barline comes from the bar's `barlineEnd`, or from the mid-bar break when the row ends with a head piece. Use `activeMidBarBreaks` from `mid-bar-break`.

### D4. Drawing differences

`ScoreCanvas` gets an optional `printLayout` prop with the settings, passed only while printing.

| Toggle | Pass | Change |
|---|---|---|
| Hide part labels | 6 | Skip `renderPartLabels` |
| Key and tempo on one line | 6 | `renderHeader` puts the tempo on the key line |
| Verse numbers | 10 | New `renderVerseNumbers`, right-aligned just left of `contentX`, on `partLyricTops` baselines |
| (always) | 11 | Text annotations end at the right margin at the latest |

The freed line height comes from the same constants `estimateHeaderHeight` uses, exported from `layout.ts`. Two copies would drift.

### D5. Settings

`src/io/pdf-prefs.ts` copies the pattern of `musicxml/prefs.ts`: `readPdfPrefs`, `withPdfPrefs`, `samePdfPrefs`, each field checked alone.

```ts
export interface PdfPrefs {
  customLayout: boolean        // default false
  stretchRows: boolean         // the rest default true
  alignBarlines: boolean
  verseNumbers: boolean
  hidePartLabels: boolean
  keyTempoOneLine: boolean
  fillPageHeight: boolean
}
```

- The main switch solves a conflict: verse numbers default on, but old scores must not change.

### D6. Print timing

- Print button: save settings, close the dialog, then call `window.print()` after the dialog has unmounted. An open Radix dialog locks body scrolling, which can cut the output to one page.
- The print plan must be on the page before the browser takes its snapshot. `beforeprint` state updates may be batched, so wrap them in `flushSync`.

### D7. Maximum gap

`PRINT_MAX_ROW_GAP_PX` is a named constant with a `TODO` until it is tuned by eye. Mazmur 90 must fill its page. A three-row page must not look torn apart.

## Risks / Trade-offs

- **[Print no longer matches the canvas]** → Only with the switch on. Spec and `CLAUDE.md` state the exception.
- **[A y field missed in `shiftRowY`]** → Test: shift a plan with every band present and compare each field.
- **[Safari may not honour the `beforeprint` update]** → Check when a Mac is available. Known gap: the PDF title has the same one.
- **[Verse numbers wider than the label column, e.g. `10.`]** → They extend into the left margin. Check at the 20px label width Mazmur uses.
- **[One extra click to print]** → Accepted by the user. `Ctrl+P` skips it.
