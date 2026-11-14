# Exploration: Polish, mobile & deploy batch (items 1–10)

**Status:** Complete. Handed off to change `openspec/changes/polish-mobile-deploy-batch/`.
**Last updated:** 2026-11-14

Sequence diagrams: [2026-11-14-polish-mobile-deploy-batch-sequence-diagram.md](2026-11-14-polish-mobile-deploy-batch-sequence-diagram.md)

## What We're Exploring

Ten adjustments:

1. **Melisma line splits.** A lyric extend (`_`) line breaks into pieces. Repro: lyric extends only on Soprano (4 quarters), Alto has 8 eighths. See `sample/Happy (Despicable Me 2).fonata`, bars 22–25.
2. **Key / time / tempo header.** The single line looks clumped and is hard to read.
3. **Broken localStorage.** Show a recovery dialog: dump the data for debugging, or reset to a new score.
4. **Dark-theme contrast.** Grey / thin / disabled text (title, voices, disabled controls) is hard to read.
5. **Help dialog.** Make it wider. Move the emergency shortcuts to their own group, at the very bottom.
6. **Mobile.** It must not *break* on a phone. A nice phone UX is not the goal yet.
7. **Cloudflare deploy.** Deploy to `fonata.justquarter.com`. The domain is registered at Domainesia, but DNS is already on Cloudflare.
8. **Unsaved-changes guard.** Warn before tab close or browser exit while the score has unsaved changes.
9. **PDF filename.** Print-to-PDF always suggests `Fonata.pdf` (from the tab title). Use the score title for the print, then put the tab title back.
10. **Collapsed panel icons.** A collapsed side panel shows only an arrow. Show the panel's icon with the arrow. The voices panel has no icon at all yet.

Follow-ups on earlier items: the melisma line style (item 1) and a sans-serif UI font (item 4).

## Context Gathered

### Blast radius per item

| # | Item | Size | Touches |
|---|---|---|---|
| 1 | Melisma line | Small | `src/renderer/lyric-renderer.tsx` (extend-line pass only) |
| 2 | Header layout | Small (+ layout height) | `src/renderer/header-renderer.tsx`, header height in `layout.ts` |
| 3 | Storage recovery | Medium | `src/store/useEditorStore.ts` (`loadScore`, autosave), new dialog, `uiState` flag |
| 4 | Contrast | Small, but touches many files | `src/index.css` tokens, opacity / tiny-text classes in `components/editor/*` |
| 5 | Help dialog | Small | `components/editor/keyboard-shortcuts-modal.tsx` |
| 6 | Mobile | Small–medium | `top-bar.tsx`, `toolbar.tsx`, `voice-panel.tsx`, `properties-panel.tsx`, `src/App.tsx` |
| 7 | Deploy | Config + guide | new `wrangler.jsonc`, a deploy guide doc |
| 8 | Unsaved guard | Small | `src/App.tsx` (or a small hook) reading `uiState.isDirty` |
| 9 | PDF filename | Small | `beforeprint` / `afterprint` handlers (same events as `src/hooks/useLayoutPlan.ts`) |

### 1. Melisma line: root cause

`lyric-renderer.tsx:289-290` draws one line **per extend note**, and the line only covers that note's own **tick slot**:

```
startX = entry.nl.slotX
endX   = entry.nl.slotX + entry.nl.slotWidth
```

- A tick slot is a column shared by every part, with one column per onset tick. It is built in `layout.ts:1035-1047`.
- When Alto has eighths, a Soprano quarter starts in a slot that is only one eighth wide.
- So each extend line covers half its note, and the line looks split.

```
alto    | 1  2 | 3  4 | 5  6 | 7  8 |   slot columns (one per eighth onset)
sopran  | 1    | 2    | 3    | 4    |
                ____   ____   ____     today: each line covers 1 of 2 columns
Hap-     _____________________         wanted: one line for the whole run
```

This is general. It happens whenever any other part subdivides more finely than the lyric part.

### 2. Header today

`header-renderer.tsx:189-208` builds one string:

```
Do = G  |  4/4  |  ♩= 120 Moderato
```

The `|` separators look like barlines in a numeral score. That is part of why it reads as clumped.

Options looked at:

```
A) two stacked lines           B) one line, tempo on the right
+--------------------------+   +--------------------------------+
| Do = G    4/4            |   | Do = G   4/4      ♩= 120 Mod. |
| ♩ = 120  Moderato        |   |                                |
+--------------------------+   +--------------------------------+

C) Western style: tempo above the first measure
+--------------------------+
| Do = G   4/4             |
| ♩= 120 Moderato          |   <- above bar 1
| | 1 2 3 4 | ...          |
+--------------------------+
```

- **A** matches most Indonesian hymnals (KJ style). It costs one extra header line.
- **B** keeps the current height.
- **C** overlaps with `tempoChange` annotations.

