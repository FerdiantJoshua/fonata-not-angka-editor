# Exploration: Print Pagination — page-aware layout instead of CSS fragmentation

**Status:** FINALIZED — all questions answered, 19 decisions recorded (mouse interaction resolved). Ready to propose as its own change. NOT yet proposed (awaiting instruction).
**Last updated:** 2026-08-24

## What We're Exploring

Task 5.2 of `notangka-file-format-and-pdf-export` specifies `break-inside: avoid` on system rows so no row is split across a printed page. That instruction cannot work: `ScoreCanvas` emits the entire score as one atomic `<svg>`, and CSS fragmentation properties have no effect inside an SVG document. The browser crops the tall SVG at arbitrary y-coordinates, potentially slicing through a row.

The rejected fix is restructuring to one `<svg>` per row, which would touch all 10 render passes.

**The proposed alternative** (user's, this session): make `computeLayout` (Pass 1) page-aware. When a row's bottom would overflow the current page's content area, push the row's `y` down to the next page's content top before positioning it. Opt-in via a `pageHeight` parameter; `pageHeight <= 0` leaves the current algorithm bit-identical.

## Context Gathered

### Why the proposed approach fits this codebase unusually well

**1. `computeRowPositions` is purely additive in `rowY`.** (`src/renderer/layout.ts:620-690`)

Every value it returns is `rowY + <content-derived offset>` — `partTops`, `partContentTops`, `partBaselines`, `partLyricTops`, `partAnnotationTops`, `barlineTop`, `barNumberBoxBottom`. Nothing branches on the *value* of `rowY`. A row is a rigid body: change its `y` and the whole row translates.

The consequence is the crux of the proposal's appeal: **adjust `rowY` before calling `computeRowPositions` and all 10 render passes are untouched.** They read absolute y out of `RowLayout` and never recompute it.

```
  computeLayout row loop (layout.ts:790-830)
  ─────────────────────────────────────────
  let rowY = headerH + margins.top

  for each rowGroup:
       ┌──────────────────────────────────────┐
       │  ← THE ONLY INSERTION POINT NEEDED   │
       │    if row overflows page:            │
       │      rowY = nextPageContentTop()     │
       └──────────────────────────────────────┘
       positions = computeRowPositions(..., rowY)   ← everything derives from rowY
       rows.push({ y: rowY, ...positions })
       rowY += thisRowH
```

**2. Cross-row slurs are already solved, and a page break is just a row break.** (`src/renderer/slur-renderer.tsx:103-140`)

`renderSlurs` already branches on `startRow.rowIndex === endRow.rowIndex` and calls `renderSplitSlur` otherwise, drawing a rising arc to the row's right edge and a descending arc from the next row's left edge. A slur spanning a page boundary is, structurally, a slur spanning a row boundary — the existing split logic handles it with **no change**. The user's stated reason for rejecting per-row SVGs (cross-row components get harder) does not apply to this approach at all.

**3. The canvas is already page-locked in width.** (`src/components/editor/ScoreCanvas.tsx:26,79`)

```ts
const A4_WIDTH = 794  // A4 width in px at 96dpi
...
computeLayout(score, A4_WIDTH)
```

Width is already expressed in page units at a fixed DPI. Adding `pageHeight` completes an existing convention rather than introducing a new one. A4 at 96dpi is `794 × 1123` px.

### What the proposal does NOT solve on its own

Padding the y-coordinates inside the SVG puts content in the right place **only if the browser's page-crop boundaries land at exact multiples of `pageHeight` from the top of the SVG**. The layout change is necessary but not sufficient. Four things must also hold:

| Requirement | Current state |
|---|---|
| `@page { margin: 0 }` — otherwise the browser's own margins shrink each page's content box and the crop drifts cumulatively | Not set; no `@page` rule exists |
| SVG rendered at natural size, 1 SVG unit = 1 CSS px | **Actively violated** — `src/index.css:236` has `svg { width: 100% !important; height: auto !important; }` inside `@media print`, which scales the SVG to fit the page width |
| `zoom` forced to 1 in print | `svgWidth = plan.canvasWidth * zoom` (`ScoreCanvas.tsx:154`); zoom is applied unconditionally |
| Nothing above the SVG in print flow | `.score-canvas` is already `position: absolute; top: 0` in the print block — close, but the rule also sets `width: 100%` |

The existing print CSS is therefore an active hazard, not a neutral starting point. Two of its rules must be deleted for this approach to work at all.

### A latent unit bug that pagination will expose

`ScoreDisplaySettings.margins` is documented as millimetres (`types.ts`: `// in mm`, defaults `{15,15,15,15}`), but the layout consumes the values as **pixels**:

```ts
const maxRowWidth = canvasWidth - margins.left - margins.right - labelColWidth   // layout.ts:783
let rowY = headerH + displaySettings.margins.top                                 // layout.ts:791
const canvasHeight = rowY + displaySettings.margins.bottom                       // layout.ts:833
```

15mm at 96dpi is ~56.7px, not 15px. Today this is invisible — it just means margins are smaller than the label claims. Page math cannot tolerate the ambiguity: `pageContentBottom = (p+1) * pageHeight - marginBottom` mixes a true-px page height with a nominally-mm margin. Either the margins become px, or they get converted at the boundary.

### The footer is positioned relative to the whole canvas, not a page

`renderFooter(score, canvasWidth, canvasHeight)` places the text at `canvasHeight - margins.bottom` (`header-renderer.tsx:216`) — the bottom of the last page only. Likewise `renderHeader` runs once at the top. Under pagination, pages 2+ have neither header nor footer, and no page numbers exist.

## Reframe: page vs pageless is one structure, not two renderers

Raised in discussion: MuseScore has Page view and Continuous (pageless) view. The current implementation *is* pageless. So the question is not "per-row or per-page containers" — it is "what structure serves both modes without branching".

**Chosen structure (decision 11):**

```
LayoutPlan {
  pages: PageLayout[]
  ...
}
PageLayout { pageIndex, y, width, height, rows: RowLayout[] }

  PAGE MODE                        PAGELESS MODE
  pages.length = 3                 pages.length = 1
  height = 1123 each               height = total content height
  rows tile within each page        all rows in the single page
```

Pageless stops being a `pageHeight <= 0` branch and becomes a score with one unbounded page. Passes iterate `pages[].rows[]` and never ask which mode they are in. Page furniture (footer, page number, running head) gets an object to belong to, replacing the current `canvasHeight`-relative positioning in `renderFooter`.

### The O(n squared) trap in "render per container"

Two different things were conflated in discussion and must stay separate:

| Bucket the OUTPUT (correct) | Call passes PER CONTAINER (wrong) |
|---|---|
| `renderNotes(plan, score)` returns `ReactElement[][]` | `for each row: renderNotesForRow(row)` |
| 10 calls total, O(n) | 10 x R calls |
| | O(n) for most passes, but **O(n squared) for Pass 8** |

`resolveNote` in `slur-renderer.tsx:50-58` scans every row x every measure to resolve one slur endpoint. Called once per score, fine. Called once per container, it rescans the whole score per container. Same shape for annotation resolution in Pass 10.

**Rule for the design: passes stay whole-score functions; only their output shape becomes bucketed.** Container granularity is then a DOM decision with no effect on pass complexity — per-row and per-page cost the same.

### CORRECTION: slur arcs are NOT contained within their row band

An earlier claim in this exploration — that `SLUR_BAND_HEIGHT (24) = ARC_HEIGHT_MAX (20) + SLUR_CLEARANCE_GAP (4)` proves row bands are self-contained — **was wrong**. It matched constants across two files without tracing usage.

Verified facts:

- `SLUR_BAND_HEIGHT`, `SLUR_CLEARANCE_GAP` and `ARC_STROKE_THICKNESS` (`layout.ts:205-207`) are **dead constants**. Each appears exactly once in the codebase: its own declaration. Nothing reads them.
- `slur-renderer.tsx:14` uses its own local `SLUR_ANCHOR_GAP = 2`, not the layout's `SLUR_CLEARANCE_GAP = 4`.
- `computePartHeightBudgets` (`layout.ts:575-610`) sums numeral cap, `NOTE_TOP_CLEARANCE`, per-note above-baseline height (octave dots, overlines, tuplet bracket, articulations), plus the bar-number/label/annotation bands for the first part. **There is no slur term.**

Actual arc extent above the note's topmost overline:

```
anchorY          = overlineTopY - SLUR_ANCHOR_GAP(2)
normal arc apex  = anchorY - arcHeight(max 20)             -> overlineTop - 22
split slur apex  = (anchorY - SLUR_RISE 6) - arcHeight     -> overlineTop - 28
  + visible stroke 0.75 / 2                                -> overlineTop - 28.4
  + hit corridor 6 / 2                                     -> overlineTop - 31

budgeted above-baseline space for slurs ..................... 0 px
```

**Consequences:**

1. Slur arcs already overflow their row band today, by up to ~28px visible and ~31px for the invisible hit corridor. Nothing clips them because there is a single SVG; the arc draws up into the row above's space.
2. This is a **latent collision bug independent of pagination** — a slur on row N can overlap row N-1's lyric band or descenders, depending on `lineSpacing`.
3. Cropping at row granularity would clip every slur arc immediately and visibly. This is the open question below.

## WITHDRAWN: "per-row containers unlock React.memo"

Claimed earlier in this exploration, then challenged and withdrawn. Recorded so it is not resurrected.

`ScoreCanvas.tsx:78` reads `const plan = useMemo(() => computeLayout(score, A4_WIDTH), [score])`. Any score change produces a new plan, and every `RowLayout` inside it is a freshly allocated object. `React.memo` compares props by reference, so a per-row memo fails its check for every row on every edit. **Per-row containers alone deliver nothing.**

The missing mechanism is *structural sharing* in Pass 1: `computeLayout` would have to deep-compare each newly computed row against the previous plan's row and return the **old object reference** when equal. That is a caching layer inside the layout engine and is where all the work actually is.

Even with that layer the payoff is narrow, because `rowY` accumulates: any edit that changes a row's height shifts every subsequent row's y, making those rows genuinely different rather than merely referentially new. Articulations feed `ARTICULATION_STEP_H` into `maxAbove`; lyric edits change syllable widths. Few common edits are height- and width-neutral.

Meanwhile the largest available win is already in place: cursor and selection changes never touch `score`, so `plan` is already stable through navigation.

## Why one SVG per page survives a non-100% print scale

The mechanism behind decision 15, and the reason the single tall SVG cannot be made safe.

**Single tall SVG — the break is a geometric crop.** The page boundary exists only as a y-coordinate *inside* the SVG. The layout pads rows so content lands at internal y = 1123, 2246, 3369..., betting the browser crops at exactly those internal coordinates. But the crop position is fixed in **paper** units while the padding is fixed in **internal SVG** units, and scale changes the mapping between them:

```
scale = 80%  ->  one sheet holds 1123 / 0.8 = 1404 internal px

           padding says break at        browser actually crops at
  sheet 1        1123           ...            1404     (281px into page 2)
  sheet 2        2246           ...            2808     (562px into page 3)
  sheet 3        3369           ...            4212     (843px into page 4)
                                                  ^ drift grows every sheet
```

Sheet 1 gets all of page 1 plus the first 281px of page 2, slicing whatever row sits there — and it worsens down the document. There is no fix, because no API exposes the user's print scale.

**One SVG per page — the break is structural.** Each page is its own CSS box with a page break after it, so the fragmentation engine breaks *between* boxes instead of slicing *through* content. Scale still changes how large each box appears on the sheet; it cannot change **which content is in which box**, because that was decided by DOM structure rather than by a coordinate. At 80% the pages simply render smaller with white space below each.

**The honest limit — grouping-immune, not fit-immune:**

| Condition | Outcome |
|---|---|
| Scale below 100%, or "Shrink to fit" | Fully safe. Pages render smaller, grouping intact. |
| Scale above 100% | A page box exceeds the sheet; the browser fragments within the box and slicing returns. |
| Paper / `pageSize` mismatch (score set to A4, Letter loaded) | Same — the box does not fit. |

The difference that still matters: these failures are **uniform and visible** — every page overflows identically and page 1 shows it immediately. The single-SVG failure is **progressive and silent** — page 1 is perfect, page 6 is mangled.

## Mouse interaction under per-page SVGs

Resolved before finalizing, because pagination must not regress mouse editing.

### The interaction surface is small

| Gesture | Capture? | Where |
|---|---|---|
| click / dblclick / contextmenu | No — single event | `handleClick` / `handleDoubleClick` / `handleContextMenu` |
| annotation drag-to-reanchor | **Yes — the only `setPointerCapture` caller** | `handlePointerDown` / `Move` / `Up` |
| range selection | No — shift+click, not a drag | dispatched via `onHit` |

`handlePointerDown` (`ScoreCanvas.tsx:213-218`) returns early unless the target is an annotation glyph, so annotation re-anchor is the entire drag surface.

### Why contiguity makes the CTM question disappear

Each page svg carries `viewBox="0 p*H W H"`, so its user space *is* absolute score space. Converting a point at `screenY` through page `p`'s CTM:

```
contiguous pages (gap = 0):
  userY = p*H + (screenY - Y0 - p*H*zoom) / zoom
        = (screenY - Y0) / zoom            <- p cancels out entirely

with a gap g between pages:
  userY = (screenY - Y0) / zoom - p*g / zoom
                                    ^ error term appears
```

With no DOM gap, **every page's CTM returns the identical answer**, so which svg performs the conversion stops mattering. The gap is the whole problem, and decision 18 removes it — while still adding the helper so a future gap cannot reintroduce the bug silently.

### The subtlety that makes the helper worth having

Pointer capture *retargets* events. Once page 2's svg captures the pointer, `pointermove` over page 3 still fires on **page 2's** svg — so `e.currentTarget` during a drag is the *capturing* page, not the page under the cursor. Decision 17 alone is therefore correct for discrete gestures and same-page drags, but would be wrong by `p*g/zoom` for a cross-page drag if a gap ever existed. The `clientToScore` helper resolves by `clientY` instead of trusting `currentTarget`, which is why it is worth having even under contiguity.

### The drag ghost would have been clipped

`<g id="annotation-drag-ghost">` renders at `curX, curY` in absolute score coordinates as a child of the svg. Dragging an annotation from page 1 toward page 2 pushes `curY` past `H`, putting it outside page 1's viewBox — **the ghost would vanish mid-drag** while the drop itself still worked. Decision 19 places the ghost in the page bucket matching `curY` so it follows the pointer across the boundary.

### Pageless mode is untouched

In pageless view there is exactly one page and therefore exactly one svg — today's code path, bit for bit. Since pageless is the editing-oriented mode and page view is for proofing, the common editing case never exercises any of the above.

## The corrected algorithm

The formula as sketched in conversation had two slips worth fixing before it becomes a spec:

- The comparison direction was inverted — the push happens when the row's bottom **exceeds** the page's content bottom, not when it is less than.
- `pageTopMargin + pageTopMargin` should be `pageBottomMargin + pageTopMargin` (or, equivalently, snap to the next page's content top).

Stated as a snap-to-next-page:

```
pageContentTop(p)    = p * pageHeight + marginTop
pageContentBottom(p) = (p + 1) * pageHeight - marginBottom

for each row:
    h = measured height of this row          # rowY-independent (finding 1)
    if pageHeight > 0 and rowY + h > pageContentBottom(currentPage):
        currentPage += 1
        rowY = pageContentTop(currentPage)
    ... position row at rowY ...
    rowY += h

canvasHeight = (currentPage + 1) * pageHeight     # full last page, not a short one
```

```
   PAGE 1                          PAGE 2
   ┌───────────────────┐           ┌───────────────────┐
   │  ▓ header         │           │  (no header)      │  ← open question C1
   │  ─── row 0 ───    │           │  ─── row 3 ───    │
   │  ─── row 1 ───    │           │  ─── row 4 ───    │
   │  ─── row 2 ───    │           │                   │
   │                   │           │                   │
   │ ░░ dead gap ░░    │ ← row 3   │                   │
   │ ░░░░░░░░░░░░░░    │   pushed  │                   │
   │  ▓ footer         │           │  ▓ footer?        │  ← open question C2
   └───────────────────┘           └───────────────────┘
   0                     1123px                    2246px
                    canvasHeight = pages × pageHeight
```

## Approaches compared (final)

Superseded the earlier A/B/C table, which predated decisions 8-16 and understated the pass work.

| | **A. Per-row SVGs** | **B. Page-aware layout only** | **C. Layout + per-page svg** (chosen) | **D. Layout + nested page-div / row-svg** |
|---|---|---|---|---|
| Render passes touched | All 10 (bucket by row) | 0 | **All 10 (bucket by page)** | All 10 (bucket by row) |
| Coordinate re-anchoring needed | No — `viewBox` crops while keeping absolute y | No | No | No |
| Cross-row / cross-page slurs | Already works (`renderSplitSlur`) | Already works | **Already works** | Already works |
| Slur arcs clipped? | **Yes — every row, ~28px overflow** | No | **No — page viewport is far larger** | **Yes, unless budgeted or overflowed** |
| Survives non-100% print scale | Yes (structural) | **No — silent progressive drift** | **Yes (structural)** | Yes (structural) |
| Global paint order preserved | No — becomes row order | Yes | **Yes** | No — becomes row order |
| DOM nodes | O(n) | O(n) | **O(n)** | O(n) |
| Container levels | 1 | 1 | **1** | 2 |
| Enables row `React.memo` | Only with structural sharing in Pass 1 | No | Not directly | Only with structural sharing in Pass 1 |

**Two claims from earlier in this exploration were wrong and are corrected above:**

1. *"Per-row SVGs require re-anchoring coordinates, so they are a deep change."* Wrong — `viewBox="0 rowY W rowH"` crops to a row while keeping absolute coordinates, exactly as the per-page version does. Per-row's real problem is clipping, not coordinates.
2. *"Row bands are provably self-contained, so per-row clipping is safe."* Wrong, and it was numerology across two files — see the CORRECTION section above. Slur arcs overflow by up to 28px and nothing budgets for them.

**Why C over D:** D's only advantage was row-level `React.memo`, and that argument was withdrawn (see WITHDRAWN section). Without it, D costs a second container level, breaks global paint order across rows, and reintroduces the clipping problem — for no remaining benefit.

**Why C over B:** B is the smallest change but depends on the browser cropping at exact internal-pixel multiples, which no API can guarantee. See the scaling section above.

## Open Questions

None. All questions are answered — see Decisions Made.

Deferred implementation detail, none of which changes the approach:

- Confirm the page px table at 96dpi: A4 `794x1123`, Letter `816x1056`, A3 `1123x1587`.
- Bucket shape: `ReactElement[][]` indexed by page, or `Map<number, ReactElement[]>`.
- Whether the manual page break reuses the `Score.lineBreaks` array pattern (`Score.pageBreaks: number[]`) or becomes a `Measure` field. The `lineBreaks` precedent argues for the array.
- Whether the three dead slur constants (`layout.ts:205-207`) are deleted as dead code or left in place with a comment.

## What per-page grouping actually touches

Established while settling decision 8 — carry into the design.

**Only the `ReactElement` outputs bucket. The inter-pass data contracts stay flat.** `MeasureOverlineData[]` (Pass 2 to Pass 3) and `articulationAnchors: Map<string, number>` (Pass 3 to Pass 4) are keyed by note, not by page, and need no change.

**Elements keep absolute coordinates.** A row on page 2 has y around 1200; page 2's `viewBox` starts at y = 1123, so it renders 77px into the page. Nothing is re-anchored — this is the whole reason this is not the rejected per-row restructure.

**Passes that are not row-iterating need explicit page assignment:**

| Pass | Iterates | Page assignment |
|---|---|---|
| 2 note, 3 overline, 4 articulation, 5 barline | rows | `bucket[row.pageIndex]` — direct |
| 6 header/footer | neither | Header to page 0 only. Running head to pages 1+. Footer to every page (decision 4). `renderFooter` must take a page index instead of `canvasHeight`. |
| 7 cursor/selection | cursor position, resolves to one row | One bucket. Screen-only, but still needs the correct page. |
| 8 slur | `score.slurs`, resolves to rows | A split slur's two segments may land on **different pages** — each segment goes to its own row's page bucket. `renderSplitSlur` already knows `startRow` and `endRow`. |
| 10 annotation | annotations, resolves to rows | `bucket[row.pageIndex]` after resolution |

**No element straddles a page boundary** once the layout change is in — that is precisely what it buys. The one exception is the oversize row (decision 5), whose elements will be clipped at the boundary by design.

**`hit-testing.ts` is unchanged; `ScoreCanvas` is not.** `hitTest(x, y, plan, score)` still receives absolute score coordinates, because each page svg's `viewBox="0 p*H W H"` makes its user space absolute score space. The hit-testing module needs no edit. What changes is how `ScoreCanvas` obtains those coordinates — see decisions 17-19 and the mouse-interaction section above.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Renderer restructuring | **No per-row SVGs.** The 10 render passes stay as they are. | User directive. Independently supported by finding 1: `computeRowPositions` is additive in `rowY`, so pagination needs no pass changes at all. |
| 2 | Where pagination lives | **`computeLayout`, Pass 1**, as an opt-in `pageHeight` parameter. `pageHeight <= 0` preserves current behaviour bit-for-bit. | Single insertion point; every downstream consumer already reads absolute y from `RowLayout`. |
| 3 | B1/B2 — WYSIWYG | ~~Always paginated on screen.~~ **Superseded by decision 12** — page view is the default and draws visible page boundaries, but pageless remains available as a view toggle. **Always paginated, with visible page boundaries drawn on screen.** The canvas becomes a real page preview. | Honest reading of principle 4. The boundary marker is what turns "my score has a weird gap" into "that's the page break". |
| 4 | C1–C3 — page furniture | **All three:** footer on every page, page numbers, and a running head on pages 2+. | Pages 2+ are currently bare — no header, no footer, no number. A multi-page printed score needs all three to be usable as sheet music. |
| 5 | D1 — oversize row | **Place at page top and allow overflow.** Explicit guard, never a retry loop. | A row taller than a page (many parts × many verses) is rare but must not hang the layout engine. |
| 6 | D2 — margin units | **Convert to real millimetres**, converted at the layout boundary at 96dpi. `types.ts` keeps `// in mm` and it becomes true. | Page math cannot mix a true-px page height with a nominally-mm margin. **Consequence: every existing score's margins visibly grow** (15px → ~57px), changing current layouts. |
| 8 | A1 — page break enforcement | **Per-page grouping in all 10 passes.** Each pass emits its `ReactElement` output bucketed by page index; `ScoreCanvas` renders one `<svg>` per page. **DOM granularity finalized in decision 15.** | Keeps DOM at O(n) in the edit loop, gives one identical structure on screen and in print, and needs no print-time swap whose timing could go wrong. Cost accepted: 10 pass signatures change permanently. |
| 9 | A3 — rollout | **All at once, one visible jump.** Pagination, real-mm margins and manual page breaks ship together. | One "print output is now real pages" release note is easier to explain than three separate unexplained shifts in how scores look. |
| 10 | A2 — change scope | **Its own new OpenSpec change.** Task 5.2 of `notangka-file-format-and-pdf-export` shrinks to the print stylesheet only (hide chrome, `@page { margin: 0 }`, delete the SVG-scaling rules) and drops the unimplementable `break-inside` claim. | Keeps the file-format change — already ~60% implemented — shippable. This is renderer architecture plus a model change, not file I/O. |
| 11 | Layout data structure | **`LayoutPlan.pages: PageLayout[]`, each owning `rows: RowLayout[]`.** Pageless is exactly one page of unbounded height, not a branch. | Subsumes MuseScore's page and pageless modes in one structure. Gives page furniture an owner. Supports finer DOM granularity later with no further structural change. This is the expensive-to-change decision; DOM emission is ~30 lines in one component. |
| 12 | View mode | **A real user-facing toggle**, page vs pageless, stored in `UserViewState` in localStorage. | Editing is nicer pageless, proofing and print need page view — the same reason MuseScore ships both. localStorage rather than the file because §4.3 makes view state per-user, not per-score. **Supersedes decision 3's "always paginated"**, which now describes only the page-view default. |
| 13 | Pass architecture | **Passes stay whole-score functions returning bucketed output.** Never call a pass per container. | `resolveNote` (Pass 8) and annotation resolution (Pass 10) scan all rows per lookup; calling them per container is O(n squared). |
| 14 | E1 — slur band | **Do not budget for slurs. Arcs keep overlapping neighbouring rows, exactly as today.** The three dead constants in `layout.ts:205-207` stay dead (or get deleted as dead code). | User directive; preserves current appearance with zero layout change. Safe **because** of decision 15 — a page viewport is large enough that a 28px arc never reaches its edge. The latent slur-vs-lyrics collision is accepted as pre-existing, not introduced here. |
| 15 | DOM emission | **One `<svg>` per page**, wrapped in a `<div>` carrying the break properties. Not the nested page-div/row-svg structure considered earlier. | Row-level viewports would clip every slur arc (see the correction above), and the memoization argument that motivated nesting was withdrawn (see below). One container level, global paint order preserved, no slur budget needed. `pages[].rows[]` still supports splitting a page into row svgs later if structural sharing is ever built. |
| 16 | Break properties on a wrapper | Put `break-after: page` / `break-inside: avoid` on a wrapping `<div>`, **not** on the `<svg>` itself. | SVG is a replaced element; CSS fragmentation behaviour on it is unreliable across browsers. A block-level div is the dependable box. This is also the first place in this design where `break-inside: avoid` is *legitimately* usable — it was inert on system rows only because those are SVG content. |
| 17 | Event coordinate source | **Use `e.currentTarget`, not `svgRef.current`**, in `resolveEventRegion` and `toSvgPoint`. | With N page svgs a single ref points at whichever mounted last, so conversion would run through the wrong element. `currentTarget` is always the svg the handler fired on. Strictly more correct than today even before pagination. |
| 18 | Cross-page drag coordinates | **Contiguous page svgs (no DOM gap) AND a `clientToScore` helper regardless.** Page separation is drawn *inside* each svg (hairline / shadow / paper edge), not as whitespace. The helper keeps an array of page svg refs and converts through the svg whose bounding rect contains `clientY`, falling back to the nearest page. | Belt and braces. Contiguity makes the math trivially correct today (see the CTM derivation below); the helper means introducing a visual gap later cannot silently break dragging. |
| 19 | Drag ghost placement | **Render the ghost into whichever page bucket contains its current `curY`.** | Keeps the ghost in the existing SVG rendering model and inherits the SVG text styling. Its usual downside — clipping in an inter-page gap — does not apply, because decision 18 makes pages contiguous. |
| 7 | D3 — manual page breaks | **In scope.** A user-facing page break alongside the existing `Score.lineBreaks`. | Automatic pagination alone cannot express "start the refrain on a new page", which is a normal engraving need. **Consequence: new model field → `.notangka` MINOR bump `1.1` → `1.2`.** |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Existing print CSS actively breaks page geometry — `svg { width: 100% !important; height: auto !important }` at `src/index.css:236` scales the SVG, and `.score-canvas { width: 100% }` compounds it. | **High** | **Open — must be DELETED, not added to.** Easy to miss: both look like reasonable print CSS. First implementation task. |
| Browser print scale below 100%, or "Shrink to fit" | ~~High~~ | **Resolved** — decision 15: page grouping is structural, not geometric, so scale cannot move content between pages. |
| **Print scale above 100%, or paper/`pageSize` mismatch** — a page box exceeds the sheet and the browser fragments within it, so slicing returns. | Low–Medium | **Accepted.** Failure is uniform and visible on page 1, not progressive and silent. `break-inside: avoid` on the page wrapper limits the damage. Cannot be fully prevented — no API exposes print scale. |
| Cross-row slurs broken by pagination | ~~High~~ | **Resolved** — `renderSplitSlur` already branches on row index; a page break is a row break. Pass 8 only adds bucketing, never new arc logic. |
| Slur arcs clipped by row-level viewports | ~~High~~ | **Resolved** — decision 15: page viewports are far larger than the ~28px overflow, so nothing clips. |
| Edit-loop performance from duplicated DOM | ~~Medium~~ | **Resolved** — decision 8 keeps DOM at O(n); each element appears on exactly one page. |
| O(n²) from calling passes per container (`resolveNote` scans all rows per lookup) | ~~Medium~~ | **Resolved** — decision 13: passes stay whole-score functions and only bucket their output. |
| Slur arcs overflow their row band by up to 28px (31px hit corridor) with no term in the height budget; three slur constants in `layout.ts:205-207` are dead. | Low | **Accepted — decision 14.** Pre-existing latent slur-vs-lyrics collision, unchanged by this work and deliberately not fixed here. Worth its own change later. |
| Pointer capture across page containers | ~~Medium~~ | **Resolved** — decisions 17-19. Contiguous pages make every page CTM agree; the `clientToScore` helper guards against a future gap; the drag ghost follows `curY` into the right page bucket. |
| Drag ghost clipped at a page boundary — it renders in absolute coordinates inside one svg. | ~~Medium~~ | **Resolved** — decision 19. Found while resolving pointer capture; would have made the ghost vanish mid-drag. |
| A future visual gap between page svgs would break the drag-ghost placement (decision 19), even though the `clientToScore` helper protects the coordinates. | Low | **Accepted, documented.** If a gap is ever introduced, revisit ghost placement at the same time. |
| 10 pass signatures change permanently, and every future pass must bucket its output. | Medium | **Accepted** — decision 8. |
| Four simultaneous visual changes (pagination gaps, margins ~4× larger, page furniture, new break type) land in one release. | Medium | **Accepted** — decision 9. Needs a clear release note. |
| Manual page breaks add a model field, so `.notangka` takes a MINOR bump `1.1` → `1.2` immediately after `1.1` ships. | Low | Accepted — additive, so no `Migration` object needed. |
| Oversize row (taller than one page) straddles a boundary by design and will be clipped by the page viewport. | Low | Accepted — decision 5. Rare; the alternative is hanging the layout engine. |
| mm/px margin ambiguity | ~~Medium~~ | **Resolved** — decision 6: convert to real mm at the layout boundary. |
| View toggle (decision 12) means two layout modes to keep working; pageless must reproduce today's output exactly. | Low | Open — covered by keeping a `pages.length === 1` unbounded-page path under test. |

## Next Steps

1. **Do not propose yet.** Awaiting instruction to run the propose workflow.
2. When instructed: scaffold via `openspec new change "print-pagination"` — not by hand.
3. Separately, amend task 5.2 of `notangka-file-format-and-pdf-export` to drop the unimplementable `break-inside: avoid` on system rows and shrink it to chrome-hiding only. That change stays shippable on its own.
4. Expected spec surface:
   - `score-renderer` — **modified**: `LayoutPlan.pages[]` structure, page-aware row placement, per-page output bucketing, page furniture, page/pageless modes.
   - `print-export` — **modified**: the structural pagination guarantee replaces the CSS-fragmentation wording; the print stylesheet deletions are normative.
   - `score-data-model` — **modified**: `Score.pageBreaks`, real-mm margins, `CURRENT_VERSION` → `1.2`.
   - `editor-state-management` — **modified**: the page/pageless view toggle in `UserViewState`.
5. First implementation task should be deleting the two hostile print CSS rules, since every later verification depends on them being gone.
