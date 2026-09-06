# Exploration: Proper Repeat System (repeatStart/repeatEnd, repetition count, volta brackets)

**Status:** Converged — Q1–Q11 resolved, 23 decisions recorded; ready to scaffold an OpenSpec change
**Last updated:** 2026-09-06

## What We're Exploring

Replace the current half-modelled repeat handling with a real repeat system:

- `repeatStart` / `repeatEnd` as **booleans** on `MeasureProperty`, not enum members of `barlineEnd`
- repetition count, rendered as `3x`
- volta brackets (1st/2nd endings) as **span objects in `Score.voltas`**, with editable text
- an extended `barlineEnd` vocabulary (no `barlineStart` — dropped, see Decision 7)
- vertical space reservation for the volta band (top-most in the row, at/below the bar-number box, above annotations)
- properties-panel wiring for all of the above

## Context Gathered

### Current state of the model

`src/model/types.ts:11`

```ts
export type BarlineType = "normal" | "double" | "final" | "repeatOpen" | "repeatClose"
```

`src/model/types.ts:83`

```ts
export interface MeasureProperty {
  barlineEnd: BarlineType
  timeSignatureChange: { numerator: number; denominator: number } | null
  keyChange: KeyChange | null
  collapsed: boolean
  collapseGroupSize: number | null
}
```

**A repeat system already exists — badly.** `repeatOpen`/`repeatClose` are values of `barlineEnd`,
which is semantically incoherent: an *open* repeat belongs at a measure's **left** edge, but
`barlineEnd` renders at the **right** edge. `src/model/demo-score.ts:66` sets
`measureProperty("repeatOpen")` on M0 meaning "the repeat opens at M0" — but it paints at M0's
right edge, i.e. visually before M1. The user confirms this was never settable from the UI, so
the values are dead weight and get deleted rather than migrated (Decision 8).

### Barline drawing today

`src/renderer/barline-renderer.tsx`:

- `renderBarlines` iterates **measures** and draws each measure's `barlineEnd` at `measure.x + measure.width` (line ~261)
- a **row-start thin line** is drawn at `firstMeasure.x` (line 295-306) — a per-row decoration,
  not a per-measure `barlineStart`. **This is the anchor point a row-initial `||:` must replace.**
- an invisible `BARLINE_HIT_CORRIDOR_WIDTH` (6px) rect per barline resolves to the measure on its **left**
- barlines consume **zero horizontal width**; `computeLayout` knows nothing about them

Relevant constants:

| Constant | Value | Where |
|---|---|---|
| `MEASURE_LEFT_PAD` | 10 px | `src/model/constants.ts:41` |
| `MEASURE_RIGHT_PAD` | 8 px | `src/model/constants.ts:42` |
| `REPEAT_DOT_OFFSET_X` | 5 px | `barline-renderer.tsx` |
| `REPEAT_BAR_STROKE_WIDTH` | 1.5 px | `barline-renderer.tsx` |
| `BARLINE_HIT_CORRIDOR_WIDTH` | 6 px | `barline-renderer.tsx` |

Slack available at a measure boundary = `MEASURE_RIGHT_PAD + MEASURE_LEFT_PAD` = **18 px**.

### Index-shift maintenance is already centralized

`src/model/mutations/measure-ops.ts`:

```
shiftMeasureIndicesForInsert  (line 16)  -> lineBreaks, pageBreaks, annotations
shiftMeasureIndicesForDelete  (line 70)  -> lineBreaks, pageBreaks
shiftAnnotationsForDelete     (line 81)  -> clamp/drop spans, then shift
```

`Score.lineBreaks: number[]` is a bare measure-index array already riding through both helpers.
A `Score.voltas` array is the same shape — this is the decisive fact for Q1: **the maintenance
cost of a Score-level span collection is already built and paid for.**

### Span-anchoring precedent across the codebase

| Collection | Anchored by | Survives index shift? |
|---|---|---|
| `Score.slurs` | note ids (`startNoteId`/`endNoteId`) | yes — immune; dropped when notes die (`measure-ops.ts:172`) |
| `Score.annotations` (hairpin) | `measureIndex` + note ids | shifted by the two helpers above |
| `Score.lineBreaks` / `pageBreaks` | bare measure indices | shifted by the two helpers above |
| `MeasureProperty` | position in the array | n/a — point facts only |

