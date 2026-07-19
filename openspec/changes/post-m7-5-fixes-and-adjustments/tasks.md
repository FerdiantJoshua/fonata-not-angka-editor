# Tasks: post-m7-5-fixes-and-adjustments

Ordered lightest-first per the user's decision (quick fixes → interaction adjustments → time signature → tuplets). Spec refinement rules: task group 1 bumps the product spec v21 → v22 once, covering all nine items.

## 1. Product spec bump (v21 → v22)

- [x] 1.1 `git mv not-angka-editor-spec-v21.md not-angka-editor-spec-v22.md`; bump `Version:` header, `Last updated:`, closing footer; update references in `openspec/config.yaml` and `CLAUDE.md`
- [x] 1.2 Rewrite the affected spec sections: §3.11 (post-delete reselect, Alt+↑/↓ stack cycling, annotation bounding hit rects), §3.15/§3.13 (line-break "after bar N" UI mapping, marker at right barline), §5.2 (canvas `user-select: none`; context-menu collapse honors selection), §3.13 lyrics (transient draft overlay), §2.4/§4.6 (time signature dialog + `Ctrl+Shift+K` + UiState fields; effective-TS beat grouping), §3.5 (tuplet binding note: `Ctrl+2–7` pending spike, `Alt+2–7` fallback)

## 2. Quick fixes

- [x] 2.1 Annotation bounding hit rects: in `renderAnnotations`, emit a transparent `<rect>` behind each glyph `<text>` carrying the same `data-hit={annotationHitValue(id)}`, sized via `measureText()` + fontSize with padding (design D1)
- [x] 2.2 Post-delete reselect: in `handleAnnotationModeKey`'s Delete branch, re-run `findAnnotationAtSlot` against the post-delete score and select the result (design D2); update/extend `useKeyboardHandler.test.ts`
- [x] 2.3 Canvas text selection: add `select-none` to the ScoreCanvas scroll container (design D5)
- [x] 2.4 Context-menu collapse honors selection: in `handleContextCollapseExpand`, derive the selection's measure range and use it when the clicked measure lies inside (share `resolveCollapseAction` where practical); single-measure fallback otherwise (design D6)
- [x] 2.5 Verify group 2 in the browser: annotation click (on and between glyph strokes, stacked members), delete-delete without cursor round-trip, Shift+Click with no blue overlay, right-click collapse of a 4-measure selection

## 3. Interaction adjustments

- [x] 3.1 New accessor `annotationsAtSlot(score, partId, measureIndex, noteId)` in `src/model/accessors` returning matches in array (stack) order; unit test
- [x] 3.2 `Alt+↑/↓` stack cycling in `handleAnnotationModeKey` (wrap-around, band unchanged, guarded on `e.altKey` before the plain-arrow branch); unit test branch ordering vs plain arrows (design D3)
- [x] 3.3 Line-break UI mapping "after bar N": all toggle surfaces (`Ctrl+Shift+Enter`, context-menu item, marker click already passes stored index) target stored `N+1`; last-measure no-op; drop the now-unreachable measure-0 guard if it conflicts (design D4); unit tests for the mapping
- [x] 3.4 Line-break marker placement: `drawLineBreakMarkers` renders `↵` at the right edge of the measure-layout entry containing stored `S−1` (collapsed-block right edge when inside a block); `data-hit` keeps stored index `S`
- [x] 3.5 Transient lyric draft overlay: in `renderLyrics`, when in lyrics mode and `baselineOf` is null for the active slot, draw draft + caret at part content bottom + `LYRIC_FIRST_BASELINE_GAP`, `pointerEvents="none"`, no layout change (design D7)
- [x] 3.6 Verify group 3 in the browser: Alt+↑/↓ across a 3-stack with wrap, break-after marker position + click-remove + undo, first-syllable draft visible in an empty row then reflow on commit

## 4. Time signature change UI

- [x] 4.1 Extract shared accessor `effectiveTimeSignatures(score)` (per-measure walk of `timeSignatureChange`); migrate `computeInvalidMeasures` and `addPart` to it; unit test against the demo score's M17/M18 changes
- [x] 4.2 Mutation `setMeasureTimeSignatureChange(score, measureIndex, ts | null)` writing across all parts, never touching notes/annotations; unit tests (set, clear, content-mismatch flags not blocks)
- [x] 4.3 `UiState.timeSignatureDialogOpen` + `timeSignatureMeasureIndex`; new `components/editor/time-signature-dialog.tsx` cloned from `key-change-dialog.tsx` (numerator 2–12, denominator 2/4/8, Apply/Remove); wire in `App.tsx`
- [x] 4.4 `Ctrl+Shift+K` in `handleGlobalKey` (preventDefault, `mode !== "lyrics"`, checked alongside `Ctrl+K`/`Ctrl+Alt+K` ordering); unit test key dispatch
- [x] 4.5 Layout effective-TS: prelim-measure build consumes `effectiveTimeSignatures` so `MeasureLayout`/`MeasureOverlineData` carry per-measure effective TS; beat-boundary slot math and overline grouping follow (design D8); verify demo M17 3/4 overlines regroup correctly
- [x] 4.6 Meter label rendering alongside `renderKeyChangeLabels` in `header-renderer.tsx` (`3/4` text at measure start; side-by-side with key label, key first; present in print)
- [x] 4.7 Verify group 4 in the browser: dialog open/apply/remove at M17-style changes, invalid flag on mismatched content, print preview shows meter label and no editing overlays

## 5. Tuplet keyboard flow (spec §3.5)

- [x] 5.1 Spike: verify `Ctrl+2`–`Ctrl+7` keydown capturability (`preventDefault` blocks tab switch?) in Chrome; record outcome; pick `Ctrl+2–7` or fallback `Alt+2–7` and update product spec §3.5 accordingly
- [x] 5.2 New `src/model/mutations/tuplets.ts` → `toggleTupletOnSelection(score, selection, actual)`: contiguous single-part/voice/measure validation, coalescing (`[q+dot]`→half, `[q+3dots]`→whole), member count == actual, ratio table (normal 2 for 2–3, 4 for 4–7), position first/middle/last, rest-fill freed ticks; typed reject reasons (design D9)
- [x] 5.3 Un-tuplet path in the same mutation: same-ratio re-application (selection or cursor-on-member) strips tuplet, re-expands half/whole to quarter-plus-dot runs, rebalances via the tick-consume engine; reject different-ratio on existing group; reject if expansion cannot fit
- [x] 5.4 Keyboard wiring in `useKeyboardHandler.ts` (chosen binding; note-entry/select modes only; toast on reject); unit tests for dispatch + reject paths
- [x] 5.5 Vitest coverage for the mutation: quarter triplet round-trip (on → off → identical score), half-note triplet coalesce/expand, count-mismatch and cross-measure rejects, rest-fill tick-completeness
- [x] 5.6 Verify group 5 in the browser: create triplet/quintuplet on demo content, bracket + unbroken overline render, un-tuplet restores, undo steps correct, measure never left tick-incomplete

## 6. Wrap-up

- [x] 6.1 `pnpm build` and `pnpm test` clean
- [x] 6.2 Full manual QA sweep of all nine items against the demo score; confirm print CSS unaffected
- [x] 6.3 Update `CLAUDE.md` implementation-status section for this change (what was built, verification notes, known limitations)
