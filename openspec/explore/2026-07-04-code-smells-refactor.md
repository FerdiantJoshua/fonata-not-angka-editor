# Exploration: Code Smells & Refactoring Opportunities

Status: Initial findings complete — awaiting user prioritization
Last updated: 2026-07-04

## What We're Exploring

A code-quality audit of the four largest/most-touched implementation files, ahead of a
possible housekeeping/refactor change:

- `src/model/mutations.ts` (1768 lines)
- `src/hooks/useKeyboardHandler.ts` (746 lines)
- `src/renderer/layout.ts` (865 lines)
- `src/App.tsx` (437 lines)

Goal: identify duplicated code, inefficient algorithms, magic numbers, misplaced
constants/logic — then propose refactors improving readability, maintainability, and
algorithmic effectiveness. **No implementation in this exploration.**

## Context Gathered

### A. Cross-file duplication (highest-value fixes)

| # | Smell | Locations | Notes |
|---|-------|-----------|-------|
| A1 | **Tick math duplicated** | `mutations.ts` (`DURATION_DENOMINATOR`, `durationTicks`, `noteTicks`) vs `layout.ts` (`DURATION_DENOMINATOR`, `baseTicks`, `computeNoteTicks`) | Same formula `(4 × division) / denominator`, same tuplet scaling — two independent copies of the engine's most load-bearing arithmetic. Belongs in one `src/model/ticks.ts`. |
| A2 | **Three ID generators** | `mutations.ts:makeId` (`m…` prefix), `factory.ts:makeId` (`n…` prefix), `App.tsx:generateId` (`Math.random`) | Three private implementations; `lib/utils.ts` has no `uuid()` (M3 note was wrong, per CLAUDE.md M5). One exported `makeId(prefix?)` in model. |
| A3 | **Part naming/color duplicated + inconsistent** | `mutations.ts` `PART_NAME_DEFAULTS`/`PART_COLOR_MAP` vs `App.tsx` `partNames`/`voiceColors` in `handleCreateScore` | App.tsx uses `"Dsc"`, mutations uses `"Dsc."` — a real inconsistency. `handleCreateScore` hand-builds parts instead of reusing `addPart`-style logic. |
| A4 | **Collapse-toggle logic duplicated** | `App.tsx:handleCollapseToggle` vs `useKeyboardHandler.ts` Ctrl+Shift+M branch | ~25 near-identical lines (expand-if-collapsed, selection→measure range, reject toast). Extract one shared command function. |
| A5 | **`lyricCursorStep` ≡ `annotationCursorStep`** | `mutations.ts:1148` and `:1166` | Verbatim-identical bodies. Merge into one `cursorSlotStep`. |
| A6 | **Note-at-cursor lookup pattern repeated ~12×** | `useKeyboardHandler.ts`, `App.tsx`, `mutations.ts` | `score.parts.find(p => p.id === pos.partId)?.measures[mi]?.notes[ni]` — extract `partById(score, id)` / `noteAtCursor(score, pos)` helpers. |
| A7 | **Layout constants that "must match" renderers** | `layout.ts` `stackStepH = annFontSize + 2` with comment "Must match STACK_STEP in annotation-renderer.tsx" (which redefines `STACK_STEP = fontSize + 2`); `estimateHeaderHeight` magic offsets implicitly mirror `header-renderer.tsx` | Wrong constant location — shared geometry should be exported constants, not parallel literals kept in sync by comment. |

### B. mutations.ts internal smells

