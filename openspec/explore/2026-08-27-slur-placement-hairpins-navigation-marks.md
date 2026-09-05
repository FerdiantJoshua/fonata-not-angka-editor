# Exploration: Slur placement, endpoint leaning, hairpins, and navigation marks

**Status:** Round-3 decisions locked (D1–D36). Three open items remain (Q35–Q37), all small.
**No proposal until the user gives an explicit green light.**
**Last updated:** 2026-09-05

## What We're Exploring

Four features, to ship as **one change, one migration (`1.2 → 1.3`), one spec bump (v28 → v29)**:

1. **Slur direction toggle** — above or below, flipped from the properties panel.
2. **Slur endpoint leaning** — start on the right side of the first numeral, end on the left side
   of the last numeral.
3. **Hairpin crescendo/decrescendo** — `<` / `>` wedge lines spanning a note range, as a new
   `AnnotationType`.
4. **Navigation marks** — segno/coda signs and `D.S. al Coda` / `Fine` etc., placed at a barline.

Plus a **barline click-target + measure panel** (reduced scope — see D26), which item 4 needs as
its placement UI.

**Explicitly deferred out of this iteration:**
- **Barline *type* editing** (`Measure.barlineEnd` write UI) — dropped (D26).
- **`Measure.barlineStart`** / repeat-open redesign — dropped, user will redesign separately (D25).
- **MusicXML export** of any new element — stated non-goal (D30).

Reference spec: `not-angka-editor-spec-v28.md`.

## Context Gathered

### Item 1 — slur direction is already modelled but is dead data

| Location | State |
|---|---|
| `src/model/types.ts:106` | `Slur.direction: "above" \| "below"` — field exists |
| `src/io/score-schema.ts:76` | `z.enum(["above","below"])` — persisted and validated |
| spec §Slur data model (~line 899) | documented, `// default "above"` |
| `src/model/mutations/selection.ts:101` | `toggleSlurOnSelection` **hardcodes** `"above"` |
| `src/model/mutations/clipboard-ops.ts:177` | paste **hardcodes** `"above"` |
| `src/model/mutations/measure-ops.ts:209` | correctly *preserves* `slur.direction` on duplicate |
| `src/renderer/slur-renderer.tsx` | **never reads `direction`** — every path assumes above |

**No migration needed for item 1.** The field already ships in saved files.

### Item 1 — the below-slur space problem (decision: accept the overflow)

No band is reserved in either direction; CLAUDE.md already documents the ~28px overflow as an
accepted limitation, and the constants that once budgeted it (`SLUR_BAND_HEIGHT`,
`SLUR_CLEARANCE_GAP`, `ARC_STROKE_THICKNESS`) were deleted as dead code in `print-pagination`.

Below the baseline sits `maxBelow` (below-octave dots), then `partLyricTops`
(`LYRIC_FIRST_BASELINE_GAP = 12`, `LYRIC_LINE_H = 14`), then the next part row:

```
   -- overline(s) --         <- noteSlurAnchorY() targets just above this
        1  2  3              <- numeral baseline (partBaselines[partId])
        .  .                 <- below-octave dots (maxBelow)
   \___________/             <- below-slur lives here, unreserved
     Ku - dus                <- partLyricTops[partId]   ACCEPTED COLLISION
   -------------             <- next part row
```

**Stale spec to fix:** §4.5 (~line 1148) documents `RowLayout.slurBandTop`, which **does not exist**
in `src/renderer/layout.ts`.

### Item 1 — three geometries need a below variant

| Path | Above geometry | Below counterpart |
|---|---|---|
| same-row | `buildArcPath`, flat baseline | mirror: `max()` of below-anchors, apex downward |
| split start/end row | `buildAsymmetricArcPath`, `SLUR_RISE` at row edge | edge **descends** by `SLUR_RISE` |
| interior rows (3+) | `partTop + (partBaseline − partTop) * 0.3` | below-baseline analogue |

### Item 2 — endpoint leaning has no metric to lean on

