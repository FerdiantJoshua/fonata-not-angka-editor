# Proposal: line and page breaks inside a bar

## Why

Hymns often start each line on a pickup beat, so a row must end inside a bar. Fonata breaks rows only between bars. The workaround (two short bars via `partialLength`) gives the wrong bar count: Mazmur 90 has 16 bars but is stored as 20.

Spec sections touched: §2.4 (barlines), §3.8, §3.12 (bar numbers), §3.15 (collapse), §3.18 (format), §3.19 (MusicXML), §3.20 (pagination), §4.3 (data model), §4.5 (Passes 1, 2, 5, 6, 10, 11, 12), §5 (mouse).

## What Changes

- Right-click a note, rest or dot: **Force line break after this note** or **Force page break after this note**. No shortcut.
- The bar stays one bar. Only its drawing is split: the first part (head) ends a row, the rest (tail) starts the next.
- Breaks fall on quarter or eighth boundaries only. One break per bar.
- The user picks the barline drawn at the break: None (default), Normal, Double, Final, Heavy, Double heavy.
- New screen-only markers: `¦↵` (line) and `¦⤓` (page). Clicking one removes the break.
- A row that starts mid-bar shows its bar number in brackets, for example `(8)`.
- File format `3.10` → `3.11`. Additive: older files load unchanged.
- MusicXML export keeps the bar whole and writes the chosen barline. The mid-bar row or page break is dropped.

## Non-goals

- Repeat marks at a mid-bar break.
- Two or more breaks in one bar.
- A mid-bar barline without a break.
- Converting old scores that use the partial-bar workaround. They keep working.
- A keyboard shortcut.
- Reading mid-bar barlines from imported MusicXML.

## Capabilities

### New Capabilities

- `mid-bar-break`: storing, adding, removing, drawing and validating a line or page break inside a bar.

### Modified Capabilities

- `mouse-editing`: the right-click menu gains note-level break items.
- `musicxml-export`: how a mid-bar break exports.
- `score-data-model`: the current format version becomes `3.11`. The spec still said `3.8` while the code is at `3.10`, so this also fixes that gap.

## Impact

- **Model:** `types.ts`, `constants.ts`, a new accessor and mutation file, `measure-ops.ts`, `parts.ts`.
- **IO:** `score-schema.ts`, `musicxml/export.ts`.
- **Renderer:** `layout.ts` is the main risk. It assumes one bar sits in one row. The note, barline, header, lyric, annotation and chord passes each have a smaller version of the same assumption.
- **UI:** right-click menu in `App.tsx`, `hit-testing.ts`.
- **Next:** `custom-print-layout` builds on this change. Its columns are made of these bar pieces.
- **Spec:** resolves the mid-bar questions from `openspec/explore/2026-12-21-hymnal-print-layout.md`. No new open questions.
