## Context

See `proposal.md` — Why. Requirements are in `specs/`.

Three facts about the current code shape the approach:

1. **`renderBarlines` iterates measures and draws at each right edge.** A row's opening line is a
   separate hardcoded draw after that loop. Nothing in the renderer models a *boundary* — a position
   with a measure on either side — so no glyph can currently depend on two measures.
2. **`computeLayout` has no barline knowledge.** Measure widths come from note content plus
   `MEASURE_LEFT_PAD` (10px) and `MEASURE_RIGHT_PAD` (8px). Barline glyphs already overhang into
   those pads unreserved.
3. **Index-shift bookkeeping is centralized.** `shiftMeasureIndicesForInsert` and
   `shiftMeasureIndicesForDelete` in `measure-ops.ts` already maintain `lineBreaks`, `pageBreaks`,
   and `Annotation.measureIndex`. `Score.lineBreaks` is a bare measure-index array riding through
   both.

Full exploration, including the alternatives rejected along the way:
`openspec/explore/2026-09-06-repeat-system.md`.

## Goals / Non-Goals

**Goals:**

- Make the position of a repeat mark structural, so the current off-by-one is unrepresentable.
- Keep `computeLayout` ignorant of barline styles.
- Reuse existing patterns — span packing, index shifting, shared action resolvers — rather than
  introducing parallel ones.
- Keep the barline resolution table testable without a DOM.

**Non-Goals:**

- No new selection primitive. Measure ranges stay derived from the note selection.
- No horizontal layout budget for barlines. If a future glyph does not fit the existing pads, that
  is a separate change.
- No new rendering framework concepts. The volta pass is an ordinary pure pass.

## Decisions

### Boundary iteration, with a pure resolution table

`renderBarlines` iterates the *N+1* boundaries of an *N*-measure row instead of its measures. Each
boundary carries `x`, its left and right measure indices, and a `position` of `rowStart`, `mid`, or
`rowEnd`.

A new pure module resolves them:

```ts
type GlyphPart =
  | { kind: "thin";  dx: number }
  | { kind: "thick"; dx: number }
  | { kind: "dots";  dx: number }   // sign of dx picks the side

resolveBoundaryGlyph(
  left:  { barlineEnd: BarlineType; repeatEnd: boolean } | null,
  right: { repeatStart: boolean } | null,
  position: "rowStart" | "mid" | "rowEnd",
): GlyphPart[]
```

The table stays small because `repeatStart` on the right almost always just appends dots to
whatever the left produces. Exactly one pair needs a real merge — `repeatEnd + repeatStart` — so the
shape is `leftGlyph(left)` plus a suffix, with one special case.

`position` is what makes a row-split composite expressible: `rowEnd` drops the right side,
`rowStart` drops the left. That also absorbs the hardcoded row-opening line as boundary 0 rather
than leaving it a special case outside the loop.

*Alternative considered:* keep measure iteration and special-case the composite by peeking at the
next measure. Rejected — the row-split case still needs a notion of position, so the peek grows into
boundary logic anyway, just without a name or a test seam.

### No horizontal budget for the composite

Measured rather than assumed. Two thick bars 2px apart at `x ± 1` with dots at `x ± 6` and radius
1.5 give an extent of `x − 7.5 … x + 7.5` = **15px**, against `MEASURE_RIGHT_PAD + MEASURE_LEFT_PAD`
= **18px** of existing slack. Today's repeat glyphs already overhang 6.5px into those pads.

*Alternatives considered:* widening both pads (loosens every measure globally for one rare glyph);
teaching `computeLayout` a per-boundary width (correct, but makes layout depend on barline styles
for the first time, for no visible difference at these numbers). Both are avoidable at 15 vs 18.

### Voltas as `Score.voltas`, not a measure property

A volta is a span. The first design put a flag on each measure and derived brackets from backward
contiguity, which cannot separate `|1.--|2.--|` — bars 5-8 are all contiguous.

Storing spans on the `Score` also matches what is already there (`slurs`, `annotations`,
`lineBreaks`) and deletes a workaround: the per-measure design had to accept that inserting a bar
mid-volta leaves stale hand-edited numbering to its right. Spans just widen.

*Alternative considered:* a per-measure `{ text, startsBracket }` pair, which does separate adjacent
brackets. Rejected — it re-encodes span boundaries as two coordinated per-index facts, which is the
shape that caused the original repeat bug.