`NoteLayout` (`layout.ts:26`) carries `x` ("center of numeral/dot"), `slotX`, `slotWidth`, `topY`,
`y`, `overlineCount` — but **no glyph width**. Numerals 1–7 in a serif face are near-uniform, so a
`fontSize`-proportional constant suffices; the cached canvas `measureText` helper in
`annotation-renderer.tsx` is the fallback if precision is needed.

### Item 2 — the arc-clearance bug (Q8), explained

`const baselineY = Math.min(noteSlurAnchorY(startNl), noteSlurAnchorY(endNl))` samples **only the
two endpoints**. Clearance is near-zero at the feet and maximal at the centre, so a taller
*interior* note punches through:

```
      ,-----------.            apex ~6-20px at centre
    ,'             `.
   /                 \
  o                   o        <- both feet exactly at baselineY
  1    =              5        <- note 2 is a 16th: 2 overlines ~6px taller,
       =                          arc at t=0.25 clears only ~3.8px
       2                       X overlines punch through
```

L1 (chosen) extends the existing `min()` to **every note in the span**. Not a new behaviour — the
code already flattens the two endpoints together; it is simply under-sampled.

### Item 3 — hairpins are v2 work being pulled forward

Spec says "v2" in **three places** — §2.5 (~153), the deferred table (~1356), the v2 roadmap
(~1419). CLAUDE.md's **"Out of Scope for v1"** also lists "hairpin graphics". All four need editing.

**Why `Annotation` + `endNoteId` beats a new `Score.hairpins[]`:** a parallel collection would have
to re-implement six lifecycle hooks `Annotation` already has —

| Hook | Location |
|---|---|
| clipboard copy/paste + id remap | `AnnotationSeed` (`types.ts`), `clipboard-ops.ts` |
| measure-index shifting on insert | `measure-ops.ts:20` |
| pruning on measure delete | `measure-ops.ts:126` |
| duplication on `Ctrl+D` | `measure-ops.ts:215` |
| part-removal cleanup | spec §M6 |
| click-select, drag-reanchor, panel editing | `hit-testing.ts`, `properties-panel.tsx` |

**The `value`-overloading objection does not apply.** `tempoChange` already stores the bare `"120"`
and the renderer prepends `♩=` (`displayText`). "`value` is a key the renderer interprets per type"
is established design. Likewise `italic` is *already* type-conditional dead weight
(`a.type === "dynamic" ? true : a.italic`).

### Item 3 — the sharp edge: stacking assumes point anchors

`annotation-renderer.tsx` groups by exact-slot key `` `${partId}:${measureIndex}:${noteId}` ``, and
`computeAnnotationBandMetrics` in `layout.ts` reserves band height from the same grouping. Spans
occupy an **interval**, so two overlapping hairpins with different start slots get different keys
and render through each other:

```
  slot:   1    2    3    4    5    6    7
          mf                                key = "part:0:n1"
          <================>                hairpin n1->n4, key = "part:0:n1"  (collides OK)
                    <=============>         hairpin n3->n6, key = "part:0:n3"  OVERLAPS BUT
                                                                               DIFFERENT KEY  X
