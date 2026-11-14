# Tasks

## 1. Continuous melisma lines (Pass 10, lyric-renderer)

- [x] 1.1 Pass 10 (§4.5 lyric pass): rewrite the extend-line loop in `src/renderer/lyric-renderer.tsx` per design D1. Group consecutive `extend` slots into runs. Each note's end x is the next sequence entry's `slotX` on the same row, else the row's right content edge. Emit one `<line>` per row segment, starting at the sung syllable's text right edge and ending a named gap before the next syllable. Draw each segment dotted per design D1: `stroke-linecap="round"` and `stroke-dasharray="0 <EXTEND_DOT_GAP>"` with stroke width `EXTEND_DOT_DIAMETER`. These two named constants replace `EXTEND_LINE_THICKNESS`. Verify: a new test in the lyric-renderer tests renders a 4-quarter soprano melisma over 8-eighth alto, and asserts one `<line>` spanning the full held duration with round caps and the dotted dash array.
- [x] 1.2 Pass 10: add tests for a run crossing a barline on the same row (one line) and a run crossing a row break (two lines: one to the row edge, one from the next row's first extended note). Then open `sample/Happy (Despicable Me 2).fonata` bars 22–25 in the browser. Confirm the soprano dotted lines are unbroken and evenly spaced, clearly visible at 100% zoom, and distinct from hyphens and overlines in a print-to-PDF. Tune the two dot constants if needed. Verify: `pnpm test` passes, plus screenshots of the screen view and the PDF.
- [x] 1.3 Update `fonata-spec-v33.md` §4.5 lyric-pass text to describe the per-run dotted line and the note-extent rule. Verify: the spec text matches the `lyric-renderer` delta.

## 2. Two-line score header (Pass 6 header, Pass 1 layout)

- [x] 2.1 Pass 6 (§4.5 header pass): in `src/renderer/header-renderer.tsx`, replace the single `infoLine` with two `<text>` elements per design D2. Line 1 is the key label plus the meter, separated by a measured named gap. Line 2 is `♩ = <bpm>` plus the label when present. No `|` characters. Verify: header tests assert line 1 and line 2 contents and the absence of `|`, including the null-label case.
- [x] 2.2 Pass 1 (§4.5 layout): add the second key-line term to the header height in `src/renderer/layout.ts`, using named constants that match 2.1's positions. Verify: a layout test asserts the first row's top lies below the tempo baseline. Existing pagination tests still pass, and any intentional snapshot shifts are updated.
- [x] 2.3 Update `fonata-spec-v33.md` (header description in §4.5) to show the two-line block. Verify: the spec text matches the `score-renderer` delta.

## 3. Saved-score recovery (score-persistence)

- [x] 3.1 In `src/store/useEditorStore.ts`, change `loadScore()` to return `{ score, recovery }` per design D3. On hard or soft failure, write the raw string to `<LOCALSTORAGE_KEY>-recovery` first. Seed `uiState.storageRecovery`, and remove the soft-failure toast. Verify: store tests cover success (no recovery), hard failure (demo score + `kind: "hard"` + backup key written), and soft failure (partial score + `kind: "soft"`).
- [x] 3.2 Add the autosave guard. `debouncedSaveScore` skips while `storageRecovery !== null`, checked both when scheduling and inside the timer callback. Verify: a fake-timer test sets the recovery state, changes `uiState` and `score`, advances more than 2s, and asserts the main key is unchanged. After clearing recovery, the next change is written.
- [x] 3.3 Build the recovery dialog in `src/App.tsx` (Radix `AlertDialog`, not dismissible by Escape or an outside click). Buttons: Download raw data (downloads `fonata-recovery-<timestamp>.json`, dialog stays open), Start a new score (`createNewScore` defaults, clears recovery), and Keep editing (soft failure only, clears recovery). Verify in the browser: put invalid JSON into the storage key, reload, check the dialog and both choices, and confirm the main key is untouched until a choice is made. Repeat with a schema-violating score to see three buttons.
- [x] 3.4 Update `fonata-spec-v33.md` §3.18 hydration paragraph (dialog, backup key, autosave pause, reversed "non-blocking" decision) and add a `decision-history.md` entry for the reversal. Verify: both docs match the `score-persistence` delta.

## 4. Readable UI text: font and contrast (editor-shell)

- [x] 4.0 Per design D4 (UI font), add Source Sans 3 (400/500/600, `display=swap`) to the existing Google Fonts `<link>` in `index.html`. In `src/index.css`, set `--font-sans` to `'Source Sans 3', ui-sans-serif, system-ui, 'Segoe UI', sans-serif` and `--font-mono` to `ui-monospace, 'Cascadia Mono', Consolas, monospace`. Leave `--font-score` and `SCORE_FONT` unchanged. Verify in the browser: `getComputedStyle` on the toolbar, a panel and a dialog shows the new stack and `document.fonts.check('14px "Source Sans 3"')` is true. A canvas numeral and lyric still compute to EB Garamond. A screenshot shows the sans-serif UI next to the serif score.
- [x] 4.1 In `src/index.css`, raise `--muted-foreground` to about `oklch(0.72 0 0)` in both `:root` and `.dark` per design D4. Verify: in the browser, computed contrast of muted text against the background, sidebar and toolbar surfaces is at least 4.5:1 (log the computed colors and ratio).
- [x] 4.2 In `components/editor/*` and `components/ui/button.tsx`, replace text-dimming `opacity-40` / `opacity-60` with `text-muted-foreground` (keep hover-reveal `opacity-0` patterns), raise `disabled:opacity-50` to about 0.6, and change `text-[10px]` / `text-[11px]` to `text-xs`. Verify: a grep finds no text-dimming opacity or sub-12px text classes. The browser shows disabled toolbar buttons at 3:1 or more, and a computed-size scan finds no UI text under 12px.

## 5. Shortcuts reference layout (keyboard-input)

- [x] 5.1 In `components/editor/keyboard-shortcuts-modal.tsx`, move the two "Emergency:" bindings out of "Editing" into a new "Emergency" group rendered last, full width, with a warning tint. Widen the dialog to about `max-w-5xl` with a responsive grid (1 → 2 → 3 columns). Verify in the browser: the Emergency group is last and full width, wide screens show 3 columns, and a 375px viewport shows 1 column with no horizontal scroll.
- [x] 5.2 Update `fonata-spec-v33.md` §5.3 to list the Emergency group. Verify: it matches the `keyboard-input` delta.

## 6. Narrow viewports don't break (editor-shell)

- [x] 6.1 In the `src/store/useEditorStore.ts` initializer, set `leftPanelCollapsed` / `rightPanelCollapsed` from `matchMedia` with a named breakpoint constant matching `hooks/use-mobile.ts` (design D5). Verify: a store test with a mocked `matchMedia` gives collapsed panels at mobile width and the usual state at desktop width.
- [x] 6.2 Make the toolbar (`components/editor/toolbar.tsx`) scroll sideways inside its row, turn the top bar's center group (`components/editor/top-bar.tsx`) into a normal flex item with the row scrolling, and add `min-w-0` to the editor body and canvas containers in `src/App.tsx`. Verify in the browser at 375px: `document.documentElement.scrollWidth === innerWidth`, the top-bar groups don't overlap, and the panels can still be expanded. Also check desktop width shows no regression (screenshot).
- [x] 6.3 Per design D9, add the panel icons. In `components/editor/voice-panel.tsx`, put `ListMusic` in the collapsed strip's expand button (icon above arrow) and before the "Voices" header title. In `components/editor/properties-panel.tsx`, put a fixed `SlidersHorizontal` in the collapsed strip's expand button. Give the expand buttons `aria-label`/`title` "Show voices" / "Show properties", and the collapse buttons "Hide voices" / "Hide properties". Verify in the browser: collapse both panels and confirm each strip shows icon + arrow. The properties strip icon stays the same while you change the selection. `read_page` shows the four labels.

## 7. Unsaved-changes guard (file-io)

- [x] 7.1 Add a `beforeunload` guard that is attached only while `uiState.isDirty` is true (design D6), as an effect in `src/App.tsx` or a `src/hooks/useUnsavedChangesGuard.ts` hook. Verify: a hook test asserts the listener is attached when dirty, detached when clean, and calls `preventDefault`. In the browser, reload after an edit and see the leave-page prompt, then reload after Save and see none.
- [x] 7.2 Update `fonata-spec-v33.md` §3.18 (unsaved-changes tracking) and the CLAUDE.md file map if a new hook file was added. Verify: the docs match the `file-io` delta.

## 8. PDF filename from the score title (print-export)

- [x] 8.1 Add `src/hooks/usePrintDocumentTitle.ts` per design D7. On `beforeprint` it saves `document.title` and sets it to `title.trim() || "Fonata"`. On `afterprint` it restores the saved value. Read the title through a ref, and call the hook from `src/App.tsx`. Verify: hook tests dispatch `beforeprint` / `afterprint` and assert the title is set (including the blank-title fallback) and then restored.
- [x] 8.2 Update `fonata-spec-v33.md` (print/export section) and the CLAUDE.md file map with the new hook. Verify in the browser: Export PDF and Ctrl+P both suggest `<score title>.pdf`, and the tab title returns to "Fonata" after cancelling.

## 9. Cloudflare deploy (no behaviour change)

- [x] 9.1 Add a repo-root `wrangler.jsonc` per design D8 (`assets.directory: ./dist`, `not_found_handling: single-page-application`, a current `compatibility_date`). Verify: `pnpm build` succeeds locally and `npx wrangler deploy --dry-run` accepts the config.
- [x] 9.2 Write `docs/deploy-cloudflare.md`, covering:
  - Git integration setup (build command `pnpm build`, deploy command `npx wrangler deploy`, `NODE_VERSION` if needed).
  - Adding the custom domain `fonata.justquarter.com` on the Worker.
  - Why nothing changes at Domainesia.
  - Removing a conflicting `fonata` DNS record first.
  - Exporting `localhost` scores as `.fonata` before switching.
  - Rollback through earlier Worker versions.
  - A Pages fallback.

  Verify: every command in the guide runs as written locally, or is clearly marked as a dashboard step.

## 10. Integration check

- [X] 10.1 Run `pnpm test`, `pnpm lint` and `pnpm build`, then do one browser pass through every group's behaviour at desktop width and at 375px. Verify: all three commands pass, and screenshots cover the melisma bars, header, recovery dialog, shortcuts dialog and mobile layout.
