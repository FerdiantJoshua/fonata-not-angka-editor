## Context

The M1 renderer produces correct output for the core not angka notation but several visual details do not match reference-quality scores. All six changes are confined to the SVG rendering pipeline — Pass 1 (layout/slot widths) and Pass 2–3 (note and overline renderers). No data model changes are required. The product spec (§2.1, §2.2.1, §4.5) needs updating for items 5 and 6 before those items are implemented.

Current state of constants relevant to this change (`src/model/constants.ts`):
- `BASE_NOTE_WIDTH = 20` px
- `MEASURE_LEFT_PAD = 6` px
- No `MEASURE_RIGHT_PAD` or `REPEAT_EXTRA_PAD` exist yet

## Goals / Non-Goals

**Goals:**
- Align slot widths: dots use `BASE_NOTE_WIDTH`; natural-accidental notes reserve right-side glyph space
- Align bracket geometry: tuplet bracket endpoints match overline span endpoints
- Add symmetric measure padding (`MEASURE_RIGHT_PAD`) and repeat-barline extra padding (`REPEAT_EXTRA_PAD`)
- Remove beat-boundary overline sub-grouping for non-tuplet notes
- Reposition natural `♮` glyph from above-numeral to right-of-numeral

**Non-Goals:**
- Vertical collision avoidance (overlines, octave dots, articulations stacking into each other)
- Measure justification / stretching to fill row width
- Lyric rendering
- Any data model changes

## Decisions

### D1 — Dot slot width uses `BASE_NOTE_WIDTH`

**Decision:** Change `slotMinWidth()` for `note.type === "dot"` from `fontSize × 0.35` to `BASE_NOTE_WIDTH`.

**Rationale:** Dot notes carry the same musical weight as note/rest slots. The narrower `fontSize × 0.35` was a holdover from treating dots as decorations rather than independent note objects. In practice `fontSize × 0.35 = 5.6px` at 16px font, while `BASE_NOTE_WIDTH = 20px` — the current dot slot is 3.5× too narrow. Using `BASE_NOTE_WIDTH` gives dots equal visual rhythm with their neighboring notes.

**Alternative considered:** `fontSize × 0.5` (a middle ground). Rejected because it is still visually unequal and arbitrary; the dot note is a first-class Note object and deserves first-class slot width.

### D2 — Natural `♮` positioned to the right, baseline-aligned

**Decision:** Move the `♮` glyph from `y = nl.y − numeralCapH − 2` (above the numeral) to `x = nl.x + numeralHalfW + 2`, `y = nl.y`, `textAnchor = "start"` (to the right of the numeral, baseline-aligned).

**Rationale:** The original above-placement conflicts with octave dots and overlines. Since `♮` is a horizontal neighbor of the numeral (like a superscript in Western notation but here kept inline), right-of-numeral placement keeps it visually associated without any vertical collision. The `fontSize × 0.5` slot extra width (replacing `fontSize × 0.4`) provides room for the glyph; at 16px font, the slot extra becomes 8px (vs 6.4px currently), which is sufficient for the ♮ character at `fontSize × 0.65 = 10.4px`.

**Alternative considered:** Above-numeral with guaranteed clear zone above overlines. Rejected because it would require knowing the total overline stack height at slot-width-computation time (a circular dependency between Pass 1 and Pass 3).

### D3 — All overlines and brackets use note centers as span endpoints

**Decision:** Change primary overline rendering (`renderGroup()`) from slot boundaries (`slotX` / `slotX+slotWidth`) to note centers (`note.x` of first / `note.x` of last note). The tuplet bracket already uses `group[0].x` / `group[last].x` — no bracket change is needed; it becomes correct automatically once overlines match.

For secondary sub-spans with only one note, extend `±slotWidth/2` from that note's center to avoid a zero-width line.

**Rationale:** Two birds, one stone: (a) note-center endpoints create a natural horizontal gap equal to `slotWidth/2` on each side of every overline group, making adjacent beat groups visually distinct; (b) the tuplet bracket — already using note centers — now aligns with the overline without any bracket code change.

### D4 — New `MEASURE_RIGHT_PAD` constant; values TBD by visual review

**Decision:** Add `MEASURE_RIGHT_PAD` to `src/model/constants.ts`. Increase `MEASURE_LEFT_PAD`. Both values chosen by visual review at 16px font, targeting comfortable breathing room from barlines.

**Rationale:** Currently `MEASURE_LEFT_PAD = 6px` and no right padding exists — note content abuts the right barline. Real not angka scores have symmetric margins. Starting points: `MEASURE_LEFT_PAD = 10`, `MEASURE_RIGHT_PAD = 8` (the asymmetry accounts for the fact that notes extend rightward from their center). Final values confirmed visually.

### D5 — `REPEAT_EXTRA_PAD` applied per-side at repeat barlines

**Decision:** Add `REPEAT_EXTRA_PAD` constant. In Phase 1 of `computeLayout()`, when a measure's `barlineStart === "repeatOpen"`, add `REPEAT_EXTRA_PAD` to the measure's left content offset (shift all slots rightward). When `barlineEnd === "repeatClose"`, add `REPEAT_EXTRA_PAD` to `MEASURE_RIGHT_PAD` for that measure's total width.

**Rationale:** The repeat-barline dot clusters extend `≈ 7px` inward from the thick bar. Without extra padding, they overlap the nearest note slot. `REPEAT_EXTRA_PAD = 8` gives 1px clearance at the default dot placement (`cx = barlineX ± 5`).

**Open question:** The `barlineStart` field does not currently exist on `Measure` in the data model — only `barlineEnd` is defined. The spec shows repeat-open as a barline type on `barlineEnd` of the *preceding* measure. Confirm this interpretation before implementing D5 (task 4.2 deferred until confirmed).

### D6 — `formBeatGroups()` is correct; the visual bug is in `renderGroup()` span endpoints

**Decision:** Do not change `formBeatGroups()`. The beat-boundary grouping logic is correct and matches the spec (§2.2.1). The visual bug — adjacent groups appearing as one continuous line — is caused by `renderGroup()` using slot boundaries for overline endpoints, which leaves no gap between groups. Fix is in D3 (use note centers).

**Rationale:** The spec says "four pairs of beams in 4/4" and the code produces exactly four groups. The appearance of one continuous line is an artifact of adjacent slot edges touching, not of incorrect grouping logic. No spec change is needed for §2.2.1.

## Risks / Trade-offs

| Risk | Mitigation |
|---|---|
| Wider dot slots push measure widths up, causing row reflow (more rows than before) | Expected and acceptable; slot width was deliberately too narrow. Re-run visual check after implementation. |
| Right-side `♮` may still clip if slot width estimate is off at non-16px font sizes | Add a `measureText`-based width check for the ♮ character in `slotMinWidth()` during implementation if visual review shows clipping. |
| Note-center endpoints create slightly shorter overline segments; tuplet groups spanning wide intervals may look narrow | Acceptable — the gap equals `slotWidth/2` per side, which is visually natural. Adjust via a constant if needed after review. |
| `barlineStart` field absent from Measure model (D5) | Defer repeat-pad implementation until the model question is resolved; other 5 items unblocked. |
