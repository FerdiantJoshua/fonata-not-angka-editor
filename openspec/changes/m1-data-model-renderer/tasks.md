## 1. Vite Migration

- [ ] 1.1 Scaffold a new Vite + React 19 + TypeScript project in the repo root (`pnpm create vite@latest . --template react-ts`), resolving any file conflicts by keeping existing `components/`, `public/`, and config files
- [ ] 1.2 Install and configure Tailwind CSS v4 using `@tailwindcss/vite` plugin (not PostCSS). Update `vite.config.ts` accordingly. Verify `pnpm dev` starts without errors.
- [ ] 1.3 Move `app/page.tsx` shell structure into `src/App.tsx` (keep the UI shell — panels, toolbar, top-bar imports). Move `app/globals.css` into `src/`. Update `src/main.tsx` entry point.
- [ ] 1.4 Delete Next.js-specific files: `next.config.mjs`, `next-env.d.ts`, `app/layout.tsx`, `app/theme-provider.tsx` (if unused outside Next.js). Verify zero `"next/"` imports remain.
- [ ] 1.5 Confirm `pnpm build` produces a static bundle in `dist/` with no errors.

## 2. Canonical Data Model

- [ ] 2.1 Create `src/model/types.ts` with all canonical interfaces and type aliases from `specs/score-data-model/spec.md`: `Score`, `Part` (not `Voice`), `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `Syllable`, `ScoreDisplaySettings`, `UserViewState`, `KeySignature`, `TonicMode`, and all union types (`Duration`, `Accidental`, `ArticulationMark`, etc.). Note uses `parts: Part[]`, `keySignature: KeySignature`, `tonicMode: TonicMode`, `Note.voice: number`, and expanded tuplet type with `ratio`.
- [ ] 2.2 Create `src/model/index.ts` that re-exports everything from `src/model/types.ts`. This is the only import path for score types in the rest of the codebase. No `Voice` export leaks through.
- [ ] 2.3 Create `src/model/constants.ts` with: `CURRENT_VERSION = "1.0"`, `DEFAULT_DIVISION = 60` (replaces `BEAT_RESOLUTION = 32`), `DEFAULT_DISPLAY_SETTINGS: ScoreDisplaySettings`, and `OVERLINE_COUNT: Record<Duration, number>` (whole/half/quarter = 0, eighth = 1, sixteenth = 2, thirtysecond = 3).
- [ ] 2.4 Create `src/model/key-mapping.ts` with bidirectional key name lookup: `KEY_SIGNATURE_TO_NAME` (13 entries, KeySignature → display name) and `NAME_TO_KEY_SIGNATURE` (display name → KeySignature). Export pure helper functions `keySignatureToName(ks: KeySignature): string` and `nameToKeySignature(name: string): KeySignature`.
- [ ] 2.5 Delete the prototype type definitions from `src/App.tsx`. Update all imports that referenced the old types to use `src/model`. Verify TypeScript compiles cleanly (`pnpm tsc --noEmit`) with zero errors.

## 3. Demo Score

- [ ] 3.1 Create `src/model/demo-score.ts` with `DEMO_SCORE: Score`. Use `parts` (not `voices`), `keySignature: KeySignature`, `tonicMode: TonicMode`. Include at least two parts (Soprano and Alto). Set `version: "1.0"` and all `displaySettings` defaults.
- [ ] 3.2 Populate demo score with all required feature coverage from `specs/score-data-model/spec.md §Demo score`: all six durations, dotted notes, all three octave levels, all three accidentals, all three articulations, all four barline types, at least three tied note pairs, at least one key change annotation, at least three text annotations, at least three dynamic annotations, mixed-duration beat groups (dotted eighth + sixteenth), and four tuplet groups: (a) triplet on one beat, (b) triplet spanning >2 beats, (c) quintuplet on one beat, (d) septuplet spanning 3 beats. Each tuplet group must have `position: "start"`, `"middle"` (if applicable), `"end"` and correct `ratio` field.
- [ ] 3.3 Verify `DEMO_SCORE` compiles without TypeScript errors. Confirm all `Note.id` values are unique UUIDs. Confirm `DEMO_SCORE.voices` does not exist.

## 4. Layout Engine (Renderer Pass 1)

- [ ] 4.1 Create `src/renderer/layout.ts`. Implement `computeLayout(score: Score): LayoutPlan`. Define `LayoutPlan`, `RowLayout`, `MeasureLayout`, `TickSlot` interfaces (as specified in `specs/score-renderer/spec.md §Layout engine`).
- [ ] 4.2 Implement `computeDivision(notes: Note[]): number` — returns `lcm(DEFAULT_DIVISION, ...tuplet_ratio_denominators)` where each denominator is `note.tuplet.ratio.actual` for all tuplet notes in the measure. Use a standard GCD-based LCM implementation.
- [ ] 4.3 Implement `computeTickOffset(note: Note, precedingNotes: Note[], division: number): number` — computes a note's tick position: non-tuplet uses `4 × division / denominator(duration)`; tuplet uses `base_ticks × ratio.normal / ratio.actual`; dotted adds `base_ticks` to get the dot slot offset.
- [ ] 4.4 Build TickSlot array per measure: collect all distinct `tickOffset` values from all parts (voice 1 only for M1), add dot tickOffsets for dotted notes, sort ascending, compute slot widths (`base_note_width + accidental_extra`; natural uses `font_size × 0.4`, sharp/flat use 0; dot slot uses `font_size × 0.35`), accumulate x-offsets left to right.
- [ ] 4.5 Implement measure row assignment using `score.measuresPerRow` as target, respecting `score.lineBreaks` for forced breaks.
- [ ] 4.6 Write a unit-testable pure function `assertTickAlignment(plan: LayoutPlan)` that checks: for any two parts in the same measure, notes with the same `tickOffset` share the same x position. Use this as a smoke test on the demo score layout.

## 5. Note Renderer (Renderer Pass 2)

- [ ] 5.1 Create `src/renderer/note-renderer.ts`. Implement `renderNotes(plan: LayoutPlan, score: Score): { elements: React.ReactElement[], measureData: MeasureOverlineData[] }`. Define `NoteLayout` and `MeasureOverlineData` interfaces. (`MeasureOverlineData[]` is the contract for the overline pass.)
- [ ] 5.2 Implement numeral rendering: SVG `<text>` for degrees 1–7 and `0` for rests. Use EB Garamond font loaded via Google Fonts in `index.html`. Apply `fontSize` from `displaySettings`.
- [ ] 5.3 Implement octave dot rendering: `<circle>` elements above (octave > 0) and below (octave < 0) the numeral. Two-dot layout for octave ±2 (side-by-side, centered on numeral).
- [ ] 5.4 Implement accidental rendering as slash lines over the numeral: `<line>` for sharp (bottom-left to top-right of numeral bounding box) and flat (top-left to bottom-right). `stroke: #1a1a1a, stroke-width: 1.5, stroke-linecap: "round"`. Natural uses `<text>` `♮` centered above the numeral (fontSize × 0.65). No `<text>` `#` or `b` characters.
- [ ] 5.5 Implement augmentation dot for dotted notes: `<circle>` radius 2px, fill `#1a1a1a`, centered in the dot tick slot's x-range (NOT adjacent to the numeral glyph). x-center = `dot_slot_x + dot_slot_width / 2`. y-center = `note_baseline_y − 2`.
- [ ] 5.6 Implement articulation rendering: accent (`>` text), staccato (circle dot), fermata (`𝄐` text). Stack upward with consistent spacing when multiple articulations appear.
- [ ] 5.7 Implement tie arc rendering: cubic Bézier `<path>` from right edge of tied note to left edge of the following note. Arc control points: mid-x of the span, `baseline_y + 6` (bulges downward). Stroke `#1a1a1a`, stroke-width 1. Handle ties across barlines.

