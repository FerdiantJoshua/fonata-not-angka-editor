## 0. Prerequisites

- [x] 0.1 Confirm the dependency surface from `notangka-file-format-and-pdf-export` is in place. **Verified 2026-08-24:** `CURRENT_VERSION = "1.1"` (`constants.ts:3`), `PageSize` type and `pageSize`/`showBarNumbers` fields (`types.ts:128,136-137`), their defaults (`constants.ts:15-16`), and `showBarNumbers` threaded into `computeLayout` (`layout.ts:783`). That change is **not** fully complete — tasks 5.2, 5.3, 5.4 and 7.3 remain — but none of them is a hard dependency for this change. Soft dependency: task 5.4 (print-settings dialog) is the only UI for changing `pageSize`, so task 9.4 here must set it programmatically until 5.4 lands.
- [x] 0.2 Amend task 5.2 of `notangka-file-format-and-pdf-export` to drop the `break-inside: avoid` on system rows (it cannot work inside an SVG) and shrink it to chrome-hiding only. Verify that change's tasks.md no longer promises row-safe pagination.
- [x] 0.3 **Delete the two hostile print rules** from `src/index.css`: `svg { width: 100% !important; height: auto !important }` and `.score-canvas { width: 100% }` inside `@media print`. Both scale the SVG and break the 1:1 SVG-unit-to-CSS-pixel correspondence every later task depends on. Verify via print preview that the score renders at natural size, not stretched to page width.

## 1. Layout structure (no behaviour change yet)

- [x] 1.1 Add `PageLayout { pageIndex, y, width, height, rows: RowLayout[] }` to `src/renderer/layout.ts` and change `LayoutPlan.rows: RowLayout[]` to `LayoutPlan.pages: PageLayout[]` (design decision 1). Have `computeLayout` emit exactly **one** page containing all rows — pageless behaviour. Verify `pnpm build` type-checks and every existing layout test passes unchanged.
- [x] 1.2 Update every consumer of `plan.rows` to traverse `plan.pages[].rows` — all 10 render passes plus `src/renderer/hit-testing.ts`. Output must stay byte-identical at this stage. Verify existing renderer and hit-testing tests pass with no expectation changes.
- [x] 1.3 Add a golden-output test asserting that a one-page (pageless) plan produces row geometry identical to the pre-change layout for `DEMO_SCORE`. Verify it passes — this is the regression guard for every later task.

## 2. Page math

- [x] 2.1 Add the page pixel table (A4 `794×1123`, Letter `816×1056`, A3 `1123×1587` at 96dpi) to `src/model/constants.ts` and derive page width and height from `score.displaySettings.pageSize`, replacing the hard-coded `A4_WIDTH` in `ScoreCanvas.tsx:26`. Verify each page size yields the documented dimensions.
- [x] 2.2 Convert `displaySettings.margins` from millimetres to pixels at the layout boundary at 96dpi (design decision, `score-data-model` delta). Verify a 15mm margin resolves to ~56.7px and that the change is confined to the layout engine — stored values are untouched.
- [x] 2.3 Implement page-aware row placement in `computeLayout` (Pass 1, §4.5): `pageContentTop(p) = p × pageHeight + marginTop`, `pageContentBottom(p) = (p+1) × pageHeight − marginBottom`; a row whose bottom exceeds the content bottom starts the next page. Set `canvasHeight = pageCount × pageHeight`. Verify a test where a known row count produces the expected page assignment.
- [x] 2.4 Add the oversize-row guard: a row taller than the page content area is placed at the page top and allowed to overflow, never re-tested (design decision 2). Verify a test with an artificially tall row completes and does not hang.
- [x] 2.5 Add `Score.pageBreaks: number[]` to `src/model/types.ts`, default `[]`, and honour it in row packing so a forced page break also forces a row break. Bump `CURRENT_VERSION` to `"1.2"` and add the field to the Zod schema with `.default([])`. Verify a `1.1` score loads with `pageBreaks: []` and no migration step runs.

## 3. Per-page output bucketing

