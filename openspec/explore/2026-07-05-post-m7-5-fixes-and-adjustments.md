# Exploration: Post-M7.5 Fixes & Adjustments (9 issues)

Status: Investigation complete — all 9 issues root-caused; all user decisions made. Proceeding to a single change proposal.
Last updated: 2026-07-05

## What We're Exploring

Nine user-reported issues/requests after M7.5 (mouse editing):

1. Clicking an annotation selects the underlying note instead of entering annotation mode + selecting the annotation.
2. Deleting an annotation leaves `selectedAnnotationId: null`, forcing a cursor round-trip to delete the next one at the same slot.
3. New ability: select non-last annotations in a stacked group (mouse: direct click; keyboard: `Alt+↑/↓`).
4. Line-break semantics change: break should apply AFTER the marked bar (marker at bar N's right barline; bar N+1 starts the new row). Currently it means "bar N starts a new row".
5. Time signature change: not rendered, no dialog, no `UiState` fields (unlike key change).
6. Disable browser text selection on the score canvas (Shift+Click paints blue text-selection overlay).
7. Lyrics: first draft syllable in a row with no committed lyrics is invisible until committed — want live draft visibility.
8. Right-click → "Collapse to multi-rest" only collapses the clicked measure, ignoring an active multi-measure selection (keyboard path is correct).
9. Tuplet keyboard shortcut (toggle on/off) doesn't exist yet — spec §3.5 (`Ctrl+2`–`Ctrl+7`, selection-first) is fully written but unimplemented.

## Context Gathered

### Issue 1 — annotation click hits the note
- `src/App.tsx` routing is CORRECT: `case "annotation"` → `handleAnnotationRegionHit` → enters annotation mode + selects (App.tsx:163–183, 223–225).
- Root cause is in hit resolution: the annotation glyph is a bare SVG `<text>` with `data-hit` (annotation-renderer.tsx:189–206). SVG default `pointer-events: visiblePainted` means the click must land on painted glyph ink (thin italic serif strokes). A near-miss falls through `closest("[data-hit]")` → geometric `hitTest()` fallback (hit-testing.ts:76) → the per-part annotation band lies inside `partContentTops..bottom`, so it resolves to a `note` region → note selected.
- Fix direction: add a transparent bounding `<rect>` hit target behind each annotation glyph carrying the same `data-hit` (exact precedent: lyric renderer's `lyrhit-` rect, lyric-renderer.tsx:119ff). Width already computable via `measureText()` in the same pass.

### Issue 2 — delete leaves null selection
- `useKeyboardHandler.ts:160–167`: Delete branch calls `deleteAnnotation` then hardcodes `setEditorState({ selectedAnnotationId: null })`.
- Fix direction: re-run `findAnnotationAtSlot` on the POST-delete score at the current slot/band and select that (the remaining last-in-array annotation at the slot).

### Issue 3 — select non-last annotation in a stack
- `findAnnotationAtSlot` (annotations.ts:103) returns the LAST match in `score.annotations` — only the top-of-stack annotation is ever keyboard-selectable.
- Stacking order is defined in annotation-renderer.tsx:107–126 (`stackIndexMap`, first-in-array = closest to notes, subsequent stack upward).
- Mouse: fixed for free by issue 1's per-glyph hit rects (each glyph carries its own `annotationId`).
- Keyboard: `Alt+↑/↓` to cycle within the stack at the current slot. Note plain `↑/↓` already navigates bands (system ↔ parts) — Alt-modified variant is free. Needs a new accessor like `annotationsAtSlot(score, partId, measureIndex, noteId): Annotation[]` (ordered) and cycle logic in `handleAnnotationModeKey`.

### Issue 4 — line-break semantics
- Stored semantics today: `Score.lineBreaks` contains measure indices that START a new row (`pmHasForcedBreak`, layout.ts:445–454; break happens BEFORE the flagged measure, layout.ts:471).
- Marker today: drawn at `measure.x + 2` (left edge) of the flagged measure (barline-renderer.tsx:227).
- Desired: user marks bar N → marker renders beside bar N's RIGHT barline; bar N+1 starts the new row.
- Two options:
  - (a) Change stored semantics to "break after this measure": touches `toggleLineBreak`, `pmHasForcedBreak` (check `measureIndex - 1` … careful with collapsed blocks), marker placement, insert/delete shift bookkeeping (`shiftMeasureIndicesForInsert/ForDelete` — semantics of "entries AT the deleted index are dropped" changes meaning), and persisted scores in localStorage need migration (or accept off-by-one on old data).
  - (b) Keep storage semantics ("this measure starts a row"), change only the UI mapping: `Ctrl+Shift+Enter`/marker-click on bar N toggles `lineBreaks ∋ N+1`; marker renders at the END of measure `storedIndex - 1`. No model migration; bookkeeping untouched.
- Edge cases either way: break "after the last measure" is a no-op; interaction with collapsed blocks (break inside a group snaps to group start today).

### Issue 5 — time signature change (unbuilt feature)
- Model field exists: `Measure.timeSignatureChange` (types.ts:65), consumed by `createMeasure` effective-TS walk, `addPart`, `computeInvalidMeasures`, and collapse rejection. Demo score has a 3/4 change at M17 reverted at M18.
- Missing: (1) renderer — nothing draws the new meter at the change measure; (2) dialog — no analog of `key-change-dialog.tsx`; (3) `UiState` fields — no `timeSignatureDialogOpen`/`timeSignatureMeasureIndex`; (4) mutation — no `setMeasureTimeSignatureChange` (must write across all parts, mirroring `setMeasureKeyChange`, annotations.ts:126).
- IMPORTANT latent gap (M1 known limitation #9): the layout engine's beat-boundary math (TickSlot grid, overline beat grouping) uses the score-level `timeSignature` for ALL measures — a 3/4 section's overlines group as if 4/4. Rendering a meter-change label without fixing beat boundaries would advertise a behavior the renderer doesn't honor. Scope decision needed.
- Shortcut: `Ctrl+K` is key change. Candidates for TS: `Ctrl+Shift+K`? (`Ctrl+T` = browser new-tab, NOT capturable; avoid.)
- Existing content in re-metered measures: keep M6 behavior — measures become orange-flagged invalid if tick sums no longer match; stays editable.

### Issue 6 — browser text selection
- No `user-select: none` / `select-none` anywhere on the live score canvas (`src/components/editor/ScoreCanvas.tsx`); only the ORPHANED old `components/editor/score-canvas.tsx` had it (line 478).
- Fix direction: `select-none` (or inline `userSelect: "none"`) on the `<svg>` or its scroll container; possibly also `e.preventDefault()` on shift+mousedown for stubborn cases.

### Issue 7 — invisible first lyric draft
- The draft IS rendered in lyric-renderer (line 115) but `baselineOf(entry, v)` returns null when the row has no committed syllables — layout reserves a lyric band only when `hasLyricsInRow` (layout.ts:666–683, committed syllables only). No band → no baseline → skip (lyric-renderer.tsx:109).
- Fix directions:
  - (a) Transient overlay: when in lyrics mode and no band exists, draw the draft + caret at the would-be position (`contentBottom + LYRIC_FIRST_BASELINE_GAP`) WITHOUT reserving layout space. May overlap the next part's content while typing; consistent with "cursor reserves no space" philosophy; zero reflow.
  - (b) Reserve the band when in lyrics mode: requires `computeLayout` to see editor state (currently pure `(score, width)`) — breaks renderer purity and causes reflow on mode entry/exit.
- Note: committing the first syllable causes reflow anyway (band appears), so option (a)'s transient overlap is short-lived.

### Issue 8 — context-menu collapse ignores selection
- Confirmed: `handleContextCollapseExpand` calls `collapseMeasures(score, t.measureIndex, 1)` (App.tsx:278) — hardcoded count 1.
- Keyboard/toolbar path uses `resolveCollapseAction` (measure-ops) driven by `editorState.selection` — the correct logic already exists.
- Fix direction: if an active selection spans measures AND the right-clicked measure lies inside it, use the selection's measure range (reuse/share `resolveCollapseAction`); else fall back to single measure.

### Issue 9 — tuplet shortcut (implement spec §3.5)
- Spec fully written: selection-first `Ctrl+2`–`Ctrl+7`; coalescing `[quarter + dot]` → `half`, `[quarter + 3 dots]` → `whole` for tuplet members; un-tuplet re-expands (§3.4.1 expansion table + §3.5 ratio table; septuplet `normal` = 4 or 6).
- No mutation exists (CLAUDE.md M7 known limitation). Needs: `toggleTupletOnSelection(score, actual)` mutation (validate selection = whole number of nominal beats; compute ratio; coalesce dots; assign `tuplet.position` first/middle/last; reject invalid selections with toast), keyboard wiring, un-tuplet path.
- RISK: `Ctrl+1`–`Ctrl+9` are browser tab-switching shortcuts in Chrome/Edge — may NOT be preventable via `preventDefault` (browser-level). Needs a quick spike; fallback binding e.g. `Alt+2`–`Alt+7` or `Ctrl+Shift+2–7`.
- Largest item of the nine by far — arguably its own change.

## Open Questions

1. **Issue 9 binding**: spike whether `Ctrl+2–7` is capturable in Chrome; if not, fall back (e.g. `Alt+2–7`). To be resolved during implementation (spike task first).
2. **Issue 5 scope detail**: user accepted `Ctrl+Shift+K` only "for now" (preferred `Ctrl+T`, blocked by browser new-tab) — binding may be revisited later.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Issue 4 semantics | Option (b): keep storage semantics ("this measure starts a row"), change only UI mapping — toggle on bar N stores N+1; marker renders at right barline of storedIndex−1 | No localStorage migration, no insert/delete bookkeeping changes |
| 2 | Issue 5 shortcut | `Ctrl+Shift+K` (provisional; user prefers `Ctrl+T` but it's browser-reserved) | Mirrors `Ctrl+K` key-change convention |
| 3 | Issue 7 approach | Transient overlay — draw draft + caret at would-be baseline without reserving layout space | No reflow; consistent with "cursor reserves no space"; overlap disappears on first commit |
| 4 | Issue 2 post-delete selection | Auto-select the remaining top-of-stack annotation (last in array) at the same slot/band | Confirmed by user |
| 5 | Packaging | ONE change covering all 9 issues, ordered quick-fixes-first (1, 2, 6, 8 → 3, 4, 7 → 5 → 9), applied in a single opsx:apply | User wants one apply session to conserve tokens |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| `Ctrl+2–7` may be un-capturable (browser tab switching) | Medium | Needs spike |
| Issue 4 option (a) requires localStorage score migration (off-by-one line breaks on old data) | Medium | Avoided if option (b) chosen |
| Issue 5 without beat-boundary fix renders meter labels the overline grouping doesn't honor | Medium | Scope decision pending |
| Issue 7 transient overlay may briefly overlap next part's notes while typing | Low | Accepted if option (a) chosen |
| Annotation hit rects (issue 1) will sit above note slots — must not block clicks intended for notes in the band gap | Low | Rects only as wide as glyph text; band is above note content anyway |

## Next Steps

- ✅ Change proposal created: `openspec/changes/post-m7-5-fixes-and-adjustments/` (proposal, design, 8 spec deltas, tasks — all complete).
- Run `/opsx:apply` to implement. Task group 1 performs the product spec v21 → v22 bump; tuplet binding spike is task 5.1.
