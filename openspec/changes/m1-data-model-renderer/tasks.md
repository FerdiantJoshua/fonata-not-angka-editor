## 1. Vite Migration

- [ ] 1.1 Scaffold a new Vite + React 19 + TypeScript project in the repo root (`pnpm create vite@latest . --template react-ts`), resolving any file conflicts by keeping existing `components/`, `public/`, and config files
- [ ] 1.2 Install and configure Tailwind CSS v4 using `@tailwindcss/vite` plugin (not PostCSS). Update `vite.config.ts` accordingly. Verify `pnpm dev` starts without errors.
- [ ] 1.3 Move `app/page.tsx` shell structure into `src/App.tsx` (keep the UI shell — panels, toolbar, top-bar imports). Move `app/globals.css` into `src/`. Update `src/main.tsx` entry point.
- [ ] 1.4 Delete Next.js-specific files: `next.config.mjs`, `next-env.d.ts`, `app/layout.tsx`, `app/theme-provider.tsx` (if unused outside Next.js). Verify zero `"next/"` imports remain.
- [ ] 1.5 Confirm `pnpm build` produces a static bundle in `dist/` with no errors.

## 2. Canonical Data Model

- [ ] 2.1 Create `src/model/types.ts` with all canonical interfaces and type aliases from `specs/score-data-model/spec.md`: `Score`, `Voice`, `Measure`, `Note`, `Slur`, `Annotation`, `LyricLine`, `Syllable`, `ScoreDisplaySettings`, `UserViewState`, and all union types (`Duration`, `Accidental`, `ArticulationMark`, etc.)
- [ ] 2.2 Create `src/model/index.ts` that re-exports everything from `src/model/types.ts`. This is the only import path for score types in the rest of the codebase.
- [ ] 2.3 Create `src/model/constants.ts` with: `CURRENT_VERSION = "1.0"`, `DEFAULT_DISPLAY_SETTINGS: ScoreDisplaySettings` (all default values), `BEAT_RESOLUTION = 32` (32nd-note slots per whole note), and duration-to-overline-count map: `OVERLINE_COUNT: Record<Duration, number>`.
- [ ] 2.4 Delete the prototype type definitions from `app/page.tsx` (or `src/App.tsx` post-migration). Update all imports that referenced the old types to use `src/model`.
- [ ] 2.5 Verify TypeScript compiles cleanly (`pnpm tsc --noEmit`) with zero errors after the type replacement.

## 3. Demo Score

- [ ] 3.1 Create `src/model/demo-score.ts` with `DEMO_SCORE: Score`. Include at minimum: two voices (S and A), three system rows of 4 measures each, version `"1.0"`, and all default `displaySettings`.
- [ ] 3.2 Populate demo score with all required feature coverage from `specs/score-data-model/spec.md §Requirement: Demo score`:  all six durations, dotted notes, all three octave levels, all three accidentals, all three articulations, double + final barlines, one tied note, one key change annotation, one dynamic annotation, one text annotation, one tuplet group (triplet), and at least one mixed-duration beat group (dotted eighth + sixteenth).
- [ ] 3.3 Verify `DEMO_SCORE` compiles without TypeScript errors and that all `Note.id` values are unique UUIDs.

## 4. Layout Engine (Renderer Pass 1)

- [ ] 4.1 Create `src/renderer/layout.ts`. Implement `computeLayout(score: Score): LayoutPlan`. Define `LayoutPlan`, `RowLayout`, `MeasureLayout`, `BeatColumn` interfaces (as specified in `specs/score-renderer/spec.md §Layout engine`).
- [ ] 4.2 Implement beat-slot assignment: for each note in each measure, compute `beatSlot` (0-based 32nd-note index within the measure) from the note's duration and its position in the notes array. Account for dotted notes.
- [ ] 4.3 Implement beat-column width calculation: for each `(measureIndex, beatSlot)`, find the max natural note width across all visible voices. Natural width formula: `base_note_width + accidental_extra + dotted_extra` (constants in `src/renderer/layout-constants.ts`).
- [ ] 4.4 Implement measure row assignment: assign measures to system rows using `score.measuresPerRow` as target, respecting `score.lineBreaks` for forced breaks.
- [ ] 4.5 Write a unit-testable pure function `assertBeatAlignment(plan: LayoutPlan)` that checks: for any two voices in the same measure, corresponding beat columns have the same x offset. Use this as a smoke test on the demo score layout.

## 5. Note Renderer (Renderer Pass 2)

