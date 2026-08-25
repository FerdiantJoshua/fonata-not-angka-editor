# Print Pagination — Sequence Diagrams

**Status:** FINALIZED — reflects decisions 1-19 in the exploration doc. Not yet proposed as a change.
**Last updated:** 2026-08-24

Client-only SPA, so the observable "response" is the rendered canvas and the browser's print output.

## 1. Page-aware layout inside computeLayout (Pass 1)

The whole proposal is one insertion point in the existing row loop. Everything downstream is unchanged because `computeRowPositions` is additive in `rowY`.

```mermaid
sequenceDiagram
    autonumber
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts] Pass 1
    participant Pack as packMeasuresIntoRows<br/>[src/renderer/layout.ts]
    participant Page as page math<br/>[src/renderer/layout.ts] (new)
    participant Pos as computeRowPositions<br/>[src/renderer/layout.ts]
    participant Passes as Passes 2-10<br/>[src/renderer/*]

    Canvas->>Layout: computeLayout(score, A4_WIDTH, pageHeight)
    Note right of Layout: pageHeight from displaySettings.pageSize.<br/>Pageless mode (decision 12) passes one unbounded page,<br/>reproducing pre-pagination layout exactly
    Layout->>Pack: pack measures into row groups
    Pack-->>Layout: rowGroups
    Layout->>Layout: rowY = headerHeight + marginTop, currentPage = 0

    loop for each rowGroup
        Layout->>Pos: measure this row's height
        Pos-->>Layout: thisRowH
        Note right of Layout: height is rowY independent —<br/>every output is rowY plus a content offset

        alt pageHeight > 0
            Layout->>Page: fits(rowY, thisRowH, currentPage)
            Page->>Page: pageContentBottom = (currentPage + 1) * pageHeight - marginBottom
            alt row bottom exceeds pageContentBottom
                alt thisRowH > pageHeight - marginTop - marginBottom
                    Page-->>Layout: OVERSIZE — place at page top, allow overflow
                    Note right of Page: guard against an infinite loop<br/>on a row taller than a page (question D1)
                else
                    Page-->>Layout: PUSH
                    Layout->>Layout: currentPage += 1<br/>rowY = currentPage * pageHeight + marginTop
                end
            else
                Page-->>Layout: FITS, rowY unchanged
            end
        end

        Layout->>Pos: computeRowPositions(group, ..., rowY)
        Pos-->>Layout: partTops, partBaselines, barlineTop, ... (all absolute)
        Layout->>Layout: rows.push({ y: rowY, height: thisRowH, ...positions })
        Layout->>Layout: rowY += thisRowH
    end

    alt pageHeight > 0
        Layout->>Layout: canvasHeight = (currentPage + 1) * pageHeight
        Note right of Layout: full final page, not a short one
    else
        Layout->>Layout: canvasHeight = rowY + marginBottom
    end

    Layout-->>Canvas: LayoutPlan { pages: PageLayout[] each owning rows }
    Canvas->>Passes: render with the plan
    Note right of Passes: no COORDINATE changes — each pass still reads<br/>absolute y from RowLayout. Passes only bucket their<br/>output by page (decisions 8 and 13, diagram 3)
    Passes-->>Canvas: SVG elements
```

## 2. Cross-page slur — why no renderer change is needed

```mermaid
sequenceDiagram
    autonumber
    participant Slur as renderSlurs<br/>[src/renderer/slur-renderer.tsx] Pass 8
    participant Find as findNoteLayout<br/>[src/renderer/slur-renderer.tsx]
    participant Split as renderSplitSlur<br/>[src/renderer/slur-renderer.tsx]

    Slur->>Find: locate slur.startNoteId
    Find-->>Slur: { noteLayout, rowLayout: startRow }
    Slur->>Find: locate slur.endNoteId
    Find-->>Slur: { noteLayout, rowLayout: endRow }

    alt startRow.rowIndex == endRow.rowIndex
        Slur->>Slur: single dome arc
    else rows differ — INCLUDING across a page boundary
        Slur->>Split: renderSplitSlur(startNl, endNl, startRow, endRow)
        Split->>Split: start segment — arc rises to startRow's right edge
        Split->>Split: end segment — arc descends from endRow's left edge
        Split-->>Slur: two arc elements
    end

    Note over Slur,Split: A page break IS a row break. The existing<br/>rowIndex comparison already covers the geometry —<br/>Pass 8 only adds bucketing, never new arc logic.
```

## 3. Per-page grouping (decisions 8, 13, 15) — passes bucket by page, one svg per page

