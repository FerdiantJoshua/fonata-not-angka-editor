# Exploration: Hide empty part per row

**Status:** Complete — 14 decisions made, no open questions. Handed off to `/opsx:propose`.
**Last updated:** 2026-10-04

## What We're Exploring

The voice panel's three-dot menu already has **"Hide empty verses per row"** (`Part.hideEmptyVerses`).

The goal: a second, sibling checkbox that hides a **whole part** in any row where that part is empty.

- "Voice" in the panel UI = a `Part` in the model.
- It is *not* `Note.voice` (that is polyphony inside one part).
- So the new setting lives on `Part`, next to `hideEmptyVerses`.

## Context Gathered

### How the existing verse toggle works

- **UI:** `components/editor/voice-panel.tsx` — a `DropdownMenuCheckboxItem` bound to `part.hideEmptyVerses`.
- **Handler:** `src/App.tsx` `handleToggleHideEmptyVerses` → `toggleHideEmptyVerses(score, partId)` in `src/model/mutations/parts.ts`. One undo step.
- **Layout:** `src/renderer/layout.ts` `computeRowPositions`, at the "hideEmptyVerses" comment.
  - For each verse, it checks whether any note in the current row has a syllable.
  - Only those verses get lyric height.
- **Contained:** nothing outside that one loop knows the flag exists.

### Where the new field goes (model / io)

`Score.parts` is an array of `Part` objects. **No new Part is created.** The new setting is one more **field on each existing `Part` object**, the same way `hideEmptyVerses` is.

```
Score
  parts: Part[]
    Part
      id, name, color, visible
      measures: Measure[]
      lyricLines: LyricLine[]
      hideEmptyVerses: boolean | null    <-- existing per-part setting
      hideWhenEmpty: boolean             <-- NEW, working name
```

Files that would change:

| File | Change |
|---|---|
| `src/model/types.ts` | add the field to `interface Part` |
| `src/io/score-schema.ts` | `partSchema` gets `z.boolean().default(false)` |
| `src/model/constants.ts` | `CURRENT_VERSION` `"3.0"` → `"3.1"` (same major, so no migration step) |
| `src/model/mutations/parts.ts` | `addPart` defaults to `false`; new `toggleHideWhenEmpty(score, partId)` |
| `src/model/mutations/new-score.ts` | new-score parts default to `false` |
| `src/model/demo-score.ts` + `sample/demo-score-sample.json` | add the field (keep both in sync) |
| test fixtures (~12 files with literal `Part` objects) | add the field (TS strict requires it) |

Why this is simpler than `hideEmptyVerses`:

- `hideEmptyVerses` is `boolean | null`. An old file reads as `null`, and `normalizeHideEmptyVerses` maps that to `true` to preserve rendering pre-1.3 scores already had.
- The new field has no earlier behaviour to preserve. If an old file doesn't have it, it reads as `false` (= today's rendering).
- So it's a plain `boolean`: no `null`, no normalize step, no migration function.

### The part that really costs effort: `partOrder` is score-wide

`computeLayout` builds `visibleParts` and `partOrder` **once for the whole score** and stores them in `plan.partOrder`.

Readers of `plan.partOrder` that would switch to a per-row list (`RowLayout.partOrder`):

- `barline-renderer.tsx` — barline span from the first part to the last part
- `cursor-renderer.tsx` — "next part" lookup
- `header-renderer.tsx` — part labels per row
- `hit-testing.ts` — part-band lookup, and the system band resolving to `partOrder[0]`
- `note-renderer.tsx` — part iteration
- `lyric-renderer.tsx` — computes `visibleParts` itself to find the next part (for the draft-caret fallback)

Layout logic tied to "the first part" that must become "the first part **shown in this row**":

- bar-number box padding (`firstPartNaturalAbove`)
- system annotation band
- volta band
- `barlineTop`

### Horizontal layout stays score-wide

Row packing needs measure widths. If widths depended on which parts are hidden, the logic would go in a circle:

```
measure widths --> decide row packing --> which row a measure is in
       ^                                         |
       |                                         v
       +---- which parts are hidden <---- is the part empty in this row?
```

