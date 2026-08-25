# Exploration: Finishing `notangka-file-format-and-pdf-export` — print fixes + page settings

**Status:** Resolved — revisions applied to specs, tasks, proposal and product spec. Awaiting user approval, then handoff to an implementing agent.
**Last updated:** 2026-08-25

## What We're Exploring

Started as "finish the last 4 tasks of `notangka-file-format-and-pdf-export` (5.2, 5.3, 5.4, 7.3) now that `print-pagination` has landed."

The direction moved twice during the session and settled here:

**Final scope — two things, no new dependencies, no new change folder:**

1. **Fix print behaviour** so the whole paginated score reaches the print dialog (today only page 1 does), and so no interface chrome or editing affordance prints.
2. **Add the two missing page settings** (`pageSize`, `showBarNumbers`) to the properties panel's score section, where four of the five equivalent controls already live.

PDF export remains the browser print pipeline. No PDF library, no dedicated Page Setup dialog, no new capability.

**Directions considered and rejected:**

- *A dedicated print-settings dialog* (the original v27 design) — rejected. After pagination, page size decides where every page break falls **while editing**, so these settings govern the document on screen, not only at print time. A dialog behind the print action would misrepresent them and create a second surface writing fields the properties panel already writes.
- *A standalone Export PDF feature using jsPDF/svg2pdf* — rejected on the new dependency, and reinforced by the font finding below. The existing `proposal.md` Non-Goals already excluded a PDF library, so declining it keeps the change aligned with what was already written rather than reversing a recorded decision.
- *A separate "Page Setup" dialog* — deferred. Same reasoning as the print-settings dialog, plus the controls already exist in the panel.

## Context Gathered

### What `print-pagination` already delivered

- `ScoreCanvas.tsx:314` emits `@page { size: <pageSize>; margin: 0 }` driven by `score.displaySettings.pageSize`.
- One `<svg>` per page, wrapped in `.score-page` with `break-after: page` / `break-inside: avoid` (`ScoreCanvas.tsx:316-336`).
- `usePrintDetection()` (`ScoreCanvas.tsx:30-47`) forces `viewMode: "page"` and `zoom: 1` during print (`:87-89`).
- Pass 7 output (cursor + selection + active-part bar) bucketed per page into one `<g id="cursor">` (`ScoreCanvas.tsx:344`).
- Screen-only aids use `.screen-only`, already hidden in print (`index.css:240`).
- Verified live: `DEMO_SCORE` produces **3 pages**, total content height **3369px** (3 × 1123 A4).

### CONFIRMED BUG — only page 1 prints

**Diagnosed and the fix verified in-browser on the running dev server.**

DOM chain from `.score-page` to `body`, measured at 1280×720:

| Element | computed height | overflow | scrollHeight |
|---|---|---|---|
| `.score-page` (×3) | 1123px | visible | — |
| `.score-canvas-container.flex-1.overflow-auto` | **628px** | auto | **3369px** |
| `span.contents` | auto | visible | — |
| `div.flex.flex-1.overflow-hidden` | **628px** | **hidden** | 628px |
| `div.flex.h-screen.flex-col` | **720px** (= 100vh) | visible | 720px |
| `body` | — | — | **720px** |

Content is 3369px and the canvas container *knows* it (`scrollHeight: 3369`), but `document.body.scrollHeight` is **720**. The printable document is one viewport tall, so exactly one page comes out.

Three independent causes, all above `.score-canvas-container`:

1. `div.flex.h-screen.flex-col` — `h-screen` is `height: 100vh`; in print, `vh` resolves to the page box.
2. `div.flex.flex-1.overflow-hidden` — `overflow: hidden` clips past its 628px box.
3. `.score-canvas-container` is `flex: 1 1 0%`, so the existing print rule `height: auto !important` (`index.css:224`) **cannot work** — the flex parent assigns the height. This is why the current print CSS looks correct and does nothing.

