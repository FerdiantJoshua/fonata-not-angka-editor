## Context

See `proposal.md — Why` for motivation and `specs/` for the behaviour contract. Full rationale, including options considered and two claims that were investigated and withdrawn: `openspec/explore/2026-08-24-print-pagination.md` (19 decisions) and its sequence diagrams.

Four facts about the current code shape everything below:

- **`computeRowPositions` is purely additive in `rowY`** (`layout.ts:620-690`). Every value it returns — `partTops`, `partBaselines`, `barlineTop`, `partLyricTops`, `partAnnotationTops`, `barNumberBoxBottom` — is `rowY` plus a content-derived offset. Nothing branches on the value. A row is a rigid body: change its `y` and the whole row translates. This is why pagination needs no coordinate rework anywhere.
- **Cross-row slurs are already solved.** `renderSlurs` branches on `startRow.rowIndex === endRow.rowIndex` and calls `renderSplitSlur` otherwise (`slur-renderer.tsx:103`). A page break is structurally a row break, so cross-page slurs need no new geometry.
- **The canvas is already page-locked in width.** `const A4_WIDTH = 794 // A4 width in px at 96dpi`, passed to `computeLayout`. Adding page height completes an existing convention.
- **The existing print CSS is hostile, not neutral.** `src/index.css` contains `svg { width: 100% !important; height: auto !important }` and `.score-canvas { width: 100% }` inside `@media print`. Both scale the SVG and destroy the 1:1 correspondence between SVG units and CSS pixels that all page math depends on.

## Goals / Non-Goals

**Goals:**

- One structure serving both view modes, with no pass branching on which mode is active.
- Keep DOM at O(n) in the edit loop — the canvas re-renders on every keystroke.
- Leave the existing pass coordinate model untouched; only output grouping changes.
- Make the page break survive a browser print scale we cannot read.

**Non-Goals:**

- Optimising the layout pass. Scores are small; clarity wins.
- Fixing the pre-existing slur-vs-neighbouring-row overlap.
- Row-level re-render granularity (see the withdrawn argument below).

## Decisions

### 1. `LayoutPlan.pages: PageLayout[]` — pageless is one page, not a branch

```
PageLayout { pageIndex, y, width, height, rows: RowLayout[] }

  PAGE MODE                     PAGELESS MODE
  pages.length = 3              pages.length = 1
  height = pageHeight each      height = total content height
```

MuseScore's Page and Continuous views are not two renderers, and neither are these. Expressing pageless as a single unbounded page means no render pass ever asks which mode it is in, and every future pass inherits that for free. It also gives page furniture an owner, replacing `renderFooter`'s current `canvasHeight`-relative anchoring.

*Alternative considered:* a flat `rows[]` with a `pageIndex` field on each row. Smaller diff, but pages get no object, so header/footer/page-number logic stays scattered and every consumer wanting page grouping re-derives it by scanning rows. *Also considered:* both structures side by side — rejected as two things to keep in sync, the classic drift bug.

This is the expensive-to-change decision. DOM emission, by contrast, is ~30 lines in one component — which is why the two were decided separately.

### 2. Pagination is one insertion point in the existing row loop

```
let rowY = headerH + marginTop
for each rowGroup:
     ┌────────────────────────────────────────┐
     │  if pageHeight > 0 and                 │
     │     rowY + h > pageContentBottom(p):   │
     │       p += 1                           │
     │       rowY = pageContentTop(p)         │
     └────────────────────────────────────────┘
     positions = computeRowPositions(..., rowY)   ← all y derives from here
     rowY += h
```

`pageContentTop(p) = p × pageHeight + marginTop`; `pageContentBottom(p) = (p+1) × pageHeight − marginBottom`. The row's height is measured before placement and is `rowY`-independent, per the Context note.

**Oversize guard:** if `h > pageHeight − marginTop − marginBottom`, the row is placed at the page top and allowed to overflow — never re-tested. A `while` here would spin forever on a row taller than a page.

**`canvasHeight` becomes `pageCount × pageHeight`** so the final page is a full page rather than a short one.

