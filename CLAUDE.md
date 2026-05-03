# Not Angka Editor — Claude Context

## Project Overview

A keyboard-first, web-based editor for **not angka** (solmisasi) — the Indonesian music notation system that uses numerals 1–7 instead of staff notation. Target users: choir directors, arrangers, music teachers.

The primary goal of v1 is a **print-ready, WYSIWYG score editor**. Audio playback is v2. The current codebase is a UI baseline prototype — the data model and rendering are still under development.

## Tech Stack (Actual)

| Layer | In use |
|---|---|
| Framework | **Vite** + React 19 (target). Current prototype scaffold is Next.js 16.2 — Vite migration pending before M1. |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| UI components | Radix UI (shadcn/ui convention) — see `components/ui/` |
| Score rendering | Custom SVG renderer — `components/editor/score-canvas.tsx` |
| State | React `useState` for now (Zustand + zundo planned) |
| Dev | `pnpm` — run `pnpm dev` to start (Next.js until Vite migration) |

> **Pending migration:** The UI baseline prototype runs on Next.js 16.2. Decision made (spec §7.9 resolved) to migrate to Vite before M1 implementation begins.

## Key Files

```
app/page.tsx                          — main editor shell, demo score data, all type definitions
components/editor/
  score-canvas.tsx                    — SVG score renderer (pure function, layout + draw)
  toolbar.tsx                         — duration/pitch/articulation toolbar
  top-bar.tsx                         — menubar, filename, export button
  voice-panel.tsx                     — left panel: voice list, visibility, reorder
  properties-panel.tsx                — right panel: note properties / score settings
  keyboard-shortcuts-modal.tsx        — ? overlay
  new-score-dialog.tsx                — new score setup dialog
not-angka-editor-spec-v7.md           — product specification (source of truth)
openspec/                             — OpenSpec change management directory
```

## Working Principles

- **Spec is source of truth.** Before implementing anything, check alignment with `not-angka-editor-spec-v7.md`.
- **No implementation without spec.** If a feature isn't in the spec, add it as an open question first, discuss with user, then implement.
- **Score canvas is a pure SVG renderer.** It takes props and renders SVG — no internal state for score data. All score state lives in `app/page.tsx` (for now) or eventually in a Zustand store.
- **WYSIWYG.** The canvas must render identically in print mode.
- **Do not run the app to verify.** The dev environment may not be set up. Use TypeScript types and code reading instead.

## Data Model Status

The current `app/page.tsx` types are a prototype. The definitive data model is in the spec §4.3. There are known divergences — tracked in spec §7.x open questions. Do not treat `page.tsx` types as the canonical model.

## Known Issues (as of last session)

- `properties-panel.tsx`: Select.Item with empty value causes crash on note click (line ~626 in the version from the session — may have been partially patched).
- Beat alignment across voices is not yet correctly implemented in the renderer.
- Dynamic spacing for notes with many modifiers (accent + overline + octave dots stacking) is not yet correctly implemented.

## Out of Scope for v1

Audio playback, Mode B (two voices per row), hairpin graphics, cloud sync, mobile/touch, MIDI import. See spec §6.

## Spec Writing Guidelines

When editing or creating specification documents (`*-spec-*.md`, algorithm specs, etc.):

- **Never remove existing scenarios** unless the scenario is clearly obsolete or you have strong, documented reasoning. If a requirement changes, update the scenario to reflect the new behaviour rather than deleting it.
- **Preserve verbosity level.** The existing level of detail in a spec is intentional. Do not compress multi-sentence explanations into single lines, and do not expand terse bullet points into paragraphs. Match the surrounding prose style exactly.
- **Use bullet points** for multi-part conditions or outcomes. Do not concatenate separate conditions or actions onto a single line with semicolons.
- **Specs are human-readable documents.** Write for a reviewer who has not seen the code. Terms must be defined or referenced before use. Avoid unexplained jargon.
- **Read the full existing spec before making any changes.** Partial rewrites that silently contradict or remove established decisions are worse than no changes at all.
