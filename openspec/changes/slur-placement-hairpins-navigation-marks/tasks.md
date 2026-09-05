# Tasks

Dependency order: group 1 gates groups 3, 4 and 6. Group 5 gates group 6. Group 2 is independent and
may be done at any point. Group 7 runs last, after everything it documents exists.

Renderer passes are named per spec §4.5: Pass 1 layout, Pass 5 barline, Pass 8 slur, Pass 10
annotation.

## 1. Data model and file format

- [ ] 1.1 Add `endNoteId: string | null` to `Annotation` in `src/model/types.ts`, and widen
  `AnnotationType` with `"hairpin"` and `"navigation"`. Update the corresponding `Annotation` and
  `AnnotationType` definitions in the product spec (v28 → v29) so model and spec stay in sync.
  Verify `pnpm tsc --noEmit` reports errors only at the call sites that must now supply the field,
  and that no call site is silently defaulted by inference.
- [ ] 1.2 Add `endNoteId` to the annotation schema in `src/io/score-schema.ts` as
  `.nullable().default(null)`, mirroring the `Part.hideEmptyVerses` precedent, and widen the
  annotation type enum. Verify by round-tripping a fixture saved without `endNoteId`: it parses and
  every annotation reads back `endNoteId: null`.
- [ ] 1.3 Bump `CURRENT_VERSION` in `src/model/constants.ts` from `"1.3"` to `"1.4"` and register
  **no** migration step, per the existing MINOR-bump rule in the file-io spec. Update the product
  spec's format-version section. Verify a `1.3` file opens cleanly, that the migration registry
  contains no step targeting `1.4`, and that the existing migration tests still pass.
- [ ] 1.4 Add a `setSlurDirection` mutation to `src/model/mutations/selection.ts` returning a new
  score with only `Slur.direction` changed. Verify with unit tests covering: direction is set, the
  slur's `id`/`partId`/`startNoteId`/`endNoteId` are unchanged, and an unknown id is a no-op
  returning the same score.
- [ ] 1.5 Make span annotations **clamp** rather than detach in `deleteMeasureAtCursor`
  (`src/model/mutations/measure-ops.ts`): move `endNoteId` to the last surviving note when only the
  end is deleted, move `noteId` to the first surviving note when only the start is deleted, and
  remove the annotation only when the whole span is gone. Point annotations keep today's detach
  behavior. Verify with unit tests for all three cases plus an unaffected point annotation.
- [ ] 1.6 Carry `endNoteId` through the clipboard: add it to `AnnotationSeed`, remap it to the fresh
  note id on paste, and drop spans that only partially overlap a copied run, matching the existing
  slur rule. Verify by copying a run containing a fully-enclosed hairpin and a partially-overlapping
  one, pasting, and asserting the first survives remapped and the second is absent.

## 2. Slur placement (Pass 8, plus Pass 1 for nothing — no band is reserved)

- [ ] 2.1 In `src/renderer/slur-renderer.tsx`, replace the two-endpoint `Math.min` baseline with a
  clearance computed over **every** note in the span (L1). Verify with a fixture whose first and last
  notes have no overlines but whose interior notes carry two: the arc baseline clears the interior
  overlines and no part of the arc crosses them.
- [ ] 2.2 Add inward endpoint leaning to the same-row arc: start at the start note's right glyph
  edge, end at the end note's left glyph edge, derived from a `fontSize`-proportional numeral
  half-width. Include the fallback to note centres when leaning would collapse or invert the span.
  Add a code comment stating that this leans **inward** and that the hairpin rule (task 4.2) leans
  **outward**, and that the two must not be merged into a shared helper. Verify visually against the
  demo score and by unit-testing the fallback with two adjacent narrow notes.
- [ ] 2.3 Make the same-row arc honour `Slur.direction`, adding the `"below"` mirror: anchor beneath
  the lowest content of every spanned note including below-octave dots, apex downward. Verify by
  flipping a demo slur to `"below"` and confirming the arc renders beneath the numerals and clears
  their octave dots.
- [ ] 2.4 Make the row-split geometry direction-aware: the start-row segment's row-edge end descends
  for `"below"` where it rises for `"above"`, and interior-row segments sit below the part's content
  rather than above it. Verify with a below-facing slur spanning three rows — start, interior and end
  segments all render beneath their parts, each in its own page bucket.
- [ ] 2.5 Add `panelMode: "measure"` to `uiState` and a transient selected-measure field to
  `EditorState` in `src/store/useEditorStore.ts`, cleared by `Escape`, cursor moves, selection
  changes, mode changes and dead-space clicks — mirroring `selectedSlurId`. Verify the field is
  excluded from the zundo partialize so selecting creates no undo entry.