**Fix verified.** Injecting these rules live (all-media probe, then removed cleanly):

```css
html, body                      { height: auto !important; overflow: visible !important; }
<app shell>                     { height: auto !important; display: block !important; overflow: visible !important; }
<editor body row>               { height: auto !important; display: block !important; overflow: visible !important; }
.score-canvas-container         { height: auto !important; overflow: visible !important; flex: none !important; }
```

Result: `body.scrollHeight` **720 → 4803**; all three pages laid out at y = 337 / 1460 / 2583 (exactly 1123px apart). Probe removed, restored to 720.

Two implementation notes:
- `display: block` on the two flex ancestors matters independently — flex containers fragment unreliably across pages in several engines.
- **Neither ancestor has a stable class.** The probe used Tailwind utility chains, too brittle to ship. The fix requires class hooks in `src/App.tsx:772` and `:816` — **not a CSS-only change.**

### Editing affordances are not suppressed — the CSS that appears to do it is inert

`src/index.css:233-237`:

```css
.score-cursor,
[fill="var(--score-selection)"] { display: none !important; }
```

- `.score-cursor` exists only in `components/editor/score-canvas.tsx:413` — the **orphaned** old canvas. The live `src/renderer/cursor-renderer.tsx` emits `<rect key="cursor">` with no className.
- `[fill="var(--score-selection)"]` never matches: the selection rect uses the literal `rgba(59, 130, 246, 0.12)` (`cursor-renderer.tsx:9`). The var `--score-selection` (`index.css:50`) is unused by the renderer.
- The active-part bar (`cursor-renderer.tsx:28-58`, `fill={part.color}`) was never targeted.

Cheap to fix: all three sit in one `<g id="cursor">` per page. Use a **class**, not the id — `id="cursor"` is duplicated across pages.

### Chrome-hiding holes in `index.css:206-243`

1. Toolbar *container* not hidden — only `.toolbar-btn`. `components/editor/toolbar.tsx:143` is a bare utility-class `<div>`, so an empty 44px bordered band prints.
2. Toasts uncovered — `<Toaster />` at `src/App.tsx:973`; the Radix toast viewport is not `[role="dialog"]`.
3. Popovers / context menus uncovered — they portal outside `header` and `.panel-transition`.
4. Radix dialog **overlay** is a sibling of the content; `[role="dialog"]` leaves a grey wash.
5. Annotation drag ghost (`ScoreCanvas.tsx:363`) not suppressed.

### Page settings — the controls mostly exist, and the panel is hard to reach

`components/editor/properties-panel.tsx` (`panelMode: "score"`) already writes these live to the score:

| Control | Where | Needed |
|---|---|---|
| Measures per row | `:323-328` → `score.measuresPerRow` | yes |
| Font size | `:368-372` | yes |
| Margins (4 sides, mm) | `:420-455` | yes |
| Line spacing, voice row height | `:384-403` | already there |
| **Page size** | — | **missing everywhere** |
| **Show bar numbers** | — | **missing everywhere** |

Two shape notes: `measuresPerRow` is on `Score` (`types.ts:43`), **not** in `ScoreDisplaySettings` — so the panel writes to two places. And `pageSize` / `showBarNumbers` are the only two model fields with no UI at all, which is why `print-pagination` task 9.4 had to set `pageSize` from the console.

**Discoverability gap found late.** Product spec §5 documents that the score settings panel is reachable *only* by clicking the score header, and only while no note/lyric/annotation has focus. With the dialog dropped, that becomes the sole route to every page setting. But the top bar already renders a settings gear button wired to a **no-op** (`onOpenSettings={() => {}}` at `src/App.tsx:788`; button at `components/editor/top-bar.tsx:185`). Pointing it at `setUiState({ panelMode: "score" })` closes the gap with no new UI. Captured as task 5.7.

### Font findings — now moot, retained as the record for why no PDF library

