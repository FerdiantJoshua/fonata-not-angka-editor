# Slur placement, hairpin dynamics, and navigation marks

## Why

Four engraving gaps block writing a publication-quality score today:

- **Slurs can only be drawn above.** `Slur.direction` has shipped in the data model since M3
  (spec §2.3, §Slur data model) and is persisted and validated, but nothing writes anything except
  `"above"` and the renderer never reads it. It is dead data.
- **Slur endpoints sit on numeral centres**, so an arc visually overlaps the very notes it joins.
- **Crescendo/decrescendo are text only** (`cresc.`, `decresc.` — spec §2.5, §3.11). Hairpin
  graphics were deferred to v2 in three places (§2.5, deferred table ~1356, v2 roadmap ~1419) and
  in CLAUDE.md "Out of Scope for v1". Reference scores use hairpins constantly.
- **Navigation marks do not exist at all.** Segno, Coda, `D.S. al Coda`, `Fine` appear nowhere in
  the spec — not in v1, not in v2, not in Open Questions.

A fifth gap surfaced during exploration: **no measure-boundary properties are reachable by mouse**,
and navigation marks need exactly such an anchor.

Full decision record (D1–D45): `openspec/explore/2026-08-27-slur-placement-hairpins-navigation-marks.md`.

## What Changes

**Slur placement**
- `Slur.direction` is honoured by the renderer across all three geometries — same-row, row-split
  start/end, and interior rows. The below variants mirror the above ones (a split slur's row-edge
  endpoint descends rather than rises).
- Direction is flipped from the properties panel's existing-but-empty `"slur"` state, or with the
  unbound `x` key. No toolbar button.
- Slur endpoints **lean inward**: start attaches to the right edge of the first numeral, end to the
  left edge of the last.
- Arc clearance is computed over **every note in the span**, not just the two endpoints — fixing
  interior notes with taller overlines punching through the arc.

**Hairpin dynamics**
- New `AnnotationType: "hairpin"`, rendered as a `<` / `>` wedge.
- `Annotation` gains `endNoteId: string | null` — **general to all annotations**, not
  hairpin-specific, so dashed `rit.` / `accel.` extension lines become possible later.
- Span annotations render in a **separate lane** that stacks by interval overlap; the existing
  point lane keeps its slot-equality stacking untouched.
- Created annotation-mode-first: enter annotation mode, `Shift+←/→` to select notes, then the
  toolbar button (between `sfz` and the `cresc.` text button) or `Ctrl+Shift+H`.
- Hairpin wedges lean **outward** — the inverse of the slur rule — so the wedge covers its full
  note range.

**Navigation marks**
- New `AnnotationType: "navigation"`, placed on the system band at a measure and rendered
  **right-aligned at the measure's right edge**, over the barline.
- Templates: Segno `𝄋`, Coda `𝄌`, To Coda, D.S. al Coda, D.S. al Fine, D.C. al Coda, D.C. al Fine,
  Fine, plus free text. Rendered bold roman; `italic` is forced false.

**Measure properties panel**
- A barline becomes a click target and selects **the measure to its left**, opening a new
  `panelMode: "measure"`. A "Measure properties…" entry is appended to the measure context menu as
  a second path to the same panel.
- Panel contents: bar number (read-only), navigation mark, line-break toggle, page-break toggle.

**Format**
- `CURRENT_VERSION` `1.3` → `1.4` (MINOR). Per the existing `file-io` rule that a MINOR difference
  requires no migration step, `endNoteId` is **optional on read with a documented default of
  `null`** — the same treatment `Part.hideEmptyVerses` received in 1.3. **No migration step is
  registered.** `Slur.direction` already ships today, and new `AnnotationType` values are additive
  union widening.

## Non-Goals

- **Barline *type* editing.** `Measure.barlineEnd` stays modelled, rendered, and unreachable. The
  measure panel is where it will land in a later change.
- **`Measure.barlineStart` / repeat-open at a score or row start.** Deferred for a dedicated
  redesign: it is only meaningful on a row's first measure, needs conflict resolution against the
  previous measure's `barlineEnd`, makes one repeat expressible two ways, and row reflow could
  unexpectedly hide or show it.
- **MusicXML export** of any new element (`<wedge>`, `<segno>`, `<coda>`, `<words>`, slur
  `placement`).
- **Playback or jump semantics.** Navigation marks are engraving-only.
- **Reserved row height for below-slurs.** They overflow into the lyric band, exactly as
  above-slurs already overflow upward — an accepted limitation, not an oversight.