- [ ] 2.6 Fill the properties panel's existing-but-empty `"slur"` context in
  `components/editor/properties-panel.tsx` with a flip-direction control wired to `setSlurDirection`,
  and bind `x` in `src/hooks/useKeyboardHandler.ts` to the same action, guarded so it is inert when
  no slur is selected. Add no toolbar button. Verify: clicking a slur shows the control, the control
  and `x` both flip it, `x` with nothing selected does nothing, and one flip is one undo step.

## 3. Span annotation infrastructure (Pass 10 and Pass 1)

- [ ] 3.1 Add an interval-overlap packing helper for span annotations: place each span at the lowest
  level on which it does not overlap an already-placed span, treating spans that share **any** note
  (including one ending where the next begins) as overlapping, with stable ordering for a given
  score. Verify with unit tests: disjoint spans in one bar all land on level 0; overlapping spans
  land on distinct levels; spans sharing an endpoint note are stacked; a span fills a freed lower
  level rather than drifting upward.
- [ ] 3.2 Split the annotation band into a point lane and a span lane in
  `src/renderer/annotation-renderer.tsx` (Pass 10), leaving the existing slot-equality stacking of
  point annotations untouched. Verify a fixture mixing stacked dynamics with a hairpin: the dynamics
  stack exactly as before the change, confirmed against a pre-change screenshot or snapshot.
- [ ] 3.3 Reserve band height for both lanes in `computeAnnotationBandMetrics`
  (`src/renderer/layout.ts`, Pass 1), sizing the span lane by the greatest interval-overlap depth in
  a row. Verify a row with two-deep nested spans reserves height for both span levels plus the point
  lane, and a row with no spans reserves exactly what it reserves today.
- [ ] 3.4 Fold horizontal alignment into the co-located stacking key so left- and right-aligned
  system annotations at the same measure do not stack apart. Verify a right-aligned mark and a
  left-aligned text in one bar render at the same vertical level, while two right-aligned marks in
  one bar still stack.

## 4. Hairpins (Pass 10)

- [ ] 4.1 Add `Shift+←/→` range selection to `handleAnnotationModeKey` in
  `src/hooks/useKeyboardHandler.ts`, delegating to the existing mode-agnostic `extendSelection` and
  writing `editorState.selection`/`selectionAnchor`, so the existing non-mode-gated selection
  highlight applies unchanged. Make `Escape` clear an active range before exiting the mode. Verify
  the range is visible on canvas in annotation mode, a plain arrow collapses it, and shifted and
  unshifted arrows walk the same slot sequence.
- [ ] 4.2 Implement wedge rendering for `type: "hairpin"`: two lines opening left-to-right for
  `"cresc"` and closing for `"dim"`, leaning **outward** to the start note's left glyph edge and the
  end note's right glyph edge. Add a code comment recording that this is deliberately the inverse of
  the slur lean in task 2.2. Verify both directions render correctly and a single-note hairpin draws
  a visible wedge spanning that note's full extent rather than a zero-width mark.
- [ ] 4.3 Implement row-split hairpins with a mouth opening **proportional** to the fraction of the
  span consumed at each row boundary, plus full-width interior-row segments. Verify a hairpin
  crossing a row break renders two segments whose mouths match at the break, so the wedge reads as one
  continuous shape.
- [ ] 4.4 Add hairpin creation: a toolbar control in `components/editor/toolbar.tsx` placed between
  the `sfz` dynamics-palette button and the `cresc.` text-annotation button, plus a `Ctrl+Shift+H`
  binding, both creating a crescendo over the current annotation-mode range. Include endpoint
  normalisation when the end precedes the start, rejection of cross-part spans, and a no-op when
  there is no selection. Verify each of those four paths.
- [ ] 4.5 Add a dedicated hairpin editor to the properties panel with a cresc./decresc. switch that
  rewrites `value` in place. Verify switching preserves the annotation's `id`, `noteId`, `endNoteId`
  and `partId`, and that the hairpin editor appears for hairpins while other annotation types keep
  their existing editor.
- [ ] 4.6 Resolve `Delete` precedence in annotation mode as annotation-first, leaving any range
  selection untouched, and inert when no annotation is selected. Verify with both selected: the
  annotation is removed and the notes survive.

## 5. Barline selection and measure panel (Pass 5)