**House pattern: point facts go in `measureProperties`; spans go in `Score`-level arrays.**

### Row-splitting precedent

Span annotations (hairpins) already solve "a span that crosses a row boundary" via
`SpanInterval` with `-Infinity`/`+Infinity` endpoints and per-row interval packing
(`src/renderer/layout.ts` + `src/renderer/annotation-renderer.tsx:171-175`). Voltas are the
same problem class and reuse that shape.

### Vertical band stack today (first part of a row)

```
rowY
 |- BAR_NUMBER_BOX_TOP_MARGIN
 |- [ bar-number box ]    <- drawn at row.contentX - BAR_NUMBER_BOX_WIDTH (LEFT GUTTER, not above measures)
 |- barNumberBoxBottom  ------------------------------  <- barlineTop starts around here
 |- [ labelBandH ]         key/meter change labels
 |- [ sysAnnotationBandH ] system annotations (partId: null)
 |- [ part annotation band ]
 |- numeralCapH + NOTE_TOP_CLEARANCE
 +- baseline -- notes -- lyric band
```

Folded into `maxAbove[firstPart]` at `src/renderer/layout.ts:726-733`.

**The bar-number box lives in the left gutter**, horizontally outside the measures. So a volta
band aligned vertically with the bar-number box has **no horizontal collision** with it. The
"below/equal with bar number" requirement is satisfiable literally.

**The volta band is always depth 1** — voltas cannot overlap and all of them hook (Decision 6),
so unlike the annotation band there is no stacking math.

### Files in scope

| File | Impact |
|---|---|
| `src/model/types.ts` | `BarlineType` values change; `MeasureProperty` gains 3 fields; new `Volta` type; `Score.voltas` |
| `src/io/score-schema.ts:10,46` | new enum, new fields, new `voltaSchema`, overlap `.superRefine` |
| `src/io/migrations.ts` | 2.0 -> 3.0: coerce dead enum values, seed `voltas: []` |
| `src/renderer/barline-renderer.tsx` | measure-iteration -> boundary-iteration refactor; row-start line becomes a resolved glyph |
| `src/renderer/layout.ts` | volta band height; row-overlap query for voltas |
| `src/renderer/volta-renderer.tsx` | **new pass** |
| `src/model/mutations/measure-ops.ts` | volta index shifting in the two helpers; collapse guard; duplicate/delete rules |
| `src/model/mutations/` (new file) | volta CRUD + repeat/barline setters |
| `src/model/accessors/factory.ts` | `createMeasureProperty` signature grows |
| `src/renderer/hit-testing.ts` | volta bracket hit target; composite-boundary corridor |
| `components/editor/properties-panel.tsx` | `MeasureForm` extension + new `VoltaForm` (mirror `SlurForm` at line 688) |
| `src/model/demo-score.ts:66,70` + `sample/demo-score-sample.json` | fixture update |

## Open Questions

None. All of Q1–Q11 are resolved in the table below.

### Reference: keyboard-shortcut namespaces (from `src/hooks/useKeyboardHandler.ts`)

Established convention, used to place the volta shortcut (Decision 21):

| Namespace | Meaning | Already taken |
|---|---|---|
| `Ctrl+<key>` | file / edit globals | z y s o k c x v a d, Enter, Backspace, arrows |
| `Ctrl+Alt+<key>` | **enter a mode** — used where the plain `Ctrl+` form is browser-reserved | K (annotation, line 116), L (lyrics, line 423) |
| `Ctrl+Shift+<key>` | **act on the current selection / range**, and every one of them is a toggle | M collapse/expand (587), S slur (606), H hairpin (185), K time signature (152), Z redo, Enter |