```mermaid
sequenceDiagram
    autonumber
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts] Pass 1
    participant Notes as renderNotes<br/>[src/renderer] Pass 2
    participant Over as renderOverlines<br/>[src/renderer] Pass 3
    participant Slur as renderSlurs<br/>[src/renderer] Pass 8
    participant Head as renderHeader / renderFooter<br/>[src/renderer] Pass 6
    participant DOM as printed and on-screen DOM

    Canvas->>Layout: computeLayout(score, pageW, pageH)
    Layout-->>Canvas: LayoutPlan { pages: PageLayout[] each owning rows }
    Note right of Layout: pageless = exactly one unbounded page,<br/>not a branch (decisions 11 and 12)

    Canvas->>Notes: renderNotes(plan, score)
    Note right of Canvas: ONE call per pass over the whole score.<br/>Calling a pass per container would be O(n squared)<br/>because resolveNote scans all rows (decision 13)
    Notes->>Notes: for each page, for each row — bucket[pageIndex].push(element)
    Note right of Notes: elements keep ABSOLUTE y —<br/>nothing is re-anchored
    Notes-->>Canvas: ReactElement[][] by page
    Notes-->>Over: MeasureOverlineData[] (flat, keyed by note — unchanged)

    Canvas->>Over: renderOverlines(overlineData, plan)
    Over-->>Canvas: ReactElement[][] by page

    Canvas->>Slur: renderSlurs(score, plan)
    loop for each slur
        alt both endpoints on the same page
            Slur->>Slur: both segments into one page bucket
        else slur crosses a PAGE boundary
            Slur->>Slur: start segment into bucket[startPage]<br/>end segment into bucket[endPage]
            Note right of Slur: renderSplitSlur already knows both rows —<br/>only the bucketing is new
        end
    end
    Slur-->>Canvas: ReactElement[][] by page

    Canvas->>Head: renderHeader(score) — page 0 only
    Canvas->>Head: renderRunningHead(score) — pages 1+ (decision 4)
    Canvas->>Head: renderFooter(score, pageIndex) — every page (decision 4)
    Note right of Head: renderFooter takes a page index<br/>instead of canvasHeight
    Head-->>Canvas: ReactElement[][] by page

    loop for each page p
        Canvas->>DOM: div (break-after page, break-inside avoid)<br/>wrapping svg viewBox "0 p*H W H" width W height H<br/>children = every bucket at index p
        Note right of Canvas: break properties go on the DIV, not the svg —<br/>svg is a replaced element (decision 16)
    end
    Note over Canvas,DOM: DOM stays O(n) — each element appears on exactly one page.<br/>Page viewport is far larger than a slur arc's ~28px<br/>overflow, so nothing clips (decisions 14 and 15).<br/>Global paint order is preserved within each page.
    DOM-->>Canvas: pointer events, mapped by getScreenCTM inverse<br/>which already yields absolute score coordinates
```

## 4. Why a structural break survives a non-100% print scale

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Print as Browser Print API
    participant Frag as CSS fragmentation engine
    participant DOM as rendered DOM

    User->>Print: print at 80 percent scale

    alt GEOMETRIC break — one tall svg (rejected)
        Print->>Frag: one svg box, height = pages * 1123 internal px
        Frag->>Frag: sheet holds 1123 / 0.8 = 1404 internal px
        Frag->>DOM: crop at internal 1404, 2808, 4212 ...
        Note right of Frag: layout padded breaks at 1123, 2246, 3369 —<br/>drift grows every sheet
        DOM-->>User: sheet 1 fine, sheet 6 mangled — silent and progressive
    else STRUCTURAL break — one svg per page (decision 15)
        Print->>Frag: N page boxes, each with break-after page
        Frag->>Frag: place each BOX on its own sheet
        Note right of Frag: scale changes how big a box looks,<br/>never which content is inside it
        Frag->>DOM: box 1 to sheet 1, box 2 to sheet 2, ...
        DOM-->>User: pages render smaller with white space below — nothing sliced
    end

    Note over Print,DOM: Honest limit — grouping-immune, not fit-immune.<br/>Above 100 percent, or on a paper/pageSize mismatch,<br/>a box exceeds the sheet and slicing returns —<br/>but uniformly and visibly on page 1, not progressively.