Score text uses `SCORE_FONT = "'EB Garamond', 'Libre Baskerville', 'Cambria', serif"` (`constants.ts:48`), loaded from the **Google Fonts CDN** (`index.html:11`).

Distinct glyphs `DEMO_SCORE` actually renders — 66 total, non-ASCII subset:

| Codepoint | Glyph | Use | In EB Garamond? |
|---|---|---|---|
| U+2013 | – | lyric hyphen | **yes** |
| U+2014 | — | melisma | **yes** |
| U+21B5 | ↵ | line-break marker | screen-only, never prints |
| U+2669 | ♩ | tempo marks | **no** |
| U+266E | ♮ | natural accidental | **no** |
| U+1D110 | 𝄐 | fermata | **no** — and **outside the BMP** |

Method: `document.fonts.check` is unreliable per-family, so this was measured by width. U+2013/U+2014 render at different widths under `"EB Garamond"` vs generic `serif` (22 vs 20, 38 vs 40) — they come from EB Garamond. U+2669/U+266E/U+1D110 render at **identical** widths under both — they fall back to the same system font either way.

Consequence had a PDF library been adopted: a vector PDF embedding only EB Garamond would render the natural sign, fermata and tempo note as tofu, and U+1D110 needs surrogate-pair handling that jsPDF's TTF subsetting has historically fumbled. A second bundled music font or glyph-to-path conversion would have been mandatory, not optional. **This is a supporting reason the browser print pipeline remains the right v1 choice** — the browser does per-glyph fallback for free.

## Open Questions

*None blocking.* Two items deliberately accepted rather than resolved:

- **Undo pollution.** Live-preview writes push one zundo entry per keystroke into a `limit: 100` history with no throttle or `handleSet` (`useEditorStore.ts:183-187`). Pre-existing — the properties panel already behaves this way for font size, margins and measures-per-row. Adding two more controls does not change the character of the problem. Left alone deliberately; worth its own change if it ever bites.
- **Duplicate SVG ids across pages** (`#cursor`, `#notes`, `#header`). Pre-existing from `print-pagination`; invalid HTML, and CLAUDE.md mistake #8 already leans on `#notes` for test scoping. Out of scope here — the only obligation carried into this change is that new selectors must not depend on id uniqueness.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Is the `print-pagination` dependency cleared? | Yes | 35/35 complete; `@page`, per-page SVGs, print detection and row integrity all landed and verified. |
| 2 | Does the print stylesheet still need `@page` / `break-inside`? | No | Owned by `print-pagination` and delivered in `ScoreCanvas.tsx:314-336`. Re-declaring would double-declare page geometry. |
| 3 | How to suppress cursor / selection / active-part bar? | A stable **class** on the per-page `<g id="cursor">` | Ids are duplicated across pages; the existing fill-value selector is proven inert. One class covers all three plus the drag ghost. |
| 4 | Root cause of "only page 1 prints"? | `h-screen` (100vh) + `overflow: hidden` on the two flex ancestors; the existing `height: auto` rule is defeated by `flex: 1 1 0%` | Measured live: `body.scrollHeight` 720 vs content 3369. Fix verified: 720 → 4803, all 3 pages placed. |
| 5 | Can the print fix be CSS-only? | **No** | The two offending ancestors have no stable class. Requires hooks at `src/App.tsx:772` and `:816`. |
| 6 | Build a real PDF exporter? | **No** | New dependency, and EB Garamond lacks three required music glyphs so a vector path needs a second font or glyph-to-path work. `proposal.md` Non-Goals already excluded a PDF library — declining keeps the change aligned rather than reversing a recorded decision. |
| 7 | Print-settings dialog, Page Setup dialog, or the properties panel? | **Properties panel** | After pagination these settings govern the document on screen, not only at print time. Four of five controls already live there; a dialog would create a second surface writing the same fields. |
| 8 | Does this need a new OpenSpec change? | **No — revise in place** | No genuinely distinct new capability appears. `print-export` already scopes exactly this work, and its stated Purpose already covers where settings are adjusted. Matches CLAUDE.md spec-refinement rule 1. |
| 9 | Does the product spec change? | **Yes — v27 → v28** | §3.20 mandated the print-settings dialog verbatim. Dropping it is a product-spec change, so CLAUDE.md spec-refinement rule 2 applies. |
| 10 | Is the score settings panel reachable enough to be the only home for page settings? | No — wire the existing no-op gear button | §5 says it is reachable only via the score header, and only when nothing else has focus. The button already exists and does nothing (`App.tsx:788`). |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Task 5.4's existing CSS looks implemented but is inert — easy to mark done by reading rather than testing | **High** | Mitigated: the task now says explicitly "verify by actually printing, not by reading the stylesheet", and instructs deleting the two dead rules |
| An implementer treats 5.2 as chrome-only (per the now-superseded `print-pagination` 0.2 amendment) and the missing-pages bug survives | **High** | Mitigated: 5.2 re-amended in place, with the measurement, the root cause and an explicit "not a CSS-only change" warning |
| Browser print dialog (scale, paper, headers) sits outside editor control — output is not fully deterministic | Medium | **Accepted for v1** and now stated explicitly as a requirement in the delta spec and §3.20, rather than left implied |
| Page settings become unreachable in practice if the gear button is not wired | Medium | Mitigated: task 5.7 |
| Duplicate SVG ids across pages | Medium | Pre-existing, out of scope; new selectors must avoid depending on id uniqueness |
| Live-preview writes flood a `limit: 100` undo history | Low–Medium | Pre-existing and accepted; see Open Questions |
| Stale line references throughout tasks.md after pagination's edits (`src/App.tsx:666`, `:670`; actual print handler is `:779`) | Low | Corrected in the rewritten tasks, with "locate by symbol, not line" noted |
| Print-preview pixel capture may be unavailable to the implementing agent's browser tooling | Medium | Task 7.3 now names the structural-verification fallback and requires it be recorded explicitly |