```

Resolved by the span-lane decision (D11).

### Item 3 — annotation mode has NO range selection (newly found, round 3)

D31 makes hairpin creation **annotation-mode-first**: enter annotation mode, select notes, insert.
But `handleAnnotationModeKey` in `useKeyboardHandler.ts` handles only:

| Key | Behaviour |
|---|---|
| `←` / `→` | `annotationCursorStep` — moves the cursor one slot. **No `shiftKey` check.** |
| `Alt+↑` / `Alt+↓` | cycle the co-located annotation stack |
| `↑` / `↓` | move between the system band and each part band |
| *everything else* | **consumed** — line 241: *"Consume any other key in annotation mode (never fall through to note entry)"* |

So `Shift+←/→` in annotation mode is currently swallowed and does nothing.

**But the reuse (D41) is verified cheap — two checks, both favourable:**

1. **`extendSelection` is mode-agnostic** (`selection.ts:11`). It reads only `cursorPosition` and
   `selectionAnchor`, walks `resolveNoteSequence(part, voice)`, and returns a
   `Partial<EditorState>`. Nothing in it references `mode`. It can be called verbatim from
   `handleAnnotationModeKey`.
2. **The selection highlight is not mode-gated** (`cursor-renderer.tsx:129`):
   `if (selection !== null && selection.length > 0)` draws the range regardless of mode. It will
   render in annotation mode the moment `selection` is populated — **zero renderer work**.

So the whole feature is a `shiftKey` branch in `handleAnnotationModeKey` delegating to
`extendSelection`. Two residual details for the spec:

- **Sequence agreement.** Annotation mode's plain `←/→` uses `annotationCursorStep`; `extendSelection`
  uses `stepInSequence`. Spec §3.11 says the annotation cursor moves "over the same ordered slot
  sequence used for note/lyric navigation, rests included", so they should agree — but the spec
  should state that the shifted and unshifted arrows must walk the *same* sequence.
- **`Delete` precedence.** In annotation mode `Delete` removes the selected annotation. With a range
  selection also active the intent is ambiguous. Rule needed — recommend annotation-first
  (`selectedAnnotationId` wins), since the range exists only to seed a hairpin. `Escape` should
  clear the range before exiting the mode.

### Item 3 — the toolbar slot is exactly where the user described

`toolbar.tsx:48`: `DYNAMIC_VALUES = ["pp","p","mp","mf","f","ff","sfz"]`, rendered as a palette
(line 282), followed by three text buttons — `text` seeded `"cresc."` (line 297), `modulationCue`
seeded `"[1=7]"` (line 304), `tempoChange` seeded `"120"` (line 312). The hairpin button lands
**between the `sfz` palette button and the `cresc.` text button**, exactly as requested. (Mild
irony worth keeping: the hairpin button sits immediately before the button that inserts the word
"cresc." — both survive per D12.)

### Item 4 — navigation marks fit the existing Annotation anchors almost exactly

`partId: null` reuses the built system band; `measureIndex: N` + `noteId: null` reuses the built
measure-anchored path. The **only** new mechanism is the x rule: `ml.x + ml.width` (right edge,
right-aligned) instead of `ml.x + firstSlot.x`. Signs follow the fermata precedent —
`articulation-renderer.tsx:65` already draws the literal `𝄐` character in `SCORE_FONT`.

### Barline findings — and why most of the risk evaporated

`renderBarlines` reads **`score.parts[0].measures[i].barlineEnd`** and ignores every other part
(`barline-renderer.tsx:272`). Under the original plan (writable barline type) this was the single
highest risk in the change: a write landing on one part only would mean **part reorder silently
changes the rendered barlines**.

**D26 drops barline-type editing, so nothing writes `barlineEnd` and that entire risk disappears.**
`Measure.barlineEnd` stays modelled, stays rendered, stays unreachable — the pre-existing gap is
now an explicit deferral rather than an oversight.

Still relevant to the surviving barline click-target:

- **A collapsed block's barline reflects the *last* underlying measure**
  (`measureIndex + collapsedCount − 1`), so a barline click on a multi-rest block must resolve to
  that index, not the block's first.
- A barline is a **1px line** spanning all part rows — it needs an invisible hit corridor (D33).

Recorded for the user's later redesign (all dropped from this iteration):

- `repeatOpen` renders `thick | . .` (dots to the **right**) drawn at the **end of measure N**,
  i.e. "the repeated section starts at N+1". A control labelled "repeat open" on measure N would
  therefore be read wrongly by users.
- **A score cannot begin with a repeat-open** — no `barlineStart`, and measure 0 has no predecessor.
- The user's own analysis of why `barlineStart` is not a clean fix: it is only meaningful on the
  first measure of a row; `bar X` having `barlineStart` while `bar X−1` has a differing
  `barlineEnd` demands conflict-resolution logic; the same repeat-open becomes expressible two
  ways; and re-flowing rows could unexpectedly hide or show one. Deferred for a dedicated redesign.
- A repeat-open landing on a row break renders at the previous row's right edge, not the new row's
  left edge, where engraving convention puts it.

### Cross-cutting

- **File format** — `CURRENT_VERSION = "1.2"` → `"1.3"`. The migration is **one field**:
  `Annotation.endNoteId` defaulted to `null`. New `AnnotationType` values are additive union
  widening (no migration); `Slur.direction` already exists (no migration).
- **Clipboard** — `AnnotationSeed` needs `endNoteId` + remap on paste; spans only partially
  overlapping a copied run are dropped, matching the existing slur rule (spec ~line 399).
- **`panelMode`** — already `"none" | "score" | "note" | "slur" | "annotation"`, and the panel
  header already renders **"SLUR"** (`properties-panel.tsx:115`) while the content area renders
  **nothing** for it. A dead state that item 1 fills. A measure/barline state joins it.
- **`x` is unbound** — only `Ctrl+X` (cut) exists (`useKeyboardHandler.ts:469`).
- **Docs to sync** — spec v28 → v29 (`git mv`, `Version:` header, `Last updated:`, footer,
  `openspec/config.yaml`, CLAUDE.md file map); CLAUDE.md **"Out of Scope for v1"** must drop
  "hairpin graphics"; CLAUDE.md Known Limitations gains the below-slur/lyric collision;
  `demo-score.ts` and `sample/demo-score-sample.json` gain fixtures and must stay in sync.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| D1 | Reserve row height for below-slurs? | **No.** Accept the overflow, as above-slurs do today | Consistent with the existing accepted limitation; avoids reflowing existing scores across page breaks |
| D2 | Reserve row height for hairpins? | **Yes** — hairpins reserve space like annotations | They live in the annotation band, which already has a budget mechanism |
| D3 | Slur flip affordance | **Properties panel**, `panelMode: "slur"` — the slur is already click-selectable | Fills a dead panel state; the thing you click is the thing you edit |
| D4 | Slur flip shortcut | **`x`** | Unbound; only `Ctrl+X` exists |
| D5 | Default slur direction | **Above** | Matches spec §2.3 and all existing data |
| D6 | Split below-slur row edge | **Mirror** — descends by `SLUR_RISE` | Symmetry with the above case |
| D7 | Slur endpoint lean | **Note edge shifted by ~12.5%**, tunable starting value | Reads as attached without detaching visually |
| D8 | Arc-clearance fix | **L1** — extend `min()` to every note in the span | One-line change; fixes under-sampling, not a new concept. L2 (per-endpoint anchors + solved apex) noted as a follow-up |
| D9 | Hairpin model | **`Annotation` + `endNoteId`** | Inherits six lifecycle subsystems for free |
| D10 | `endNoteId` scope | **General to all annotations**, not hairpin-specific | Also unlocks `rit. - - -` / `accel. - - -` dashed extension lines later |
| D11 | Span stacking | **Separate span lane**, stacking by interval overlap; the point lane keeps slot-equality stacking untouched | Zero regression risk to working dynamics/text stacking. Cost: a `cresc.` text and a hairpin never share a vertical slot |
| D12 | `cresc.`/`decresc.` text presets | **Survive**, agnostic of hairpins | Both are used in reference scores |
| D13 | Hairpin placement | **Above**, in the annotation band | Consistency with existing dynamics placement over engraving convention |
| D14 | Hairpin row-splitting | **Splits like a slur** | Otherwise input is artificially constrained |
| D16 | Span end-note deleted | **Clamp** the end to the last surviving note in range; delete only if the span collapses to nothing | Losing a hairpin because a bar was trimmed is surprising |
| D17 | Navigation mark semantics | **Engraving-only.** No jump semantics, no score expansion | v1 has no playback |
| D18 | Coda "start/end" | **Segno/coda sign pair** (jump-from + jump-to). Bracketed coda sections dropped | Smaller, well-understood scope |
| D19 | Navigation mark mechanism | **System text over a barline** from a template list, plus free text | One mechanism, many presets |
| D20 | Navigation mark anchoring | `partId: null`, `measureIndex: N`, `noteId: null`; **new x rule only** — right-aligned at `ml.x + ml.width` | No new anchor field; reuses two built paths |
| D21 | Sign rendering | **Unicode glyphs first**, following the fermata precedent; user will eyeball before committing | Cheapest path; SVG paths are the fallback if the font stack fails |
| D23 | Change decomposition | **One change, one migration (`1.2 → 1.3`), one spec bump (v28 → v29)** | Migration is a single defaulted field |
| D24 | Proposal word limit | **`openspec/config.yaml`'s 600-word rule may be violated** for this change | Explicitly authorised by the user |
| **D25** | `Measure.barlineStart` / repeat-open (Q23) | **Dropped from this iteration.** User will redesign separately | Needs conflict resolution between `bar X.barlineStart` and `bar X−1.barlineEnd`, makes one repeat expressible two ways, and row reflow could hide/show it unexpectedly |
| **D26** | Barline **type** editing UI (item 5, Q23) | **Dropped.** Keep only: barline **clickable**, the measure/barline **panel**, and **navigation-mark placement** on the bar | Removes the `parts[0]` mirroring risk entirely, since nothing writes `barlineEnd` |
| **D27** | Toolbar slur-flip button (Q20) | **Dropped entirely.** Panel + `x` shortcut only | One affordance, one place |
| **D28** | New `AnnotationType` (Q22) | **Yes — `"hairpin"`** | Discriminates the wedge renderer and the dedicated panel |
| **D29** | Hairpin toolbar button (Q22) | **Between the `sfz` dynamic button and the `cresc.` text button** — verified as `toolbar.tsx:282`→`297` | Exactly the slot the user described |
| **D30** | MusicXML export (Q24) | **Non-goal**, stated explicitly in the proposal | Keeps the change bounded |
| **D31** | Hairpin input flow (Q21, corrected) | **Annotation-mode-first**: enter annotation mode → select notes → insert hairpin | Corrects the earlier selection-first reading. **Requires new range-selection support in annotation mode** — see Q35 |
| **D32** | Hairpin on the system band (Q25) | **Allowed.** `partId: null` works like any system annotation | Maximises reuse of existing annotation behaviour |
| **D33** | Barline hit corridor (Q29) | **~6px invisible corridor**, matching `SLUR_HIT_CORRIDOR_WIDTH` | A barline is a 1px line |
| **D34** | Selected-barline state (Q30) | New transient `EditorState` field, cleared by `Escape`, cursor moves, mode changes, dead-space clicks — mirroring `selectedSlurId` | Consistent with every other transient selection |
| **D35** | Navigation mark typography (Q31) | **Bold roman, `italic` forced false** for the type (like `dynamic` forces it true) | Not configurable from the panel anyway |
| **D36** | Demo-score fixtures (Q33) | **Every new feature gets a fixture.** Pre-existing features missing from the demo stay missing | `demo-score.ts` must stay in sync with `sample/demo-score-sample.json` |
| **D37** | Hairpin wedge lean (Q26) | **Mouth start = LEFT edge of the start note; mouth end = RIGHT edge of the end note** — the *inverse* of the slur rule (D7), which pulls inward | A hairpin should cover its full note range; a slur should attach between noteheads |
| **D38** | Row-split hairpin mouth (Q27) | **Proportional** to the fraction of the span consumed, so the wedge is continuous across the break | Correctness over simplicity |
| **D39** | Stack key alignment (Q28) | **Fold alignment (left/right) into the stack key** so left- and right-aligned system annotations stack independently | A right-aligned `Fine` and a left-aligned `rit.` in the same bar do not visually overlap |
| **D40** | Navigation mark templates (Q34) | Segno `𝄋` · Coda `𝄌` · To Coda · D.S. al Coda · D.S. al Fine · D.C. al Coda · D.C. al Fine · Fine · *(free text)* | Starting set, extensible |
| **D41** | Annotation-mode range selection (Q35) | **`Shift+←/→`, reusing `editorState.selection` / `selectionAnchor` and the existing selection highlight** | Verified cheap: `extendSelection` is mode-agnostic and the highlight is not mode-gated — see below |
| **D42** | Barline click target (Q36) | Clicking a barline selects **the measure to its left** — the measure that owns that barline via `barlineEnd`. Panel stays `panelMode: "measure"` | Matches `barlineEnd` semantics and the existing "break after bar N" convention; the barline is also the only unclaimed click target inside a measure |
| **D43** | Single-note hairpins (Q37) | **Allowed** — `startNoteId === endNoteId` is legal for hairpins; slurs keep the ≥2-note rule | A crescendo over one sustained note is ordinary notation |
| **D44** | Measure panel contents (Q38) | **Tier 1 + Tier 2 only** — bar number (read-only), navigation mark, line-break toggle, page-break toggle. Tier 3 (key/time-signature summaries) and Tier 4 (barline type, multi-rest collapse) are out | Tier 2 costs almost nothing and page break is the worst-served feature in the app; Tier 3 duplicates working dialogs |
| **D45** | Context-menu entry | Add **"Measure properties…"** as the **last** item of the measure context menu, opening the identical panel that a barline click opens | A second, discoverable path to the same panel; right-click already carries the measure-scoped commands |

## Open Questions

**None.** All resolved (D1–D45). Green light given 2026-09-05; proposal scaffolded.

## The measure properties panel

Opened by clicking a barline, which selects **the measure to that barline's left** (D42).
Everything measure-scoped in the model, tiered:

```
 +--------------------------------------------+
 |  MEASURE                              [>]  |
 +--------------------------------------------+
 |  Bar 16                          read-only |   TIER 1
 |                                            |
 |  Navigation mark                           |   TIER 1  <- the reason the panel exists
 |    [ D.S. al Coda            v ]           |
 |    [ free text...              ]           |
 |    [ Clear ]                               |
 |                                            |
 |  Break after this bar                      |   TIER 2
 |    [ ] Line break                          |            (today: Ctrl+Shift+Enter + menu)
 |    [ ] Page break                          |            (today: context menu ONLY, no shortcut)
 |                                            |
 |  Key change        Do = E      [ Edit.. ]  |   TIER 3  CUT by D44
 |  Time signature    3/4         [ Edit.. ]  |   TIER 3  CUT by D44
 |                                            |
 |  Barline type                              |   TIER 4  DEFERRED by D26
 |  Collapse to multi-rest                    |   TIER 4  range-scoped, not measure-scoped
 +--------------------------------------------+