Browser-reserved or risky in the `Ctrl+Shift` space, hence excluded as candidates: `T` `N` `W` `Q`
(unpreventable), `I` `J` (Chrome devtools), `E` (Firefox network panel), `R` (hard reload),
`A` (tab search), `O` (bookmark manager), `D` (bookmark all tabs), `P` (print/private).

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Repeat as barline enum value vs boolean | **Boolean `repeatStart`/`repeatEnd`** on `MeasureProperty` | The enum approach already produces an off-by-one bug at `demo-score.ts:66` |
| 2 | Where repeat/barline/count state lives | `Score.measureProperties[i]` | Point facts, one per measure index — consistent with the 2.0 refactor |
| 3 | ~~`barlineStart` vs `repeatStart` interaction~~ | **Void** — `barlineStart` dropped (Decision 7) | — |
| 4 | ~~Volta default-text staleness on insert~~ | **Void** — span model removes the problem (Decision 5) | — |
| 5 | **Volta model** | **`Score.voltas: { id, startIndex, endIndex, text }[]`** — a Score-level span collection, like `slurs` / `annotations` | A volta *is* a span. Fixes adjacent 1./2. brackets, stores text once, makes default text `voltas.length + 1`, removes stale-text entirely, reuses hairpin `SpanInterval` packing, and makes non-overlap expressible. Index-shift cost is already centralized in `measure-ops.ts:16,70`. Matches the house pattern: point facts in `measureProperties`, spans in `Score` |
| 6 | Volta end hook | **Every volta group hooks at its end.** No derivation, no `hookEnd` field | User's call; also forces band depth to a constant 1 |
| 7 | **`barlineStart`** | **Dropped entirely.** Also drops `reversed-final` | The only start glyph with semantic weight is the open repeat, and that is the `repeatStart` boolean. A section-start double bar is expressible as the previous measure's `barlineEnd: "double"` — identical pixels. `reversed-final` existed only for the start position |
| 8 | `barlineEnd` vocabulary | `normal \| double \| final \| heavy \| double-heavy`. `repeatOpen` / `repeatClose` deleted | `reversed-final` (thick-thin) is backwards at an end position |
| 9 | Legacy `repeatOpen` / `repeatClose` data | **Coerce to `"normal"`** in a 2.0 -> 3.0 step with an `issues[]` entry — no positional remap | The values were never settable from the UI, so there is no real user intent to preserve. Keeps the two-tier failure model in `notangka-file.ts` intact instead of hard-failing zod |
| 10 | Repetition count text | `3x` | Common form in Indonesian scores |
| 11 | Orphan / dangling repeats | **Allowed.** No validation, no auto-repair | Deferred by the user. Note a `repeatEnd` with no preceding `repeatStart` is legal music (repeat to score start) and must never be flagged |
| 12 | Composite `:||:` at a boundary | **Merge** (option b), scoped to the single `repeatEnd + repeatStart` case | The other five new boundary states are plain composition, not merging |
| 13 | Volta band vertical position | Top-most row item: at/below the bar-number box, above annotations. **Always depth 1** | Bar-number box is in the left gutter, so no horizontal conflict; Decision 6 removes stacking |
| 14 | `barlineEnd` while `repeatEnd` is true | **Disable, do not destroy.** The value is preserved, the renderer ignores it, the panel greys the control | Toggling the repeat back off restores a `double` the user had set |
| 15 | Composite `:\|\|:` horizontal budget | **No reservation — same as every barline today.** No glyph tightening, no `computeLayout` change | Measured: composite extent is `x-7.5 … x+7.5` = **15 px** against **18 px** of `MEASURE_RIGHT_PAD(8) + MEASURE_LEFT_PAD(10)` slack. Today's `repeatOpen`/`repeatClose` already overhang 6.5 px into those pads unreserved, so this is the established behaviour, not a new liberty. (An earlier 20-24 px estimate in this doc double-counted the offsets.) |
| 16 | Hit corridor at a composite boundary | **Measure on the left**, unchanged from today | Consistent with `barlineHitValue`'s existing contract |
| 17 | `duplicateMeasure` and repeat/volta | **Ignores both.** Repeat flags are not cloned; the copy joins no volta | Duplicating a bar must not silently duplicate structure |
| 18 | Volta range entry point | **Derive a measure range from the note selection**, reusing the `resolveCollapseAction` pattern (`measure-ops.ts:362`). No new measure-selection primitive | `EditorState.selection` is a `string[]` of note ids; there is no measure-range selection and this change does not add one |
| 19 | Which pass draws the `3x` label (Q11) | **`barline-renderer`**, positioned from `row.voltaBandTop` in the layout plan so both passes agree on the band without importing each other | Reinforced by the user: a plain repeat with no volta can still be `3x`, so repetition count is a `MeasureProperty`, never volta-owned |
| 20 | First-time volta creation UI | **Toolbar button next to collapse** (`toolbar.tsx:335-344`), as a tri-state `voltaState: "add" \| "remove" \| "disabled"` with `onVoltaToggle`, mirroring `collapseState` / `onCollapseToggle`. Backed by a shared `resolveVoltaAction(score, editorState)` used by both the button and the shortcut | Exactly the contract `resolveCollapseAction` already has — see the comment at `useKeyboardHandler.ts:585`, "Shares resolveCollapseAction with the toolbar button (App.tsx)". `ToolbarButton` already renders a `shortcut` prop in its tooltip |
| 21 | Volta shortcut | **`Ctrl+Shift+B`** (B = bracket) | User's call. Right namespace: it acts on a range selection and toggles, like every other `Ctrl+Shift` binding. `Ctrl+Shift+V` was the alternative but sits confusingly next to `Ctrl+V` paste, which the editor already owns (`useKeyboardHandler.ts:527`). Chrome's bookmarks-bar binding on `Ctrl+Shift+B` is preventable |
| 22 | Shortcuts modal | **Fold a full audit-and-fix of `keyboard-shortcuts-modal.tsx` into this change** — 4 corrections and ~19 additions, see the audit below | The change adds a shortcut, so the modal is already being edited. Scope-adjacent, explicitly requested |
| 23 | New Score and voltas | `createNewScore` (`src/model/mutations/new-score.ts:65-70`) must emit **`voltas: []`** alongside the existing `lineBreaks`/`pageBreaks`/`slurs`/`annotations` resets | Exactly the trap decision-history records for the 2.0 refactor: `handleCreateScore`'s `{ ...score, <overrides> }` silently inherits any field not named in the override list. `createNewScore` was extracted precisely so this is unit-testable — so the reset needs a test too |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| `renderBarlines` must be refactored from measure-iteration to boundary-iteration, with a `position: "mid" \| "rowEnd" \| "rowStart"` param so a composite can split across a line break (`:\|\|` ends row N, `\|\|:` starts row N+1) | **High** | Identified — the bulk of the work; one focused refactor of one file |
| ~~`computeLayout` has zero barline knowledge; a wider composite has no width budget~~ | — | **Closed** by Decision 15 — the composite fits the existing pad slack |
| Row-initial `\|\|:` must replace the hardcoded row-start thin line at `barline-renderer.tsx:295-306` | Medium | Identified |
| `collapseMeasures` structural guard (`measure-ops.ts:393`) only checks `barlineEnd !== "normal"` — `repeatStart` / `repeatEnd` / volta overlap would silently pass | Medium | Identified |
| `duplicateMeasure` copies `sourceProperty.barlineEnd`; must decide whether repeat flags and volta membership are cloned (probably not) | Medium | Open |
| `deleteMeasureAtCursor` must clamp or drop a volta whose range it shrinks to zero — mirror `shiftAnnotationsForDelete` (`measure-ops.ts:81-118`) | Medium | Identified, pattern exists |
| Volta overlap is a new cross-object invariant; zod `.superRefine` on `Score.voltas` (the schema already has a length-invariant superRefine to extend) | Low | Identified |
| `MeasureForm` is measure-scoped but a volta is not — needs a `VoltaForm` selected from the canvas | Low | Mitigated — `SlurForm` (`properties-panel.tsx:688`) is the exact precedent |
| No measure-range selection exists, so a volta's range cannot be re-adjusted by selecting bars | Low | Mitigated — `VoltaForm` exposes numeric start/end (or +/- buttons); creation derives its range per Decision 18 |
| Volta band adds height only on rows a volta overlaps — must be conditional like `labelBandH` | Low | Identified |
| Volta hook should be a drawn path, not a Unicode glyph (Segno/Coda already have an unverified-glyph problem) | Low | Noted |
| `demo-score.ts` must stay in sync with `sample/demo-score-sample.json` | Low | Identified |
| `CURRENT_VERSION` bump to 3.0; migration chain matches by MAJOR version | Low | Identified |

