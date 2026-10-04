# Proposal

## Why

Choir scores often have parts that rest for whole stretches. Printed today, every row still reserves a full band of rests for every part, which wastes space and makes the page harder to follow.

The voice panel already hides empty *verses* per row (`Part.hideEmptyVerses`). This change does the same for a whole *part*. Exploration record: `openspec/explore/2026-10-04-hide-empty-part-per-row.md`.

## What Changes

- **Per-part toggle:** "Hide part when empty in row", in the voice panel's three-dot menu. Stored as `Part.hideWhenEmpty` (default `false`), one undo step, with no guard (like the eye icon).
- **"Empty in a row"** means:
  - only rests, or dots after rests, in every voice
  - no part-anchored annotation in the row
  - no slur or span annotation of the part overlapping the row
  - Collapsed multi-rest blocks count as empty.
- **Score setting:** "Always show every part on the first system" (`displaySettings.showAllPartsOnFirstSystem`, default `false`), in the properties panel.
- **Per-row part set:** each row has its own list of shown parts. Barlines, labels, the bar-number box, system and volta bands, and the cursor anchor to that list. Hiding is vertical only: widths and row packing are unchanged.
- **Zero-part fallback:** if every visible part would hide in a row, the first visible part is shown.
- **Cursor:** an edit that empties the cursor's part hides it immediately. The cursor is kept but not drawn. Typing, pasting or undoing there brings the part back.
- **Navigation skips hidden spots:** arrows, measure jumps, Shift+arrow, annotation and lyric stepping, and auto-advance after note entry.
- **Layout moves out of `ScoreCanvas`** into a `useLayoutPlan` hook in `App`, so navigation can read row membership. Passes 2–11 are unchanged.
- **Format `3.0` → `3.1`:** a MINOR bump with no migration. New fields default to `false`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `part-management`: the new toggle and the first-system setting control.
- `score-data-model`: the two new fields. Also fixes the stale version value (the spec says `"1.1"`, the code says `"3.0"`) by setting it to `"3.1"`.
- `file-io`: older files load with the new fields set to `false`.
- `score-renderer`: per-row part set, emptiness rule, fallback, first-system setting, hidden cursor, and `ScoreCanvas` receiving the plan. Barline and label rules become row-local.
- `canvas-hit-testing`: hidden parts can't be hit.
- `keyboard-input`: every navigation path skips hidden parts, and the cursor is kept when an edit hides its part.

## Product Spec Sections Touched

The product spec is bumped from v31 to v32 (task 1.4). Sections touched:

- §2.6 Multi-voice Layout
- §3.8 Navigation
- §3.14 Multi-voice Editing
- §3.18 Versioning
- §4.3 Data Model
- §4.5 Rendering Architecture

The exploration left no open questions, and this change introduces none.

## Non-goals

- Shrinking measure widths when a part hides.
- Guarding against every part having the flag on. The layout fallback covers rendering.
- Reaching a hidden part with the cursor other than by unchecking the toggle.
- Per-row manual overrides.
- Changing `Part.visible` or `hideEmptyVerses`.

## Impact

- **Model / io:**
  - `types.ts`, `constants.ts`, `parts.ts`, `new-score.ts`, `score-schema.ts`
  - demo score + its sample JSON
  - ~12 test fixtures
- **Renderer:** `layout.ts`, the barline, cursor, header, note and lyric renderers, `hit-testing.ts`
- **App:** new `src/hooks/useLayoutPlan.ts`, `App.tsx`, `ScoreCanvas.tsx` props
- **Navigation:** `navigation.ts`, `selection.ts`, `useKeyboardHandler.ts`
- **UI:** `voice-panel.tsx`, `properties-panel.tsx`
- **Performance:** nothing extra per keystroke. One extra emptiness scan per layout.