```

**D44 ships Tier 1 + Tier 2 only.** Tier 3 and Tier 4 rows above are recorded for the future, not
built. Two entry points, one panel (D45): click a barline, or right-click a measure and choose
**"Measure properties…"** (last item in the menu).

| Tier | Item | Model field | Status today | Verdict |
|---|---|---|---|---|
| 1 | Bar number | `Measure.index` | — | read-only header |
| 1 | Navigation mark | new `Annotation` at `measureIndex: N` | does not exist | **ship** |
| 2 | Line break | `Score.lineBreaks` | `Ctrl+Shift+Enter`, context menu, clickable `↵` | **ship** — consolidates |
| 2 | Page break | `Score.pageBreaks` | **context menu only, no shortcut at all** | **ship** — worst-served today |
| 3 | Key change | `Measure.keyChange` | `Ctrl+K` dialog | optional read-only summary + `Edit…` |
| 3 | Time signature change | `Measure.timeSignatureChange` | `Ctrl+Shift+K` dialog | optional read-only summary + `Edit…` |
| 4 | Barline type | `Measure.barlineEnd` | rendered, unreachable | **deferred (D26)** — this panel is where it lands later |
| 4 | Collapse to multi-rest | `Measure.collapsed` | `Ctrl+Shift+M`, context menu | **out** — operates on a *range*, does not fit a single-measure panel |

Rationale for Tier 3 being optional: both already have working modal dialogs with their own
shortcuts. Duplicating the editors is scope creep; a read-only summary plus a button that opens
the *existing* dialog is cheap and genuinely useful, but skippable.

## Answered in discussion (not a build decision)

**Q32 — "what are the alternatives to same-part / end-after-start / ≥2 notes?"** Four exist:

1. **Tick-anchored instead of note-anchored.** A span could store `(measureIndex, tickOffset)` pairs
   rather than note ids. It survives note deletion without clamping (D16 becomes unnecessary) and is
   the natural fit for a **system-band** hairpin (D32), which conceptually belongs to a moment in
   time, not to one part's notes. Rejected because note-anchoring is the established convention
   everywhere in this codebase — slurs, lyrics, and annotations are all `noteId`-keyed, and spec
   ~line 315 makes note-identity preservation across edits a deliberate guarantee.
2. **Cross-part spans.** Allowed in some editors. Meaningless here given Mode A's one-voice-per-row
   layout. Keep the same-part constraint.
3. **Auto-normalise reversed endpoints** instead of rejecting them — swap when the end precedes the
   start. Cheap and friendlier than an error toast.
4. **Single-note spans** — see Q37. This is the one place the slur rule genuinely should not carry
   over.

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| ~~Annotation-mode range selection is new work, not a reuse~~ | ~~Medium~~ | **Downgraded (round 4).** Verified that `extendSelection` is mode-agnostic and the highlight is not mode-gated — D41 is a `shiftKey` branch, nothing more |
| `Delete` is ambiguous in annotation mode when both a selected annotation and a range selection exist | Low | Rule needed — recommend annotation-first |
| Span-lane interval stacking is new logic with no existing analogue in the codebase | Medium | Accepted (D11); isolated from the point lane so it cannot regress existing behaviour |
| Below-slur overflows into the lyric band with no reservation | Medium | **Accepted (D1)** — record in CLAUDE.md Known Limitations |
| Unicode musical glyphs may not render in the `SCORE_FONT` fallback chain; fermata carries this risk unverified today | Medium | Open (D21) — user will eyeball; SVG paths are the fallback |
| Spec §4.5 documents `RowLayout.slurBandTop`, which does not exist in `layout.ts` | Medium | Must be corrected in the v29 bump |
| Hairpin and slur lean in **opposite** directions (D37 vs D7) — an implementer may "unify" them into one helper and break both | Medium | Must be called out explicitly in the spec and in code comments |
| ~~Part reorder silently changes rendered barlines once `barlineEnd` is writable~~ | ~~High~~ | **Eliminated by D26** — nothing writes `barlineEnd` |
| Repeat-open cannot be expressed at a score/row start | Low | **Deferred by D25** — user redesigning separately |
| Four areas in one change strains the 600-word proposal rule | Low | **Waived by D24** |
| Hairpins pulled from v2 to v1 contradicts the spec in three places + CLAUDE.md "Out of Scope for v1" | Low | Doc edits, not a design risk |

## Next Steps

1. ~~User answers Q35–Q37~~ — done (D41, D43, D44).
2. ~~Wait for a green light~~ — **given 2026-09-05.**
3. ~~Scaffold via `openspec new change`~~ — done. Change:
   `openspec/changes/slur-placement-hairpins-navigation-marks/`.
   **`proposal.md` is written; `specs` and `design` are `ready`; `tasks` is blocked on both.**
4. **Awaiting review of the proposal's capability decomposition** (3 new + 10 modified) before
   generating specs and design — 13 spec files is worth confirming first.
5. Proposed task groups inside the single change:
   - **A.** Slur direction wiring + below geometry (3 paths) + endpoint leaning + L1 clearance fix
     + panel `"slur"` state + `x` shortcut
   - **B.** `Annotation.endNoteId` + format `1.3` migration + schema + clipboard/measure-ops
     lifecycle (clamp rule)
   - **C.** Annotation-mode range selection + hairpin type/toolbar button/panel + span lane
     (interval stacking + layout band metrics) + wedge rendering incl. row-split
   - **D.** Barline click-select + measure panel + transient selected-barline state
   - **E.** Navigation marks (type, right-edge anchor rule, alignment-aware stack key, templates)
   - **F.** Spec v29 + CLAUDE.md (Out of Scope, Known Limitations, file map) + demo fixtures
   Dependencies: B gates C and E; D gates E.