## Plan: the `renderBarlines` refactor

The single largest piece of work. Measure-iteration becomes **boundary-iteration**.

### The boundary concept

A row of *N* measure-layout entries has *N+1* boundaries — one leading at `measures[0].x`, one
trailing each measure at `m.x + m.width`.

```ts
interface Boundary {
  x: number
  leftMeasureIndex:  number | null   // null at a rowStart boundary
  rightMeasureIndex: number | null   // null at score end
  position: "rowStart" | "mid" | "rowEnd"
}
```

### New pure module — `src/renderer/barline-glyphs.ts`

The resolution table, with no React in it so it is table-testable:

```ts
type GlyphPart =
  | { kind: "thin";  dx: number }
  | { kind: "thick"; dx: number }
  | { kind: "dots";  dx: number }   // sign of dx = which side of the boundary

resolveBoundaryGlyph(
  left:  { barlineEnd: BarlineType; repeatEnd: boolean } | null,
  right: { repeatStart: boolean } | null,
  position: Boundary["position"],
): GlyphPart[]
```

### The table is smaller than it looks

`right.repeatStart` almost always just **appends dots to the right** of the left glyph. Exactly one
case needs a genuine merge.

| left | repeatStart | glyph |
|---|---|---|
| `repeatEnd` | no | `dots(-5) thick(0)` |
| `repeatEnd` | **yes** | **`dots(-6) thick(-1) thick(+1) dots(+6)`** — the only merge |
| `normal` | no / yes | `thin(0)` / `thick(0) dots(+5)` |
| `double` | no / yes | `thin(-2) thin(0)` / + `dots(+5)` |
| `final` | no / yes | `thin(-4) thick(0)` / + `dots(+5)` |
| `heavy` | no / yes | `thick(0)` / + `dots(+5)` |
| `double-heavy` | no / yes | `thick(-3) thick(0)` / + `dots(+5)` |

