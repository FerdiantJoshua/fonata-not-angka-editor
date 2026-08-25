## Why

Printed output cannot currently guarantee that a system row stays whole on a page. `ScoreCanvas` emits the entire score as one atomic `<svg>`, and CSS fragmentation (`break-inside: avoid`) has no effect inside an SVG document — the browser crops the tall SVG at arbitrary y-coordinates and may slice straight through a row. Task 5.2 of `notangka-file-format-and-pdf-export` specifies exactly that unimplementable approach.

Pages 2+ are also bare: `renderHeader` runs once at the top and `renderFooter` anchors to `canvasHeight`, so continuation pages carry no header, no footer and no page number. A multi-page score is not usable as sheet music in that state.

Full exploration and rationale: `openspec/explore/2026-08-24-print-pagination.md` (19 decisions) and its sequence diagrams.

## What Changes

- **Page-aware layout in `computeLayout` (Pass 1).** When a row's bottom would overflow the current page's content area, the row is placed at the next page's content top instead. `computeRowPositions` is purely additive in `rowY`, so a row is a rigid body and no coordinates are re-anchored.
- **`LayoutPlan.pages: PageLayout[]`, each owning `rows: RowLayout[]`** — replacing the flat `rows` array. **BREAKING** for every consumer of `LayoutPlan`.
- **Page and pageless view modes.** Pageless is exactly one page of unbounded height, not a code branch — it reproduces today's layout and is the MuseScore Continuous-view equivalent. A user-facing toggle stores the choice in `UserViewState` (localStorage, per-user, never in the file).
- **All 10 render passes bucket their `ReactElement` output by page.** Passes stay whole-score functions — calling a pass per container would be O(n²), because `resolveNote` scans every row per slur lookup. Element coordinates are unchanged.
- **`ScoreCanvas` emits one `<svg>` per page**, each wrapped in a `<div>` carrying `break-after: page` / `break-inside: avoid`. This makes the page break structural rather than a geometric crop, so it survives a non-100% browser print scale.
- **Page furniture:** footer on every page, page numbers, and a running head on pages 2+.
- **Manual page breaks** — `Score.pageBreaks`, alongside the existing `Score.lineBreaks`.
- **Margins become real millimetres**, converted at the layout boundary at 96dpi. **BREAKING visually** — `margins` is documented `// in mm` but consumed as px today, so every existing score's margins grow from 15px to ~57px.
- **Mouse interaction fixes** required by multiple SVGs: coordinate conversion moves from a single `svgRef` to `e.currentTarget`; a `clientToScore` helper resolves the page by `clientY` during pointer capture; the annotation drag ghost renders into the page bucket containing its current y.
- **Two hostile print CSS rules are deleted** — `svg { width: 100% !important; height: auto !important }` and `.score-canvas { width: 100% }` (`src/index.css`), which scale the SVG and destroy the px↔page correspondence.
- `CURRENT_VERSION` moves `1.1` → `1.2` (additive, no migration step).

## Non-Goals

- Budgeting vertical space for slur arcs. Arcs overflow their row band by up to ~28px today with no term in the height budget; they keep overlapping exactly as they do now. The three dead constants at `layout.ts:205-207` document a budget that was never implemented — worth its own change, not this one.
- Per-row `<svg>` containers and row-level `React.memo`. Row viewports would clip slur arcs, and the memoization argument was withdrawn: `computeLayout` returns a fresh plan on every score change, so row memoization needs structural sharing in Pass 1 first. `pages[].rows[]` supports adding it later.
- Guaranteeing correct output above 100% print scale, or on a paper/`pageSize` mismatch. A page box larger than the sheet still fragments — but visibly and uniformly on page 1, not silently and progressively.
- Reflowing content to fill pages more evenly (widow/orphan control, page-fill justification).
- PDF generation via a library. Still the browser Print API, per spec §3.20.

## Capabilities

### New Capabilities

- `print-pagination`: page-aware row placement, the page/pageless view modes, per-page DOM emission, page furniture, and the structural page-break guarantee.

### Modified Capabilities

- `score-renderer`: `LayoutPlan` becomes page-structured; all 10 passes bucket output by page; bar numbers and every other pass read from `pages[].rows[]`.
- `score-data-model`: `Score.pageBreaks` added; `margins` becomes true millimetres; `CURRENT_VERSION` → `"1.2"`.
- `canvas-hit-testing`: coordinate conversion under multiple page SVGs — `e.currentTarget`, the `clientToScore` helper, and pointer-capture retargeting during a drag.
- `editor-state-management`: the page/pageless view mode in `UserViewState`.
- `mouse-editing`: annotation drag across a page boundary, including ghost placement.

## Impact

**Modified:** `src/renderer/layout.ts` (page math, `PageLayout`, mm conversion), all 10 renderer passes (output bucketing), `src/components/editor/ScoreCanvas.tsx` (per-page emission, pointer handling, drag ghost), `src/model/types.ts` + `constants.ts`, `src/store/useEditorStore.ts` (view mode), `src/index.css` (print rules), top bar (view toggle).

**Spec:** §3.20, §4.3 and §4.5 change, so `not-angka-editor-spec-v26.md` → `v27` per the CLAUDE.md spec-refinement workflow, with `openspec/config.yaml` and `CLAUDE.md` references updated alongside.

**Cross-change:** task 5.2 of `notangka-file-format-and-pdf-export` must be amended to drop its `break-inside: avoid` claim and shrink to chrome-hiding only. That change stays independently shippable.

**Dependencies:** none added.
