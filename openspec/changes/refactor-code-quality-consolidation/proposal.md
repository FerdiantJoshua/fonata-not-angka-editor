# Proposal: refactor-code-quality-consolidation

## Why

A code-quality audit (see `openspec/explore/2026-07-04-code-smells-refactor.md`) of the four largest implementation files found systematic duplication (tick math implemented twice, three ID generators, part-naming defaults inconsistent between `App.tsx` and `mutations.ts`), inefficient algorithms (whole-score deep clone on every keystroke, quadratic cut), a 1768-line multi-concern `mutations.ts`, and one real behavior bug: `deleteMeasureAtCursor` does not shift `Score.lineBreaks` / `Annotation.measureIndex` and does not detach orphaned slur/annotation/lyric references, leaving the model silently inconsistent after a measure delete.

## What Changes

All changes are behavior-preserving refactors **except** the last bullet:

- **Shared-helper dedup**: single tick-math module (`durationTicks`/`noteTicks` used by both mutations and layout); one exported `makeId`; one part-naming/color source (fixes the `"Dsc"` vs `"Dsc."` inconsistency); merge the identical `lyricCursorStep`/`annotationCursorStep`; `partById`/`noteAtCursor` lookup helpers; unify the three greedy fill loops; `makeDot` factory; remove `greedyRestFill`'s redundant whole/half loops.
- **Constants consolidation**: annotation stack step (`layout.ts` ↔ `annotation-renderer.tsx` "must match" pair), header-height offsets, octave clamp limits — shared exported constants instead of parallel literals.
- **Keyboard handler restructure**: hoist the four per-event mode handlers to module-level testable functions; collapse the four copy-pasted arrow-navigation blocks; extract the collapse/expand command shared with the toolbar (`App.tsx`); register the window listener once via a state ref.
- **`mutations.ts` module split**: split by concern (ticks, entry, navigation, selection, annotations, lyrics, parts, clipboard-ops, measure-ops) re-exported through the existing `@/src/model/mutations` barrel so no import site changes; decompose `placeSequence` into named phase helpers.
- **Performance**: narrow `placeSequence`'s clone to touched measures only; single-pass `cutSelection`; map-based `buildClipboardPayload`; linear `addPart` time-signature walk.
- **App.tsx cleanups**: `noteProperties` `useCallback()()` → `useMemo`; hoist `isSlurActive` sequence computation; `handleCreateScore` reuses the shared part-defaults source.
- **BREAKING (behavior fix)** — `deleteMeasureAtCursor` SHALL shift `Score.lineBreaks` and `Annotation.measureIndex` down for anchors after the deleted measure (mirroring `shiftMeasureIndicesForInsert`), drop anchors pointing *at* the deleted measure, and detach slurs/annotations/lyrics referencing the deleted measure's notes. Fixes annotation-mode selection (`findAnnotationAtSlot` mismatch), cross-row annotation band reservation, `noteId:null` annotation drift, and lineBreak drift after measure deletion.

## Capabilities

### New Capabilities

None — this change refactors existing capabilities' implementations.

### Modified Capabilities

- `score-mutations`: the "Measure insert / delete" requirement gains delete-side bookkeeping — index shifting for `lineBreaks`/annotations and orphan-reference detachment, symmetric with the insert path.

## Non-Goals

- No new user-facing features, shortcuts, or rendering changes.
- No declarative keymap registry (deferred; mechanical dedup only).
- No fix for the tick-granularity paste limitation documented in M7 notes.
- No changes to archived change folders or the product spec version (implementation-only except the `score-mutations` delta).

## Impact

- **Code**: `src/model/mutations.ts` (split), `src/model/constants.ts`, `src/model/factory.ts`, new `src/model/ticks.ts` (+ sibling modules), `src/hooks/useKeyboardHandler.ts`, `src/renderer/layout.ts`, `src/renderer/annotation-renderer.tsx`, `src/App.tsx`, `lib/utils.ts` (possible `makeId` home).
- **Specs**: delta for `openspec/specs/score-mutations/spec.md` (delete-measure requirement, ~line 152).
- **Risk**: keyboard restructure has a wide manual-QA surface — mitigated by extracting with zero behavior change first; narrowed clones alter structural sharing — verified against `ScoreCanvas` memo keys and zundo snapshots.
- **No dependency or API changes.**