Decision: hide **vertically only**. Tick slots and widths still come from every `visible` part.

- An empty part is all rests (by default one per beat), so it rarely adds extra tick slots anyway.
- `assertTickAlignment` keeps working unchanged.

### Navigation analysis: complexity, latency, maintainability

#### The problem in one line

Navigation (pure model code) must answer "is part P shown at measure M?". Only the `LayoutPlan` knows, because rows come from width-based packing:

- widths depend on canvas `measureText` and page size
- `packMeasuresIntoRows` is the only place rows are decided

Row membership does **not** depend on view mode or zoom: `packMeasuresIntoRows` doesn't take `viewMode`. So one plan per score answers the question for every view.

#### Where the lookup could come from

| Option | How | Verdict |
|---|---|---|
| A. Lift the layout into `App` | New hook `useLayoutPlan(score, viewMode)` memoized on `score` (print detection moves with it). `App` passes `plan` to `ScoreCanvas` as a prop, and passes `isPartShownAt` into the `useKeyboardHandler({...})` slice it already builds. | **Recommended.** One layout per score change (same as today). `ScoreCanvas` stays "props in, SVG out", arguably purer. No store changes, nothing touches zundo or localStorage. |
| B. `ScoreCanvas` publishes the lookup | A callback or effect writes it to `uiState`. | Works, but it's state derived from a render pushed back into the store. It's one render behind right after an edit, and a non-score field has to stay out of zundo's `partialize`. |
| C. Navigation re-runs `computeLayout` per keypress | — | Rejected. It duplicates the work, and in the browser `defaultMeasureText` creates a canvas element per call. |
| D. Re-derive rows in the model | — | Rejected. It duplicates the width logic and drifts out of sync. |

#### Latency (measured)

A scratch vitest benchmark on the sample files, run in Node. Node uses the estimate fallback instead of canvas `measureText`, so the browser will be slower in absolute terms:

| Score | Measures × parts | `computeLayout` | `moveCursor` |
|---|---|---|---|
| Happy - Despicable Me 2 | 104 × 4 | 1.74 ms | 0.0002 ms |
| Demo Score | 31 × 4 | 1.12 ms | 0.0001 ms |
| Lord, I Stretch My Hands | 42 × 4 | 0.76 ms | 0.0001 ms |

What this means:

- With option A, a keypress does **no layout work**. The lookup is a prebuilt `Map<measureIndex, Set<partId>>`, built once per layout in O(rows × parts).
- The "is the part empty in this row" scan is added to layout: O(notes in the row) per flagged part, plus one pass over slurs and annotations. That is the same order as the existing `verseHasContentInRow` scan, so a small fraction of today's ~1–2 ms.
- Skipping hidden rows: jump **per measure**, not per note. That makes it O(measures skipped), even through a long empty stretch. A per-note loop on `cursorSlotStep` would be O(slots × notes), because `resolveNoteSequence` rebuilds the sequence on every call. That's a few ms in the worst case, still acceptable, but per-measure is cleaner.
- Net: no noticeable latency. Arrow keys stay O(1)-ish.

#### Every navigation path that needs the rule

Found in `src/hooks/useKeyboardHandler.ts` and `src/model/mutations/{navigation,selection}.ts`:

| # | Path | Mode | Change |
|---|---|---|---|
| 1 | `moveCursor` ←/→ | note entry, select | skip measures where the part is hidden |
| 2 | `moveCursor` ↑/↓ | note entry, select | filter by `isPartShownAt(p, measureIndex)` instead of `p.visible` |
| 3 | `moveToNextMeasure` / `moveToPrevMeasure` | note entry | skip hidden measures |
| 4 | `extendSelection` (Shift+←/→) | all modes that use it | skip hidden measures (the selection itself still covers them, per decision on selections) |
| 5 | `annotationCursorStep` (= `cursorSlotStep`) ←/→ | annotation | skip hidden measures |
| 6 | Annotation band ↑/↓ (walks `score.parts.filter(p => p.visible)` inline, `useKeyboardHandler.ts` ~line 254) | annotation | filter by the lookup |
| 7 | `lyricCursorStep` (= `cursorSlotStep`) | lyrics | same as 5. Lyrics on an all-rest part are unlikely, but the path exists. |
| 8 | Auto-advance after entering a note (cursor moves to the next slot, possibly into the next row) | note entry | skip ahead, same as arrow keys (decision 13) |
| — | Mouse click / annotation drag | — | Free: hit-testing only sees drawn parts |
| — | Ctrl+A select all | — | No change. Covers hidden content, which is expected. |