**A was chosen.**

### 3. localStorage: a hard failure silently loses the data today

`useEditorStore.ts:34-56` `loadScore()`:

- On a **hard failure** it returns `DEMO_SCORE` and shows nothing.
- On a **soft failure** it loads the score and shows a destructive toast.

The autosave subscription (`useEditorStore.ts:221`) fires on **every** store change, cursor moves and `uiState` changes included. About 2 seconds after any interaction, the demo score overwrites the broken data. The data the user wants to dump for debugging is gone before they can ask for it.

`loadScore()` runs at module init, before React renders. So it cannot open a dialog itself. It has to hand back a "recovery needed" result, and a `uiState` flag then opens the dialog.

### 4. Contrast

The base token mostly passes on its own:

- `--muted-foreground: oklch(0.6 0 0)` on `--background: oklch(0.12 ...)` is roughly 5:1.

What actually makes text hard to read is the styling stacked on top of the token:

| Pattern | Count in `components/editor` + `button.tsx` + `App.tsx` |
|---|---|
| `opacity-60` | 3 |
| `opacity-40` | 2 |
| `opacity-50` / `disabled:opacity-50` | 2 |
| `text-[10px]` / `text-[11px]` | 4 |

Opacity 0.4–0.6 on top of muted text drops the contrast to roughly 2:1.

`:root` and `.dark` in `src/index.css` hold the **same dark values**, so both blocks need the change.

### 5. Help dialog

- `keyboard-shortcuts-modal.tsx:175` uses `max-w-2xl` with a fixed 2-column grid.
- The two "Emergency:" shortcuts (lines 129–130) sit inside the "Editing" group.

### 6. Mobile: why it breaks

| Problem | Cause |
|---|---|
| Page wider than the screen, so the browser zooms out | `toolbar.tsx:166` is a single `h-11` row that never wraps or shrinks |
| Top bars overlap | `top-bar.tsx:165` middle group is `absolute left-1/2 -translate-x-1/2`, so it overlaps the side groups on narrow screens |
| Panels take more than 100% of the width | Voice panel (`w-48`) and properties panel are both open by default |

`hooks/use-mobile.ts` already exists. The viewport meta tag is already correct.

### 7. Deploy facts

- `pnpm build` runs `tsc -b && vite build` and outputs to `dist/`. It is a static SPA with no router and no server code.
- The `justquarter.com` zone is already on Cloudflare (nameservers at Domainesia point to Cloudflare). **Nothing changes at Domainesia.**
- Scores are saved in browser storage, which is tied to the site address. Work saved on `localhost` will not show up on the new domain. Export it as `.fonata` and reopen it there.

### 8. Unsaved-changes guard

- `uiState.isDirty` already exists. Score edits set it to true (`useEditorStore.ts:163`). Save and Open clear it (`App.tsx:90,123,142`).
- A `beforeunload` listener that calls `preventDefault()` while dirty makes the browser show its own generic "Leave site?" prompt. The text cannot be customised in modern browsers.
- The browser only shows the prompt if the user has interacted with the page at least once ("sticky activation"). That's fine for an editor.
- On mobile Safari, `beforeunload` is unreliable. Best effort only.
- `isDirty` starts **false** after a reload, even when the restored score came from autosave and was never saved to a file. After a reload, the guard only covers edits made since that reload.

### 9. PDF filename: feasible

- Export PDF calls `window.print()` (`App.tsx:964`). Ctrl+P goes through the browser directly.
- Chrome, Edge and Firefox take the suggested PDF filename from `document.title` **at the moment the print dialog opens**.
- Swapping the title in a `beforeprint` handler and restoring it in `afterprint` covers both the button and Ctrl+P.
- `useLayoutPlan.ts` already listens to these two events for print detection. The title swap can live next to that code, or in its own small hook.
- Browsers replace illegal filename characters (`/ \ : * ? " < > |`) on their own. An empty title falls back to `Fonata`.
- Safari's behaviour is not verified.

## Open Questions

