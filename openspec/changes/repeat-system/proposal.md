## Why

Repeats are half-modelled and broken. `BarlineType` carries `repeatOpen`/`repeatClose` as values of
`MeasureProperty.barlineEnd`, but `barlineEnd` renders at a measure's **right** edge while an open
repeat belongs at its **left** — `demo-score.ts:66` sets `repeatOpen` on M0 meaning "repeat opens at
M0" and it paints before M1. Neither value was ever settable from the UI, so the feature is
unreachable and off-by-one at the same time.

Scores also cannot express repeat counts (`3x`) or volta brackets (1st/2nd endings) at all, which
rules out most hymn and congregational repertoire — the project's primary target.

Full exploration and the 23 binding decisions: `openspec/explore/2026-09-06-repeat-system.md`.

## What Changes

- **BREAKING** `BarlineType` becomes `normal | double | final | heavy | double-heavy`.
  `repeatOpen`/`repeatClose` are deleted; a 2.0 → 3.0 migration coerces legacy occurrences to
  `normal` and reports it through the existing soft-failure issues channel. Format version bumps to
  3.0 (spec §3.18).
- `MeasureProperty` gains `repeatStart: boolean`, `repeatEnd: boolean`, `repetitionCount: number | null`.
  Booleans cannot encode the left/right confusion the enum permitted. `repetitionCount` is a bar
  property, not a volta property — a plain repeat with no volta can still be `3x`.
- `Score.voltas: Volta[]` — a new Score-level span collection (`{ id, startIndex, endIndex, text }`),
  following the house pattern that point facts live in `measureProperties` and spans live on `Score`
  (as `slurs`, `annotations`, `lineBreaks` already do). Voltas may not overlap; every volta hooks at
  its end. Spec §3.1, §3.4.
- `renderBarlines` (§4.5 Pass 5) flips from measure-iteration to **boundary-iteration**, resolving
  each boundary through a new pure `resolveBoundaryGlyph(left, right, position)`. This is what lets
  `repeatEnd + repeatStart` merge into `:‖:` and split across a line break, and it absorbs the
  hardcoded row-start line as boundary 0.
- New **volta renderer pass**, plus a volta band in `computeLayout` sitting above annotations and
  vertically level with the bar-number box. Always depth 1 — voltas cannot overlap.
- Volta creation via a toolbar button beside collapse and `Ctrl+Shift+B`, both backed by one shared
  `resolveVoltaAction`, mirroring `resolveCollapseAction`'s existing contract.
- Properties panel: `MeasureForm` gains repeat/barline/count controls; new `VoltaForm` for editing a
  selected bracket.
- `keyboard-shortcuts-modal.tsx` audit — 4 wrong entries, ~19 missing. Folded in because the change
  edits that file anyway.
- `createNewScore` resets `voltas: []`.

Resolves spec open questions on repeat semantics. Introduces none.

## Capabilities

### New Capabilities
- `repeat-structure`: repeat start/end marks, repetition counts, volta brackets — their data model,
  invariants, rendering, and edit surface (including the properties-panel controls; there is no
  `measure-properties-panel/spec.md` to extend).

### Modified Capabilities
- `score-data-model`: `BarlineType` values change; `MeasureProperty` gains three fields; `Score` gains `voltas`.
- `score-renderer`: barline pass becomes boundary-resolved; new volta pass; volta band reserved in layout.
- `score-mutations`: volta CRUD; volta index-shifting on measure insert/delete; `duplicateMeasure` ignores repeat flags and volta membership.
- `file-io`: schema for the new fields and the volta overlap invariant; 2.0 → 3.0 migration.
- `keyboard-input`: `Ctrl+Shift+B`; documented shortcut inventory corrected.
- `canvas-hit-testing`: volta brackets become a hit target.
- `multi-rest-collapse`: the structural-event guard must reject repeat flags and volta ranges.

## Non-Goals

- Nested repeats.
- Validating orphan or dangling repeats. A `repeatEnd` with no preceding `repeatStart` is legal
  music (repeat to score start) and must never be flagged.
- Coordinating repeats with the existing `navigation` annotations (D.S./D.C./Fine/Coda); they remain
  an independent jump system.
- Line-break or page-break hinting around repeats and voltas.
- Audio playback of the resulting repeat structure (v2, spec §6).

## Impact

`src/model/types.ts`, `src/io/score-schema.ts`, `src/io/migrations.ts`,
`src/renderer/barline-renderer.tsx`, new `src/renderer/barline-glyphs.ts` and
`src/renderer/volta-renderer.tsx`, `src/renderer/layout.ts`, `src/renderer/hit-testing.ts`,
`src/model/mutations/measure-ops.ts` and a new `voltas.ts`, `src/model/accessors/factory.ts`,
`src/model/mutations/new-score.ts`, `src/hooks/useKeyboardHandler.ts`,
`components/editor/toolbar.tsx`, `components/editor/properties-panel.tsx`,
`components/editor/keyboard-shortcuts-modal.tsx`, `src/model/demo-score.ts` +
`sample/demo-score-sample.json`.

No new dependencies. `ScoreCanvas` stays a pure renderer.
