# Tasks

Run `pnpm test` and `pnpm exec tsc -b` after every task. "Type-check" below means the latter.

**Browser checks.** Assume the dev server is already running at `http://localhost:5173` and use it. If it isn't reachable, start the `vite-dev` config from `.claude/launch.json`, which serves on port **5180**. After every source edit, reload the page before checking anything (CLAUDE.md past mistake 7). Scope DOM queries to the score SVG via `#notes` (past mistake 8).

**Product spec (`fonata-spec-v33.md`).** Every group updates the sections its own work changes. Group 7 cross-checks them all. No version bump: this is implementation, not a spec-refinement turn (CLAUDE.md, Spec Refinement Phase Workflow). Sections touched in total:

- §2.4 Score Structure: pickup bar convention
- §3.1 Score Setup: pickup field in the New Score dialog
- §3.12 Bar Numbers: 0-based numbering with a pickup
- §3.15 Collapsed Multi-rest: partial bars rejected
- §3.18 Save & File Management: v3.4 note
- §4.3 Data Model: `MeasureProperty.partialLength`
- §4.5 Rendering Architecture: validation against expected length, pickup beam offset
- §8 Build Milestones: a row for this change

## 1. Data model, format (v3.4) and accessors

- [x] 1.1 Add `partialLength: { numerator: number; denominator: number } | null` to `MeasureProperty` in `src/model/types.ts`. Add it to `measurePropertySchema` (D5) in `src/io/score-schema.ts`. Set `null` in `createMeasureProperty`. Bump `CURRENT_VERSION` to `"3.4"`. Add the field to `src/model/demo-score.ts`'s `measureProperty()` helper and to `sample/demo-score-sample.json` (keep both in sync). Verify with tests: a 3.3 file loads with every `partialLength: null`, a `{2,4}` round-trips, `{2,3}` fails validation, and the existing `src/io/` sample/round-trip tests pass.
- [x] 1.2 Add `expectedMeasureLength`, `hasPickup` and `displayBarNumber` (D1) to `src/model/accessors/access.ts`, plus `pickupBeatsToLength` / `lengthToPickupBeats` (D3), all exported from the accessors barrel. Verify with unit tests:
  - 2 beats in 4/4 → `{1,2}`; 1.5 → `{3,8}`; 0.5 in 6/8 → `{1,16}`; and the round trip back.
  - `expectedMeasureLength` falls back to the effective time signature, including after a `timeSignatureChange`.
  - `displayBarNumber` gives `i` with a pickup and `i + 1` without.
- [x] 1.3 Update `fonata-spec-v33.md`: §4.3 `MeasureProperty` (the field and its meaning) and §3.18 (v3.4, additive). Verify by reading §4.3 against `types.ts`.

## 2. `setAnacrusis` mutation

- [x] 2.1 Add `resizeVoice1(notes, targetTicks, side)` (D2 step 3) in `src/model/mutations/anacrusis.ts`. Verify with unit tests:
  - grow at the start and at the end
  - shrink through whole rests
  - shrink that splits a straddling quarter rest into an eighth
  - reject on a note, a dot, and a tuplet member at the cut
  - the dropped ids are returned
- [x] 2.2 Add `setAnacrusis(score, length | null)` (D2 steps 1–2 and 4–6), its reject reasons, and messages in `constants.ts`, exported from the mutations barrel. Verify with unit tests, one per scenario in `specs/anacrusis/spec.md`:
  - on, off, change length, re-enable after bar 0 was deleted
  - all-parts-or-nothing on a reject
  - collapsed-end-bar reject and single-bar reject
  - dropped-rest annotation removed
  - measure count unchanged
  - a single score write (one undo)
- [x] 2.3 Verify the "deleting an end bar needs no repair" scenarios: tests that delete the last bar, then bar 0, and the reverse, assert that `computeLayout(...).invalidMeasures` is empty after each step and that `hasPickup` reports as specified.

## 3. Validation, numbering and rendering

