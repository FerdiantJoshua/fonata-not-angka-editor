## 1. Vite Migration

- [x] 1.1 Scaffold a new Vite + React 19 + TypeScript project in the repo root (`pnpm create vite@latest . --template react-ts`), resolving any file conflicts by keeping existing `components/`, `public/`, and config files
- [x] 1.2 Install and configure Tailwind CSS v4 using `@tailwindcss/vite` plugin (not PostCSS). Update `vite.config.ts` accordingly. Verify `pnpm dev` starts without errors.
- [x] 1.3 Move `app/page.tsx` shell structure into `src/App.tsx` (keep the UI shell — panels, toolbar, top-bar imports). Move `app/globals.css` into `src/`. Update `src/main.tsx` entry point.
- [x] 1.4 Delete Next.js-specific files: `next.config.mjs`, `next-env.d.ts`, `app/layout.tsx`, `app/theme-provider.tsx` (if unused outside Next.js). Verify zero `"next/"` imports remain.
- [x] 1.5 Confirm `pnpm build` produces a static bundle in `dist/` with no errors.

## 2. Canonical Data Model

- [x] 2.1 Create `src/model/types.ts` with all canonical interfaces and type aliases from `specs/score-data-model/spec.md`: `Score`, `Part` (not `Voice`), `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `Syllable`, `ScoreDisplaySettings`, `UserViewState`, `KeySignature`, `TonicMode`, and all union types (`Duration`, `Accidental`, `ArticulationMark`, etc.). Note: `Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"` (all six values), with the runtime invariant that `"whole"` and `"half"` are valid only when `Note.tuplet !== null` — see D7b. `Note.type` union = `"note" | "rest" | "dot"` (no `dotted` boolean). `Note.tuplet` has only `position` and `ratio` — NO `type` enum field. `Score` uses `parts: Part[]`, `keySignature: KeySignature`, `tonicMode: TonicMode`, `Note.voice: number`.
- [x] 2.1a In `src/model/validation.ts` (or co-located helpers), implement `assertNonTupletDurationValid(note: Note): void` (or equivalent) — throws/returns an error when `note.duration ∈ {"whole", "half"}` and `note.tuplet === null`. Wire this into the demo-score sanity check (task 3.3) and any future editor mutation paths (M2+).
- [x] 2.2 Create `src/model/index.ts` that re-exports everything from `src/model/types.ts`. This is the only import path for score types in the rest of the codebase. No `Voice` export leaks through.
- [x] 2.3 Create `src/model/constants.ts` with: `CURRENT_VERSION = "1.0"`, `DEFAULT_DIVISION = 120` (= 2³×3×5, replaces `BEAT_RESOLUTION = 32`), `DEFAULT_DISPLAY_SETTINGS: ScoreDisplaySettings`, and `OVERLINE_COUNT: Record<Duration, number>` (whole/half/quarter = 0, eighth = 1, sixteenth = 2, thirtysecond = 3). Note: dot notes (`type: "dot"`) use this same constant — their overline count is determined by their `duration` field, same as any other note.
- [x] 2.4 Create `src/model/key-mapping.ts` with bidirectional key name lookup: `KEY_SIGNATURE_TO_NAME` (13 entries, KeySignature → display name) and `NAME_TO_KEY_SIGNATURE` (display name → KeySignature). Export pure helper functions `keySignatureToName(ks: KeySignature): string` and `nameToKeySignature(name: string): KeySignature`.
- [x] 2.5 Delete the prototype type definitions from `src/App.tsx`. Update all imports that referenced the old types to use `src/model`. Verify TypeScript compiles cleanly (`pnpm tsc --noEmit`) with zero errors.

## 3. Demo Score

