# Proposal

## Why

Many hymns and songs start on a pickup (anacrusis): a short first bar, numbered 0, balanced by a short last bar. Fonata can't express this today. Every bar is expected to fill its time signature, so both bars get the yellow wrong-beat box, and numbering starts at 1 on the pickup.

Exploration: `openspec/explore/2026-11-11-anacrusis.md` (all decisions final).

## What Changes

1. **Per-bar expected length.** New `MeasureProperty.partialLength: { numerator, denominator } | null` — `null` = fill the time signature (today); a fraction = this bar's expected length, e.g. `{2,4}` = two quarter beats. Format 3.3 → 3.4, additive.
2. **Pickup = bar 0 has a `partialLength`.** That single fact turns the pickup on: bar numbering starts at 0 instead of 1 everywhere a bar number is shown (bar-number box, measure panel, key/time-signature dialogs). Row 0's box shows **0**.
3. **One global setting.** Score panel (by the time signature) and the New Score dialog get a pickup toggle plus length (beat count, half-beat steps, `0 < length < full bar`).
4. **Edits bars in place.** Bar count never changes. Turning on / changing the length resizes every part's bar 0 to the pickup length (working from its start) and the last bar to the remainder (working from its end), by adding or dropping rests. Turning off fills both back to full. Only rests are ever dropped: a cut through a note or a tuplet is rejected with a toast. One undo step.
5. **Validation, beaming, collapse, new parts follow the bar's length.** The yellow box checks each bar against its own expected length. Pickup beams group from the bar's end. Multi-rest collapse rejects ranges with a partial bar. Adding a part creates partial bars where they exist. `Ctrl+D` doesn't copy `partialLength`.

## Capabilities

### New Capabilities

- `anacrusis`: the pickup setting, its resize-in-place mutation and reject rules, bar numbering from 0, and the panel/dialog controls.

### Modified Capabilities

- `score-data-model`: `MeasureProperty` gains `partialLength`; format version constant becomes 3.4 (the spec still says 3.1 — corrected here).
- `measure-validation`: expected tick total honours `partialLength`.
- `overline-algorithm`: beat boundaries in a pickup bar count from its end.
- `multi-rest-collapse`: a range containing a partial bar is rejected.
- `part-management`: new parts get partial bars where `partialLength` is set.
- `clipboard-editing`: duplicate measure doesn't copy `partialLength`.
- `score-renderer`: bar-number box shows 0-based numbers when the pickup is on.
- `file-io`: files before 3.4 load with no partial bars.

Product spec sections: §2.4 (score structure), §3.1 (score setup), §3.12 (bar numbers), §3.15 (collapse), §3.18 (versioning), §4.3 (`MeasureProperty`), §4.5 (validation, beaming, bar numbers). Opens no §7 question; this records the new decision.

## Non-goals

- Setting `partialLength` on arbitrary mid-score bars (e.g. a repeat that ends mid-bar). The field allows it later; no UI for it now.
- Keeping the closing bar in sync automatically after the user inserts or deletes end bars. Each bar is judged by its own stored length.
- MusicXML import/export of pickups (MusicXML is out of v1 scope).
- Hiding the bar-number box on row 0.

## Impact

- **Model/IO:** `types.ts`, `score-schema.ts`, `constants.ts` (3.4), `factory.ts`, `demo-score.ts` + `sample/demo-score-sample.json`, a new pickup sample file.
- **Accessors/mutations:** new `expectedMeasureLength` / `displayBarNumber` accessors, new `anacrusis.ts` mutation, `measure-ops.ts` (collapse, duplicate), `parts.ts` (add part), `new-score.ts`.
- **Renderer:** `layout.ts` (Pass 1 validation), `overline-renderer.tsx` (Pass 3), `barline-renderer.tsx` (Pass 5), `annotation-renderer.tsx` (Pass 11 quarter offsets).
- **UI:** `properties-panel.tsx`, `new-score-dialog.tsx`, `key-change-dialog.tsx`, `time-signature-dialog.tsx`, `App.tsx`.