Implementation shape that keeps maintenance low:

- One pure helper in `src/model/mutations/navigation.ts`: `nextShownMeasure(score, partId, fromIndex, direction, isPartShownAt)`.
- Primitives 1, 3, 4 and 5/7 take an **optional** `isPartShownAt` argument. If it's omitted, behavior is unchanged, so existing tests and callers keep working.
- Paths 2 and 6 swap one filter.
- Roughly 7 call sites, 1 helper, 1 hook. Medium size, very mechanical.

#### Maintainability risk and guardrail

- **Main risk:** a future navigation feature forgets to pass `isPartShownAt`, and the cursor lands on an invisible part again.
- **Guardrail 1:** an invariant test. Use a fixture with a flagged part hidden in the middle row. Drive every navigation key in every mode, and assert the cursor never ends on a hidden part (unless the score changed, per decision 9).
- **Guardrail 2:** a named type `PartShownLookup`, so a grep finds every consumer.
- **Cost of option A:** layout moves from `ScoreCanvas` into a hook. That's one file move, plus print detection moving with it. CLAUDE.md principle 3 still holds.

### Layout placement: A (lift into App) vs E (shared cache)

**Today:** `ScoreCanvas.tsx` (400 lines) owns `usePrintDetection` → `effectiveViewMode` → `useMemo(computeLayout)`. 11 render passes plus hit-testing then read that `plan` (~44 references). Nothing outside the canvas uses layout. `App.tsx` is already 1155 lines.

```
TODAY                                  OPTION A                                OPTION E
App                                    App                                     App
 |-- useKeyboardHandler(slice)          |-- plan = useLayoutPlan(score, view)   |-- useKeyboardHandler(slice)
 |                                      |-- useKeyboardHandler({...slice,       |      (reads getLayoutPlan(score)
 |                                      |     isPartShownAt: plan lookup})      |       inside the keydown handler)
 '-- <ScoreCanvas score ...>            '-- <ScoreCanvas plan={plan} score ...> '-- <ScoreCanvas score ...>
       |-- usePrintDetection                  |-- usePrintDetection (zoom only)        |-- usePrintDetection
       |-- plan = useMemo(computeLayout)      '-- 11 passes read plan prop             |-- plan = getLayoutPlan(score, ...)
       '-- 11 passes read plan                                                         '-- 11 passes read plan
                                       new: src/hooks/useLayoutPlan.ts         new: getLayoutPlan() in src/renderer
                                       (print detection moves into it)         WeakMap<Score, plan> cache
```

Rough diff:

| | Option A: lift into `App` | Option E: shared cache |
|---|---|---|
| New code | `src/hooks/useLayoutPlan.ts` (~25 lines: print detection + memo) | `getLayoutPlan(score, width, viewMode)` (~20 lines: a `WeakMap` keyed on the immutable score object) |
| `ScoreCanvas.tsx` | Drop `useMemo(computeLayout)` and take `plan` as a prop. Keeps `usePrintDetection` for zoom, or receives `isPrinting` as a prop. ~10 lines changed. | Swap `useMemo(computeLayout)` for `getLayoutPlan`. ~3 lines. Props unchanged. |
| `App.tsx` | +3 lines: call the hook, pass `plan`, put the lookup into the keyboard slice | +0–1 lines |
| Keyboard handler | `StoreSlice` gains `isPartShownAt` | Calls `getLayoutPlan(score)` itself |
| Tests | Handler tests pass a stub `isPartShownAt`. Easy. | Handler tests either compute a real layout or mock the module. Clumsier. |

Consequences:

