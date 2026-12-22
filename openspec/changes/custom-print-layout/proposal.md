# Proposal: custom print layout

## Why

`other_projects/Mazmur-90-Empat-Bait.pdf` looks like a printed hymnal: full-width rows, barlines in line, verse numbers in their own column. It was made by hand-editing Fonata's output. Fonata should print this look itself, without changing the editor or old scores.

Spec sections touched: §3.10 (lyrics), §3.18 (`exportPrefs`), §3.20 (PDF export), §4.5 (render passes), §5 (top bar).

**Needs `mid-bar-break` first.** Columns and groups are made of the bar pieces that change introduces.

## What Changes

- **Print / Export PDF** opens a small dialog instead of printing at once.
- The dialog has one main switch, **Custom layout**, off by default. Under it, six toggles, all on by default:
  1. Stretch rows to the page width
  2. Line up barlines
  3. Verse numbers
  4. Hide part labels
  5. Key and tempo on one line
  6. Fill page height
- The layout applies only while printing. The canvas doesn't change.
- Settings are saved with the score. `Ctrl+P` skips the dialog and prints with the saved settings.
- **Changed principle:** "print looks identical to the canvas" now holds only with Custom layout off. Rows and pages still hold the same bars either way.

## Non-goals

- A preview inside the app. The browser's print preview shows the result.
- Showing the custom layout on the canvas.
- Putting key, tempo and credits on the same line.
- Handling verse numbers typed into a syllable (`1. Kau`). They print twice. The toggle turns the drawn ones off.
- A file format version change.

## Capabilities

### New Capabilities

- `custom-print-layout`: the print dialog, its settings, and the print-only layout they turn on.

### Modified Capabilities

- `print-export`: printing goes through the dialog, and the "identical to screen" promise gets its exception.
- `print-pagination`: rows may have extra space between them when Fill page height is on.

## Impact

- **New:** `src/renderer/print-layout.ts`, `src/io/pdf-prefs.ts`, `components/editor/print-dialog.tsx`.
- **Changed:** `useLayoutPlan.ts`, `ScoreCanvas.tsx`, `header-renderer.tsx`, `lyric-renderer.tsx`, `annotation-renderer.tsx`, `App.tsx`.
- **Not changed:** `computeLayout`. The new layout is a separate step after it.
- **Principle #4 in `CLAUDE.md`** and the landing page's WYSIWYG claim (§5.4) need a wording check.
- **Spec:** resolves the print questions from `openspec/explore/2026-12-21-hymnal-print-layout.md`. No new open questions.