- [ ] 5.1 Add a `barline:<measureIndex>` entry to the `data-hit` vocabulary in
  `src/renderer/hit-testing.ts` and emit it from `src/renderer/barline-renderer.tsx` (Pass 5) with a
  ~6px invisible corridor alongside the painted line, matching `SLUR_HIT_CORRIDOR_WIDTH`. Resolve to
  the measure on the barline's **left**, and for a collapsed block to `measureIndex + collapsedCount
  − 1`. Verify a near-miss click resolves to the barline, a click well clear does not, and a
  collapsed block's closing barline resolves to its last underlying measure.
- [ ] 5.2 Wire the barline hit in `src/App.tsx` to set the selected measure and `panelMode:
  "measure"` without moving the note cursor, entering input mode, or changing the note selection.
  Verify the cursor stays put and a dead-space click clears the measure selection.
- [ ] 5.3 Build the measure properties panel: read-only bar number, a line-break toggle and a
  page-break toggle, each reusing the existing break mutations as one undo step. Verify each toggle
  matches the behavior of its existing context-menu command and that no barline-type, key-change,
  time-signature or multi-rest-collapse control is present.
- [ ] 5.4 Append **"Measure properties…"** as the **last** item of the measure context menu in
  `src/App.tsx`, opening the same panel for the right-clicked measure. Verify it is last in the menu
  and produces the same state as clicking that measure's closing barline.

## 6. Navigation marks (Pass 10)

- [ ] 6.1 Resolve `type: "navigation"` annotations to `ml.x + ml.width` and render them
  right-aligned, leaving every other type's left-edge anchoring unchanged. Verify a mark anchored to
  a bar renders above that bar's closing barline while a text annotation on the same bar and band
  stays left-aligned.
- [ ] 6.2 Render navigation marks in bold upright, forcing `italic` to `false` for the type
  regardless of the stored value, mirroring how `dynamic` forces italic true. Verify a mark stored
  with `italic: true` still renders upright.
- [ ] 6.3 Add the template vocabulary — Segno, Coda, To Coda, D.S. al Coda, D.S. al Fine, D.C. al
  Coda, D.C. al Fine, Fine — plus free text, with sign templates rendering as musical signs and text
  templates as words. Verify each template renders its intended output and free text renders as
  entered. **Eyeball the segno and coda signs in the browser before considering this done**; if the
  font stack does not carry them, fall back to drawn SVG paths, which changes nothing above the
  renderer.
- [ ] 6.4 Add navigation-mark placement, replacement and clearing to the measure properties panel
  from task 5.3, writing a system-band annotation at the selected measure. Verify placing, replacing
  and clearing each work as one undo step and that the mark appears above the correct barline.

## 7. Fixtures and documentation

- [ ] 7.1 Extend `src/model/demo-score.ts` with fixtures for every new feature: a below-facing slur,
  a slur whose interior notes are taller than its endpoints, a crescendo and a decrescendo hairpin, a
  hairpin spanning a row break, a single-note hairpin, and two navigation marks including one sign
  template. Regenerate `sample/demo-score-sample.json` from it. Verify the two files describe the
  same score and that the demo compiles with no type errors.
- [ ] 7.2 Bump the product spec v28 → v29: `git mv`, update the `Version:` header, `Last updated:`
  and closing footer, and fix the reference in `openspec/config.yaml`. Verify no stale `v28`
  reference remains anywhere in the repo.
- [ ] 7.3 Update the product spec's content for this change: hairpins move out of the v2 deferred
  list in all three places (§2.5, the deferred table, the v2 roadmap), slur direction and endpoint
  leaning are described in §2.3, navigation marks gain a section, and the **stale
  `RowLayout.slurBandTop` entry in §4.5 is removed** since that field does not exist in `layout.ts`.
  Verify by grepping the spec for `slurBandTop` and for the hairpin deferral text and finding
  nothing.
- [ ] 7.4 Update `CLAUDE.md` — **current-state facts only**: drop "hairpin graphics" from *Out of
  Scope for v1*, add the below-slur/lyric-band collision to *Current Known Limitations*, and update
  the *File Map* for any new renderer module. Verify no narrative or rationale text is added, per
  this project's documentation split.
- [ ] 7.5 Add a newest-first entry to `decision-history.md` covering the rationale enumerated in
  `proposal.md` — Impact: `Annotation` + `endNoteId` over a parallel collection and the six lifecycle
  subsystems behind it; the separate span lane over generalising the existing stacking; slur and
  hairpin leaning in opposite directions; L1 over L2 arc clearance; barline **type** editing dropped
  and the `parts[0]` hazard that avoids; and the removal of the never-implemented slur
  band-reservation requirement, cross-referencing the `print-pagination` entry that deleted that
  band's dead constants. Write it **after** implementation so it records what actually happened,
  including verification results and any decision that changed under contact. Verify it follows the
  file's existing entry shape and adds no content that belongs in `CLAUDE.md`.

## 8. Verification

- [ ] 8.1 Run `pnpm build`, `pnpm tsc --noEmit` and `pnpm test` and confirm all three are clean.
- [ ] 8.2 Verify in the browser against the demo score: below-facing and above-facing slurs both
  render correctly including across a row break; hairpins render in both directions, across a row
  break, and as a single-note span; several disjoint hairpins in one bar share one line while
  overlapping ones stack; navigation marks sit above the right barline; and the measure panel opens
  from both a barline click and the context menu. Reload the page before any live-store check, per
  the HMR staleness note in CLAUDE.md.
- [ ] 8.3 Verify the format bump end to end: save a score at `1.4`, reopen it, and confirm spans
  survive the round trip; open a pre-existing `1.3` file and confirm it loads with every annotation
  as a point annotation and no migration step involved.