- [x] 3.1 Create `src/model/demo-score.ts` with `DEMO_SCORE: Score`. Use `parts` (not `voices`), `keySignature: KeySignature`, `tonicMode: TonicMode`. Include at least two parts (Soprano and Alto). Set `version: "1.0"` and all `displaySettings` defaults.
- [x] 3.2 Populate demo score with all required feature coverage from `specs/score-data-model/spec.md §Demo score`: all four "always-allowed" non-tuplet durations (`quarter`, `eighth`, `sixteenth`, `thirtysecond`) on non-tuplet notes; dotted-pattern notes (each as TWO consecutive Note objects: a `type: "note"` followed by an independent `type: "dot"` Note with its own `duration` field — no `dotted: boolean`, no formula coupling between the two); at least one **double-dotted** note as `[note quarter, dot eighth, dot sixteenth]` (three Note objects, exercises the dot-after-dot path with non-quarter dot durations — note that this run will export to MusicXML as a tied chain because of the single-dot-max rule); at least one **musical half-note equivalent (non-tuplet)** as `[note quarter, dot quarter]` and one **musical whole-note equivalent (non-tuplet)** as `[note quarter, dot quarter, dot quarter, dot quarter]`; at least one **half-rest equivalent** as `[rest quarter, rest quarter]` and one **whole-rest equivalent** as 4× `rest quarter`; all three octave levels; all three accidentals; all three articulations; all four barline types; at least three tied note pairs; at least one key change annotation; at least three text annotations; at least three dynamic annotations; mixed-duration beat groups (note `eighth` + dot `sixteenth` + `sixteenth`); and **five** tuplet groups: (a) triplet on one beat `{actual:3,normal:2}`; (b) triplet spanning >2 beats; (c) quintuplet on one beat `{actual:5,normal:4}`; (d) septuplet spanning 3 beats `{actual:7,normal:6}`; (e) **half-note triplet** — three `Note` objects with `duration: "half"` and `tuplet: {ratio:{actual:3,normal:2}, position}` (this is the only path by which `duration: "half"` appears in the demo score; exercises the tuplet-only carve-out and the renderer's "render half identically to quarter" rule). Each tuplet group must have `position: "start"`, `"middle"` (if applicable), `"end"` and correct `ratio` field. No `type` field on any tuplet object. At least one dot note SHOULD carry a syllable (e.g. `-` or `_`) on the Soprano lyric line so the lyric width path on dot slots is exercised.
- [x] 3.3 Verify `DEMO_SCORE` compiles without TypeScript errors. Confirm all `Note.id` values are unique UUIDs. Confirm `DEMO_SCORE.voices` does not exist. Confirm no `Note.dotted` field. Confirm no `Note.tuplet.type` field.

## 4. Layout Engine (Renderer Pass 1)

- [x] 4.1 Create `src/renderer/layout.ts`. Implement `computeLayout(score: Score, canvasWidth: number): LayoutPlan`. Define `LayoutPlan`, `RowLayout`, `MeasureLayout`, `TickSlot` interfaces as specified. `LayoutPlan` includes `canvasHeight`, `partOrder: string[]`. `RowLayout` includes `partTops: Record<string, number>` (partId → absolute SVG y). Single shared LayoutPlan for all parts — no per-part layout plans.
- [x] 4.2 Implement `computeDivision(notes: Note[]): number` — returns `lcm(DEFAULT_DIVISION, ...tuplet_ratio_denominators)` where each denominator is `note.tuplet.ratio.actual` for all tuplet notes in the measure. Use a standard GCD-based LCM implementation. `DEFAULT_DIVISION = 120`.
- [x] 4.3 Implement tick offset computation per note (stored in `NoteLayout.tickOffset`): non-tuplet uses `4 × division / denominator(duration)`; tuplet uses `base_ticks × ratio.normal / ratio.actual`; `type: "dot"` note uses its own `duration` field to compute ticks (same as non-tuplet formula). Each note's `tickOffset` = sum of all preceding notes' tick durations in the same voice.
- [x] 4.4 Build TickSlot array per measure: collect all distinct `tickOffset` values from ALL parts (voice 1 only for M1) including `type: "dot"` notes. Sort ascending. Compute slot widths: `slotWidth = max(slotMinWidth(note), lyric_syllable_width_at_tickOffset)` across all notes at that tick, where `slotMinWidth` is `BASE_NOTE_WIDTH + accidental_extra` for `type: "note" | "rest"` and `fontSize × 0.35` for `type: "dot"`. Natural accidental adds `fontSize × 0.4` to slot width; sharp/flat add 0. Dot notes can carry syllables — the lyric_syllable_width_at_tickOffset term applies to dots too, so a dot with a `_` melisma extender or a wide syllable widens its own slot. Pre-compute and cache all lyric syllable widths by string (using `measureText()`) before the slot loop. Accumulate x-offsets left to right with `MEASURE_LEFT_PAD`.
- [x] 4.5 Implement row packing: `score.measuresPerRow` is a MAXIMUM. Compute `maxRowWidth = canvasWidth − margins.left − margins.right − voiceLabelWidth − BAR_NUMBER_BOX_WIDTH`. Two distinct row-closing triggers: **(a) hard cap** — before appending a measure, if `length(currentRow) == measuresPerRow`, emit the current row and start a new one (no pop); **(b) width overflow** — after appending, if `sum(minWidth(currentRow)) > maxRowWidth` and `length(currentRow) > 1`, pop the last measure, emit the shorter row, start a new row with the popped measure. If after a width-overflow check `length(currentRow) == 1` and the single measure still exceeds maxRowWidth, emit it anyway. Respect `score.lineBreaks` as forced row breaks (consulted before each measure).
- [x] 4.6 Write a unit-testable pure function `assertTickAlignment(plan: LayoutPlan)` that checks: for any two parts in the same measure, notes with the same `tickOffset` share the same x position. Use this as a smoke test on the demo score layout.
- [x] 4.7 Performance: pre-compute all lyric syllable widths (via canvas `measureText()`) into a `Map<string, number>` cache before any TickSlot width computation. This avoids redundant DOM calls for repeated syllables — low-hanging fruit for M1.

## 5. Note Renderer (Renderer Pass 2)

- [x] 5.1 Create `src/renderer/note-renderer.ts`. Implement `renderNotes(plan: LayoutPlan, score: Score): { elements: React.ReactElement[], measureData: MeasureOverlineData[] }`. Define `NoteLayout` and `MeasureOverlineData` interfaces. (`MeasureOverlineData[]` is the contract for the overline pass.)
- [x] 5.2 Implement numeral rendering: SVG `<text>` for degrees 1–7 and `0` for rests. Use EB Garamond font loaded via Google Fonts in `index.html`. Apply `fontSize` from `displaySettings`.
- [x] 5.3 Implement octave dot rendering: `<circle>` elements above (octave > 0) and below (octave < 0) the numeral. Two-dot layout for octave ±2 (side-by-side, centered on numeral).
- [x] 5.4 Implement accidental rendering as slash lines over the numeral: `<line>` for sharp (bottom-left to top-right of numeral bounding box) and flat (top-left to bottom-right). `stroke: #1a1a1a, stroke-width: 1.5, stroke-linecap: "round"`. Natural uses `<text>` `♮` centered above the numeral (fontSize × 0.65). No `<text>` `#` or `b` characters.
- [x] 5.5 Implement dot note rendering: for `note.type === "dot"`, render `<circle>` radius 2px, fill `#1a1a1a`, centered in the dot TickSlot's x-range. x-center = `dot_slot.x + dot_slot.width / 2`. y-center = `note_baseline_y − 2`. No accidentals for dot notes. If the dot has a syllable in any active lyric line, render the syllable text below the dot baseline using the same lyric-rendering path as note syllables (M4 detail — for M1, just ensure the slot width is correct so the M4 work is straightforward). The renderer draws the dot circle as-is regardless of position (no override to rest style for invalid positions — that is the editor's responsibility).
- [x] 5.6 Implement articulation rendering: accent (`>` text), staccato (circle dot), fermata (`𝄐` text). Stack upward with consistent spacing when multiple articulations appear.
- [x] 5.7 Implement tie arc rendering: cubic Bézier `<path>` from right edge of tied note to left edge of the following note. Arc control points: mid-x of the span, `baseline_y + 6` (bulges downward). Stroke `#1a1a1a`, stroke-width 1. Handle ties across barlines.

