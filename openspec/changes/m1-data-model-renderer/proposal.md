## Why

M1 is the foundation milestone: before any interaction or editing can be built, the canonical TypeScript data model and a working SVG renderer must exist. Right now, the codebase has only a UI prototype with divergent types and no correct rendering logic for overlines, beat alignment, or score layout. Everything from M2 onward depends on this being solid.

## What Changes

- **New**: Canonical TypeScript data model (`Score`, `Part`, `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `ScoreDisplaySettings`, `UserViewState`, `KeySignature`, `TonicMode`) aligned with spec §4.3.
- **Breaking**: `Voice` renamed to `Part` throughout. `Score.voices[]` → `Score.parts[]`. `Slur.voiceId` → `Slur.partId`. `Annotation.voiceId` → `Annotation.partId`. Aligns with MusicXML terminology.
- **Breaking**: `Score.key: string` replaced by `Score.keySignature: KeySignature` + `Score.tonicMode: TonicMode`. Bidirectional display-name ↔ KeySignature mapping exported as constants.
- **New**: `Note.voice: number` (1-based, default 1) — enables S1/S2 splits within a Part without creating a new Part row.
- **New**: `Note.tuplet` expanded from `"triplet" | "quintuplet"` to `"duplet" | "triplet" | "quadruplet" | "quintuplet" | "sextuplet" | "septuplet"`, with `ratio: { actual, normal }` field. Keyboard shortcuts: `Ctrl+2`–`Ctrl+7`.
- **New**: Dynamic measure division — per-measure `division = lcm(60, ...tuplet_denominators)` replaces hardcoded `BEAT_RESOLUTION = 32`. Each note gets a `tickOffset` (ticks from measure start). `BeatColumn` renamed to `TickSlot`.
- **New**: SVG score renderer implementing the full pipeline: layout engine (TickSlot grid), note renderer, overline renderer (beam grouping), barline renderer, score header. Pure function. Hardcoded demo score for M1 verification.
- **New**: Overline/beam-grouping algorithm — primary overlines per beat group, partial secondary overlines for mixed-duration beats, triple overlines for 32nd notes, tuplet bracket interaction.
- **Modified**: Overline stacking is **top-down** — Level 1 (primary) is topmost (furthest from numeral); higher levels sit progressively closer to the numeral.
- **Modified**: Tuplet overlines are always a single connected beam, ignoring beat boundaries. A septuplet spanning 3 beats has one unbroken overline.
- **Modified**: Accidentals rendered as **slash lines over the numeral** (`/` = sharp, `\` = flat, `♮` text for natural) — not as `#`/`b` symbols beside the numeral.
- **Modified**: Dotted notes occupy **two tick slots** — the note slot and a separate dot slot (width = augmentation duration). The dot `<circle>` renders in the dot slot, not adjacent to the numeral.
- **Modified**: Score header and inline key change labels are **modality-aware** (`Do=C`, `La=A`, `Sol=G`, etc.) via `formatKeyLabel(keySignature, tonicMode)`.
- **Modified**: Demo score requirements raised — 3 tied pairs, 3 text annotations, 3 dynamics, 4 tuplet groups (triplet×1 beat, triplet×>2 beats, quintuplet×1 beat, septuplet×3 beats).
- **Modified**: `score-canvas.tsx` — complete rewrite aligned to new data model and pipeline. Prototype version discarded.
- **New**: Vite scaffold — migrate from the Next.js 16.2 prototype to Vite + React 19 (spec §7.9 resolved).

## Capabilities

### New Capabilities

- `score-data-model`: Canonical TypeScript interfaces for all score data. Single source of truth for all subsequent milestones. Includes `Part` (formerly `Voice`), `KeySignature`, `TonicMode`, bidirectional key mapping, `Note.voice`, expanded tuplet types with `ratio`.
- `score-renderer`: SVG rendering pipeline — layout engine (TickSlot grid with dynamic division), note renderer (slash accidentals, dotted two-slot), overline renderer (top-down stacking, tuplet-always-connected), barline renderer, modality-aware score header. Pure function: `(Score, DisplaySettings, zoom) → SVG`.
- `overline-algorithm`: Beam-grouping algorithm. Rule 1: normal notes grouped by tickOffset beat boundary. Rule 2: tuplet notes always form one connected group. Top-down stacking formula. `MeasureOverlineData[]` input with per-measure `division`.

### Modified Capabilities

*(none — no existing implementation yet)*

## Impact

- `app/page.tsx` → `src/App.tsx` (Vite migration): prototype types replaced by canonical model; demo score updated.
- `components/editor/score-canvas.tsx` → `src/components/editor/ScoreCanvas.tsx`: full rewrite.
- New: `src/model/types.ts`, `src/model/constants.ts`, `src/model/key-mapping.ts`, `src/model/demo-score.ts`, `src/model/index.ts`.
- New: `src/renderer/layout.ts`, `src/renderer/note-renderer.ts`, `src/renderer/overline-renderer.ts`, `src/renderer/barline-renderer.ts`, `src/renderer/header-renderer.ts`.
- Project scaffold: Next.js → Vite (`package.json`, config files, `app/` → `src/`).
- No other components touched in M1 (toolbar, panels, etc. are UI shell).

## Non-Goals

- No keyboard interaction, cursor, or note input (M2).
- No slur/tie rendering (M3).
- No lyrics (M4).
- No dynamics/annotation rendering (M5).
- No multi-voice editing logic (M6).
- No import/export (M8).
- The demo score is hardcoded — no localStorage or file I/O.
- No accidental style toggle (slash vs. `#`/`b`) — that is a future milestone config.
- No `tonicMode` values other than `"do"` and `"la"` rendered — others reserved.
