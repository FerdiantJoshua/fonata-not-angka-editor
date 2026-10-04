# Design

## Context

See proposal.md for the why. The requirements are in the six spec deltas under `specs/`. The full decision trail is in `openspec/explore/2026-10-04-hide-empty-part-per-row.md`, with flows in its `-sequence-diagram.md`.

The current state that shapes the approach:

- **The part order is score-wide.**
  - `computeLayout` (`src/renderer/layout.ts`) builds `visibleParts` and `partOrder` once and stores `plan.partOrder`.
  - The barline, cursor, header and note renderers and `hit-testing.ts` all read `plan.partOrder`.
  - `lyric-renderer.tsx` recomputes `score.parts.filter(p => p.visible)` itself.
- **"First part" logic assumes the same first part on every row.** `computePartHeightBudgets` and `computeRowPositions` hang these on `partOrder[0]`:
  - the bar-number box padding
  - the system annotation band
  - the volta band
  - `barlineTop`
- **Rows only exist after width-based packing** (`packMeasuresIntoRows`). Widths depend on canvas text measurement, so the model layer can't know row membership on its own.
- **Navigation is pure model code** (`src/model/mutations/navigation.ts`, `selection.ts`). Up/down walks `score.parts.filter(p => p.visible)`. The annotation-mode band up/down in `useKeyboardHandler.ts` does the same inline.
- **Layout lives in `ScoreCanvas`** as `useMemo(computeLayout)`, keyed on `[score, pageWidthPx, effectiveViewMode]`. `effectiveViewMode` comes from `usePrintDetection` inside the canvas.

## Goals / Non-Goals

**Goals:**

- Row-local part sets, with no change to horizontal layout.
- One source of truth for "is part P shown at measure M". The canvas and navigation must never disagree.
- No layout work per keystroke.
- Navigation primitives stay pure and keep working unchanged when no lookup is passed (existing tests stay green).

**Non-Goals:**

- Reworking the render passes beyond swapping `plan.partOrder` for `row.partOrder`.
- Making `Part.visible` (the eye) row-aware or guarded.
- Dev-time assertions in production code. The invariant is enforced by a test instead.

## Decisions

### D1. `RowLayout.partOrder: string[]` is the per-row part set

`RowLayout` gains `partOrder`. `LayoutPlan.partOrder` stays as "all visible parts" for consumers that are row-independent (e.g. the voice panel order). Every pass that currently reads `plan.partOrder` while drawing a row switches to `row.partOrder`, and so does `lyric-renderer`'s inline filter.

- *Alternative:* a `hiddenParts: Set` on each row, with consumers filtering `plan.partOrder`. Rejected: every consumer would repeat the filter, and a missed filter fails silently.
- *Why `partOrder` also on the row:* the existing `partTops` / `partBaselines` records are already per row. Parts absent from `row.partOrder` simply have no entries there, so a stray lookup returns `undefined` rather than wrong geometry.

### D2. The part set is computed per row group, before the height budgets

In `computeLayout`'s row loop, after `packMeasuresIntoRows`:

1. Build `rowParts = visibleParts.filter(shownInRow)`.
2. Apply the first-system override: `ri === 0 && showAllPartsOnFirstSystem` → all visible parts.
3. Apply the zero-part fallback: empty → `[visibleParts[0]]`.

`rowParts` then replaces `visibleParts` / `partOrder` in `computePartHeightBudgets`, `computeRowPositions` and `buildMeasureLayout` for that row. Prelim measures, `computeInvalidMeasures` and row packing keep the score-wide `visibleParts`. That's the "vertical only" requirement, and it avoids the cycle where packing → membership → widths → packing.

### D3. The emptiness check is a pure helper over a measure range

`isPartEmptyInRange(score, part, minMeasure, maxMeasure, noteOrderMap)` checks four things:

1. **Notes:** for every measure in the range, including the full span of collapsed blocks, every note is `rest`, or a `dot` whose run starts at a rest. All voices are checked.
2. **Point annotations:** no annotation with `partId === part.id` anchored at a measure in the range.
3. **Span annotations:** none of the part's span annotations has a `[start, end]` order-key interval that intersects the row's interval.
4. **Slurs:** none of the part's slurs does either. Order keys come from the existing `noteOrderMap` / `noteOrderKey`, the same mechanism `computeSpanDepths` already uses for row ranges.

It lives in `layout.ts`, next to `verseHasContentInRow`. It needs row ranges, so it's a renderer concern, not a model accessor.

### D4. Layout moves into a `useLayoutPlan` hook called by `App` (exploration decision 14, option A)

`src/hooks/useLayoutPlan.ts`:

- owns `usePrintDetection` (moved out of `ScoreCanvas`)
- computes `effectiveViewMode`
- memoizes `computeLayout` on the same keys as today
- returns `{ plan, isPrinting }`

`App` passes `plan` and `isPrinting` to `ScoreCanvas`, which drops its own memo and print hook. Passes 2–11 and their memo chain are untouched.

- *Alternative E:* a module-level `WeakMap<Score, plan>` cache shared by the canvas and the key handler. Rejected:
  - it's hidden global state
  - a missed cache-key input silently returns a stale plan
  - it makes handler tests mock a module
- *Reversal cost:* small. Layout is still one pure function, and only the call site moves.

### D5. Navigation gets a model-owned `PartShownLookup` type