## 6. Overline Renderer (Renderer Pass 3)

- [ ] 6.1 Create `src/renderer/overline-renderer.ts`. Implement `renderOverlines(data: MeasureOverlineData[]): React.ReactElement[]`. Input is `MeasureOverlineData[]` from the note renderer pass. Output: SVG `<line>` elements for all overlines and tuplet brackets.
- [ ] 6.2 Implement beat-group formation with two rules: **Rule 1** (non-tuplet notes) — group by `tickOffset` beat boundary where `beat_ticks = division` for simple meter and `3 × division / 2` for compound meter. **Rule 2** (tuplet notes, `tuplet !== null`) — all notes sharing a tuplet sequence (start→middle→end) form one group regardless of beat boundaries. Rule 2 takes priority.
- [ ] 6.3 Implement top-down overline stacking formula: `level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)` where `bottom_gap = 3`, `strokeWidth = 1.5`, `interGap = 2`. Level 1 has smallest y (topmost); level `maxLevel` has largest y (closest to numeral).
- [ ] 6.4 Implement primary overline drawing (level 1): for each beam group, one `<line>` spanning from left edge of first note slot to right edge of last note slot, at level-1 y. Stroke `#1a1a1a`, stroke-width 1.5, linecap butt.
- [ ] 6.5 Implement secondary overline drawing (levels 2+): for each level L ≥ 2, find contiguous sub-spans of notes with `overlineCount >= L` and draw a shorter `<line>` per sub-span at level-L y.
- [ ] 6.6 Implement tuplet bracket rendering: for each tuplet group, draw bracket at `level1_y − 4`. Bracket: horizontal line from first note center to last note center with short vertical descenders. Numeral (`2` through `7`) centered above bracket. Stroke `#1a1a1a`, stroke-width 1. Draw AFTER all overline levels.
- [ ] 6.7 Smoke test: verify dotted-eighth + sixteenth → level-1 topmost, level-2 below; triplet across beat boundary → single connected primary; 32nd note alone → three overlines with level 1 topmost.