- [ ] 5.1 Create `src/renderer/note-renderer.ts`. Implement `renderNotes(plan: LayoutPlan, score: Score): { elements: React.ReactElement[], noteLayouts: NoteLayout[] }`. Define `NoteLayout` interface. (`NoteLayout` is the contract for the overline pass.)
- [ ] 5.2 Implement numeral rendering: SVG `<text>` for degrees 1–7 and `0` for rests. Use EB Garamond font loaded via Google Fonts in `index.html`. Apply `fontSize` from `displaySettings`.
- [ ] 5.3 Implement octave dot rendering: `<circle>` elements above (octave > 0) and below (octave < 0) the numeral. Two-dot layout for octave ±2 (side-by-side, centered on numeral).
- [ ] 5.4 Implement accidental rendering: `<text>` element to the right of the numeral, 65% font size, with `dy="-0.3em"` raise. Characters: `#`, `b`, `♮`.
- [ ] 5.5 Implement articulation rendering: accent (`>` text), staccato (circle dot), fermata (`𝄐` text). Stack upward with consistent spacing when multiple articulations appear. Dynamic spacing: the note cell height expands by the total height of stacked articulations.
- [ ] 5.6 Implement tie arc rendering: cubic Bézier `<path>` from right edge of tied note to left edge of the following note. Arc control points: mid-x of the span, `baseline_y + 6` (bulges downward). Stroke `#1a1a1a`, stroke-width 1. Handle ties across barlines (measure boundary).

## 6. Overline Renderer (Renderer Pass 3)

- [ ] 6.1 Create `src/renderer/overline-renderer.ts`. Implement `renderOverlines(noteLayouts: NoteLayout[], score: Score): React.ReactElement[]`. Input: `NoteLayout[]` from note renderer pass. Output: SVG `<line>` elements for all overlines and tuplet brackets.
- [ ] 6.2 Implement beat-group formation: group `NoteLayout` objects by `(voiceId, measureIndex)`, then by `beatSlot` aligned to beat boundaries derived from the active time signature. Use `BEAT_RESOLUTION` and `OVERLINE_COUNT` constants. Exclude notes with overline count 0.
- [ ] 6.3 Implement primary overline drawing (level 1): for each beat group, one `<line>` spanning `[first.x, last.x + last.width]` at `level1_y`. Stroke `#1a1a1a`, stroke-width 1.5, linecap butt.
- [ ] 6.4 Implement secondary overline drawing (levels 2+): for each overline level L ≥ 2, find contiguous sub-spans of notes with `overlineCount >= L` and draw a shorter `<line>` per sub-span at `levelL_y`. Level y-positions computed from constants.
- [ ] 6.5 Implement tuplet bracket rendering: for notes where `tuplet.position === "start"`, find the matching `"end"` note in the same group and draw a bracket above the highest overline of the group. Numeral (`3` or `5`) centered above the bracket.
- [ ] 6.6 Smoke test: render the demo score and visually verify — four eighth notes in 4/4 produce two beam groups; dotted-eighth + sixteenth produce correct primary + partial secondary overlines; 32nd notes show three stacked overlines.

## 7. Barline & Header Renderers (Passes 4 and 5)

- [ ] 7.1 Create `src/renderer/barline-renderer.ts`. Implement `renderBarlines(plan: LayoutPlan, score: Score): React.ReactElement[]`. Draw vertical lines for each barline type. Span height = top of first visible voice row to bottom of last. Include bar number boxes at start of each system row.
- [ ] 7.2 Implement double barline (two thin lines), final barline (thin + thick), repeat open/close (thick line + dots). All strokes `#1a1a1a`.
- [ ] 7.3 Create `src/renderer/header-renderer.ts`. Implement `renderHeader(score: Score, canvasWidth: number): React.ReactElement[]`. Render title (centered, bold), subtitle (centered), lyricist (left), composer + composerLabel (right), arranger (right, below composer), key+time+tempo line. Footer at bottom of last page.
- [ ] 7.4 Implement inline key change label: for each measure with `keyChange !== null`, render `(Do = <key>)` in italic above the measure start. Font size `fontSize × 0.75`.

## 8. ScoreCanvas Assembly

- [ ] 8.1 Create `src/components/editor/ScoreCanvas.tsx` (replaces `components/editor/score-canvas.tsx`). Define `ScoreCanvasProps` with `score`, `displaySettings`, `zoom`, `selectedNoteId`, `cursorPosition`, `onNoteClick`.
- [ ] 8.2 Wire all five renderer passes in order: layout → noteRenderer → overlineRenderer → barlineRenderer → headerRenderer. Place each pass output into a named `<g>` element: `<g id="notes">`, `<g id="overlines">`, `<g id="barlines">`, `<g id="header">`.
- [ ] 8.3 Apply `zoom` via SVG `viewBox` or a wrapping `<g transform="scale(zoom)">`. The outer `<svg>` width/height responds to its container.
- [ ] 8.4 Wire `DEMO_SCORE` into `src/App.tsx` as the initial score state. Pass `DEFAULT_DISPLAY_SETTINGS` and `zoom: 1.0` to `ScoreCanvas`. `onNoteClick` is a no-op in M1.
- [ ] 8.5 Run `pnpm dev`, load the app in browser, and do a visual spot-check against the reference Parnumation output checklist:
  - [ ] Title/header rendered and positioned correctly
  - [ ] All six note durations visible and distinguishable
  - [ ] Octave dots above and below numerals
  - [ ] Accidentals to the right of numerals
  - [ ] Overlines are black, grouped per beat, not one continuous line
  - [ ] Partial secondary overlines for dotted-eighth + sixteenth groups
  - [ ] Beat columns align across S and A voices
  - [ ] Barlines span all voice rows
  - [ ] Bar number boxes at start of each system row
  - [ ] Double and final barlines rendered
  - [ ] Inline key change label visible