*Two slips in the original sketch, corrected here:* the comparison is `>` (the row's bottom *exceeds* the content bottom), and the offset is bottom-margin plus top-margin — equivalently, snap to the next page's content top.

### 3. Passes bucket their output; passes are never called per container

This is the distinction that makes container granularity free:

| Bucket the output ✓ | Call passes per container ✗ |
|---|---|
| `renderNotes(plan, score) → ReactElement[][]` | `for each page: renderNotesForPage(page)` |
| 10 calls total, O(n) | O(n) for most passes… |
| | …but **O(n²)** for Pass 8 |

`resolveNote` (`slur-renderer.tsx:50-58`) scans every row × every measure to resolve one slur endpoint. Once per score is fine; once per container rescans the whole score per container. Pass 10's annotation resolution has the same shape.

Only the `ReactElement` outputs bucket. Inter-pass data contracts — `MeasureOverlineData[]` (Pass 2→3) and `articulationAnchors` (Pass 3→4) — are keyed by note, not page, and are untouched.

Passes that don't iterate rows need explicit page assignment: header → page 0; running head → pages 1+; footer and page number → every page; a split slur's two segments → each to its own row's page.

### 4. One `<svg>` per page: the break becomes structural, not geometric

This is the decision that makes print scale a non-issue, and it's worth stating precisely because the reasoning is not obvious.

With one tall `<svg>`, the page boundary exists only as a y-coordinate *inside* the SVG. The layout pads rows so content lands at internal y = 1123, 2246, 3369…, betting the browser crops at exactly those internal coordinates. But the crop is fixed in **paper** units while the padding is fixed in **internal SVG** units, and scale changes the mapping:

```
scale = 80%  →  one sheet holds 1123 / 0.8 = 1404 internal px

           padding says break at      browser actually crops at
  sheet 1        1123        ...            1404   (281px into page 2)
  sheet 2        2246        ...            2808   (562px into page 3)
  sheet 3        3369        ...            4212   (843px into page 4)
                                              ↑ drift grows every sheet
```

Sheet 1 is fine and sheet 6 is mangled — a silent, progressive failure that survives casual review. There is no fix, because no API exposes the user's print scale.

With one `<svg>` per page, each page is its own CSS box and the fragmentation engine breaks *between* boxes instead of slicing *through* content. Scale still changes how large a box appears; it cannot change **which content is in which box**, because that was decided by DOM structure rather than by a coordinate.

**Honest limit — grouping-immune, not fit-immune.** Above 100% scale, or on a paper/`pageSize` mismatch, a page box exceeds its sheet and the browser fragments within it. That failure is uniform and visible on page 1, which is categorically better than the drift above, but it is not prevented.

*Alternative considered:* duplicate-and-clip — N svgs sharing the same children, each clipped by `viewBox`. Zero pass changes, but multiplies node count by page count **on every keystroke**, since the canvas re-renders on every edit. Wrong place to pay. *Also considered:* a print-time-only swap to page svgs. Keeps the edit loop untouched, but introduces a screen/print structural seam and a `beforeprint` timing dependency.

### 5. Break properties on a wrapping `<div>`, and pages are contiguous

SVG is a replaced element; CSS fragmentation on it is unreliable across browsers. A block-level wrapper is the dependable box. This is also the first point in the design where `break-inside: avoid` is *legitimately* usable — it was inert on system rows only because those are SVG content, not CSS boxes.

Pages are stacked with **no document gap**; any visible page separation is drawn inside a page's own `<svg>`. The reason is decision 7.

### 6. No slur budget — arcs keep overlapping, as today

Slur arcs overflow their row band by up to ~28px (~31px including the invisible hit corridor), and `computePartHeightBudgets` has no slur term at all. The three constants at `layout.ts:205-207` (`SLUR_BAND_HEIGHT`, `SLUR_CLEARANCE_GAP`, `ARC_STROKE_THICKNESS`) are **dead** — each appears exactly once, at its own declaration.

Nothing changes here. That is safe *because of decision 4*: a page viewport is far larger than 28px, so nothing clips. It would not have been safe under row-level viewports.

The dead constants are a trap for the next reader — they document a budget that was never implemented. Deleting them, or annotating them, is part of this change; implementing them is not.

### 7. Mouse interaction under multiple SVGs

Each page's `<svg>` uses `viewBox="0 p×H W H"`, so its user space *is* absolute score space. Converting a point at `screenY` through page `p`'s CTM:

```
contiguous pages (gap = 0):
  userY = p·H + (screenY − Y0 − p·H·zoom)/zoom
        = (screenY − Y0)/zoom          ← p cancels out entirely

with a gap g:
  userY = (screenY − Y0)/zoom − p·g/zoom
                                 ↑ error term
```

Contiguity (decision 5) makes every page's CTM agree, so which svg performs the conversion stops mattering. Three consequences:

- **`e.currentTarget`, not a stored `svgRef`.** A single ref points at whichever page mounted last. `currentTarget` is always the svg the handler fired on — strictly more correct than today, even before pagination.
- **A `clientToScore` helper resolves the page by `clientY`.** Pointer capture *retargets*: once page 2's svg captures, `pointermove` over page 3 still fires on page 2's svg, so `currentTarget` during a drag is the *capturing* page, not the page under the cursor. Under contiguity the helper is redundant today; it exists so that introducing a visual gap later cannot silently break dragging.
- **The drag ghost renders into the page bucket containing its `curY`.** `<g id="annotation-drag-ghost">` draws at absolute coordinates inside one svg; dragging past a page boundary would push it outside that page's `viewBox` and the ghost would vanish mid-drag while the drop still worked.

The drag surface is small: `handlePointerDown` returns early unless the target is an annotation glyph, so annotation re-anchor is the only `setPointerCapture` caller. Click, double-click and context-menu take no capture; range selection is shift+click.

**Pageless view has exactly one svg** — today's code path, bit for bit.

### 8. Withdrawn: "per-row containers unlock `React.memo`"

Recorded so it is not resurrected. `ScoreCanvas.tsx:78` reads `useMemo(() => computeLayout(score, A4_WIDTH), [score])`. Any score change produces a new plan and every `RowLayout` in it is freshly allocated, so a per-row `React.memo` fails its reference check on every edit. Per-row containers alone deliver nothing.

The missing mechanism is *structural sharing* in Pass 1 — returning the previous plan's row object when the newly computed row is deep-equal. That is a caching layer inside the layout engine and is where the work actually is. Even then the payoff is narrow: `rowY` accumulates, so any edit changing a row's height genuinely changes every subsequent row. Meanwhile the largest win is already in place — cursor and selection changes never touch `score`, so `plan` is already stable through navigation.

`pages[].rows[]` keeps this available later without another structural change.

## Risks / Trade-offs

- **The existing print CSS silently defeats every page calculation** → delete `svg { width: 100% !important; height: auto !important }` and `.score-canvas { width: 100% }` **first**, before any other work. Every later verification depends on it. Both rules look like reasonable print CSS, which is exactly why they are dangerous.
- **`LayoutPlan.rows` → `LayoutPlan.pages[].rows` is a breaking change to every pass and to `hit-testing.ts`'s plan traversal** → mechanical but wide. Land the structure first with pageless-only (one page), verify output is byte-identical to today, then add page math on top.
- **Four visible changes ship together** — pagination gaps, margins ~4× larger, page furniture, page breaks → accepted deliberately, but it needs a release note; users will otherwise read the margin jump as a regression.
- **Print scale above 100% or paper mismatch still fragments** → not preventable; mitigated by `break-inside: avoid` on the page wrapper and by the failure being visible on page 1.
- **`showBarNumbers` (from the in-flight file-format change) also feeds `computeLayout`** → both changes touch Pass 1's signature. Sequencing below.
- **Oversize rows clip at the page viewport**, where previously they simply drew into open space → accepted; the row is pathological either way.

## Migration Plan

**Ordering dependency — verified 2026-08-24, narrower than first stated.** The dependency is on a *surface*, not on the whole change: `pageSize`, `showBarNumbers`, `CURRENT_VERSION = "1.1"`, and `showBarNumbers` threaded into `computeLayout`. All four are already in the code. `notangka-file-format-and-pdf-export` itself is **not** complete — tasks 5.2, 5.3, 5.4 and 7.3 remain — but none blocks this change.

One soft dependency: task 5.4 there builds the print-settings dialog, the only UI for changing `pageSize`. Until it lands, task 9.4 here must set the page size programmatically to exercise A4 / Letter / A3.

**One live conflict.** That change'''s task 5.2 is still unimplemented and still instructs the implementer to put `break-inside: avoid` on system rows — which cannot work, since system rows are SVG content and CSS fragmentation does not apply inside an SVG document. Whoever implements 5.2 will follow it as written and produce a rule that silently does nothing. Task 0.2 here amends it; that amendment should happen **before** 5.2 is picked up, not after.

No data migration runs. `Score.pageBreaks` is additive, so `1.1 → 1.2` needs no `Migration` object — old scores default to `[]`.

The margin reinterpretation is **not** a data change: stored values are untouched and only their interpretation is corrected to what the field was always documented to mean. Scores will visibly re-lay out on first open, and this is the change users will notice most.

Rollback is reverting the build. A `1.2` score loaded by the reverted build works, minus forced page breaks.

## Open Questions

None. Deferred implementation detail that does not affect the specs, approach or task breakdown: the exact page pixel table at 96dpi (A4 794×1123, Letter 816×1056, A3 1123×1587); whether buckets are `ReactElement[][]` or a keyed map; and whether the dead slur constants are deleted or annotated.
