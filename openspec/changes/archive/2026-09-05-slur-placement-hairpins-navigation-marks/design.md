# Design — Slur placement, hairpin dynamics, and navigation marks

## Context

See `proposal.md` — Why, for motivation. The full decision record with alternatives is
`openspec/explore/2026-08-27-slur-placement-hairpins-navigation-marks.md` (D1–D45).

Constraints that shape the approach:

- **The renderer is a pure function of the score.** Every pass takes `(LayoutPlan, Score, …)` and
  returns SVG elements bucketed by page. Nothing here may introduce renderer-held state.
- **`Annotation` already owns six lifecycle subsystems** — clipboard copy/paste with id remapping,
  measure-index shifting on insert, pruning on delete, duplication on `Ctrl+D`, part-removal
  cleanup, and click-select/drag/panel editing. Any new score-level collection would have to
  re-implement all six.
- **Annotation stacking is slot-equality based.** Co-located annotations group on
  `partId : measureIndex : noteId` and the layout pass reserves band height from the same grouping.
- **Slur arcs have no row-height budget.** The constants that once described one were dead code and
  were removed during `print-pagination`; `RowLayout` has no `slurBandTop`.
- **The format is at `1.3`.** `Part.hideEmptyVerses` took it there, and it did so purely by a
  documented schema default — the established precedent for a MINOR field addition.

## Goals / Non-Goals

**Goals**

- Land four user-facing features behind one format bump and one spec version bump.
- Add span-shaped annotations without disturbing how point annotations already lay out.
- Keep the highest-risk area of the codebase (measure/part lifecycle bookkeeping) touched in exactly
  one well-understood place.

**Non-Goals** (design-level; see `proposal.md` — Non-Goals for scope-level exclusions)

- No refactor unifying slur and hairpin endpoint geometry. They lean in opposite directions by
  design, and a shared helper would be a bug generator.
- No rework of the existing point-annotation stacking algorithm. It works; spans get their own lane
  instead.
- No new renderer pass for navigation marks. They are annotations and belong to the annotation pass.

## Decisions

### 1. Hairpins are `Annotation` with a general `endNoteId`, not a new `Score.hairpins[]`

**Chosen:** extend `Annotation` with `endNoteId: string | null`, and treat any non-null value as a
span. Add `"hairpin"` and `"navigation"` to `AnnotationType`.

**Alternative — a parallel `Score.hairpins: Hairpin[]` collection**, shaped like `Score.slurs`.
Rejected: it inherits nothing. Each of the six lifecycle hooks listed in Context would need a second
implementation, and each is a place a future contributor can forget, producing dangling references
that only surface as a crash much later.

**Alternative — reuse `type: "text"` with a `<`/`>` glyph.** Rejected outright: a glyph is a point
annotation and cannot span a range.

**Why `endNoteId` is general rather than hairpin-specific.** Scoping it to hairpins would make the
next span-shaped direction — a dashed `rit.` or `accel.` extension line, both common — another model
change. Declaring it once on `Annotation` costs nothing now and forecloses that.

**The objection that turned out not to apply:** overloading `value` as a `"cresc"`/`"dim"`
discriminator rather than display text looks like a smell, but `tempoChange` already stores a bare
`"120"` that the renderer prefixes with `♩=`. "`value` is a per-type key the renderer interprets" is
existing design, not a new compromise. `italic` is likewise already type-conditional — forced true
for `dynamic`, and now forced false for `navigation`.

### 2. Spans render in a separate lane, stacked by interval overlap

**Chosen:** two lanes inside the annotation band. Points keep slot-equality stacking, untouched.
Spans stack by interval overlap in new, isolated code. The layout pass sizes both.

**Alternative — generalise the existing stacking to intervals** so one algorithm serves both.
Rejected on risk: point stacking is working, tested behavior covering dynamics, text, modulation
cues and tempo changes, and rewriting its grouping key is a regression surface disproportionate to
the benefit. A point annotation is just a degenerate interval, so the unified version is *possible* —
it is simply not worth destabilising a working path to get it.

**Accepted cost:** a `cresc.` text and a hairpin never share a vertical level, even where they would
fit. Band height is slightly less efficient in exchange for zero regression risk.