## 6. Overline Renderer (Renderer Pass 3)

- [x] 6.1 Create `src/renderer/overline-renderer.ts`. Implement `renderOverlines(data: MeasureOverlineData[]): React.ReactElement[]`. Input is `MeasureOverlineData[]` from the note renderer pass. Output: SVG `<line>` elements for all overlines and tuplet brackets.
- [x] 6.2 Implement beat-group formation with two rules using pre-computed `NoteLayout.tickOffset` (do NOT recompute): **Rule 1** (non-tuplet notes) — group by beat boundary where `beat_ticks = division` for simple meter and `3 × division / 2` for compound meter. **Rule 2** (tuplet notes, `tuplet !== null`) — all notes sharing a tuplet sequence form one group regardless of beat boundaries. Rule 2 takes priority. Exclude all notes with `overlineCount = 0` from any group (this applies equally to whole/half/quarter notes, rests with no overline, and dot notes whose duration maps to overlineCount=0 — but dot notes with duration "eighth" or shorter ARE included).
- [x] 6.3 Implement top-down overline stacking formula: `level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)` where `bottom_gap = 3`, `strokeWidth = 1.5`, `interGap = 2`. Level 1 has smallest y (topmost); level `maxLevel` has largest y (closest to numeral).
- [x] 6.4 Implement primary overline drawing (level 1): for each beam group, one `<line>` spanning from left edge of first note slot to right edge of last note slot, at level-1 y. Stroke `#1a1a1a`, stroke-width 1.5, linecap butt.
- [x] 6.5 Implement secondary overline drawing (levels 2+): for each level L ≥ 2, find contiguous sub-spans of notes with `overlineCount >= L` and draw a shorter `<line>` per sub-span at level-L y.
- [x] 6.6 Implement tuplet bracket rendering: for each tuplet group, draw bracket at `level1_y − 4`. Bracket: horizontal line from first note center to last note center with short vertical descenders. Numeral (`2` through `7`) centered above bracket. Stroke `#1a1a1a`, stroke-width 1. Draw AFTER all overline levels.
- [x] 6.7 Smoke test: verify dotted-eighth + sixteenth → level-1 topmost, level-2 below; triplet across beat boundary → single connected primary; 32nd note alone → three overlines with level 1 topmost.

