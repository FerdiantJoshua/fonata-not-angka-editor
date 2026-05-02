## Why

M1 is the foundation milestone: before any interaction or editing can be built, the canonical TypeScript data model and a working SVG renderer must exist. Right now, the codebase has only a UI prototype with divergent types (resolved in spec v0.4) and no correct rendering logic for overlines, beat alignment, or score layout. Everything from M2 onward depends on this being solid.

## What Changes

- **New**: Canonical TypeScript data model (`Score`, `Voice`, `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `ScoreDisplaySettings`, `UserViewState`) aligned with spec §4.3 — replacing the prototype types in `app/page.tsx`.
- **New**: SVG score renderer (`score-canvas.tsx`) implementing the full rendering pipeline: layout engine (with beat-column alignment), note renderer, overline renderer (beam grouping algorithm), barline renderer, score header. No interaction in M1 — renderer is a pure function with a hardcoded demo score.
- **New**: Overline/beam-grouping algorithm — the dedicated spec required by §7.6 / §2.2.1, covering primary overlines per beat group, partial secondary overlines for mixed-duration beats, triple overlines for 32nd notes, and tuplet-bracket interaction.
- **New**: Vite scaffold — migrate from the Next.js 16.2 prototype to Vite + React 19 (spec §7.9 resolved).
- **Modified**: `score-canvas.tsx` — complete rewrite aligned to new data model and rendering pipeline. Prototype version is discarded.

## Capabilities

### New Capabilities

- `score-data-model`: The canonical TypeScript interfaces for all score data (Score, Voice, Measure, Note, Slur, Annotation, LyricLine, ScoreDisplaySettings, UserViewState). Single source of truth for all subsequent milestones.
- `score-renderer`: The SVG rendering pipeline — layout engine, note renderer, overline renderer, barline renderer, score header. Pure function: `(Score, EditorState?) → SVG`. Hardcoded demo score used for M1 verification.
- `overline-algorithm`: The beam-grouping / overline-drawing algorithm. Covers: beat-boundary grouping, primary overlines per group, partial secondary overlines for mixed durations, 32nd triple-overline stacking, tuplet-bracket placement above overlines.

### Modified Capabilities

*(none — no existing spec files yet)*

## Impact

- `app/page.tsx` — prototype types replaced by canonical model; demo score updated to use new types.
- `components/editor/score-canvas.tsx` — full rewrite.
- Project scaffold — Next.js → Vite migration (affects `package.json`, config files, `app/` → `src/` directory structure).
- No other components touched in M1 (toolbar, panels, etc. are UI shell, not part of the renderer).

## Non-Goals

- No keyboard interaction, cursor, or note input (M2).
- No slur/tie rendering (M3).
- No lyrics (M4).
- No dynamics/annotation rendering (M5).
- No multi-voice editing logic (M6).
- No import/export (M8).
- The demo score is hardcoded — no localStorage or file I/O.