## 7. Barline & Header Renderers (Passes 4 and 5)

- [ ] 7.1 Create `src/renderer/barline-renderer.ts`. Implement `renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[]`. Draw vertical lines for each barline type spanning all visible part rows. Include bar number boxes at start of each system row.
- [ ] 7.2 Implement double barline (two thin lines), final barline (thin + thick), repeat open/close (thick line + dots). All strokes `#1a1a1a`.
- [ ] 7.3 Create `src/renderer/header-renderer.ts`. Implement `renderHeader(score: Score, canvasWidth: number): React.ReactElement[]`. Render title (centered, bold), subtitle (centered), lyricist (left), composer + composerLabel (right), arranger (right, below composer). Footer at bottom of last page.
- [ ] 7.4 Implement `formatKeyLabel(ks: KeySignature, tonicMode: TonicMode): string` as a pure function. For `"do"`: return `"Do = <major_tonic>"`. For `"la"`: compute relative minor and return `"La = <minor_tonic>"`. Other modes fall back to `"do"` behavior. Use this function for both the header key+time+tempo line and the inline key change labels.
- [ ] 7.5 Implement inline key change annotation: for each measure with `keyChange !== null`, render `(<modeLabel> = <tonic>)` in italic above the measure start (font size `fontSize × 0.75`), computed via `formatKeyLabel`.

## 8. ScoreCanvas Assembly

- [ ] 8.1 Create `src/components/editor/ScoreCanvas.tsx` (replaces `components/editor/score-canvas.tsx`). Define `ScoreCanvasProps` with `score`, `displaySettings`, `zoom`, `selectedNoteId`, `cursorPosition` (uses `partId`, not `voiceId`), `onNoteClick` (uses `partId`).
- [ ] 8.2 Wire all passes in order: layout → noteRenderer → overlineRenderer → barlineRenderer → headerRenderer. Place each pass output into a named `<g>` element: `<g id="notes">`, `<g id="overlines">`, `<g id="barlines">`, `<g id="header">`.
- [ ] 8.3 Apply `zoom` via SVG `viewBox` or a wrapping `<g transform="scale(zoom)">`. The outer `<svg>` width/height responds to its container.
- [ ] 8.4 Wire `DEMO_SCORE` into `src/App.tsx` as the initial score state. Pass `DEFAULT_DISPLAY_SETTINGS` and `zoom: 1.0` to `ScoreCanvas`. `onNoteClick` is a no-op in M1.
- [ ] 8.5 Run `pnpm dev`, load the app in browser, and do a visual spot-check:
  - [ ] Title/header rendered and positioned correctly
  - [ ] Header key line uses correct modality (`Do = C` or `La = A`)
  - [ ] All six note durations visible and distinguishable
  - [ ] Octave dots above and below numerals
  - [ ] Sharp renders as `/` line over numeral (no `#` text beside it)
  - [ ] Flat renders as `\` line over numeral (no `b` text beside it)
  - [ ] Natural renders as `♮` above numeral
  - [ ] Dotted note: augmentation dot appears in its own slot, not beside the numeral
  - [ ] Overlines are black, grouped per beat, level 1 is always topmost
  - [ ] Partial secondary overlines for dotted-eighth + sixteenth (level 2 below level 1)
  - [ ] Triplet across beat boundary has single connected primary overline
  - [ ] Septuplet has one connected beam with bracket showing `7`
  - [ ] Tick slots align across Soprano and Alto parts
  - [ ] Barlines span all part rows
  - [ ] Bar number boxes at start of each system row
  - [ ] Double and final barlines rendered correctly
  - [ ] Inline key change label uses correct `<modeLabel> = <tonic>` format
  - [ ] No `Voice`, `voiceId`, `beatSlot`, or `BeatColumn` references remain in runtime code