## Revisions Applied

| File | Change |
|---|---|
| `specs/print-export/spec.md` | Rewritten. Requirement "Page geometry follows the score's print settings" removed (owned by `print-pagination`, now referenced in Purpose instead). "Print settings dialog" replaced by "Page settings are edited in the score properties panel" + a reachability requirement. New requirements: "The application shell releases its screen layout for print", "Printing is reachable from the toolbar", "Final page geometry is subject to the browser's print dialog". Chrome-suppression requirement expanded to name containers, overlays, toasts, popovers and the drag ghost. |
| `tasks.md` | 5.2 rewritten (shell release, root cause, measurements, "not CSS-only", re-amendment note). 5.3 new (chrome holes). 5.4 rewritten (affordance suppression + delete dead rules + verify-by-printing). 5.5 new (`pageSize` / `showBarNumbers` in the panel). 5.6 new (toolbar print action). 5.7 new (wire the gear button). 7.3 rewritten with the structural-verification fallback. |
| `proposal.md` | "What Changes" PDF bullet rewritten; `print-export` capability description rewritten; "New UI" and "Modified" impact lines updated; "Spec" line amended for v27 → v28. |
| `not-angka-editor-spec-v27.md` → `v28.md` | `git mv`; `Version: 0.28`; footer refreshed. §3.20 rewritten: dialog superseded by the properties panel, print reachable from toolbar and File menu, the browser-print-dialog limitation stated as accepted, the shell-release requirement added, and panel reachability noted. |
| `openspec/config.yaml`, `CLAUDE.md` | v27 → v28 references updated (3 + 1 occurrences). |

## Next Steps

1. User reviews and approves the revisions.
2. Hand `openspec/changes/notangka-file-format-and-pdf-export/tasks.md` §5 and §7.3 to an implementing agent.
3. On completion, archive the change.
