# Tasks: m6-multi-voice

## 1. Spec sync (v17 → v18) + shared-lyrics removal from spec text

- [x] 1.1 `git mv not-angka-editor-spec-v17.md not-angka-editor-spec-v18.md`; bump `Version:` header, `Last updated:` (today), and the closing footer line. Update references in `openspec/config.yaml` and `CLAUDE.md`.
- [x] 1.2 In v18, remove shared lyrics: delete the §2.6 "Lyrics in multi-voice Mode A" paragraph + its milestone note (including the grouped-under-bottom-part `displaySettings` reservation), delete the §3.10 "Multi-voice lyrics (deferred to M6)" paragraph, remove `sharedLyricsWith` from the §4.3 `Part` interface, and strip the shared-lyrics clauses from the §8 M4 and M6 milestone rows. Remove the "shared lyrics convention" line from `openspec/config.yaml` project context.
- [x] 1.3 In v18, update multi-voice text: §3.1 voice count "1–5" → unbounded with defaults S, A, T, B, Dsc. then `V6`, `V7`, …; rewrite the §8 M6 row to the implemented scope (part management, measure validation, active-row highlight — no cap, no shared lyrics); insert the new §8 milestone row between M7 and M8: "mouse editing conveniences" (part drag-and-drop reorder, click-to-select, click-to-place/drag annotations — detailed scope specced later).

## 2. Model: remove `sharedLyricsWith` + part mutations

- [ ] 2.1 Delete `sharedLyricsWith` from `Part` in `src/model/types.ts`, both construction sites in `src/App.tsx` (~lines 110, 250), and both parts in `src/model/demo-score.ts`. Run `pnpm build` to catch any stragglers.
- [ ] 2.2 Implement `addPart(score)` in `src/model/mutations.ts`: measure skeleton cloned from `score.parts[0]` (`index`, `barlineEnd`, `keyChange`, `timeSignatureChange`, `collapsed`, `collapseGroupSize`), fresh rest-filled notes via the `createMeasure` rest rule respecting each measure's effective time signature, fresh `makeId()` note IDs; naming = first unused of S/A/T/B/Dsc. then collision-free `V<n>`; color from the voice color map when the name matches. No count cap.
- [ ] 2.3 Implement `removePart(score, partId, editorState)` in `src/model/mutations.ts`: filter the part, drop its slurs and part-anchored annotations (keep `partId: null`), repair `cursorPosition`/`activePart` to the nearest surviving visible part (same measure index, clamped note index), clear `selection`/`selectionAnchor` if they referenced the removed part; no-op on the sole remaining part.
- [ ] 2.4 Rewire `handleVoiceAdd`/`handleVoiceRemove` in `src/App.tsx` to delegate to `addPart`/`removePart` (store plumbing only). Verify undo/redo restores the part via zundo (score slice) after add and remove.

## 3. Measure duration validation (layout + barline pass §4.5 Pass 5)

- [ ] 3.1 In `src/renderer/layout.ts`, compute per-(visible part, measure) tick-sum completeness during layout: expected total `numerator × (4 × division / denominator)` using the effective time signature (walk `timeSignatureChange` marks from measure 0). Expose invalid pairs on `LayoutPlan` (e.g. `invalidMeasures: Set<string>` keyed `` `${partId}:${measureIndex}` ``).
- [ ] 3.2 In `src/renderer/barline-renderer.tsx` (Pass 5), draw a stroke-only orange rectangle over each flagged part-band region: x from `MeasureLayout.x` to `x + width`, y from `partTops[partId]` to the next part's top (or `rowContentBottom` for the last part). Confirm no layout geometry changes when a flag toggles.
- [ ] 3.3 Manually verify: temporarily construct an under-full measure (e.g. mutate persisted state or a dev-only fixture) and confirm the orange border renders on exactly that (part, measure); confirm a 3/4 `timeSignatureChange` measure summing to 3 beats is not flagged.

## 4. Active voice row highlight (cursor overlay §4.5 Pass 7)

- [ ] 4.1 In `src/renderer/cursor-renderer.tsx` (Pass 7), render a ~3px vertical bar in `part.color` at the left margin of every row, spanning the active part's band (`partTops[partId]` to next part top / `rowContentBottom`). Skip when the active part is hidden. Reserve no layout space.
- [ ] 4.2 Wire the pass's memoization in `src/components/editor/ScoreCanvas.tsx` to include `editorState.activePart`; verify switching parts via `↑`/`↓` moves the highlight with no reflow.

## 5. OpenSpec main-spec deltas & verification

- [ ] 5.1 Run `pnpm build` and a full manual smoke pass: add a voice on the demo score after its measure-9 key change and confirm the new part's measure 9 carries `keyChange: "Db"` and inherited barlines; remove a part carrying slurs/annotations and confirm cleanup + cursor repair; add parts past 5 and confirm `V6`+ naming.
- [ ] 5.2 Update the M6 status section in `CLAUDE.md` (what was built, known limitations — e.g. reorder deferred to the mouse-conveniences milestone, validation flag currently unreachable via keyboard entry alone).