```

## 5. Print path — what the CSS must and must not do

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Dialog as PrintSettingsDialog<br/>[components/editor]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant CSS as print stylesheet<br/>[src/index.css]
    participant Print as Browser Print API

    User->>Dialog: choose pageSize, confirm
    Dialog->>Store: setScore(displaySettings.pageSize)
    Store-->>Canvas: score prop
    Canvas->>Canvas: computeLayout page aware — no row straddles a boundary
    Canvas->>Canvas: emit one div-wrapped svg per page (diagram 3)

    Dialog->>Print: window.print()
    Print->>CSS: apply @media print
    CSS->>CSS: DELETE svg { width 100% important, height auto important }
    Note right of CSS: at index.css:236 today — it scales the SVG<br/>and destroys the px to page correspondence.<br/>FIRST implementation task.
    CSS->>CSS: DELETE .score-canvas { width 100% }
    CSS->>CSS: ADD @page { margin 0 }
    Note right of CSS: margins live in the layout now (decision 6),<br/>so the page box must contribute none
    CSS->>CSS: force zoom to 1
    CSS->>CSS: hide top bar, toolbar, panels, dialogs
    CSS->>CSS: hide cursor, selection, active part bar (Pass 7)
    CSS->>CSS: force page view even if the user is in pageless (decision 12)

    Print->>Print: break between page div boxes
    Print-->>User: system print dialog, save as PDF
```

## 6. Page vs pageless view toggle (decision 12)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant View as View menu<br/>[components/editor/top-bar]
    participant Store as useEditorStore<br/>[src/store]
    participant Canvas as ScoreCanvas<br/>[src/components/editor]
    participant Layout as computeLayout<br/>[src/renderer/layout.ts]

    User->>View: toggle Page / Pageless
    View->>Store: setUiState(viewMode)
    Note right of Store: persisted to localStorage as UserViewState —<br/>a per-user preference, never in the .notangka file (spec 4.3)
    Store-->>Canvas: viewMode prop

    alt Page view (default)
        Canvas->>Layout: computeLayout(score, pageW, pageH)
        Layout-->>Canvas: pages[] — one per sheet, rows tiled within
        Canvas-->>User: page boundaries drawn, canvas is a true print preview
    else Pageless view (MuseScore Continuous equivalent)
        Canvas->>Layout: computeLayout(score, pageW, unbounded)
        Layout-->>Canvas: pages[] with exactly ONE page, height = content height
        Note right of Layout: same structure, same code path —<br/>no branch in any render pass
        Canvas-->>User: continuous scroll, identical to pre-pagination output
    end

    Note over User,Layout: Printing always uses page view regardless of the toggle.
```


## 7. Mouse interaction under per-page SVGs (decisions 17-19)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant PageSvg as page svg p<br/>[ScoreCanvas]
    participant Convert as clientToScore helper<br/>[ScoreCanvas] (new)
    participant Hit as hitTest / resolveAnnotationDropTarget<br/>[src/renderer/hit-testing.ts]
    participant Ghost as drag ghost<br/>[ScoreCanvas]
    participant App as App onHit / onAnnotationReanchor<br/>[src]

    Note over User,App: Discrete gesture — click, dblclick, contextmenu (no capture)
    User->>PageSvg: click
    PageSvg->>Convert: e.currentTarget CTM inverse (decision 17)
    Note right of Convert: currentTarget is always the svg that was hit —<br/>a single svgRef would point at whichever mounted last
    Convert-->>PageSvg: absolute score x, y
    PageSvg->>Hit: hitTest(x, y, plan, score)
    Hit-->>PageSvg: HitRegion
    PageSvg->>App: onHit(region, click)

    Note over User,App: Annotation drag — the only setPointerCapture user
    User->>PageSvg: pointerdown on an annotation glyph
    PageSvg->>PageSvg: setPointerCapture(pointerId)
    Note right of PageSvg: capture RETARGETS all later events to THIS svg,<br/>even when the pointer moves over another page

    loop pointermove
        User->>PageSvg: pointermove (possibly over a different page)
        PageSvg->>Convert: clientToScore(clientX, clientY)
        Convert->>Convert: pick the page svg whose bounding rect contains clientY<br/>(nearest page if between two)
        Note right of Convert: does NOT trust e.currentTarget here —<br/>during capture that is the CAPTURING page,<br/>not the page under the cursor (decision 18)
        Convert-->>PageSvg: absolute score x, y
        PageSvg->>Ghost: render into the page bucket containing curY (decision 19)
        Note right of Ghost: without this the ghost leaves page p's viewBox<br/>and vanishes mid drag
    end

    User->>PageSvg: pointerup
    PageSvg->>PageSvg: releasePointerCapture(pointerId)
    PageSvg->>Convert: clientToScore(clientX, clientY)
    Convert-->>PageSvg: absolute score x, y
    PageSvg->>Hit: resolveAnnotationDropTarget(x, y, plan, score)
    Hit-->>PageSvg: slot + band, or null
    PageSvg->>App: onAnnotationReanchor(annotationId, target)

    Note over User,App: Pages are contiguous (decision 18), so every page CTM<br/>agrees mathematically and the helper is redundant TODAY —<br/>it exists so a future visual gap cannot silently break this.
    Note over User,App: Pageless view has exactly ONE svg — today's code path unchanged.
```
