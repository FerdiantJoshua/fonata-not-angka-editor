# Design: post-m7-5-fixes-and-adjustments

## Context

Nine issues were root-caused during exploration (`openspec/explore/2026-07-05-post-m7-5-fixes-and-adjustments.md`, sequence diagrams alongside). Four are localized bugs, three are interaction adjustments, and two are unbuilt-but-specced features (time signature change UI, tuplet keyboard flow §3.5). All land in one change, implemented lightest-first. Key existing machinery being reused: the `data-hit` hybrid hit-testing vocabulary (`src/renderer/hit-testing.ts`), the key-change dialog pattern (`components/editor/key-change-dialog.tsx` + `UiState` fields), `resolveCollapseAction` (measure-ops), the `placeSequence` tick-consume engine, and the effective-time-signature walk already used by `computeInvalidMeasures`/`createMeasure`/`addPart`.

## Goals / Non-Goals

**Goals:**
- Fix annotation click-through, post-delete deselection, native text selection, and context-menu collapse scope.
- Add annotation stack cycling (`Alt+↑/↓`), "break after bar N" line-break UX, transient lyric-draft visibility.
- Ship the time signature change UI end-to-end, including effective-TS beat grouping in layout (closes M1 limitation #9).
- Implement spec §3.5 tuplet toggle (coalesce + un-tuplet), selection-first.

**Non-Goals:**
- No stored `lineBreaks` semantics change or persisted-score migration.
- No mode-aware layout (lyric draft never reserves band space).
- No note reflow/re-barring on time signature change (M6 invalid flag covers mismatches).
- No MusicXML export of these features (M8). No mouse tuplet gesture.

## Decisions

**D1 — Annotation hit rects (issue 1).** `renderAnnotations` emits, *behind* each glyph `<text>`, a `<rect fill="transparent">` carrying the same `data-hit={annotationHitValue(id)}`, sized from the existing `measureText()` width + `fontSize` height (padding ≈ `SELECTION_PAD`). This mirrors the lyric `lyrhit-` rect precedent exactly. The rect (not the glyph ink) becomes the effective click/drag target, so `closest("[data-hit]")` always resolves; the geometric `hitTest()` fallback (which resolves the band to a note) is no longer reached for annotation clicks. Alternative rejected: `pointer-events: bounding-box` on the `<text>` — SVG2-only, weaker browser guarantees.

**D2 — Post-delete reselect (issue 2).** In `handleAnnotationModeKey`'s Delete branch, after `deleteAnnotation`, re-run `findAnnotationAtSlot` against the *post-delete* score at the current (band partId, measureIndex, noteId) and select the result (`?? null`). This selects the remaining top-of-stack member (last in array), confirmed by the user.

**D3 — Stack cycling (issue 3).** New accessor `annotationsAtSlot(score, partId, measureIndex, noteId): Annotation[]` returning matches in array order (stack order: index 0 = closest to notes). `Alt+↑/↓` in annotation mode moves selection through this list **with wrap-around**, and never changes bands (plain `↑/↓` keeps band navigation). Placed before the plain-arrow branch, guarded on `e.altKey`. Mouse selection of any member comes free via D1 (each rect carries its own id).

**D4 — Line break "after bar N" (issue 4, option b).** Storage semantics stay "stored index starts a new row"; only the UI mapping changes:
- Toggle sites (`Ctrl+Shift+Enter` on cursor bar N, context-menu item, marker click) toggle stored index `N+1`.
- Toggling on the last measure is a silent no-op (there is no next bar to push).
- `drawLineBreakMarkers`: for stored index `S`, render `↵` at the **right edge** of the measure-layout entry containing measure `S−1` (by row construction, the last measure of its row; if `S−1` is inside a collapsed block, the block's right edge). `data-hit` keeps the *stored* index `S` so click-to-remove round-trips unchanged.
- `packMeasuresIntoRows`, insert/delete shift bookkeeping, and persisted scores are untouched.

**D5 — Canvas text selection (issue 6).** `select-none` on the ScoreCanvas scroll container div (covers the SVG and all text nodes). No `preventDefault` on mousedown — CSS suffices and keeps drag/dblclick behavior intact.

**D6 — Context-menu collapse honors selection (issue 8).** `handleContextCollapseExpand` first derives the selection's measure range (from `editorState.selection` note ids → cursor positions); if the selection spans ≥1 measure in the clicked part **and** the right-clicked measure index lies inside that range, call `collapseMeasures(score, rangeStart, rangeCount)`; otherwise keep the single-measure fallback. Where practical, share `resolveCollapseAction` (the `Ctrl+Shift+M`/toolbar resolver) rather than duplicating range math. Reject toasts unchanged.

**D7 — Transient lyric draft overlay (issue 7).** In `renderLyrics`, when in lyrics mode and the active slot's `baselineOf` is null (no reserved band: row has no committed syllables for that part), compute a fallback baseline = the part's content bottom in that row + `LYRIC_FIRST_BASELINE_GAP` (content bottom = next part's `partTops` or `rowContentBottom`). Draw draft text + caret there, `pointerEvents="none"`, no layout change. Brief overlap with the next part's content is accepted; committing reflows (band appears) exactly as today.

**D8 — Time signature change UI (issue 5).**
- *Mutation:* `setMeasureTimeSignatureChange(score, measureIndex, ts | null)` in `mutations/annotations.ts`'s sibling style — mirrors `setMeasureKeyChange` (writes across all parts; measures are mirrored). Setting a change equal to the effective TS at the previous measure is allowed but the dialog offers "Remove" like the key dialog.
- *State/dialog:* `UiState.timeSignatureDialogOpen` + `timeSignatureMeasureIndex`; new `components/editor/time-signature-dialog.tsx` cloned from `key-change-dialog.tsx` (numerator select 2–12, denominator select 2/4/8). Shortcut `Ctrl+Shift+K` (provisional — user prefers `Ctrl+T`, browser-reserved), registered in `handleGlobalKey` next to `Ctrl+K`, `mode !== "lyrics"`.
- *Effective-TS plumbing:* extract the timeSignatureChange walk (currently duplicated in `computeInvalidMeasures`, `addPart`) into an accessor `effectiveTimeSignatures(score): TimeSignature[]` (one entry per measure index). Layout's prelim-measure build consumes it so each `MeasureLayout`/`MeasureOverlineData` carries the *effective* TS — beat-boundary slot math and overline beam grouping then honor mid-score meter changes by construction (M1 limitation #9 closed). Existing consumers switch to the shared accessor.
- *Rendering:* a meter label (`3/4` style, numerator/denominator text) drawn at the change measure's start, implemented alongside `renderKeyChangeLabels` in `header-renderer.tsx` (same pass, same font conventions). When both a key change and TS change sit on one measure, labels stack side by side (key first).

**D9 — Tuplet toggle (issue 9, spec §3.4.1 + §3.5).**
- *Binding spike first:* verify `Ctrl+2`–`Ctrl+7` `keydown` is deliverable + `preventDefault`-able in Chrome/Edge (Ctrl+digit = tab switching). If not capturable, fall back to `Alt+2`–`Alt+7` and record the decision in the spec delta.
- *Mutation:* new `mutations/tuplets.ts` → `toggleTupletOnSelection(score, selection, actual)`. Apply path: validate the selection is a contiguous run in one part/voice within a single measure; coalesce each `[note, dot…]` run into one member (`[q+dot]`→`half`, `[q+3dots]`→`whole` per §3.4.1); member count must equal `actual`, else reject with a typed reason (toast). Assign `ratio` from the §3.5 table (`normal` = 2 for actual 2–3, 4 for 4–7; septuplet `normal:6` variant deferred) and `position` first/middle/last. The freed tick remainder (actual×nominal → normal×nominal) is rest-filled via the existing greedy fill so the measure stays tick-complete.
- *Un-tuplet:* if every selected note belongs to the same tuplet group (or the cursor sits on one with no selection), strip `tuplet`, re-expand `half`/`whole` members into quarter-plus-dot runs, and consume following rests to rebalance via `placeSequence`; reject (`toast`) if the expansion cannot fit the measure.
- *Toggle rule:* same-ratio re-application on an existing group = un-tuplet; different ratio on an existing group = reject (must un-tuplet first). Keeps semantics predictable.

## Risks / Trade-offs

- [`Ctrl+digit` uncapturable in Chrome] → spike is the first tuplet task; `Alt+2`–`Alt+7` fallback pre-agreed.
- [Effective-TS layout change shifts rendering of existing scores (demo M17 3/4 section overlines regroup)] → intended fix; verify against demo score in browser QA and update any affected fixtures/screenshots.
- [Annotation hit rects sit above note bands and could swallow clicks meant for notes] → rects are only as wide as the glyph text and live in the annotation band, which already resolved *incorrectly* before; net improvement.
- [Line-break marker at right edge of `S−1` when `S−1` ends a row: marker sits at the row's right margin] → acceptable; that is exactly where the "break happens after this bar" reading points.
- [Tuplet rest-fill remainder may be unrepresentable for exotic ratios (known DEFAULT_DIVISION granularity limit)] → §3.5 ratios (2–7 over 2/4) are all representable at division 120; reject anything else.
- [Transient lyric draft may overlap the next part's notes] → transient by design; disappears on first commit.

## Open Questions

- Tuplet binding: resolved by the spike (task-gated, both outcomes specced).
- Septuplet `normal: 6` (3-beat span) variant — deferred; only `normal: 4` in this change.
