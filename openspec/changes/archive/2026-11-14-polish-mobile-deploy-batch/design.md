# Design

## Context

See `proposal.md` (Why) and the exploration doc `openspec/explore/2026-11-14-polish-mobile-deploy-batch.md` (root causes, with file and line references). This design covers only the choices that aren't obvious from the specs. These code facts shape them:

- **Melisma:**
  - `NoteLayout.slotX` / `slotWidth` are the note's **onset** tick column, shared across all parts (`layout.ts` `buildMeasureLayout`).
  - The extend pass in `lyric-renderer.tsx` draws one `<line>` per extend note over that column.
- **Header height is computed twice.**
  - `layout.ts` reserves header height from its own constants (`HEADER_KEYLINE_FONT_SCALE`, `HEADER_KEYLINE_GAP`, …).
  - `header-renderer.tsx` positions text from different ones (`KEY_TIME_BOTTOM_GAP`, `fs * 0.9`).
  - The two must move together.
- **Hydration timing:**
  - `loadScore()` runs inside the Zustand store initializer, at module load, before React mounts.
  - The autosave subscription runs on **every** store change, so `uiState`-only changes trigger it too.
- **Panels:**
  - Panel collapse lives in `uiState.leftPanelCollapsed` / `rightPanelCollapsed`, initialised to `false` in the store.
  - `hooks/use-mobile.ts` uses a 768px breakpoint, but returns `undefined` on its first render.
- **Unsaved state:** `uiState.isDirty` already exists and is maintained by `setScore` and Save/Open.
- **Print detection:** `useLayoutPlan.ts` already listens to `beforeprint` / `afterprint`.

## Goals / Non-Goals

**Goals:**
- Each item is a local change. None changes the data model or the file format.
- No layout or renderer pass changes beyond Pass 6 (header) and Pass 10 (lyrics), plus the header height term in Pass 1.

**Non-Goals:**
- Reworking the duplicated header-height math into one shared source. It's worth doing, but out of scope. This change only keeps the two in step.
- A general dialog framework or a recovery tool beyond the one dialog.

## Decisions

### D1. Melisma: compute each note's end from the next note in the part's sequence (Pass 10)

The extend pass already walks `resolveNoteSequence(score, partId, 1)`, which lists voice-1 notes in order across measures.

- A note's end x is the next entry's `slotX` when that entry is on the same row. Otherwise it is the row's right content edge (`lastMeasure.x + lastMeasure.width`), the same rule the hyphen pass uses.
- Consecutive extend notes are grouped into a run. The run is emitted as one `<line>` per row segment:
  - The first segment starts at the sung syllable's text right edge (`nl.x + measureText/2`).
  - It ends at the last extended note's end x, minus a small named gap so it stops "just before" the next syllable.

**Dotted style.** Each segment is a `<line>` with `stroke-linecap="round"` and `stroke-dasharray="0 <gap>"`. A zero-length dash with round caps draws one circular dot per period, and the dot's diameter equals the stroke width. The style uses named constants, replacing `EXTEND_LINE_THICKNESS`:

- `EXTEND_DOT_DIAMETER ≈ 1.2` (px)
- `EXTEND_DOT_GAP ≈ 4.5` (px, centre to centre)

These are starting values, tuned in the browser at 100% zoom and in a PDF.

- Because a run is one `<line>` per row, the dot pattern runs evenly across note boundaries and barlines. Drawing one line per note would restart the pattern at every note and leave uneven gaps, which is one more reason for D1's run grouping.
- No `shape-rendering="crispEdges"`, because it would turn round dots into squares.

*Alternatives rejected:*
- A dashed line, because it reads as the hyphen connectors between syllables.
- A 0.5px solid line, because it looks faint grey on screen and is still a solid rule.

*Alternative considered:* a `NoteLayout.endX` / `spanWidth` field computed in layout.

That is cleaner long-term, but it widens a shared type for a single consumer. If a second consumer appears, move it into layout then.

### D2. Header: two lines, and both height computations change together (Pass 6, Pass 1)

- `header-renderer.tsx` emits two `<text>` elements: key + meter on line 1, tempo on line 2.
- `layout.ts` header height gains a second key-line term, built from named constants.
- Spacing on line 1 uses a measured gap (canvas text measurement, as the meter-change label already does) rather than literal spaces. SVG collapses repeated spaces unless `xml:space` is set.

*Alternative considered:* `<tspan>`s inside one `<text>`. Rejected because it is harder to align line 2 under line 1 by baseline.