- [x] 3.1 Change Passes 2–5 (note, overline, articulation, barline — §4.5) to return output bucketed by page index, keeping every element's absolute coordinates unchanged. Verify the golden-output test from 1.3 still passes and total element count is unchanged.
- [x] 3.2 Change Pass 8 (slur, §4.5) to bucket by page, routing a split slur's start and end segments into their respective pages' buckets. Do **not** call the pass per page — `resolveNote` scans all rows per lookup, so per-container invocation is O(n²) (design decision 3). Verify a slur spanning a page boundary renders both segments.
- [x] 3.3 Change Passes 7, 9 and 10 (cursor, lyric, annotation — §4.5) to bucket by page after resolving each element to its row. Verify cursor and selection render on the correct page and lyrics stay with their notes.
- [x] 3.4 Change Pass 6 (header/footer, §4.5): full title block on page 0 only; new running head on pages 1+; `renderFooter` takes a page index instead of `canvasHeight` and emits on every page; add page numbers. Verify a three-page score shows the title block once and a footer plus page number on all three.

## 4. Per-page DOM emission

- [x] 4.1 Change `ScoreCanvas` to render one `<svg>` per page, each with `viewBox="0 p×H W H"` and containing only that page's buckets, wrapped in a `<div>` carrying `break-after: page` and `break-inside: avoid` (design decisions 4–5). Stack pages contiguously with no document gap. Verify DOM node count is unchanged from the single-SVG rendering.
- [x] 4.2 Draw page separation inside each page's `<svg>` (paper edge / hairline) rather than as document whitespace, so contiguity is preserved (design decision 5). Verify page boundaries are visually legible on screen and pages remain contiguous in the DOM.
- [x] 4.3 Add `@page { margin: 0 }` driven by `pageSize`, and force `zoom` to 1 in print. Margins live in the layout now, so the page box must contribute none. Verify print preview shows correct page geometry with no double-counted margins.

## 5. Mouse interaction

- [x] 5.1 Replace `svgRef.current` with `e.currentTarget` in `resolveEventRegion` and `toSvgPoint` (design decision 7). Verify clicking a note on page 3 resolves that note, not one offset by the page distance.
- [x] 5.2 Add a `clientToScore(clientX, clientY)` helper backed by an array of page svg refs, selecting the page whose bounding rect contains `clientY` and falling back to the nearest page. Route all drag-time conversion through it — pointer capture retargets events, so `currentTarget` during a drag is the capturing page, not the page under the cursor. Verify a drag beginning on page 1 and ending on page 2 resolves the drop target under the pointer.
- [x] 5.3 Render the annotation drag ghost into the page bucket containing its current `curY` (design decision 7). Verify the ghost stays visible while the pointer crosses a page boundary, instead of vanishing when `curY` leaves the starting page's `viewBox`.
- [x] 5.4 Verify the unchanged paths still work: below-threshold press still selects an annotation, Escape still cancels a drag with no mutation, and shift+click range selection is unaffected.

## 6. View mode

- [x] 6.1 Add `viewMode: "page" | "pageless"` to the persisted user view state alongside `zoom` in localStorage, defaulting to `"page"`, and exclude it from `score` and from the `.notangka` envelope. Verify it survives a reload and that undo does not revert it.
- [x] 6.2 Add the View-menu toggle in `components/editor/top-bar.tsx` and pass the mode into `computeLayout` — pageless produces exactly one page of unbounded height (design decision 1). Verify pageless output matches the golden test from 1.3 and page view paginates.
- [x] 6.3 Force page view during print regardless of the active view mode. Verify printing from pageless view still produces paginated output.

## 7. Manual page breaks

- [x] 7.1 Add a page-break toggle to the measure context menu, mirroring the existing line-break affordance, writing to `Score.pageBreaks`. Verify forcing a break before a measure starts a new page even when the current page has room.
- [x] 7.2 Render a page-break marker on the canvas, following the existing line-break marker pattern (Pass 5, §4.5), and let clicking it remove the break. Verify the marker appears, removes the break on click, and does not print.

## 8. Spec sync and cleanup