The index-shift objection to a score-level array turned out to be already paid: voltas join the two
existing shift helpers, with delete-clamping mirroring `shiftAnnotationsForDelete`.

### Repetition count on the measure, drawn by the barline pass

A plain repeat with no volta can still be `3x`, so the count cannot belong to a volta. It sits on
`MeasureProperty` and the barline pass draws it, positioned from the layout plan's volta band so it
and the volta pass agree without importing each other.

### `barlineEnd` disabled, not destroyed, under `repeatEnd`

Nulling `barlineEnd` when a repeat is set would silently discard a `double` the user chose; toggling
the repeat back off would not restore it. The value is preserved, ignored for rendering, and the
control is disabled rather than blanked.

### Volta band is depth 1

Voltas cannot overlap and every bracket has the same shape, so unlike the annotation band there is
no stacking calculation — just a conditional constant height on rows a volta touches, mirroring how
`labelBandH` is reserved only where a label exists.

### One shared action resolver

`resolveVoltaAction` mirrors `resolveCollapseAction`: derive the measure range from the note
selection, fall back to the cursor's measure, return `remove` when inside an existing volta. The
toolbar button and `Ctrl+Shift+B` both call it, so they cannot diverge — the same contract the
comment at `useKeyboardHandler.ts:585` already records for collapse.

### Migration coerces rather than translates

`barlineEnd: "repeatOpen"` has two readings: the author's intent (repeat opens here) and the
rendered pixels (it painted at the opposite edge). Neither is reliable, because the value was never
settable from the UI — no file carries real authoring intent. Coercing to `"normal"` with a reported
issue is honest; translating would silently move a mark based on a guess.

## Risks / Trade-offs

- **The `renderBarlines` rewrite touches the pass that draws every barline, bar-number box,
  collapsed block, and invalid-measure border.** → Split into two tasks: land
  `barline-glyphs.ts` with its full table-driven test suite first, then swap the renderer over. Keep
  `drawCollapsedBlock` and `drawInvalidMeasureBorders` in a separate measure loop so only boundary
  drawing changes.
- **Collapsed blocks make boundary neighbours non-obvious.** A block's boundary has the block's
  *last* underlying measure on the left and the next block's *first* on the right. → Preserve the
  existing `measureIndex + collapsedCount - 1` derivation explicitly when building boundaries, and
  test a collapsed block adjacent to a repeat.
- **Hit corridors could silently change.** Today only trailing boundaries carry one; the row-opening
  line has none. → Emit corridors for every boundary *except* `rowStart`, which reproduces today's
  behavior exactly.
- **The composite fits with 3px to spare.** → Constants are already close to the limit; if the glyph
  is later restyled, re-measure before assuming the pads still absorb it. Recorded in
  `CLAUDE.md` known limitations after landing.
- **`Score.voltas` is a fourth index-anchored collection to keep in sync.** → Add it to the two
  shared shift helpers rather than at call sites, and assert in a test that a volta shift after
  `duplicateMeasure` equals the shift after `insertMeasure` at the same index.
- **New Score inheriting `voltas` is the exact trap the 2.0 refactor hit** — `{ ...score,
  <overrides> }` silently carries any unnamed field. → Reset in `createNewScore` with a unit test,
  which is why that builder was extracted.
- **The shortcuts-reference audit is scope-adjacent.** It corrects four wrong entries and adds ~19,
  which is real work unrelated to repeats. → Kept because the change edits that file anyway, and a
  reference that misstates the duration keys is actively misleading. Tracked as its own task so it
  can be dropped without affecting the rest.

## Migration Plan

1. Land the model, schema, and migration together — `CURRENT_VERSION` to `3.0`, the 2.x to 3.0 step
   matched by MAJOR version, coercion of the two retired `barlineEnd` values with reported issues,
   and `voltas: []` defaulting.
2. Regenerate `sample/` fixtures to 3.0. Keep at least one 2.0 file carrying `repeatOpen` untouched
   as a permanent migration regression case, mirroring how `Score_001.notangka` was kept at 1.4.
3. Update `demo-score.ts` (M0/M4 currently use the retired values) and its
   `sample/demo-score-sample.json` mirror in the same commit, so they cannot drift.

Rollback is the format version: a 3.0 file cannot be opened by a 2.x build, which the existing
version gate already reports. No partial-state risk — the migration is pure and runs on load.

## Open Questions

None. All eleven questions raised during exploration are resolved in
`openspec/explore/2026-09-06-repeat-system.md`.