### D3. Recovery: `loadScore` returns a result object, and the store seeds `uiState.storageRecovery`

`loadScore(): { score: Score; recovery: StorageRecovery | null }`, where:

```
StorageRecovery = { kind: "hard" | "soft"; reason: string; raw: string }
```

On failure, `loadScore` itself writes the raw string to `<LOCALSTORAGE_KEY>-recovery`, so the backup exists before anything renders. The store initializes `uiState.storageRecovery` from the result.

**Autosave guard.** `debouncedSaveScore` returns early while `getState().uiState.storageRecovery !== null`. The check happens both when scheduling and inside the timer callback, so a timer already in flight can't write either.

**The dialog** is a Radix `AlertDialog` in `App.tsx`. It has no close button, and `onEscapeKeyDown` / `onPointerDownOutside` call `preventDefault`.

- *Download raw data* builds a `Blob` from `raw`, names it `fonata-recovery-<ISO timestamp>.json`, and downloads it the same way Save does.
- *Start a new score* calls the existing `createNewScore` with defaults, then clears `storageRecovery`.
- *Keep editing* only clears `storageRecovery`.
- After either choice, autosave runs on the next change.

The soft-failure toast is removed, because the dialog replaces it.

*Alternative considered:* opening the dialog from a module-level event emitter. Rejected because store state is already the app's single source of truth for dialogs (`newScoreDialogOpen`, `validationWarningOpen`).

### D4. Contrast: change tokens, not components, wherever possible

- Raise `--muted-foreground` to about `oklch(0.72 0 0)` in **both** `:root` and `.dark`, which hold the same values today. Check the result against `--background`, `--sidebar` and the toolbar surface, using the computed contrast in the browser.
- Replace text-dimming opacity classes (`opacity-40` / `opacity-60` on text) with `text-muted-foreground`. Opacity used for hover-reveal (`opacity-0` → `group-hover:opacity-100`) is not text dimming, and stays.
- Disabled controls: set the button variant's `disabled:opacity-50` to about `0.6`, then check that the 3:1 ratio holds. If it doesn't, use a dedicated disabled color instead of opacity.
- Raise `text-[10px]` / `text-[11px]` to `text-xs` (12px).

**UI font.** `--font-sans` currently lists `'Inter', 'Geist', 'Geist Fallback'`. None of these is loaded (`index.html` only loads EB Garamond from Google Fonts), and the list has no generic fallback. So on most computers the UI renders in the browser's default serif. `--font-mono` (`'Geist Mono'`) has the same problem, which affects the key caps in the shortcuts dialog.

- Load **Source Sans 3** (weights 400, 500, 600, which match the `font-medium` / `font-semibold` classes in use) from Google Fonts, in the same `<link>` as EB Garamond, with `display=swap`.
- `--font-sans: 'Source Sans 3', ui-sans-serif, system-ui, 'Segoe UI', sans-serif`.
- `--font-mono: ui-monospace, 'Cascadia Mono', Consolas, monospace`. No web font is needed for a few key caps.
- The score canvas is unaffected. Every renderer pass sets `fontFamily={SCORE_FONT}` explicitly, and `.score-canvas` sets `--font-score`.

*Why Source Sans 3 over Inter:* it's a humanist sans with open, slightly calligraphic shapes, so it sits more naturally beside EB Garamond, and it's very readable at 12–14px. Inter is the fallback choice if the UI should look more neutral. Swapping later only means changing this token and the font link.

### D5. Mobile: initial panel state from `matchMedia` at store creation, overflow contained by CSS

- **Panels.** The store initializer sets `leftPanelCollapsed` / `rightPanelCollapsed` from `window.matchMedia("(max-width: 767px)").matches`. This avoids the `undefined` first render of `useIsMobile()`, and the panels' flash of open-then-closed.
  - The 767px value comes from a named constant matching `use-mobile.ts`'s breakpoint.
  - This sets only the initial state. Resizing later does not force panels closed.
- **Overflow.**
  - The toolbar row gets `overflow-x-auto` with `flex-nowrap`, and its children `shrink-0`.
  - The top bar's center group changes from `absolute` centering to a normal flex item. The outer row gets `overflow-x-auto` and `min-w-0` on the flex children.
  - The editor body and canvas container get `min-w-0` so the canvas's fixed page width scrolls inside the container instead of widening the page.
- **Check:** at 375px, `document.documentElement.scrollWidth === innerWidth`.