None.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | How to fix the split melisma line | Draw **one line per extend run**: from the end of the syllable text to the start of the part's next note after the run (the run's full duration). Split only at row/page breaks, like the hyphen logic. Crossing barlines is fine. Drawn **dotted** (round dots, about 1.2px, about 4.5px apart), replacing the earlier 0.5px solid idea. | Doesn't depend on how other parts subdivide. No structural line is dotted, so it can't be mistaken for a part separator. Dashed was rejected because it reads as hyphens, and 0.5px solid looks faint grey on screen. |
| 2 | Header layout | **Option A**: line 1 `Do = G    4/4`, line 2 `♩ = 120  Moderato`. No `\|` separators. The header gets one line taller. | User choice. Matches KJ-style hymnals. |
| 3a | Hard failure on load | Before anything else, copy the raw string to a backup key (`<LOCALSTORAGE_KEY>-recovery`), **pause autosave**, then open a blocking dialog with **Download raw data** and **Start a new score**. | Stops the silent overwrite. Reset stays undoable through the backup key. |
| 3b | Soft failure on load | Same dialog, plus a third button: **Keep editing** (loads the partly valid score, autosave resumes). Replaces the toast. | User choice. |
| 3c | Download raw data behaviour | Saves the exact raw string as a `.json` file. The dialog **stays open** afterwards, so the user can download first and then choose. | Downloading is never a dead end. |
| 4 | Contrast fix | Raise `--muted-foreground` to about `oklch(0.72)` in both blocks. Stop using opacity to dim text. Disabled controls at about 0.6. Minimum text size 12px. | Fixes the real cause: stacked opacity, not the token alone. |
| 5 | Help dialog | Width about `max-w-5xl`, 3 columns on wide screens. New **Emergency** group, always last, full width, warning tint. | User request. |
| 6 | Mobile bar | "Doesn't break": toolbar and top bar scroll sideways inside themselves (`overflow-x-auto`, `min-w-0`). The top bar's middle group becomes a normal flex item (or hides below `sm`). Both panels start **collapsed** when `useIsMobile()` is true. The canvas scrolls inside its own container. | Smallest change that removes page-level overflow. |
| 7 | Deploy route | **Workers static assets + Git integration**, with `wrangler.jsonc` (`assets.directory: ./dist`, `not_found_handling: single-page-application`). Custom domain via Worker → Domains & Routes. Cloudflare Pages is a fallback that needs no config file. Write the guide as a doc in the repo. | Cloudflare's current recommended path. The zone is already on Cloudflare. |
| 8 | Unsaved guard | Add a `beforeunload` listener while `uiState.isDirty` is true. It uses the browser's generic prompt. Remove it when clean. | User request. `isDirty` already exists. |
| 9 | PDF filename | In `beforeprint`, set `document.title` to the score title. In `afterprint`, restore the previous title. | Covers the button and Ctrl+P. |
| 9b | PDF title format | **Just `score.title`** (trimmed). Falls back to `Fonata` when empty. No subtitle or arranger. | User choice. |
| 4b | UI font | Editor UI only: load **Source Sans 3** and end the font list with system sans-serif. Also fix `--font-mono` the same way. The score canvas keeps EB Garamond. | Root cause: `--font-sans` lists Inter/Geist, which are never loaded, and it has no generic fallback, so the UI renders in the browser's default serif. Source Sans 3 is a humanist sans that sits well beside Garamond. (Claude's pick: the user asked for a "similar-looking" sans-serif. Inter is the swap-in alternative.) |
| 10 | Collapsed panel icons | Icon above the arrow in one expand button, with a "Show voices" / "Show properties" label. Voices uses `ListMusic`, also added to its expanded header. Properties uses a fixed `SlidersHorizontal` on the strip. | Makes each strip say what it opens. A fixed icon on the strip avoids it changing while you edit. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Item 2 option A adds a header line, so row/page packing on page 1 shifts. Existing scores may reflow by one row. | Low | Accepted. Recheck pagination tests. |
| Item 3: dialog state has to cross from module init into React (`loadScore` runs before render). | Low | Design: `loadScore` returns `{ score, recovery }` and the store seeds a `uiState` flag. |
| Item 3: autosave must stay paused until the user chooses, including the 2s debounce already in flight. | Medium | Design: autosave checks a `recoveryPending` guard. |
| Item 4: contrast change touches many components, so there may be visual regressions in places not checked. | Low | Check in the browser at the end. |
| Item 6: mobile check is limited to "no page-level horizontal overflow" at 375px. Touch editing is untested and out of v1 scope. | Low | Accepted. |
| Item 7: Cloudflare dashboard labels change often, so the guide may drift. | Low | Guide names concepts, not exact button paths. |
| Item 7: `tsc -b` runs in CI, so any type error fails the deploy. | Low | Run `pnpm build` locally before the first push. |
| Item 8: `isDirty` is false after a reload, so autosaved but unexported work is not guarded after a reload. | Low | Accepted. autosave still holds the work. |
| Item 8: `beforeunload` is unreliable on mobile Safari. | Low | Accepted. Best effort. |
| Item 9: Safari may not use `document.title` for the PDF name. | Low | Unverified. Harmless if it doesn't. |
| Item 9: if `afterprint` never fires (rare browser quirk), the tab title stays as the score title. | Low | Harmless. It's restored on the next print or reload. |

## Next Steps

1. Done: 9b answered (just the title).
2. Run `/opsx:propose` to turn items 1–6, 8 and 9 into a change. Item 7 (deploy) can ride in the same change as one config file plus a guide doc, or go in its own small change.
3. The spec version bump follows the usual rule when the spec text is updated.