**Why the naive approach fails.** Two spans overlapping but starting at different slots hash to
different keys under slot equality, so they are judged non-colliding and drawn through each other.
The failure is silent and looks like a rendering bug rather than a stacking bug.

### 3. Navigation marks need a new alignment rule, not a new anchor

**Chosen:** `partId: null`, `noteId: null`, `measureIndex: N` — both existing paths — plus a single
new rule: type `"navigation"` resolves its x to the anchor measure's **right** edge and renders
right-aligned.

**Alternative — a `Measure.navigationMark` field**, alongside `keyChange` and
`timeSignatureChange`. Rejected: those are mirrored across every part and read from `parts[0]`, a
pattern that already carries a latent hazard (see Risks). A mark that belongs above all parts is
what the system band is *for*.

**Alternative — a new anchor field such as `alignment` or `anchorEdge` on `Annotation`.** Rejected as
premature: exactly one type needs right alignment, so deriving it from the type keeps the model
smaller. If a second type ever needs it, promoting it to a field is a mechanical change.

**Consequence that must not be missed:** alignment has to enter the stacking key. Otherwise a
right-aligned `Fine` and a left-aligned `rit.` in the same bar hash together and get stacked apart
despite sitting at opposite ends of the bar.

### 4. Slur direction is honoured, not added

`Slur.direction` already exists, is validated, is persisted, and is preserved through measure
duplication. Only two things are missing: writers other than the hardcoded `"above"`, and a renderer
that reads it. This is wiring, not modelling — and it means **no migration for slurs at all**.

The below variants are mirrors of the three existing geometries. The split-slur row-edge endpoint
descends where the above case rises; interior-row segments sit below the part's content where the
above case sits above it.

### 5. Slur endpoints lean inward; hairpin mouths lean outward

Deliberately opposite, because the two marks mean different things: a slur *connects* noteheads and
should attach beside them; a hairpin *covers* a passage and should span its full extent.

```
   SLUR  — inward                    HAIRPIN — outward
       ,-----------.
     ,'             `.               <=====================>
    1                 5              1                     5
    ^                 ^              ^                     ^
  right edge     left edge      left edge            right edge