So `glyph = leftGlyph(left) ++ repeatStartSuffix(...)`, with one special case.

### Position collapses the boundary

| position | behaviour |
|---|---|
| `"rowEnd"` | drop the right side — renders `:\|\|` |
| `"rowStart"` | drop the left side — renders `\|\|:`, or the plain thin line when `repeatStart` is false. **This replaces the hardcoded row-start line at `barline-renderer.tsx:295-306`**, which stops being a special case bolted on after the loop and becomes boundary 0 |
| `"mid"` | full resolution |

### Behaviour that must survive the refactor

1. **Collapsed blocks.** Today's `barlineMeasureIndex = measureIndex + collapsedCount - 1`. In
   boundary terms: `leftMeasureIndex` is the block's *last underlying* measure, `rightMeasureIndex`
   is the next block's *first*.
2. **Hit corridors.** Emit for every boundary **except `rowStart`** — which matches today exactly,
   since the current row-start line carries no corridor. Value stays `barlineHitValue(leftMeasureIndex)`
   per Decision 16.
3. **`drawCollapsedBlock` / `drawInvalidMeasureBorders`** are measure-scoped and move to a *separate*
   measure loop. Each row then runs one measure loop and one boundary loop — clearer than today's
   mixed single loop.
4. **The `3x` label** anchors at a boundary where `left.repeatEnd` — see Q11.

### Testing and sizing

`resolveBoundaryGlyph` is pure: 12 left/right states x 3 positions = 36 table-driven cases, no DOM.
Roughly **2 tasks** under CLAUDE.md's 2-3h chunking — one for `barline-glyphs.ts` + tests, one for
the `renderBarlines` rewrite.

## Audit: `components/editor/keyboard-shortcuts-modal.tsx`

Ground truth is `src/hooks/useKeyboardHandler.ts`. The modal has drifted.

### 4 corrections — these are wrong, not merely missing

| Modal says | Reality | Note |
|---|---|---|
| `Shift+4` = Quarter note | `Shift+4` = **eighth** | `SHIFT_DURATION_MAP` (`useKeyboardHandler.ts:76`) is **sequential**, not denominator-based |
| `Shift+8` = Eighth note | `Shift+8` is **unbound** | same cause |
| `Shift+6` = Sixteenth note | `Shift+6` = **thirtysecond** | same cause |
| `Ctrl+N` = New score | **not handled anywhere** | documents a shortcut that does not exist |
| `.` = "Toggle dotted" | inserts an independent sustain-dot `Note` | contradicts the data-model invariant: there is no `Note.dotted` boolean |