## 7. Barline & Header Renderers (Passes 4 and 5)

- [x] 7.1 Create `src/renderer/barline-renderer.ts`. Implement `renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[]`. Draw vertical lines for each barline type spanning all visible part rows. Include bar number boxes at start of each system row.
- [x] 7.2 Implement double barline (two thin lines), final barline (thin + thick), repeat open/close (thick line + dots). All strokes `#1a1a1a`.
- [x] 7.3 Create `src/renderer/header-renderer.ts`. Implement `renderHeader(score: Score, canvasWidth: number): React.ReactElement[]`. Render title (centered, bold), subtitle (centered), lyricist (left), composer + composerLabel (right), arranger (right, below composer). Footer at bottom of last page.
- [x] 7.4 Implement `formatKeyLabel(ks: KeySignature, tonicMode: TonicMode): string` as a pure function. For `"do"`: return `"Do = <major_tonic>"`. For `"la"`: compute relative minor and return `"La = <minor_tonic>"`. Other modes fall back to `"do"` behavior. Use this function for both the header key+time+tempo line and the inline key change labels.
- [x] 7.5 Implement inline key change annotation: for each measure with `keyChange !== null`, render `(<modeLabel> = <tonic>)` in italic above the measure start (font size `fontSize × 0.75`), computed via `formatKeyLabel`.

## 8. ScoreCanvas Assembly