| | Option A | Option E |
|---|---|---|
| Data flow | Explicit. It's visible in props who uses layout. | Hidden. Global module state, not visible in props. |
| CLAUDE.md principle 3 ("ScoreCanvas is a pure renderer") | Strengthened: the canvas no longer computes layout either | Unchanged |
| Runtime cost | Same as today. One memoized layout per score / page size / view change. `App` already re-renders on every cursor move, and the memo absorbs it. | Same as today. A cache hit whenever the canvas already laid out that score object. |
| Failure mode | A forgotten prop is a compile error | A wrong cache key (e.g. forgetting page size) silently returns a stale plan. A `WeakMap` can't leak, but keys must include every layout input. |
| `App.tsx` size | +3 lines to an already large file (logic stays in the hook file) | No growth |

Future cost (what each makes easier later):

- **Any feature that needs layout outside the canvas:**
  - row-aware navigation (e.g. "next row" or Home/End to row start)
  - "page 2 / 5" in the status bar or top bar
  - scroll-cursor-into-view
  - a "go to page" command
  - print/export dialogs that show the page count
- Today none of these exist (grep finds no `scrollIntoView` or page-count consumers outside the canvas). Each would hit the same wall this feature hits.
- **A:** each one is another prop or slice field from a plan `App` already holds. That's cheap and explicit.
- **E:** each one calls `getLayoutPlan` again. That's cheap too, but the number of hidden-dependency call sites grows.
- **Reversal cost:** A → E or E → A is a small mechanical change either way (layout is already one pure function), so neither choice locks the project in.

Recommendation: **A.** The extra code is about the same. A keeps dependencies explicit and testable, and it suits the likely next layout-aware features. E is the minimal-diff option if keeping `ScoreCanvas`'s props untouched matters more.

## Open Questions