`type PartShownLookup = (partId: string, measureIndex: number) => boolean` is defined in the model layer and exported via `@/src/model`, so the model never imports the renderer.

- `buildPartShownLookup(plan)` in `layout.ts` builds a `Map<measureIndex, Set<partId>>` once per plan. It covers every measure index inside collapsed blocks.
- `App` memoizes the lookup on `plan` and adds it to the `useKeyboardHandler({...})` slice as `isPartShownAt`.
- The primitives take it as an **optional trailing argument**. Omitted means "everything shown", so today's behavior and tests are unchanged:
  - `moveCursor`
  - `moveToNextMeasure` / `moveToPrevMeasure`
  - `extendSelection`
  - `cursorSlotStep` (annotation and lyric stepping)

### D6. One shared skip helper, measure-granular

`nextShownMeasure(score, partId, fromIndex, direction, lookup)` walks measure indices (honoring collapsed-group heads) until `lookup` is true. It returns `null` if there is none.

- **Horizontal primitives:** compute their normal step. If the result's measure is hidden, they land on the first note (forward) or last note (backward) of `nextShownMeasure`. If that's `null`, they return the original cursor.
- **Up/down primitives** (D5's `moveCursor` and the inline annotation-band branch): filter candidate parts by `lookup(p.id, measureIndex)` instead of `p.visible`.
- **`extendSelection`** applies the skip to the moving end, then rebuilds the selection from anchor to cursor over the full note sequence. Hidden notes in between stay selected (spec: selection still covers them).

Measure-granular skipping keeps the cost at O(measures skipped). Per-note looping over `cursorSlotStep` would rebuild `resolveNoteSequence` on every step.

### D7. Auto-advance is post-processed at the entry call sites

Entry and paste mutations stay layout-agnostic. In `useKeyboardHandler`, after a mutation returns `newCursor`, apply D6's forward skip if `isPartShownAt(newCursor)` is false.

- *Subtlety:* at that moment the handler only holds the **pre-edit** lookup. The new plan is computed on the next render.
- That's correct for the case that matters. A cursor advancing past the end of a row lands in a row the edit didn't touch, so that row's membership is unchanged.
- *Edge case:* a multi-row paste of rests only, ending exactly at a row boundary, could be judged against stale membership. *Accepted:* the worst outcome is one extra skip, or none, and never a crash. The cursor-renderer still hides correctly from the fresh plan.

### D8. Cursor-on-hidden needs no state change

Per keyboard-input "Cursor is kept when an edit hides its part": no store hook, no clearing. `cursor-renderer` checks `row.partOrder.includes(cursor.partId)` for the cursor's row, and draws nothing if false. This covers the cursor highlight, the active-part bar and the selection highlights for that part in that row.

### D9. Data and format

- `Part.hideWhenEmpty: boolean`, with schema `z.boolean().default(false)`.
- `ScoreDisplaySettings.showAllPartsOnFirstSystem: boolean`, with schema `.default(false)` and an entry in `DEFAULT_DISPLAY_SETTINGS`.
- `CURRENT_VERSION` goes `"3.0"` → `"3.1"`. Same MAJOR, so `resolveMigrationChain` needs no step.
- Unlike `hideEmptyVerses`, there's no `null` and no normalize pass: an absent value already means today's rendering.
- The toggle mutation `toggleHideWhenEmpty(score, partId)` goes in `parts.ts`, mirroring `toggleHideEmptyVerses`.

## Risks / Trade-offs

- **[A pass keeps reading `plan.partOrder`]** → wrong barlines or labels on rows with a hidden part. *Mitigation:* tasks list every reader (barline, cursor, header, note, lyric, hit-testing), plus a grep check for `plan.partOrder` in `src/renderer/` as a task acceptance step.
- **[A future navigation feature forgets the lookup]** → the invisible-cursor problem returns. *Mitigation:* an invariant test drives every navigation key in every mode over a fixture with a hidden middle row and asserts the cursor never ends on a hidden spot unless the score changed. The named `PartShownLookup` type makes the consumers greppable.
- **[The first-part refactor in `computePartHeightBudgets` / `computeRowPositions` shifts geometry for ordinary rows]** *Mitigation:* when nothing is hidden, `rowParts` equals `visibleParts`, so a regression test asserts the plan is deep-equal to today's plan for the demo score with all flags off.
- **[The auto-advance check in D7 uses the pre-edit lookup]** *Mitigation:* dedicated tests for entering the last note of a row, both when the next row is hidden and when it is not. The multi-row rest-paste edge case is accepted (see D7).
- **[Stale canonical type block]** The `score-data-model` main spec's "Canonical Score type hierarchy" code block won't list the new fields: it's a 200+ line block, and a MODIFIED delta would have to copy it whole. *Trade-off accepted:* the ADDED "Part carries a hide-when-empty flag" requirement and the modified display-settings requirement are normative. The product spec §4.3 is updated as part of the v32 bump (task 1.4).
- **[`ScoreCanvas` loses its print detection]** *Mitigation:* `isPrinting` arrives as a prop from the same hook, so zoom forcing in the canvas reads the same value layout used.

## Migration Plan

- File format: additive MINOR bump. Old files load unchanged. A `3.1` file opened by an older build is rejected by the existing newer-version gate, which is today's behavior for any newer MINOR.
- No data migration. Rollback means reverting the code. Saved `3.1` files would then need the older build's version gate, which is the same as for any MINOR bump.
