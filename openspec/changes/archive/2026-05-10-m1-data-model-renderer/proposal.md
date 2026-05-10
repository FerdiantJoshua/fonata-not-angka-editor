## Why

M1 is the foundation milestone: before any interaction or editing can be built, the canonical TypeScript data model and a working SVG renderer must exist. Right now, the codebase has only a UI prototype with divergent types and no correct rendering logic for overlines, beat alignment, or score layout. Everything from M2 onward depends on this being solid.

## What Changes

- **New**: Canonical TypeScript data model (`Score`, `Part`, `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `ScoreDisplaySettings`, `UserViewState`, `KeySignature`, `TonicMode`) aligned with spec §4.3.
- **Breaking**: `Voice` renamed to `Part` throughout. `Score.voices[]` → `Score.parts[]`. `Slur.voiceId` → `Slur.partId`. `Annotation.voiceId` → `Annotation.partId`. Aligns with MusicXML terminology.
- **Breaking**: `Score.key: string` replaced by `Score.keySignature: KeySignature` + `Score.tonicMode: TonicMode`. Bidirectional display-name ↔ KeySignature mapping exported as constants.
- **New**: `Note.voice: number` (1-based, default 1) — enables S1/S2 splits within a Part without creating a new Part row.
- **Breaking**: `Note.dotted: boolean` removed. The data model has no "dotted note" concept at all — a `type: "dot"` Note is fully independent, with its own `duration` field. The dot extends the preceding note by exactly the dot's own duration; there is no formula tying the dot's duration to the preceding note. `Note.type` union extended to `"note" | "rest" | "dot"`. Keyboard `.` inserts a dot note carrying the **currently-active duration** (just like `1`–`7`). Invalid positions: at position 0 of a measure, or immediately after a rest — both rejected by editor input guards. **Dot-after-dot is allowed** to support double-dotted notes and to represent musical half/whole durations (see next bullet). Standard "dotted note" patterns are recognized only by the MusicXML serializer.
- **Breaking**: `"whole"` and `"half"` are restricted to **tuplet-only** use in the data model. The `Duration` type still contains all six values, but a runtime invariant requires `Note.duration ∈ { "whole", "half" }` only when `Note.tuplet !== null`. Not angka has no whole-note or half-note glyph; non-tuplet whole/half musical durations are stored as `[note quarter, dot quarter, ...]` runs (half = `[quarter, dot quarter]`; whole = `[quarter, 3× dot quarter]`). Half/whole *rests* expand to a sequence of quarter rests (`[rest quarter, rest quarter]` / `[rest quarter × 4]`) — never `[rest, dot, ...]` because dot-after-rest is forbidden. The editor accepts `Shift+1` (whole) and `Shift+2` (half) input keystrokes; outside a tuplet, it expands them atomically before storage; inside a tuplet (after the user applies a tuplet modifier to an expanded run), the editor coalesces each `[quarter, dot quarter]` pair back into a single `Note` with `duration: "half"`. The renderer treats `whole` and `half` identically to `quarter` (numeral, no overline, no special glyph) — the tuplet bracket is the only visual signal. **MusicXML export uses single-dot-max collapse**: emit `<note>` with at most one `<dot/>`; double-dotted (or higher) patterns become tied chains.
- **Breaking**: `Note.tuplet.type` enum (`"duplet" | "triplet" | ...`) removed. Only `ratio: { actual, normal }` and `position` remain. The bracket numeral displayed above the group = `ratio.actual`. A septuplet across 3 beats uses `{ actual: 7, normal: 6 }`. Keyboard shortcuts: `Ctrl+2`–`Ctrl+7` set `ratio.actual`.
- **New**: Dynamic measure division — per-measure `division = lcm(120, ...tuplet_denominators)` replaces hardcoded `BEAT_RESOLUTION = 32`. `DEFAULT_DIVISION = 120` (2³×3×5) natively covers 32nds, triplets, and quintuplets without LCM adjustment. Each note gets a `tickOffset` (ticks from measure start, computed in layout pass). `BeatColumn` renamed to `TickSlot`.
- **New**: SVG score renderer implementing a 5-pass pipeline with explicit data contracts: (1) layout → `LayoutPlan`, (2) note draw → `ReactElement[]` + `MeasureOverlineData[]`, (3) overline → `ReactElement[]`, (4) barline → `ReactElement[]`, (5) header → `ReactElement[]`. Pure function. Hardcoded demo score for M1 verification.
- **New**: `LayoutPlan` is a **single shared plan for all parts**. `RowLayout.partTops: Record<partId, number>` maps each part to its absolute SVG y-position. No separate LayoutPlan per part.
- **New**: Row packing — `measuresPerRow` is a **maximum** with two distinct row-closing triggers: (1) hard cap (count == measuresPerRow) closes the row *before* appending the next measure (no pop needed); (2) width overflow (count < measuresPerRow but `sum(minWidth) > maxRowWidth`) is detected after appending and uses pop-last-and-retry. A single measure too wide to fit anywhere is emitted as its own row regardless. Lyric widths are factored into TickSlot widths during the layout pass (Pass 1).
- **New**: Overline/beam-grouping algorithm — primary overlines per beat group, partial secondary overlines for mixed-duration beats, triple overlines for 32nd notes, tuplet bracket interaction.
- **Modified**: Overline stacking is **top-down** — Level 1 (primary) is topmost (furthest from numeral); higher levels sit progressively closer to the numeral.
- **Modified**: Tuplet overlines are always a single connected beam, ignoring beat boundaries. A septuplet spanning 3 beats has one unbroken overline.
- **Modified**: Accidentals rendered as **slash lines over the numeral** (`/` = sharp, `\` = flat, `♮` text for natural) — not as `#`/`b` symbols beside the numeral.
- **Modified**: Each `type: "dot"` Note occupies its own TickSlot, alongside the preceding note's slot. The dot `<circle>` renders in the dot slot, not adjacent to the numeral. The slot's musical width derives from the dot's own `duration` (no formula). Dot notes can carry a syllable (commonly `-` or `_` but any text is valid); the dot's slot widens to fit the syllable using the same `max(slotMin, lyric_width)` formula as note slots.
- **Modified**: Score header and inline key change labels are **modality-aware** (`Do=C`, `La=A`, `Sol=G`, etc.) via `formatKeyLabel(keySignature, tonicMode)`.
- **Modified**: Demo score requirements raised — 3 tied pairs, 3 text annotations, 3 dynamics, 4 tuplet groups (triplet×1 beat, triplet×>2 beats, quintuplet×1 beat, septuplet×3 beats `{actual:7,normal:6}`).
- **Modified**: `score-canvas.tsx` — complete rewrite aligned to new data model and pipeline. Prototype version discarded.
- **New**: Vite scaffold — migrate from the Next.js 16.2 prototype to Vite + React 19 (spec §7.9 resolved).

## Capabilities

### New Capabilities

- `score-data-model`: Canonical TypeScript interfaces for all score data. Single source of truth for all subsequent milestones. Includes `Part` (formerly `Voice`), `KeySignature`, `TonicMode`, bidirectional key mapping, `Note.voice`, ratio-only tuplet (no type enum), `Note.type: "note" | "rest" | "dot"` (dot is a fully independent note with its own duration; no "dotted note" concept exists at the data layer; `Note.dotted` removed; dot-after-dot allowed for double-dotting and for half/whole representation; standard dot-pattern recognition only happens during MusicXML conversion). `Duration` retains all six values but with a **tuplet-only carve-out**: `"whole"` and `"half"` are valid only when `Note.tuplet !== null`. Non-tuplet whole/half musical durations expand to quarter-plus-dots runs at the data layer; non-tuplet whole/half rests expand to sequences of quarter rests.
- `score-renderer`: SVG 5-pass rendering pipeline with explicit data contracts. Layout engine: TickSlot grid with dynamic division (DEFAULT_DIVISION=120), single shared LayoutPlan with partTops, row packing with overflow detection, lyric width factored into Pass 1. Note renderer: slash accidentals, dot note as circle in own slot. Barline renderer. Modality-aware header. Pure function: `(Score, canvasWidth) → SVG`.
- `overline-algorithm`: Beam-grouping algorithm. Rule 1: normal notes grouped by tickOffset beat boundary (tickOffset pre-computed by layout pass). Rule 2: tuplet notes always form one connected group. Top-down stacking formula. `MeasureOverlineData[]` input with per-measure `division`. Dot notes (`type:"dot"`) follow the same duration-to-overlineCount mapping as all other notes and participate in beam groups when their `overlineCount > 0`.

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