- [x] 3.1 §4.5 Pass 1 (`layout.ts` `computeInvalidMeasures`): expected ticks come from `expectedMeasureLength`. Verify: the `layout.test.ts` cases "pickup and closing bar pass" and "partial bar judged by its own length", and the existing time-signature-change case still passes.
- [x] 3.2 Pass 2 → Pass 3: add `beatOffsetTicks` to `MeasureOverlineData` (`note-renderer.tsx`) and use it in `formBeatGroups` (`overline-renderer.tsx`) (D4). Verify with an overline test: a 1-eighth pickup in 6/8 is its own group, a 2-beat 4/4 pickup of four eighths forms two groups, and bars without a pickup are unchanged.
- [x] 3.3 §4.5 Pass 11 (`annotation-renderer.tsx`): build the cumulative-quarter table from `expectedMeasureLength`. Verify with a test that two annotations straddling bar 0 → bar 1 keep their left-to-right order in a pickup score.
- [x] 3.4 Bar numbers: §4.5 Pass 5 `barline-renderer.tsx:77`, `properties-panel.tsx` measure panel, `key-change-dialog.tsx` and `time-signature-dialog.tsx` all use `displayBarNumber`. Verify: `grep -rn "measureIndex + 1" src/renderer components/editor` returns only non-display uses, and a `barline-renderer.test.ts` case shows that with a pickup, row 0 shows 0 and a row starting at index 4 shows 4.
- [x] 3.5 Update `fonata-spec-v33.md`: §2.4 (pickup convention), §3.12 (0-based numbering, row 0 shows 0), and §4.5 (validation uses expected length; pickup beam offset). Verify by reading.

## 4. Structural ops follow the bar's length

- [x] 4.1 `collapseMeasures` (`measure-ops.ts`): reject a range containing a non-null `partialLength` as `"structural-event-in-range"`, and add "a pickup or closing bar" to that reject message. Verify: a `measure-ops.test.ts` case and the existing collapse tests.
- [x] 4.2 `duplicateMeasure`: confirm `partialLength` isn't copied (the clone gets `createMeasureProperty` defaults for point fields) and update the comment at `measure-ops.ts:221`. Verify with a test: duplicating a `{2,4}` bar 0 yields a bar 1 with `partialLength: null`, the two notes, and an invalid-measure flag.
- [x] 4.3 `addPart` (`parts.ts:31`): create each bar with `createMeasure(expectedMeasureLength(score, i))`. Verify with a `parts.test.ts` case: in a pickup score, the new part's bar 0 and last bar hold two quarter rests and nothing is flagged.
- [x] 4.4 Update `fonata-spec-v33.md` §3.15 (partial bars can't collapse) and the duplicate-measure note in §3.8. Verify by reading.

## 5. UI: score panel and New Score dialog

- [x] 5.1 **Revised 2026-11-13: measure panel, not score panel.** `properties-panel.tsx` MeasureForm: a "Partial bar" `PickupControl` (switch + beat-count `Select`, D3 values; whole beats only for a `/32` meter), wired through `App.tsx` to `setMeasurePartialLength` with a rejection toast. Originally a score-panel "Pickup bar" toggle on `setAnacrusis`. Verify in the browser:
  - on → off → change length each update the canvas, and one undo reverts each
  - a reject (put a note on beat 1 of bar 0 first) shows the toast and the switch stays off
- [x] 5.2 New Score dialog: add `pickupBeats: number | null` to `NewScoreSettings` and the dialog. `createNewScore` applies `setAnacrusis` after building the bars. Verify: a `new-score.test.ts` case (3/4, 1 beat → bar 0 has one quarter rest, the last bar has two, `hasPickup` is true), plus a browser check that the new score's first box shows 0.
- [x] 5.3 Update `fonata-spec-v33.md` §3.1 (the pickup field in the New Score table). Verify by reading.

## 6. Pickup sample

- [x] 6.1 Add `sample/pickup-sample.json` (D7: 3/4, 1-beat pickup, two parts, lyrics on the pickup note). Cover it in `src/io/samples.test.ts`: it loads, round-trips, and renders with no invalid measures. Verify in the browser by opening it: bar 0 shows box 0, no yellow boxes, and lyrics sit under the pickup note.

## 7. Integration check

- [X] 7.1 Full browser pass (localhost:5173, else the `vite-dev` config on 5180): new 4/4 score with a 2-beat pickup → type a melody through both end bars → no yellow boxes, numbering from 0 → delete the last bar, then bar 0 (no flags at any step) → re-enable the pickup → check print preview. Then confirm `pnpm test` and the type-check pass. Record anything you couldn't verify in the browser in `decision-history.md`.
- [x] 7.2 Cross-check `fonata-spec-v33.md` against the shipped code for every section listed at the top of this file. Add the §8 Build Milestones row for `anacrusis` and update the `Last updated:` header. Verify: each listed section mentions the new behaviour, and `grep -n "Bar 1 is always" fonata-spec-v33.md` returns nothing stale.
