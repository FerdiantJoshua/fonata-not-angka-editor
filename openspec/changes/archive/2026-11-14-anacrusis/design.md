# Design

## Context

See `proposal.md` for why, and `openspec/explore/2026-11-11-anacrusis.md` for the full code map. This is built on top of `editing-ergonomics-batch`, which is archived; format is `3.3`.

Facts the approach relies on:

- **Entry already respects a short bar.** `placeSequence` consumes the notes a bar already holds (`src/model/mutations/entry.ts`), so a bar of 2 beats of rests takes exactly 2 beats. The entry engine needs no change.
- **`createMeasure(timeSignature)` takes a `{numerator, denominator}`** and rest-fills it (`src/model/accessors/factory.ts:15`). A `partialLength` has the same shape, so it can be passed straight in.
- **"Expected length" is computed in exactly one place today:** `computeInvalidMeasures` (`layout.ts:497`). Two more places assume a bar is as long as its time signature: the annotation pass's cumulative-quarter table (`annotation-renderer.tsx:96`) and beam bucketing (`overline-renderer.tsx:57`).
- **Bar numbers are `index + 1` in four places:** `barline-renderer.tsx:77`, `properties-panel.tsx:896`, `key-change-dialog.tsx:68`, `time-signature-dialog.tsx:64`.
- **Measure ops already edit `measureProperties` as a column.** A new field in it moves with its bar on insert, delete and duplicate for free. `duplicateMeasure` already skips point events (`measure-ops.ts:221`).
- **Validation and collapse only look at voice 1** (`layout.ts`, `measure-ops.ts:445`).

## Goals / Non-Goals

**Goals:**

- One accessor answers "how long should bar `i` be?" and one answers "what number does bar `i` show?". No call site does its own `index + 1` or time-signature math.
- One pure mutation sets, changes and clears the pickup, and either fully succeeds or leaves the score unchanged.

**Non-Goals:**

- Voices other than voice 1. Resize only touches voice-1 notes; other-voice notes in an end bar are left as they are (Mode B is v2). Validation already ignores them.
- Any change to the entry engine or `createMeasure`.

## Decisions

### D1. Two accessors in `src/model/accessors/access.ts`

```
expectedMeasureLength(score, i) -> { numerator, denominator }
    = measureProperties[i].partialLength ?? effectiveTimeSignatures(score)[i]
hasPickup(score)            = measureProperties[0]?.partialLength != null
displayBarNumber(score, i)  = hasPickup(score) ? i : i + 1
```

Ticks come from the existing tick helper: `4 × division × numerator / denominator`. Every consumer goes through these:

- validation (Pass 1)
- annotation quarter offsets (Pass 11)
- beam offset (Pass 3)
- `addPart`
- the four bar-number sites

`expectedMeasureLength` returns a time-signature-shaped value, so `createMeasure(expectedMeasureLength(score, i))` works unchanged in `addPart`.

- *Alternative: a per-call `partialLength ?? ts`.* Rejected. That is the duplication this design exists to remove.

### D2. `setAnacrusis(score, length | null)` in `src/model/mutations/anacrusis.ts`

It returns `{ score } | { score, rejected: AnacrusisRejectReason, detail }`. Reject messages go in `constants.ts`, mirroring `COLLAPSE_REJECT_MESSAGE`.

Algorithm:

1. **Guards.** Fewer than 2 bars, length out of `(0, full)`, or bar 0 / the last bar inside a collapsed block → reject. Here `full` is that bar's effective time signature in ticks.
2. **Targets.**
   - Turning on: bar 0 → `L` (start side), last bar → `fullLast − L` (end side).
   - Turning off: bar 0 → `full0` (start side). The last bar → `fullLast` (end side) only if its `partialLength` is non-null.
3. **`resizeVoice1(notes, targetTicks, side)`** is a pure helper.
   - It takes `delta = target − current` (voice-1 ticks).
   - **Grow** (`delta > 0`): insert `greedyFill(delta, makeRest)` on `side`.
   - **Shrink:** walk voice-1 notes from `side`, removing them until `delta` is used up.
     - Each removed element must be a non-tuplet rest.
     - A rest that straddles the cut is replaced by `greedyFill(its remaining ticks)`.
     - Hitting a note, a dot, or a tuplet member → return `rejected`, plus the beat range for the toast.
   - It returns the dropped note ids.