None. All questions are answered.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | What is "empty in a row"? | Every note of the part in the row is a rest, or a dot following a rest. Checked across **all voices**. **And** the part has no part-anchored annotation in the row. **And** no slur or span annotation (e.g. hairpin) of that part **overlaps** the row, so a span that only passes through the row also blocks hiding. Collapsed multi-rest blocks count as empty. | A part never disappears while it carries a dynamic, hairpin or slur, and a span's middle segment always has a baseline to draw on. |
| 2 | Up/Down onto a part hidden in this row | Up/Down **skips** parts hidden in the cursor's row. To reach one, the user unchecks the toggle in the left panel, then navigates as usual. | No ghost strip, no visual-less cursor stops. |
| 3 | Guarding the flag | **No guard and no auto-toggling.** The checkbox is always available, even on the sole visible part. Deleting a part does not change other parts' flags. This matches the eye icon, which can already hide every part (`handleVoiceToggleVisibility` has no guard, `removePart` ignores visibility). | The user owns this. The flag is meant to be turned on for printing and off while editing. |
| 4 | First system | A score-level setting, **off by default**: "Always show every part on the first system". Proposed home: `displaySettings.showAllPartsOnFirstSystem`, a checkbox in `properties-panel.tsx` next to "Show Bar Numbers". | User choice. Off means the first row hides empty parts like every other row. |
| 5 | Part labels | A hidden part's label is simply absent from that row. | The remaining labels identify their parts. |
| 6 | File format | New field, schema default `false`, version bump. | Old files render exactly as before. |
| 7 | Naming | The model field lives on `Part`. The panel's "voice" = Part. | `Note.voice` is a different concept. |
| 8 | Horizontal layout | Hide vertically only. Widths stay score-wide. | Avoids the circular row-packing dependency. |
| 9 | Cursor's part becomes empty in its row | **Final.** The cursor is **kept** (not cleared, not pinned). The part hides immediately, and the cursor simply isn't drawn, because its part has no geometry in that row. Any input that adds content at the cursor (typing a note, paste, undo) makes the part non-empty, so it reappears. Once the cursor moves away, the spot is only reachable again by unchecking the flag. | Layout depends only on the score: screen = print, layout memo stays `[score]`, and no cursor-clearing hook is needed. |
| 11 | Zero-part row | Layout-only fallback: if every visible part would hide in a row, the **first visible part** is shown in that row. No UI guard, no data change. | Multi-rest-only rows are empty for every part by definition (`collapseMeasures` requires all parts to be rests). Without this they'd vanish from print. |
| 13 | Auto-advance into a row where the part is hidden | Skip ahead to the next row where the part is shown, same as arrow keys. | One rule: the cursor never *moves onto* a hidden spot. It's only ever on one because an edit hid it (decision 9). |
| 14 | Where the layout lives | **Option A.** Pass 1 (`computeLayout`) moves from `ScoreCanvas` into a new `src/hooks/useLayoutPlan.ts` hook called by `App`. Print detection moves with it. `ScoreCanvas` receives `plan` and `isPrinting` as props. Passes 2–11 and hit-testing are unchanged. `App` builds a `PartShownLookup` from the plan and passes it to `useKeyboardHandler`. | Pure relocation, same cost per keystroke. Explicit, compile-checked data flow, easy to test with a stub lookup. Suits likely future layout-aware features (page count, scroll-into-view, row navigation). |
| 12 | Selection spanning a hidden row | The highlight skips the hidden part's measures. Copy and cut still include its rests. | Expected. The model is unchanged, only drawing differs. |
| 10 | Left/Right into a row where the cursor's part is hidden | Skip ahead (or back) to the next row where the part is shown. Stay put if there is none. | Otherwise the cursor would step through every note of a hidden bar with no visual cue. Consistent with decision 2. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| `plan.partOrder` → `row.partOrder` touches 5–6 render passes plus hit-testing. Missing one gives wrong barlines or labels in rows with hidden parts. | High | Open — the list is above; tasks need one per reader |
| "First part" logic (bar-number box, system band, volta, `barlineTop`) assumes `partOrder[0]` is the same on every row | High | Open |
| Navigation can't see rows. It needs an `isPartShownAt(partId, measureIndex)` lookup built from the plan, which lives inside `ScoreCanvas`'s `useMemo` today. | High | Analyzed (see Navigation analysis). Resolved by decision 14 (option A) |
| **Every navigation path** needs the skip rule. 8 paths are listed in the Navigation analysis. A future path that forgets it brings back the invisible cursor. | Medium | Mitigated by an invariant test over every nav key in every mode, plus a named `PartShownLookup` type |
| Renderers must handle "cursor's part is not in this row's `partOrder`": `cursor-renderer` (cursor, selection highlight, active-part bar) draws nothing for it, instead of reading a missing baseline. | Medium | Open — falls out of decision 9 |
| A selection that spans a hidden row | Low | Resolved by decision 12, needs one spec scenario |
| Zero-part row. Guaranteed for multi-rest-only rows when every part is flagged. | Medium | Resolved by decision 11 |
| Slur or hairpin spanning across a hidden row | Low | Resolved by decision 1 (overlap rule) |
| `lyric-renderer.tsx` computes `visibleParts` itself for the draft-caret fallback ("below the next part's top"). It must use the row's `partOrder`. | Low | Part of the partOrder audit |
| New `displaySettings` field → schema `.default(false)`, plus `DEFAULT_DISPLAY_SETTINGS` in `constants.ts`. Ships in the same `3.0 → 3.1` bump as the Part field. | Low | Mechanical, same pattern as `showBarNumbers` |
| Test-fixture churn: ~12 files build literal `Part` objects | Low | Mechanical |
| The rendered output of `demo-score.ts` and `sample/demo-score-sample.json` must stay in sync | Low | Known convention |

## Next Steps

- Exploration complete. Proposal is being created with `/opsx:propose`. Capabilities likely touched:
  - `part-management` (the new toggle)
  - `score-data-model` (new `Part` field + new `displaySettings` field)
  - `file-io` (defaults + version `3.0` → `3.1`)
  - `score-renderer` (per-row part set, first-part logic, zero-part fallback, cursor not drawn on a hidden part, layout hook)
  - `canvas-hit-testing` (row-local part order)
  - `keyboard-input` (8 navigation paths skip hidden spots)
- Bump the product spec (`not-angka-editor-spec-v31.md`) as part of the change.