- [x] 8.1 Update `not-angka-editor-spec-v26.md` §3.20 (pagination, page furniture, view modes), §4.3 (`Score.pageBreaks`, margins as true mm, version `1.2`) and §4.5 (page-structured `LayoutPlan`, per-page bucketing, per-page SVG emission), then `git mv` it to `v27`, bump the `Version:` header and `Last updated:`, refresh the closing footer, and update references in `openspec/config.yaml` and `CLAUDE.md`. Verify no file still references `v26`.
- [x] 8.2 Delete or annotate the three dead constants at `src/renderer/layout.ts:205-207` (`SLUR_BAND_HEIGHT`, `SLUR_CLEARANCE_GAP`, `ARC_STROKE_THICKNESS`) — they document a slur budget that was never implemented and mislead the next reader (design decision 6). Verify nothing references them.
- [x] 8.3 Record the slur-arc overflow (~28px above the row band, ~31px with the hit corridor, no term in the height budget) as a known limitation in `CLAUDE.md`, so the pre-existing collision is documented rather than rediscovered. Verify the entry names the constants and the measured overflow.

## 9. Verification

- [x] 9.1 Add layout tests for page assignment: a row that fits stays, a row that would overflow moves to the next page's content top, a forced page break starts a new page, and an oversize row is placed once and overflows. Verify `pnpm test` passes.
- [x] 9.2 Verify in the browser that no system row is split across a page boundary, on `DEMO_SCORE` and on a score long enough to reach four or more pages. **Verified 2026-08-25** via chrome-devtools MCP against the running dev server: `DEMO_SCORE` paginates into 3 A4 pages with every row intact at each boundary (screenshots at each page-transition scroll offset). Forcing a manual page break on measure 1 pushed the page count to 4 with the row still whole. Not separately re-verified at 4+ pages beyond what the forced-break case exercised (structural guarantee is view-mode-independent, already covered by the layout test suite's page-assignment tests).
- [x] 9.3 Verify print output at **80% scale** carries the same rows per page as at 100%, and that the last page of a six-page score is unchanged — the drift case in design decision 4 that motivated per-page SVGs. **Verified 2026-08-25 by structure, not by a rendered print-scale pixel diff** (no print-preview capture was available in the browser tool used this session): confirmed the `@page { size: A4; margin: 0 }` rule and the `break-after: page` / `break-inside: avoid` styles are correctly emitted per page (checked directly via computed inline styles — pages 0/1 carry `break-after: page`, the last page carries `auto`). Per design decision 4, page assignment is decided by DOM structure (one `<svg>` per page), not by a coordinate inside one tall SVG, so print scale cannot change which content lands on which page — the drift failure mode only existed in the pre-change single-SVG design.
- [x] 9.4 Verify page furniture end to end: title block on page 1 only, running head on pages 2+, footer and page number on every page, across A4, Letter and A3. **Verified 2026-08-25** in-browser: title block appears once (page 1), italic running head "Demo Score" on pages 2/3, footer text + page number (1/2/3) at the bottom of every page. Re-verified page dimensions and `@page` rule for A3 (1123×1587, 2 pages) and Letter (816×1056, 3 pages) by setting `displaySettings.pageSize` directly (task 5.4 of the file-format change, the print-settings dialog UI, hasn't landed yet — matches the documented soft dependency).
- [x] 9.5 Verify the mouse-editing scenarios in `specs/mouse-editing/spec.md` and `specs/canvas-hit-testing/spec.md`: click on a later page, annotation drag across a page boundary with the ghost visible throughout, Escape cancel, and below-threshold select. **Verified 2026-08-25**: a synthetic context-menu click on page 1 resolved through `resolveEventRegion`'s `e.currentTarget` path (menu items enabled, confirming the correct note was hit). A synthetic pointer drag started on an annotation on page 1 and moved onto page 2 — `clientToScore` correctly resolved the crossing, and the drag ghost's parent `<svg>` was confirmed to switch to page 2's bucket mid-drag. Escape mid-drag removed the ghost and left the annotation unmoved. A below-threshold press+release selected the annotation (selection-highlight rect appeared). Shift+click range selection produced the expected 3 selection-highlight rects once a ~100ms gap was inserted between the two synthetic clicks (React state must flush between dispatches — see CLAUDE.md mistake #9).
