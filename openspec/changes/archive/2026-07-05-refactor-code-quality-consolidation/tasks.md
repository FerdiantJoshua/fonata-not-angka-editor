# Tasks: refactor-code-quality-consolidation

Ordered so every group leaves the app fully working (`pnpm build` clean + manual smoke).
Groups 1–2 create the shared foundations; later groups consume them.

## 1. Shared foundations (dedup targets)

- [x] 1.1 Create `src/model/ticks.ts`: `DURATION_DENOMINATOR`, `durationTicks(duration, division?)`, `noteTicks(note, division?)`; switch `mutations.ts` to it; delete its local copies
- [x] 1.2 Switch `src/renderer/layout.ts` to `ticks.ts` (delete local `DURATION_DENOMINATOR`/`baseTicks`/`computeNoteTicks` bodies; keep `computeNoteTicks` re-export alias for renderer imports)
- [x] 1.3 Create `src/model/id.ts` with `makeId(prefix = "n")`; migrate `mutations.ts`, `factory.ts`, and `App.tsx` (`generateId`) to it
- [x] 1.4 Export `PART_NAME_DEFAULTS` / `PART_COLOR_MAP` from `src/model/constants.ts` (canonical `"Dsc."`); consume in `mutations.ts` and `App.tsx:handleCreateScore`; delete the inline `partNames`/`voiceColors`
- [x] 1.5 Create `makeDot(duration, voice?)` next to `makeRest` in a `src/model/note-factory.ts`; replace the ~6 inline dot/rest Note literals (mutations + factory)
- [x] 1.6 Unify `greedyRestFill`/`greedyDotFill`/`buildPitchAndDots` around one `greedyFill(ticks, noteForDuration)`; delete `greedyRestFill`'s redundant whole/half while-loops
- [x] 1.7 Add `partById(score, partId)` and `noteAtCursor(score, pos)` helpers; replace the ~12 inline `score.parts.find(...)?.measures[mi]?.notes[ni]` chains in `useKeyboardHandler.ts`, `App.tsx`, `mutations.ts`
- [x] 1.8 Merge `lyricCursorStep`/`annotationCursorStep` into one `cursorSlotStep` (keep both exported names as aliases)
- [x] 1.9 Constants consolidation: export `ANNOTATION_STACK_STEP_EXTRA` from `layout.ts` and import in `annotation-renderer.tsx` (kill the "must match" pair); name the `estimateHeaderHeight` magic offsets; add `MAX_OCTAVE` + `MAX_OCTAVE_SHIFT` to `constants.ts` and use in `mutations.ts` + `App.tsx` octave buttons; drop `layout.ts`'s `SCORE_FONT` re-export (import from `@/src/model` at use sites)

## 2. App.tsx cleanups

- [x] 2.1 Convert `noteProperties` from `useCallback(...)()` to `useMemo` with early-exit note lookup
- [x] 2.2 Rework `isSlurActive`: hoist `resolveNoteSequence` + id→index map out of the `slurs.some` loop
- [x] 2.3 Mark or remove dead no-op props (`onDot`, `onTie`, `tieActive`, `handleNotePropertyChange`) with explicit `// M8` comments where they are future hooks

## 3. Keyboard handler restructure (zero behavior change)

- [x] 3.1 Hoist `handleGlobalKey`/`handleAnnotationModeKey`/`handleLyricsModeKey`/`handleNoteEntryModeKey` to module-level functions taking a `KeyContext`; `handleKeyDown` becomes a thin dispatcher
- [x] 3.2 Collapse the four arrow-navigation blocks + Tab into one block driven by a `key → direction` map; merge the duplicate `/` and `\` accidental blocks
- [x] 3.3 Add `resolveCollapseAction(score, editorState)` to the model layer; dispatch it from both the Ctrl+Shift+M branch and `App.tsx:handleCollapseToggle`/`collapseState` (delete the duplicated ~25 lines)
- [x] 3.4 Register the window keydown listener once via a `useRef` of the latest store slice (`useEffect` with `[]`)
- [x] 3.5 Add vitest (dev dependency, minimal config) + unit tests for the hoisted handlers: one per mode covering a representative key each, plus arrow-map navigation and Ctrl+Shift+M dispatch
- [x] 3.6 Manual QA sweep of the full shortcut matrix (note entry, durations, accidentals, articulations, navigation, selection, slur, lyrics mode, annotation mode, clipboard, measure ops, collapse, undo/redo)

## 4. mutations.ts module split

- [x] 4.1 Split `mutations.ts` into `entry.ts`, `navigation.ts`, `selection.ts`, `annotations.ts`, `lyrics.ts`, `parts.ts`, `clipboard-ops.ts`, `measure-ops.ts` under `src/model/`; `mutations.ts` becomes a pure re-export barrel (no import site changes anywhere)
- [x] 4.2 Decompose `placeSequence` into named phase helpers (`buildConsumeChain`, `trimChain`, `distributeSequence`, `validateDotAndTupletPlacement`) with the existing clone strategy intact — mechanical extraction only
- [x] 4.3 Extract `remapNoteIds(notes)` shared by `remapIds` and `duplicateMeasure`
- [x] 4.4 `pnpm build` + smoke: entry, paste, cut, duplicate, collapse all behave identically

## 5. Performance

- [x] 5.1 Narrow `placeSequence`'s clone to the cursor part's consumed measures (+ auto-appended measures across parts); verify untouched parts keep reference identity, undo/redo and localStorage round-trip intact
- [x] 5.2 Rewrite `cutSelection` as a single pass over the part's measures (replace selected notes with same-duration rests) + one `detachNotes` call
- [x] 5.3 `buildClipboardPayload`: prebuild id→{note, measureIndex} map, drop the nested `measures × notes.find` scan
- [x] 5.4 `addPart`: single forward walk carrying the effective time signature (remove per-measure `effectiveTimeSignatureAt` calls)

## 6. deleteMeasureAtCursor bookkeeping fix (behavior change — see spec delta)

- [x] 6.1 Add `shiftMeasureIndicesForDelete(score, deletedIndex)` in `measure-ops.ts`: lineBreaks (drop ==, decrement >), annotations (drop ==, decrement >)
- [x] 6.2 In `deleteMeasureAtCursor`: collect the deleted measure's note IDs across all parts, run `detachNotes`, then apply the index shift
- [x] 6.3 Unit tests per the spec-delta scenarios: later annotation anchors shift, lineBreaks shift/drop, orphaned slur/annotation/lyric references detach
- [x] 6.4 Manual verification: delete a measure before an annotation → annotation-mode arrow-selection finds and deletes it; forced line break after the deleted measure stays on the same musical measure

## 7. Wrap-up

- [x] 7.1 `pnpm build` clean; full manual smoke against the demo score (entry, clipboard, collapse, lyrics, annotations, undo depth)
- [x] 7.2 Update `CLAUDE.md`: new model module map, single `makeId`, ticks module, keyboard handler structure, deleteMeasureAtCursor fix note