```

**This must be stated in code comments as well as the specs.** The two rules are similar enough in
shape that a later reader will be tempted to extract one shared `leanEndpoints()` helper, which
would silently break both.

`NoteLayout` carries no glyph width, so the lean needs a numeral half-width. Numerals 1–7 in a serif
face are near-uniform, so a `fontSize`-proportional constant is the first choice; the cached canvas
`measureText` helper already in the annotation renderer is the fallback if it proves too coarse.

### 6. Arc clearance samples the whole span (L1), not a solved apex (L2)

**Chosen (L1):** compute the flat arc baseline from the extreme anchor across **every** note in the
span.

**Alternative (L2):** keep each endpoint at its own note's anchor and solve the control point so the
curve clears each interior note. Better-looking — endpoints hug their notes, which pairs naturally
with the new inward lean — but it needs a per-note Bézier evaluation and a solve, and it is not what
blocks writing a score today.

L1 is also barely a behavior change: the current code *already* flattens the two endpoints to a
shared baseline via `Math.min`. It is under-sampled, not differently designed. Widening the sample
set is a one-expression fix. L2 is recorded as a follow-up.

### 7. Barline selection is built once and used twice

Navigation marks need a barline-anchored placement UI. Barline type editing needs the same panel.
Rather than build a bespoke affordance for the mark, the barline becomes a `data-hit` overlay target
resolving to **the measure on its left**, opening a `panelMode: "measure"` panel.

Left-hand ownership is not arbitrary: a measure's closing barline is stored on that measure, and the
existing line-break marker already reads as "break after bar N".

The barline is also the only unclaimed click target inside a measure — notes select, empty space
enters input mode, lyrics enter lyrics mode.

**Barline *type* editing is deliberately excluded from the panel this change ships**, which
eliminates the largest hazard found during exploration (see Risks). The panel is built so type
editing can be added later without rework.

### 8. Format `1.4` is a schema default, not a migration

`file-io` already specifies that a MINOR difference needs no migration step and that new fields take
documented defaults. `Part.hideEmptyVerses` set the precedent in `1.3` with a nullable default.
`endNoteId` defaults to `null`, which makes every annotation in a pre-`1.4` file a point annotation —
which is exactly what it was. **No migration step is registered.**

## Risks / Trade-offs

**A writable `barlineEnd` would let part reorder silently change the score** → `renderBarlines` reads
`score.parts[0].measures[i].barlineEnd` and ignores every other part. `barlineEnd` exists on every
part's measures, so a write landing on one part only would diverge, and part reorder (or deleting the
top part) would then change which value is drawn. **Mitigated by excluding barline type editing from
this change** — nothing writes the field, so the divergence cannot arise. When type editing is added
later, its mutation *must* mirror across all parts, exactly as `setMeasureKeyChange` does. Recorded
here because the next change in this area will land on this trap.

**Someone unifies the slur and hairpin lean rules** → they are opposite by design (Decision 5).
Mitigation: state the inversion in the spec, in both renderers' comments, and keep the two
computations in separate functions with names that do not invite merging.

**Span-lane interval stacking has no existing analogue in this codebase** → new logic with no prior
art to copy. Mitigation: it is isolated in the span lane, so a bug there cannot affect point
annotations; and the overlap predicate is small enough to unit-test directly.

**Below-facing slurs overflow into the lyric band** → accepted, not fixed (D1). Above-facing arcs
already overflow upward by ~28px; below-facing ones will overlap lyrics under a part. Mitigation:
record it in CLAUDE.md's Known Limitations so it reads as a known trade-off. Reserving real row
height would change row heights and could reflow existing scores across page breaks — a larger blast
radius than the problem justifies.

**Unicode musical signs may not render in the font stack** → segno and coda are drawn as literal
characters, following the existing fermata precedent, which is itself unverified. Mitigation: the
user will eyeball the rendered signs before this ships; drawn SVG paths are the fallback and change
nothing above the renderer.

**Spec and docs contradict this change in four places** → hairpins are marked v2 in three spec
locations and in CLAUDE.md's "Out of Scope for v1". Mitigation: an explicit task, not a cleanup
afterthought. The stale `RowLayout.slurBandTop` entry in spec §4.5 is corrected in the same pass,
since it describes a field that does not exist.

**The rationale in this document is not where the project keeps its rationale** → `design.md` is
archived with the change, but this project keeps its long-lived "why" in `decision-history.md`,
newest-first by change, and keeps `CLAUDE.md` strictly current-state so it stays cheap to load every
session. A change that lands without a `decision-history.md` entry loses its reasoning at archive
time, and the next person to touch slur geometry or annotation stacking re-derives it. Mitigation:
writing that entry is a task in its own right, sequenced **after** implementation so it can record
what actually happened — including verification results and any decision that changed under contact
— rather than restating the plan. Its content is enumerated in `proposal.md` — Impact.

**Annotation-mode `Delete` becomes ambiguous** → the mode gains range selection, so both an
annotation and a range can be selected at once. Mitigation: resolved annotation-first in the specs;
the range exists only to seed a span and is never a delete target.

## Migration Plan

1. Add `endNoteId` to the model type and to the schema with a `null` default. No migration step.
2. Bump `CURRENT_VERSION` to `1.4`.
3. Existing `1.3` files load unchanged, every annotation reading back as a point annotation.
4. Files written at `1.4` and opened by an older build fail the version gate cleanly, which is the
   existing designed behavior for a forward version — not a new failure mode.

**Rollback:** reverting the code reverts the format. A `1.4` file opened by a reverted build is
refused by the version gate rather than silently mis-read, so no data is corrupted; a user who saved
at `1.4` would need the newer build to reopen it. This is the same rollback profile every prior MINOR
bump has had.

## Open Questions

- **Lean distance.** Starting at ~12.5% of the numeral width, tunable by eye. Purely visual — it
  changes no spec, no approach, and no task.
- **Wedge mouth height and its clearance from the notes.** Same character: a visual constant to
  settle during implementation.
