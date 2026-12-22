# Proposal: print finishing

## Why

`other_projects/Mazmur-90-Empat-Bait.pdf` has full-width rows, barlines in line, and verse numbers in their own column. It was made by hand-editing Fonata's output. Fonata should produce this look itself.

The first version put the settings in a dialog before printing and changed only the printout. In use this was bad: the user could not see what a setting did, and the canvas no longer matched the print. This version replaces it.

Spec sections touched: §3.10 (lyrics), §3.18 (format), §3.20 (PDF export), §4.3 (data model), §4.5 (render passes), §5.1 (settings panel).

**Needs `mid-bar-break` first.** Columns and groups are made of the bar pieces that change introduces.

## What Changes

- Six new score settings, all off by default:
  1. Stretch rows to the page width
  2. Line up barlines
  3. Fill page height
  4. Verse numbers
  5. Hide part labels
  6. Key and tempo on one line
- The canvas shows them at once. Print matches the canvas, always.
- **Export PDF prints directly again.** The print dialog, its "Custom layout" switch and `exportPrefs.pdf` are gone.
- **The Score settings panel is regrouped** into Score Info, Music, Size & Spacing, Page & Rows and Print Finishing. The last three start closed.
- The settings join file format `3.11`, which `mid-bar-break` introduces.

## Non-goals

- Changing which bars go on which row or page.
- Putting key, tempo and credits on the same line.
- Handling verse numbers typed into a syllable (`1. Kau`). They show twice. Turn Verse numbers off for such a score.
- Reading `exportPrefs.pdf` from files saved with the unreleased dialog.
- Named presets.

## Capabilities

### New Capabilities

- `print-finishing`: the six settings, what each does, and where they live in the settings panel.

### Modified Capabilities

- `print-pagination`: rows may have extra space between them when Fill page height is on.

## Impact

- **New:** `src/renderer/print-finishing.ts`.
- **Changed:** `types.ts`, `constants.ts`, `score-schema.ts`, `useLayoutPlan.ts`, `ScoreCanvas.tsx`, the header, lyric and annotation renderers, `properties-panel.tsx`, `App.tsx`.
- **Removed:** `print-dialog.tsx`, `pdf-prefs.ts`.
- **Not changed:** `computeLayout`, and the `print-export` spec: its "identical to the canvas" promise holds again without exceptions.
- **Spec:** no new open questions.