**Root cause of the three duration errors is already on record.** `decision-history.md` ("Spec-level
resolved decisions") states the scheme "switched from denominator-based (`Shift+4`=quarter,
`Shift+8`=eighth) to sequential (`Shift+1`=whole…`Shift+6`=32nd)". The modal still documents the
pre-switch scheme — it was never updated when that decision landed.

### ~19 additions

| Group | Missing entries |
|---|---|
| Duration | `Shift+3` quarter, `Shift+5` sixteenth (completing the sequential 1-6 set; the shifted symbols `!@#$%^` are equivalent aliases) |
| Pitch | `/` sharp, `\` flat (alternates to `Shift+S` / `Shift+F`) |
| Structure | `Ctrl+K` key-change dialog, `Ctrl+Shift+K` time-signature dialog, `Ctrl+Shift+M` collapse/expand multi-rest |
| Annotation | `Ctrl+Alt+K` enter annotation mode, `Ctrl+Shift+H` crescendo hairpin, `Alt+↑/↓` step the annotation stack |
| Slur | `x` flip direction of the selected slur, `Delete`/`Backspace` remove it |
| Navigation | `Shift+↑/↓` collapse selection and move to the adjacent part |
| Modes | `Enter` or `i` enter note mode from select, `Escape` clear selection / exit mode |
| Editing | `Ctrl+Shift+Z` redo (alias of `Ctrl+Y`) |
| Lyrics | `_` melisma extender, `Tab`/`Shift+Tab` switch verse, `↑`/`↓` switch verse, `Backspace` |
| Repeat (new) | `Ctrl+Shift+B` add/remove volta bracket |

**Not a gap:** there is no page-break shortcut — page breaks are toolbar/panel-only. The modal is
correct to omit one.

## Plan: volta creation surface

Mirrors the collapse feature end to end, so no new UI concept is introduced.

```ts
// src/model/mutations/voltas.ts — shared by the toolbar button and the shortcut
type VoltaAction =
  | { kind: "remove"; voltaId: string }                    // cursor or selection sits inside an existing volta
  | { kind: "add"; startIndex: number; endIndex: number }  // derived per Decision 18
  | { kind: "none" }                                       // no cursor and no selection

resolveVoltaAction(score: Score, editorState: EditorState): VoltaAction
```

| Surface | Wiring |
|---|---|
| Toolbar | `ToolbarButton` beside the collapse button, `voltaState` + `onVoltaToggle`, `shortcut="Ctrl+Shift+B"` |
| Reject feedback | toast, mirroring `COLLAPSE_REJECT_MESSAGE` (`constants.ts:74`) — the only reject reason is range overlap |
| Shortcut | `Ctrl+Shift+B` |
| Editing afterwards | click the bracket, `VoltaForm` in the properties panel (Flow 2b) |

Because the resolver is shared, the button and the key can never diverge — the same guarantee the
comment at `useKeyboardHandler.ts:585` records for collapse.

## Next Steps

1. Scaffold with `openspec new change "repeat-system"`.
2. Bump the product spec version per CLAUDE.md's spec-refinement workflow, and update `openspec/config.yaml`.

## Deferred / Out of Scope

- **Nested repeats.**
- **Orphan validation** (Decision 11) — revisit later.
- **Repeat + `navigation` annotation interaction.** `NAVIGATION_TEMPLATES` (`src/model/constants.ts:86`)
  already holds D.S./D.C./Fine/Coda. Repeats and jumps are two halves of one "playback order"
  story; for now they stay independent and uncoordinated.
- **Line-break hinting.** Conventionally a `repeatEnd` is a good break point and a volta should not
  be split if avoidable. `lineBreaks` stays fully manual.
- **Keyboard shortcuts.** The user specified the properties panel only; every other structural edit
  has a keybinding in `src/hooks/useKeyboardHandler.ts`. Worth revisiting after the panel lands.
