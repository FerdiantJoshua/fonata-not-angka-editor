# Proposal

## Why

Ten small issues hurt everyday use and sharing, from broken melisma lines and a silently overwritten saved score to unreadable UI text, a phone-breaking layout and no deploy target. They ship as one batch. Exploration: `openspec/explore/2026-11-14-polish-mobile-deploy-batch.md`.

## What Changes

1. **Continuous, dotted melisma lines.** One line per extend run, covering the full held duration even when another part subdivides more finely. It is drawn as round dots so it can't pass for a separator between parts. (§4.5 Pass 10)
2. **Two-line header.** Line 1 is `Do = G    4/4`, line 2 is `♩ = 120  Moderato`. No `|` separators. (§4.5 Pass 6)
3. **Saved-score recovery dialog.** On a hard or soft load failure:
   - The raw data is backed up and autosave pauses.
   - A blocking dialog offers **Download raw data**, **Start a new score**, and **Keep editing** (soft failures only).
   - It replaces the silent fallback and the toast. (§3.18)
4. **Readable UI text.**
   - The editor UI loads a real sans-serif font (Source Sans 3) with system fallbacks. Today it asks for fonts that are never loaded, so it falls back to serif. The canvas keeps EB Garamond.
   - A brighter muted color, no opacity-dimmed text, and a 12px minimum size.
5. **Shortcuts reference.** A wider dialog with an **Emergency** group that always comes last. (§5.3)
6. **No breakage on narrow viewports.** No page-level horizontal overflow, bars scroll inside themselves, and panels start collapsed on mobile.
7. **Cloudflare deploy.** A `wrangler.jsonc` plus a guide for `fonata.justquarter.com`.
8. **Unsaved-changes guard.** Closing the tab or browser with unsaved changes shows the browser's "Leave site?" prompt. (§3.18)
9. **PDF filename = score title.** The trimmed title replaces the page title while printing (fallback `Fonata`), then the old title is restored.
10. **Collapsed panels show their icon.** Each collapsed strip shows the panel's icon above the expand arrow, with a "Show voices" / "Show properties" label. The voices header gains the same icon.

No **BREAKING** changes. No data model or file format change.

## Capabilities

### New Capabilities

- `editor-shell`: the application chrome around the canvas. Covers the UI font, text contrast, collapsed-panel identification, and narrow viewports.

### Modified Capabilities

- `lyric-renderer`: the extend line spans the run's full held duration and is dotted.
- `score-renderer`: the key/time/tempo line becomes a two-line block.
- `score-persistence`: a hydration failure shows a blocking recovery dialog, backs up the raw data and pauses autosave.
- `file-io`: unsaved changes also guard tab close and browser exit.
- `print-export`: the document title follows the score title while printing.
- `keyboard-input`: the emergency bindings get their own last group.

## Non-goals

- Touch editing or a real mobile UX.
- A custom "Leave site?" message, which browsers don't allow.
- Guarding autosaved work after a reload, where `isDirty` starts false.
- Changing the score canvas font.
- Direct PDF generation, a light theme, or CI/CD beyond Cloudflare's Git integration.

## Spec impact

- Updates `fonata-spec-v33.md` §3.18, §4.5 (Passes 6 and 10) and §5.3.
- Reverses §3.18's "soft-failure hydration is non-blocking" decision. Autosave now pauses, so a modal no longer risks the only copy.

## Impact

- **Renderer:** `lyric-renderer.tsx`, `header-renderer.tsx`, header height in `layout.ts`.
- **Store:** `useEditorStore.ts` (recovery result, autosave guard, initial panel state).
- **Shell:**
  - `src/App.tsx`
  - a new print-title hook
  - `src/index.css`
  - `index.html` (font link)
  - `components/editor/{top-bar,toolbar,voice-panel,properties-panel,keyboard-shortcuts-modal}.tsx`
- **New files:** `wrangler.jsonc`, a deploy guide. No new npm dependencies.