### D6. Unsaved guard: one effect keyed on `isDirty`

A `useEffect` in `App.tsx` (or a small `useUnsavedChangesGuard(isDirty)` hook) adds a `beforeunload` listener only while `isDirty` is true. The listener calls `event.preventDefault()` and sets `returnValue = ""` for older browsers.

*Alternative considered:* always attach the listener and check state inside it. Rejected because a listener attached for no reason can disable the browser's back/forward cache on clean pages.

### D7. Print title: a dedicated `usePrintDocumentTitle(title)` hook

The hook listens to `beforeprint` / `afterprint`. On `beforeprint` it stores `document.title`, then sets it to `title.trim() || "Fonata"`. On `afterprint` it restores the stored value.

- The current title is read through a ref, so the listeners aren't re-attached on every keystroke.
- It is separate from `usePrintDetection`. That hook drives layout, and keeping the two apart keeps each single-purpose.

### D8. Deploy: Workers static assets, configured by a repo-root `wrangler.jsonc`

```jsonc
{
  "name": "fonata",
  "compatibility_date": "<deploy date>",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

The project is connected through Cloudflare's Git integration, with build command `pnpm build` and deploy command `npx wrangler deploy`. The custom domain `fonata.justquarter.com` is added on the Worker. The zone is already on Cloudflare, so no registrar change is needed.

The guide is written as `docs/deploy-cloudflare.md`. It describes concepts and the order of steps, not exact button paths, because the dashboard wording changes.

*Alternative considered:* Cloudflare Pages, which needs no config file. Kept as a fallback section in the guide.

### D9. Collapsed panel strips: icon above the expand arrow

- **Voices panel** (`voice-panel.tsx`): use lucide's `ListMusic` icon, in both the collapsed strip (above the arrow, above the part letters) and the expanded "Voices" header (before the title). This matches how the properties header already pairs an icon with its title.
- **Properties panel** (`properties-panel.tsx`): the collapsed strip gets a fixed `SlidersHorizontal` icon above its `ChevronRight`. The expanded header keeps its current icon, which changes with the selection. On the strip, an icon that changes while you edit would be noise.
- The icon and arrow share **one** button (icon on top, arrow below), so the whole area expands the panel.
- The button gets `aria-label` and `title` set to "Show voices" / "Show properties". The expanded header's collapse button gets "Hide voices" / "Hide properties".
- Icons use `text-muted-foreground`, which meets D4's contrast rule.

*Alternative considered:* separate icon and arrow buttons. Rejected because two targets in a 40px strip are easy to miss, and both would do the same thing.

## Risks / Trade-offs

- **[Dotted melisma is less conventional than a solid extender in engraving]** → Accepted on purpose, so melismas can't be mistaken for part separators. The dot size and gap are two constants, easy to retune.
- **[The UI font arrives late on a slow connection, causing a brief fallback flash]** → `display=swap` with a sans-serif fallback stack, so the flash is between two sans-serif fonts, not serif.
- **[Header grows one line, so page 1 may reflow by one row in existing scores]** → Accepted. Run the pagination and layout tests and update any snapshots on purpose.
- **[The two header-height computations drift]** → Both are changed in the same task, and a layout test asserts that the first row's top sits below the tempo baseline.
- **[The autosave guard misses a write path]** → The guard sits inside the debounce callback itself, the only writer. A test simulates hydration failure, changes `uiState`, advances timers by more than 2s, and asserts storage is unchanged.
- **[Raising muted contrast makes the hierarchy flatter]** → Hierarchy comes from size and weight. Check in the browser and adjust the single token if needed.
- **[`afterprint` never fires in some browser]** → The title stays as the score title until the next print or reload. Harmless.
- **[Safari ignores `document.title` for the PDF name]** → Not verified. No harm if it does.
- **[`beforeunload` is unreliable on mobile Safari]** → Accepted, and stated in the spec.
- **[`tsc -b` in Cloudflare's build fails on a type error]** → The guide says to run `pnpm build` locally before the first push.
- **[Scores saved on `localhost` are not visible on the new domain]** → The guide says to export `.fonata` files first.

## Migration Plan

- No data migration. Existing stored scores load as before.
- The only behaviour change on load is the failure path, which now prompts instead of silently replacing the data.
- **Rollback:** revert the change. The recovery key it may have written is inert and can stay in storage.
- **Deploy rollback:** Cloudflare keeps earlier Worker versions, and the guide notes where to roll back.