- [x] 8.1 Create `src/components/editor/ScoreCanvas.tsx` (replaces `components/editor/score-canvas.tsx`). Define `ScoreCanvasProps` with `score`, `displaySettings`, `zoom`, `selectedNoteId`, `cursorPosition` (uses `partId`, not `voiceId`), `onNoteClick` (uses `partId`). The component derives `canvasWidth` from its container (default 794px for A4) and passes it to `computeLayout`.
- [x] 8.2 Wire all passes in order: layout → noteRenderer → overlineRenderer → barlineRenderer → headerRenderer. Place each pass output into a named `<g>` element: `<g id="notes">`, `<g id="overlines">`, `<g id="barlines">`, `<g id="header">`.
- [x] 8.3 Apply `zoom` via SVG `viewBox` or a wrapping `<g transform="scale(zoom)">`. The outer `<svg>` width/height responds to its container.
- [x] 8.4 Wire `DEMO_SCORE` into `src/App.tsx` as the initial score state. Pass `DEFAULT_DISPLAY_SETTINGS` and `zoom: 1.0` to `ScoreCanvas`. `onNoteClick` is a no-op in M1.
- [x] 8.5 Run `pnpm dev`, load the app in browser, and do a visual spot-check:
  - [x] Title/header rendered and positioned correctly
  - [x] Header key line uses correct modality (`Do = C` or `La = A`)
  - [x] All six note durations visible and distinguishable
  - [x] Octave dots above and below numerals
  - [x] Sharp renders as `/` line over numeral (no `#` text beside it)
  - [x] Flat renders as `\` line over numeral (no `b` text beside it)
  - [x] Natural renders as `♮` above numeral
  - [x] Dot note: dot appears in its own TickSlot, not beside the numeral
  - [x] Double-dotted quarter `[note quarter, dot eighth, dot sixteenth]` renders three TickSlots in order: numeral, dot, dot
  - [x] Musical half-note equivalent (non-tuplet) `[note quarter, dot quarter]` renders two TickSlots (numeral, dot)
  - [x] Musical whole-note equivalent (non-tuplet) `[note quarter, dot quarter, dot quarter, dot quarter]` renders four TickSlots in a 4/4 measure
  - [x] Half-rest equivalent `[rest quarter, rest quarter]` renders two `0` numerals — never a `0` followed by a dot
  - [x] Half-note triplet (3× `Note { duration: "half", tuplet: {3:2} }`) renders as three numerals with no overlines, with the triplet bracket conveying the duration — visually indistinguishable from a quarter-note triplet except for the bracket position over a wider span
  - [x] A dot note carrying a syllable (`-` or `_`) widens its own TickSlot to fit the syllable
  - [x] Overlines are black, grouped per beat, level 1 is always topmost
  - [x] Partial secondary overlines for dotted-eighth + sixteenth (level 2 below level 1)
  - [x] Triplet across beat boundary has single connected primary overline
  - [x] Septuplet has one connected beam with bracket showing `7`
  - [x] Tick slots align across Soprano and Alto parts
  - [x] Barlines span all part rows
  - [x] Bar number boxes at start of each system row
  - [x] Double and final barlines rendered correctly
  - [x] Inline key change label uses correct `<modeLabel> = <tonic>` format
  - [x] No `Voice`, `voiceId`, `beatSlot`, `BeatColumn`, or `note.dotted` references remain in runtime code
  - [x] No `note.tuplet.type` enum references remain — only `ratio.actual` and `ratio.normal`
  - [x] Dense measures overflow to next row (e.g., 4 measures of 32nd notes may produce 5+ rows)

> **Bug fixed during spot-check (2026-05-09):** `formBeatGroups()` in `overline-renderer.tsx` filtered with `n.overlineCount > 0 && n.voice === 1`, excluding all notes with `overlineCount === 0` even when they were tuplet members. This caused the half-note triplet (3× `duration: "half"`, overlineCount=0) and the quarter-note triplet spanning >2 beats to have no tuplet bracket rendered. Fix: changed filter to `n.voice === 1 && (n.overlineCount > 0 || n.tuplet !== null)`. The `renderGroup()` function already returned `[]` for groups with `maxLevel === 0`, so no overlines are incorrectly drawn for these groups — only the bracket rendering was affected.