4. **Apply to every part** (hidden and invisible parts included). Collect every part's result first. Reject before writing if any part rejects, so the change is all-or-nothing.
5. **Detach** the dropped ids with `detachNotes` (lyrics, slurs, annotations).
6. **Write** `partialLength` on both entries: target fractions when on, `null` when off.

One `setScore` = one undo step. "Change L" is the same call with a new `L`. The resize-to-target rule makes it, and the re-enable-after-deleting-bar-0 case, need no special path.

- *Alternative: subtract `L` from the current length.* Rejected. It trims a leftover closing bar twice (exploration decision 11).
- *Alternative: also take tuplet groups that sit entirely inside the trimmed region.* Rejected. Only rests are ever dropped, which keeps the rule easy to state.

### D3. Beat-to-fraction conversion lives in one helper

`pickupBeatsToLength(beats, ts) = reduce({ 2 × beats, 2 × ts.denominator })`, with `beats` in half-beat steps. For example, 2 beats in 4/4 → `{1,2}`, 1.5 beats → `{3,8}`. `lengthToPickupBeats` is its inverse, for showing the stored value in the panel.

Reduced denominators stay in `{2, 4, 8, 16, 32}`, the schema's allowed set. The only exception is a `/32` time signature, where half-beats would need `/64`. For that one case the picker offers whole beats only.

### D4. Beaming offset in Pass 3

Today `formBeatGroups` buckets with `Math.floor(note.tickOffset / beatTicks)` (`overline-renderer.tsx:57`). Its per-measure input, `MeasureOverlineData`, is built in Pass 2 (`note-renderer.tsx:238`), which has the score.

The fix:

- Add `beatOffsetTicks: number` to `MeasureOverlineData`. Pass 2 sets it to `fullTicks − partialTicks` for bar 0 when `hasPickup`, and to 0 for every other bar.
- `formBeatGroups` buckets `tickOffset + beatOffsetTicks`.

The overline pass stays score-agnostic (it never reads `measureProperties`), which matches its existing "pre-computed inputs only" rule.

### D5. Schema and version

- `measurePropertySchema` gains `partialLength: z.object({ numerator: z.number().int().positive(), denominator: z.union([2,4,8,16,32] literals) }).nullable().default(null)`.
- `CURRENT_VERSION` 3.3 → 3.4. No migration function (MINOR).
- `createMeasureProperty` sets `partialLength: null`.
- The schema does **not** check `partialLength < full bar`. That would make the schema depend on time-signature resolution. An oversized value just shows the yellow box until fixed.

### D6. UI

- **Score panel** (next to the time-signature `Select`, `properties-panel.tsx` around line 420): a `Switch` "Pickup bar", and when it's on, a `Select` of beat counts from D3. Each change calls `setAnacrusis`. A rejection shows a `destructive` toast and the controls snap back to the score's state, which is derived from `hasPickup` and so can't drift.
- **New Score dialog:** a `pickupBeats: number | null` setting. `createNewScore` calls `setAnacrusis` after building the bars. A new score is all rests, so it can't reject. A unit test asserts that.

### D7. Sample data

Leave `DEMO_SCORE` and `sample/demo-score-sample.json` as they are, except adding the `partialLength: null` field to both, kept in sync. A pickup would renumber the whole demo. Add a separate `sample/pickup-sample.json` (3/4, 1-beat pickup, two parts, lyrics on the pickup) for tests and manual QA.

## Risks / Trade-offs

- **Other-voice notes stay in an end bar.** Resizing voice 1 leaves them, so they can now overrun the bar. → Out of scope (Mode B is v2). Validation already ignores them; this matches how collapse treats them.
- **Annotation quarter offsets shift after bar 0** once they use real lengths, which can reorder ties in annotation x-position. → Intentional fix. Covered by a Pass 11 test.
- **The user changes the time signature after setting a pickup.** The stored lengths no longer add up to a bar. → Each bar is judged by its stored length (spec). The panel shows the stored beats, and re-applying the pickup resizes both bars.
- **A toast for a multi-part rejection must say where.** → `detail` carries part name, bar and beat range. The message is built from that.

## Migration Plan

1. Bump `CURRENT_VERSION` to 3.4. The schema default fills `partialLength: null` on load for 3.0–3.3 files and localStorage.
2. No migration function.
3. Rollback: a 3.3 build rejects 3.4 files through the existing newer-version gate.