| # | Smell | Detail |
|---|-------|--------|
| B1 | **1768-line multi-concern module** | Entry engine + navigation + selection + slurs + annotations + lyrics + parts + clipboard + measure ops + collapse all in one file. Natural split: `ticks.ts`, `note-factory.ts` (makeRest/makeDot), `entry.ts` (placeSequence + insert*), `navigation.ts`, `selection.ts`, `annotations.ts`, `lyrics.ts`, `parts.ts`, `clipboard-ops.ts`, `measure-ops.ts` — re-exported through `model/index.ts` so no import site changes. |
| B2 | **`placeSequence` is ~200 lines, 6 phases** | clone → consume-chain scan → trim → distribute → validate (dot-split, tuplet-split) → reindex. Extract named phase helpers. |
| B3 | **`placeSequence` deep-clones the entire score up front** | `score.parts.map(p => …measures.map(m => …[...m.notes]))` — O(whole score) per keystroke. Only the cursor part's touched measures need cloning. Biggest algorithmic win for large scores. |
| B4 | **`greedyRestFill` whole/half loops are dead weight** | The WHOLE_TICKS/HALF_TICKS while-loops emit quarter rests — exactly what the quarter branch of the following loop would emit anyway. Removable with identical output. |
| B5 | **Three near-identical greedy fill loops** | `greedyRestFill`, `greedyDotFill`, `buildPitchAndDots` — unify around one `greedyFill(ticks, noteForDuration)`. |
| B6 | **10-field dot/rest Note literals repeated ~6×** | `greedyDotFill`, `buildPitchAndDots`, `expandPitch`, `insertDotAtCursor`, `factory.ts:createMeasure`… Extract `makeDot(duration, voice)` next to `makeRest`. |
| B7 | **`cutSelection` is O(selection × score)** | Calls `noteIdToCursorPosition` (full scan) + `deleteAtCursor` (full parts rebuild) per selected note. Select-all + cut on a big score ≈ quadratic with large constants. Single-pass rewrite: map over measures once, replacing selected notes with rests. |
| B8 | **`buildClipboardPayload` inner scan** | `expandedRange × measures × notes.find` — build one id→(note, measureIndex) map first. |
| B9 | **`duplicateMeasure` hand-rolls ID remapping** | Same loop shape as `remapIds`; extract `remapNoteIds(notes)` shared by both. |
| B10 | **`deleteMeasureAtCursor` asymmetric with insert** — REVISED after user recheck | Insert path shifts `lineBreaks`/`annotation.measureIndex` via `shiftMeasureIndicesForInsert`; delete shifts **neither**, and doesn't detach slurs/annotations/lyrics of deleted notes. **However, note-anchored annotations still RENDER correctly** because `resolveAnchor` in annotation-renderer.tsx uses `noteId` and ignores `measureIndex` — the annotation follows its note. The stale `measureIndex` still breaks: (1) `findAnnotationAtSlot` matching → annotation-mode arrow-selection/delete no longer finds the annotation; (2) `computeAnnotationBandMetrics` band reservation when the stale index falls in a different row than the note → annotation silently vanishes; (3) measure-anchored (`noteId:null`) annotations genuinely drift; (4) later `shiftMeasureIndicesForInsert` compounds the drift. `lineBreaks` drift and orphaned slur/annotation/lyric references are unaffected by the noteId rescue and remain real. |
| B11 | **`effectiveTimeSignatureAt` O(n) per call → O(n²) in `addPart`** | Trivial fix: walk once and build measures in the same loop. |
| B12 | **`MAX_OCTAVE = 4` vs toolbar clamp ±2** | `mutations.ts` clamps note octave to ±4; `App.tsx` octave-shift buttons clamp to ±2 with inline literals. Two clamp policies, both magic. |

### C. useKeyboardHandler.ts internal smells