- **Key-change and time-signature summaries in the measure panel.** Both already have working
  dialogs and shortcuts.
- **Collapse-to-multi-rest in the measure panel.** It is range-scoped, not measure-scoped.

## Capabilities

### New Capabilities
- `hairpin-dynamics`: hairpin span creation (annotation-mode range selection, toolbar, shortcut),
  cresc./decresc. switching, wedge geometry including outward lean, row-split continuity, and
  single-note spans.
- `navigation-marks`: navigation-mark placement, the template vocabulary, right-edge anchoring at a
  measure boundary, and glyph-versus-text rendering rules.
- `measure-properties-panel`: barline click-to-select resolving to the left-hand measure, panel
  contents, and the context-menu entry.

### Modified Capabilities
- `score-data-model`: `Annotation` gains `endNoteId`; `AnnotationType` gains `hairpin` and
  `navigation`; the demo score must exercise the new features.
- `slur-renderer`: direction-aware geometry for all three paths; inward endpoint leaning;
  span-wide arc clearance. **Also corrects the stale "Per-row slur band reservation in the layout
  pass" requirement** — that reservation does not exist in code (its constants were deleted as dead
  code in `print-pagination`), and D1 formally accepts the overflow instead.
- `slur-input`: flip direction via the properties panel and the `x` key.
- `annotation-input`: `Shift+←/→` range selection inside annotation mode; `Delete` precedence when
  both an annotation and a range are selected.
- `annotation-renderer`: the span lane and its interval-overlap stacking; alignment-aware stack
  keys so right-aligned and left-aligned system annotations stack independently.
- `score-mutations`: `setSlurDirection`; span endpoints **clamp** rather than delete when a measure
  delete removes one end.
- `canvas-hit-testing`: `barline:<measureIndex>` hit vocabulary with a ~6px invisible corridor;
  collapsed blocks resolve to their last underlying measure.
- `mouse-editing`: barline click-to-select; "Measure properties…" appended to the context menu.
- `editor-state-management`: transient selected-barline state cleared like `selectedSlurId`;
  `panelMode` gains `"measure"`.
- `file-io`: the `1.4` format version and the documented default for an absent `endNoteId`.

## Impact

**Code** — `src/model/types.ts`, `src/io/score-schema.ts`, `src/model/mutations/{selection,annotations,measure-ops,clipboard-ops}.ts`,
`src/renderer/{slur-renderer,annotation-renderer,barline-renderer,layout,hit-testing}.tsx|ts`,
`src/hooks/useKeyboardHandler.ts`, `src/store/useEditorStore.ts`,
`components/editor/{toolbar,properties-panel}.tsx`, `src/App.tsx` (context menu),
`src/model/demo-score.ts` + `sample/demo-score-sample.json` (kept in sync).

**Docs** — three files, per this project's documentation split:

- **Product spec `v28 → v29`** (`git mv`, `Version:` header, `Last updated:`, footer, and the
  reference in `openspec/config.yaml`). The stale `RowLayout.slurBandTop` entry in §4.5 is corrected
  — that field does not exist in `layout.ts`.
- **`CLAUDE.md`** — *current-state facts only*. It drops "hairpin graphics" from **Out of Scope for
  v1**, gains the below-slur/lyric-band collision under **Current Known Limitations**, and updates
  the **File Map** for any new renderer module. No narrative.
- **`decision-history.md`** — *the rationale narrative*, as a new newest-first entry. This is where
  the "why" goes: `Annotation` + `endNoteId` chosen over a parallel `Score.hairpins[]` and the six
  lifecycle subsystems that drove it; the separate span lane chosen over generalising the existing
  stacking; slur and hairpin leaning in deliberately opposite directions; L1 span-wide arc clearance
  chosen over an L2 solved apex; barline **type** editing dropped and the `parts[0]` hazard that
  removal avoids; and the removal of the never-implemented slur band-reservation requirement, which
  continues the story the `print-pagination` entry began when it deleted that band's dead constants.

The split is load-bearing: `CLAUDE.md` is read every session and stays current-state only, while
`decision-history.md` is opt-in backstory. A "what was built and why" write-up belongs in the
latter. Where this change removes a historical callout, a one-line pointer to `decision-history.md`
is left behind rather than deleting the context outright.

**Risk** — the highest-severity hazard found during exploration (a writable `barlineEnd` diverging
across parts, since `renderBarlines` reads `parts[0]` only, which part reorder would then silently
expose) **does not arise**, because barline-type editing is a non-goal here.
