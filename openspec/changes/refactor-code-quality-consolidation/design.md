# Design: refactor-code-quality-consolidation

## Context

Post-M7 the four largest implementation files have accumulated duplication and mixed concerns (full inventory: `openspec/explore/2026-07-04-code-smells-refactor.md`, items A1–E5). The exploration confirmed one behavior bug (B10, revised): `deleteMeasureAtCursor` leaves `Annotation.measureIndex` / `Score.lineBreaks` stale and orphans references to deleted notes. Note-anchored annotations still *render* correctly (annotation-renderer resolves position by `noteId`), which masked the bug — but `findAnnotationAtSlot` selection, cross-row band reservation, `noteId:null` annotations, and lineBreaks all read the stale index.

Constraints: the score canvas stays a pure renderer; all model imports go through `@/src/model`; zundo partializes on `score` — undo/redo semantics must be unaffected; no product-spec version bump (implementation refactor + one capability delta).

## Goals / Non-Goals

**Goals**
- One implementation for every duplicated concept (tick math, IDs, part defaults, cursor stepping, note lookup, greedy fills).
- `mutations.ts` split into single-concern modules with unchanged public API.
- Keyboard handler testable at module level with zero shortcut behavior change.
- Measurable hot-path wins: no whole-score clone per keystroke, linear cut/copy.
- Correct delete-measure bookkeeping, symmetric with insert.

**Non-Goals**
- Declarative keymap registry; new features; rendering changes; paste tick-granularity fix.

## Decisions

### D1 — Tick math home: new `src/model/ticks.ts`
Exports `DURATION_DENOMINATOR`, `durationTicks(duration, division = DEFAULT_DIVISION)`, `noteTicks(note, division = DEFAULT_DIVISION)`. `layout.ts` deletes its `baseTicks`/`computeNoteTicks` bodies and re-exports `computeNoteTicks` (renderers import it) as an alias to preserve its public name.
*Alternative considered*: putting it in `constants.ts` — rejected; constants.ts is data-only today and the functions need `Note` types.

### D2 — Single `makeId(prefix?)` in `src/model/id.ts`
Timestamp+counter form (from mutations.ts) is kept; `Math.random` form dropped. `factory.ts` and `App.tsx` switch to it. Prefixes (`n`, `m`) retained via parameter for debuggability, defaulting to `n`.
*Alternative*: crypto.randomUUID — rejected, longer IDs bloat localStorage payloads for zero benefit.