| # | Smell | Detail |
|---|-------|--------|
| C1 | **670-line closure, functions defined per keydown** | `handleGlobalKey`/`handleAnnotationModeKey`/`handleLyricsModeKey`/`handleNoteEntryModeKey` are declared inside `handleKeyDown` — re-created every event. Hoist to module-level functions taking a `KeyContext` (e, score, editorState, setters). Also makes them unit-testable. |
| C2 | **Effect deps on whole `score`/`editorState`** | Listener removed + re-added on every keystroke/state change. Standard fix: keep state in a ref, register the listener once. |
| C3 | **Four copy-pasted arrow-nav blocks + Tab** | Lines 602–648: identical bodies differing only in direction string. One block with a `key → direction` map. |
| C4 | **Repeated `/` and `\` accidental blocks** | Same body modulo `"sharp"`/`"flat"`. |
| C5 | **Imperative if-chains as shortcut registry** | A declarative binding table `{ matcher, mode, action }` would document the entire keymap in one place (and could drive the shortcuts modal). Bigger lift — optional. |
| C6 | **Duplicated selection→measure-range logic** | Ctrl+Shift+M branch (see A4). |

### D. layout.ts internal smells

| # | Smell | Detail |
|---|-------|--------|
| D1 | **Tick math duplicate** | See A1. |
| D2 | **`buildPrelimMeasures` makes 4 passes over the same notes** | noteTickMap, tickSet, notesAtTick, lyricWidthAtTick each re-loop parts×notes. Mergeable into ~2 passes; readability call. |
| D3 | **`estimateHeaderHeight` magic offsets** | `fs*2.2+12`, `fs*1.4+6`, `fs*0.9`, `fs*1.2+8`, `10` — implicitly mirror header-renderer.tsx geometry with no shared constants (see A7). |
| D4 | **`SCORE_FONT` re-export indirection** | layout.ts re-exports a model constant "for renderers" — renderers can import from `@/src/model` directly. |

### E. App.tsx internal smells

| # | Smell | Detail |
|---|-------|--------|
| E1 | **`noteProperties` = `useCallback(...)()` immediately invoked** | Anti-pattern; should be `useMemo`. Also scans every part×measure per render — `selectedNoteId` lookup can early-exit or reuse a note index. |
| E2 | **`isSlurActive` O(slurs × notes) with `indexOf` per note** | `resolveNoteSequence` recomputed inside `slurs.some(...)`; hoist seq + build an id→index map once. |
| E3 | **Dead props / no-op handlers** | `onDot={() => {}}`, `onTie={() => {}}`, `tieActive={false}`, `handleNotePropertyChange` no-op, `onOpenFile`/`onSaveFile`/`onExportMusicXml`/`onImportMusicXml` no-ops. Some are future M8 hooks — worth marking or trimming. |
| E4 | **`handleCreateScore` inline part construction** | See A3. |
| E5 | **Octave shift clamp literals ±2** | See B12. |

## Open Questions

- Should the declarative keymap (C5) be in scope, or is mechanical dedup (C1–C4) enough?

## Decisions Made

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| 1 | Is `greedyRestFill`'s whole/half handling needed? | No — removable | Quarter loop emits identical output for any ≥ quarter remainder. |
| 2 | Does `uuid()` exist in lib/utils? | No | Verified; only `cn` and `clamp`. Three separate ID generators confirmed (mutations, factory, App). |
| 3 | Is "Dsc" vs "Dsc." a real inconsistency? | Yes | `App.tsx:275` vs `mutations.ts:1251`; a score created via New-Score dialog then extended via addPart can get both a "Dsc" and a "Dsc." part. |
| 4 | Do annotations visibly drift after `deleteMeasureAtCursor`? | No (common case) — but model is silently inconsistent | User tested; renderer anchors note-attached annotations by `noteId`, ignoring stale `measureIndex`. Breakage is in `findAnnotationAtSlot` selection, cross-row band reservation, `noteId:null` annotations, lineBreaks, and orphaned references. See revised B10. |
| 5 | One change or tiered changes? | Single combined OpenSpec change | User decision — all tiers + the B10 fix in one spec. |

## Risks & Unknowns

| Risk | Severity | Status |
|------|----------|--------|
| Splitting mutations.ts breaks import sites / archived-spec references | Medium | Mitigate by re-exporting everything through existing paths (`@/src/model/mutations` barrel) |
| placeSequence clone-narrowing (B3) changes structural-sharing assumptions consumers rely on (zundo diffing, memoized renderers) | Medium | zundo partializes on `score` (reference equality per top-level); narrower clones actually *improve* memo hit rates, but needs verification against ScoreCanvas useMemo keys |
| Keyboard-handler restructure regresses a shortcut silently | Medium | Large manual QA matrix; consider extracting first *without* behavior change, adding unit tests on the extracted pure handlers |
| B10 fix changes user-visible behavior (annotation positions after measure delete) | Low | It's a straightforward correctness fix; spec §3.8-adjacent |

## Next Steps

Per user decision (#5): **one combined OpenSpec change** covering, as ordered task groups:

1. Shared-helper dedup: A1, A2, A3, A5, A6, B4, B5, B6, B9, D4, E1, E2 + constants consolidation (A7, D3, B12, E5).
2. Keyboard handler restructure: C1–C4, A4 (shared collapse command), C6; C2 (ref-based listener) included.
3. mutations.ts module split (B1) + placeSequence decomposition (B2).
4. Performance: B3 (narrow clone), B7, B8, B11, D2.
5. B10 bugfix: `shiftMeasureIndicesForDelete` mirroring the insert path (lineBreaks + annotation.measureIndex) + `detachNotes` for the deleted measure's note IDs; the only behavior-changing task group.

→ Proposal to be created via `openspec-propose`.
