# Design: m6-multi-voice

## Context

Mode A multi-part infrastructure already exists: `computeLayout` lays out all visible parts per row with aligned barlines, `moveCursor("up"/"down")` navigates across visible parts, and the voice panel (`components/editor/voice-panel.tsx`) provides select/rename/visibility/add/remove UI backed by inline handlers in `src/App.tsx:94–136`. M6 closes the correctness gaps in those handlers, adds the two missing §3.14 visuals (incomplete-measure flag, active-row highlight), and removes shared lyrics from the product.

Key structural fact driving the design: `Measure` lives per-part (`Score → Part[] → Measure[]`), so musically score-wide attributes (`keyChange`, `barlineEnd`, `timeSignatureChange`, `collapsed`) are physically duplicated across parts. `setMeasureKeyChange` (M5) already maintains the write-to-all-parts invariant; part addition must not break it.

## Goals / Non-Goals

**Goals:**

- Part add/remove as pure mutations in `src/model/mutations.ts` (following the M2b+ `(score, …) → { score, … }` convention), replacing the inline App.tsx logic.
- Measure-skeleton cloning on add; slur/annotation/editor-state cleanup on remove.
- Unbounded part count with S/A/T/B/Dsc. → `V6`, `V7`, … naming defaults.
- Per-(part, measure) tick-sum validation with an orange border flag.
- Active-part row highlight on the canvas.
- Complete removal of `sharedLyricsWith` and all shared-lyrics/grouped-lyrics spec text; spec v17 → v18.

**Non-Goals:**

- Drag-and-drop part reorder (→ new mouse-conveniences milestone between M7 and M8; `onVoiceReorder` plumbing kept).
- Mode B, `timeSignatureChange` rendering/beat-grouping, score-level measure-attribute hoisting, MusicXML.

## Decisions

### D1 — Part mutations live in `mutations.ts`, not App.tsx

`addPart(score)` and `removePart(score, partId, editorState)` become pure functions with unit-testable contracts. App.tsx handlers shrink to store plumbing. Rationale: matches every other score mutation since M2b; removal has enough edge cases (slurs, annotations, cursor) that inline logic would rot. Alternative — keep inline and patch: rejected, the dangling-reference cleanup belongs with the model.

### D2 — Add-part clones the measure skeleton from `parts[0]`

For each measure index, the new part gets a measure with copied `index`, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`, and **fresh** rest-filled `notes` built by the `createMeasure` rest-population rule (§3.1) with fresh `makeId()` note IDs. Source part is `score.parts[0]` — the invariant says all parts agree on these fields, so any source is equivalent; `parts[0]` always exists (empty-parts scores are impossible). Alternative — reuse `createMeasure` then patch fields: that is the implementation, not a different design.

Naming: first unused name from `["S", "A", "T", "B", "Dsc."]` (comparing against existing part names), else `V<n>` where `<n>` = part count + 1, bumped past collisions. Color: existing `voiceColorMap` CSS var when the name matches, else `var(--primary)`.

### D3 — Remove-part cleanup scope

`removePart` returns a score with:
- `parts` filtered (no-op if it would leave zero parts — caller keeps the ≥1 guard);
- `slurs` filtered on `slur.partId !== partId`;
- `annotations` filtered on `annotation.partId !== partId` (system annotations `partId: null` untouched).

Editor-state repair (returned alongside, applied via `setEditorState`): if `cursorPosition.partId`/`activePart` referenced the removed part, move to the nearest surviving part (same measure/note index clamped, reusing the `moveCursor` clamping approach); `selection`/`selectionAnchor` cleared when they referenced the removed part. Rationale: renderers index `NoteLayout` by partId — dangling slur endpoints would silently skip (slur renderer) but persist garbage in the model and round-trip into save files.

### D4 — Validation computed in layout, rendered by the barline pass

During `computeLayout`'s per-measure work the note tick-sum is already effectively available (tick offsets drive TickSlots). Add a per-row `invalidMeasures: Array<{ partId, measureIndex }>` (or a `Set` keyed `partId:measureIndex` on `LayoutPlan`) populated by comparing the measure's tick total against the expected total: `numerator × (4 × division / denominator)` using the **effective** time signature (score-level unless a preceding `timeSignatureChange` overrides — walk `timeSignatureChange` marks even though layout doesn't render them, to avoid false positives). The barline pass draws an orange (`#f59e0b`-family) stroked rect over the flagged part-band: x from `MeasureLayout.x` to `x + width`, y from `partTops[partId]` band to the next part's top (or `rowContentBottom` for the last part). No new render pass. Alternative — dedicated validation pass: rejected as unnecessary; the barline pass already owns per-measure chrome. Note: the tick engine keeps measures complete by construction today, so the flag mostly guards future import/structural edits — which is exactly why it must be cheap.

### D5 — Active-row highlight is a transient overlay in the cursor pass

Pass 7 (`cursor-renderer.tsx`) gains a per-row colored left-border segment for `editorState.activePart`: a short vertical bar (~3px wide, `part.color`) at the left margin spanning the active part's band in each row (same y-extent rule as D4). Reserves no layout space (mirrors the M5 annotation-cursor principle: mode/selection visuals never reflow). Alternative — put it in `renderPartLabels`: rejected; that pass is score-content, and the highlight is editor-state-driven (memoization keys differ).

### D6 — Shared-lyrics removal is total, including the model field

`Part.sharedLyricsWith` deleted from `types.ts`, both App.tsx construction sites, and both demo-score parts. Spec: §2.6 shared-lyrics paragraph + milestone note (incl. the grouped-under-bottom-part `displaySettings` reservation), §3.10 multi-voice-lyrics paragraph, §4.3 field row, §8 M4/M6 rows, `openspec/config.yaml` domain-knowledge line, `openspec/specs/score-data-model` + `score-renderer` deltas. Persisted scores carrying the field load fine (extra key ignored); no migration code. Rationale: manual lyric placement under the chosen carrier part reproduces the printed convention; no v1 consumer of the semantic link exists.

### D7 — Spec v17 → v18 with the new milestone row

`git mv not-angka-editor-spec-v17.md not-angka-editor-spec-v18.md`; bump `Version:` header, `Last updated:`, closing footer; update references in `openspec/config.yaml` and `CLAUDE.md`. §3.1 voice count "1–5" → "1 or more (defaults S, A, T, B, Dsc., then V6, V7, …)"; §8 M6 row rewritten (no cap, no shared lyrics); new §8 row between M7 and M8: **mouse editing conveniences** (part drag-and-drop reorder, click-to-select notes, click-to-place/drag annotations — exact contents to be specced when that milestone is proposed).

## Risks / Trade-offs

- [Validation false positives if a `timeSignatureChange` exists mid-score while layout ignores it elsewhere] → D4 walks the change marks for the *expected total* only; rendering stays unchanged (M1 limitation 9 untouched).
- [Undo of remove-part restores the score but `editorState` is outside the temporal store — cursor may sit on a different part than before removal] → Accepted; cursor position is never guaranteed across undo today (same class as M2b behavior).
- [Stale persisted scores / demo data with `sharedLyricsWith`] → TypeScript structural typing ignores extra keys on load; demo score updated in-repo.
- [Unbounded part count can overflow a row's vertical space on one A4 page] → Accepted; pagination is spec'd as row packing, extremely tall rows are a pre-existing concern independent of the cap.

## Open Questions

None — all resolved during exploration (`openspec/explore/2026-07-04-m6-multi-voice.md`).