### D3 — Part defaults: `PART_NAME_DEFAULTS` / `PART_COLOR_MAP` exported from `constants.ts`
Canonical spelling `"Dsc."` (mutations' version — matches spec §3.1). `handleCreateScore` consumes them; its inline `partNames`/`voiceColors` deleted.

### D4 — mutations.ts split with barrel compatibility
New modules under `src/model/`: `ticks.ts`, `id.ts`, `note-factory.ts` (makeRest/makeDot/greedyFill), `entry.ts` (placeSequence + insert*/dot/beat-crossing), `navigation.ts`, `selection.ts` (extend/collapse/slur), `annotations.ts`, `lyrics.ts`, `parts.ts`, `clipboard-ops.ts`, `measure-ops.ts` (insert/delete/duplicate/lineBreak/collapse). `mutations.ts` becomes a pure re-export barrel — **no import site anywhere changes**. `model/index.ts` continues to re-export model types only (mutations were never in the index; keep it that way).
*Alternative*: physically moving imports to new paths — rejected; churns ~10 files and archived-spec references for no functional gain.

### D5 — placeSequence: phase extraction, then clone narrowing
Two separate commits/tasks: (1) extract `buildConsumeChain`, `trimChain`, `distributeSequence`, `validateDotAndTupletPlacement` with the existing whole-score clone intact (pure mechanical, diffable); (2) narrow the clone — copy only the cursor part's measures actually in the consume chain (plus auto-appended measures across all parts). Untouched parts/measures keep reference identity, which *improves* `ScoreCanvas` memo hits and leaves zundo unaffected (it snapshots the whole `score` reference regardless).
Validation phases run **before** splicing where possible (dot-split/tuplet-split need the distribution map, so they stay post-distribution but pre-commit — the return-original-score contract is unchanged).

### D6 — Keyboard handler: hoisted handlers + ref-based listener
`handleGlobalKey` / `handleAnnotationModeKey` / `handleLyricsModeKey` / `handleNoteEntryModeKey` become module-level functions taking a `KeyContext { e, score, editorState, setScore, setEditorState, setUiState, undo, redo }`. The hook keeps a `useRef` of the latest store slice; the window listener registers once (`useEffect` with `[]`) and reads the ref. Arrow/Tab navigation collapses to one block via a `key → direction` map; `/`/`\` accidental blocks merge.
*Alternative*: full declarative binding table — deferred (Non-Goal); higher regression risk than value right now.

### D7 — Shared collapse/expand command
`resolveCollapseAction(score, editorState): { kind: "expand", measureIndex } | { kind: "collapse", start, count } | { kind: "none" }` in `measure-ops.ts`. Keyboard Ctrl+Shift+M and `App.tsx` toolbar both dispatch on it; reject-toast handling stays at the call sites (UI concern).

### D8 — deleteMeasureAtCursor bookkeeping (behavior fix)
Add `shiftMeasureIndicesForDelete(score, deletedIndex)`: lineBreaks — drop entries `=== deletedIndex`, decrement entries `> deletedIndex`; annotations — decrement `measureIndex > deletedIndex`; annotations with `measureIndex === deletedIndex` are **dropped** (their anchor measure is gone; note-anchored ones reference deleted notes anyway). Collect the deleted measure's note IDs across all parts and run the existing `detachNotes` (slurs/annotations/lyrics). Cursor repair unchanged.
*Alternative*: re-anchor `measureIndex === deletedIndex` annotations to the following measure — rejected; the anchor content no longer exists and silent re-anchoring surprises users more than removal.

### D9 — Constants consolidation
`ANNOTATION_STACK_STEP_EXTRA = 2` exported from `layout.ts` (which already owns `ANNOTATION_FONT_SCALE`); annotation-renderer imports it — the "must match" comment pair dies. Header-height offsets become named constants in `layout.ts` co-referenced by a comment in header-renderer (full unification of header geometry is out of scope). `MAX_OCTAVE` (note pitch clamp, ±4) and `MAX_OCTAVE_SHIFT` (entry-state clamp, ±2) both live in `constants.ts`; App.tsx uses the latter.

### D10 — Algorithmic rewrites
- `cutSelection`: one pass over the part's measures replacing selected notes with same-duration rests, then a single `detachNotes` — O(score) total.
- `buildClipboardPayload`: prebuild `id → { note, measureIndex }` map.
- `addPart`: single forward walk carrying the effective time signature.
- `isSlurActive` (App.tsx): hoist `resolveNoteSequence` + id→index map out of the `slurs.some` loop.
- `noteProperties`: `useMemo`, early-exit scan.

## Risks / Trade-offs

- [Silent shortcut regression during handler restructure] → task order enforces "extract with zero behavior change" before any logic edit; add unit tests for the hoisted pure handlers (first tests in the repo — vitest, dev-only dependency); manual QA keymap sweep at the end.
- [Clone narrowing breaks a hidden mutation assumption] → phase-extraction commit lands first so the narrowing diff is tiny; `assertTickAlignment` + DEV smoke checks already run per layout; verify undo/redo and localStorage round-trip manually.
- [Barrel re-export misses a symbol] → `pnpm build` (tsc) catches missing exports at compile time.
- [D8 drops an annotation the user wanted kept] → matches confirm-dialog framing (deleting a non-empty measure already warns); spec delta documents the rule.

## Migration Plan

Pure refactor within one branch; each task group is independently revertible. No data migration — persisted scores are schema-unchanged (D8 only affects future mutations, not stored data).

## Open Questions

- None blocking. (Vitest introduction is intentionally minimal — config + handler tests only; expanding coverage is future work.)
