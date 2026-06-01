## 1. Fix OverlineNoteInfo.topY to include octave dots

- [ ] 1.1 In `src/renderer/note-renderer.tsx`, extract a pure helper `noteVisualTopY(noteBaseline: number, octave: number, fontSize: number): number` that returns `noteBaseline − numeralCapH(fontSize)` when `octave ≤ 0`, and `noteBaseline − numeralCapH(fontSize) − 9 − (octave − 1) × 5` when `octave > 0`. Use the same constants (`r=1.5`, `step=5`) that drive `renderOctaveDots` so both stay in sync.
- [ ] 1.2 In `renderNotes`, replace `const noteTopY = noteLayout.y - numeralCapH(fontSize)` with `const noteTopY = noteVisualTopY(noteLayout.y, note.octave ?? 0, fontSize)`. Confirm `type: "dot"` notes (always `octave: 0`) are unchanged.
- [ ] 1.3 Visual check: a note with `octave: 2` and `duration: "eighth"` — confirm the primary overline now sits visually above both octave dots and does not cross them.

## 2. Remove articulation rendering from Pass 2

- [ ] 2.1 In `src/renderer/note-renderer.tsx`, in the `renderNotes` main loop, remove the `elements.push(...renderArticulations(note, noteLayout, fontSize))` call. Leave the `renderArticulations` function body in the file for now — it will be ported in task 4.
- [ ] 2.2 Run `pnpm run build` to confirm no TypeScript errors after removing the call.

## 3. Extend renderOverlines to produce articulationAnchors

- [ ] 3.1 In `src/renderer/overline-renderer.tsx`, change the return type of `renderOverlines` from `React.ReactElement[]` to `{ elements: React.ReactElement[], articulationAnchors: Map<string, number> }`. Declare `const articulationAnchors = new Map<string, number>()` at the top of the function.
- [ ] 3.2 In `renderGroup`: after computing `l1y` (the primary overline y), call `articulationAnchors.set(note.noteId, l1y)` for every note in the group. Pass `articulationAnchors` as a parameter to `renderGroup` (or compute and set it after the call — either works).
- [ ] 3.3 In `renderTupletBracket`: after computing `baseY` (the bracket horizontal bar y), overwrite each note's anchor with `articulationAnchors.set(note.noteId, baseY)` since the bracket is the topmost element.
- [ ] 3.4 After all groups are processed for a part+measure: for each note in `sortedNotes` that has no entry in `articulationAnchors` yet (not placed in any group, or singleton non-tuplet filtered out), call `articulationAnchors.set(note.noteId, note.topY)`.
- [ ] 3.5 Update the return statement to `return { elements, articulationAnchors }`.

## 4. Create articulation-renderer.tsx

- [ ] 4.1 Create `src/renderer/articulation-renderer.tsx`. Export `renderArticulations(plan: LayoutPlan, score: Score, articulationAnchors: Map<string, number>): React.ReactElement[]`.
- [ ] 4.2 Port the symbol rendering logic from the existing `renderArticulations` in `note-renderer.tsx`: iterate `score.parts → measures → notes`, skip notes without articulations, look up `noteLayout` from `plan.rows`, look up `anchor = articulationAnchors.get(note.id) ?? noteLayout.y - numeralCapH(fontSize)`. Set starting `artY = anchor − 2` and render each symbol exactly as before (same elements, same `artY -= 14` stacking advance).
- [ ] 4.3 Confirm no imports of `Score` or `LayoutPlan` are duplicated — import from `@/src/model` and `@/src/renderer/layout` respectively.

## 5. Wire up ScoreCanvas

- [ ] 5.1 In `src/components/editor/ScoreCanvas.tsx`, update the `renderOverlines` useMemo to destructure the new return value: `const { elements: overlineElements, articulationAnchors } = useMemo(() => renderOverlines(measureData), [measureData])`.
- [ ] 5.2 Add `import { renderArticulations } from "@/src/renderer/articulation-renderer"` and a new useMemo: `const articulationElements = useMemo(() => renderArticulations(plan, score, articulationAnchors), [plan, score, articulationAnchors])`.
- [ ] 5.3 Add `<g id="articulations">{articulationElements}</g>` in the SVG return, immediately after `<g id="overlines">`.
- [ ] 5.4 Run `pnpm run build` to confirm no TypeScript errors.

## 6. Visual verification

- [ ] 6.1 Check: note with `octave: 2` + `duration: "eighth"` — overline is above both octave dots, no overlap.
- [ ] 6.2 Check: note with overlines + `articulations: ["accent"]` — accent sits above the primary overline.
- [ ] 6.3 Check: tuplet note with `articulations: ["staccato"]` — staccato appears above the tuplet bracket.
- [ ] 6.4 Check: quarter note (no overlines) with `articulations: ["fermata"]` — fermata sits above the numeral top.
- [ ] 6.5 Check: note with `articulations: ["accent", "fermata"]` — accent is closer to the numeral than fermata (stacking order preserved).
