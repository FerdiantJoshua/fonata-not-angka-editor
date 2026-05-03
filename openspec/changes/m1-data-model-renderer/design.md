## Context

The project has a UI baseline prototype (Next.js 16.2) whose types diverge from the spec. M1 must replace the prototype's ad-hoc types with the canonical model and produce a correct, spec-aligned SVG renderer — with no interaction yet. The renderer is the hardest part of the whole editor; getting it right now prevents compounding mistakes in later milestones.

Current state of `score-canvas.tsx`: beat alignment is broken, overlines are not beam-grouped, dynamic modifier spacing is not implemented, and the type definitions are inconsistent with the finalized spec.

## Goals / Non-Goals

**Goals:**
- Migrate scaffold from Next.js → Vite
- Define the canonical TypeScript data model in `src/model/`, exported from a single `index.ts`
- Replace `Voice`→`Part`, `key: string`→`KeySignature`+`TonicMode`, expand tuplets, add `Note.voice`
- Implement the full SVG rendering pipeline: layout engine (TickSlot grid with dynamic division), note renderer (slash accidentals, dot in own slot), overline renderer (top-down stacking, tuplet-always-connected), barline renderer, modality-aware score header
- Produce a hardcoded multi-part demo score exercising all rendering features
- Pass visual spot-check against reference Parnumation output (spec §1.2)

**Non-Goals:**
- No click/keyboard interaction
- No Zustand store (plain `useState` with hardcoded data)
- No slur/tie arcs, lyric rows, or annotation rendering
- No import/export, localStorage
- No print/PDF
- No accidental style toggle (future milestone)
- No `tonicMode` values beyond "do" and "la" in the renderer

## Decisions

### D1 — Data model in `src/model/`, not co-located with the page

**Decision:** Place all canonical types in `src/model/types.ts`, constants in `src/model/constants.ts`, key mapping in `src/model/key-mapping.ts`, and the demo score in `src/model/demo-score.ts`. `App.tsx` imports from `src/model/index.ts`.

**Rationale:** When Zustand is introduced in M2, the store will import from `src/model/`. Co-locating types in `App.tsx` (prototype pattern) creates circular import risk and makes the model harder to find.

---

### D2 — Voice → Part rename with Note.voice for sub-voice splits

**Decision:** `Voice` (Soprano, Alto, etc.) → `Part`. `Note.voice: number` (1-based) replaces the concept of per-note voice attribution. Default `voice: 1`. When a Part temporarily divides (S → S1+S2), notes use `voice: 1` and `voice: 2` on the same Part.

**Hierarchy:** `Score → Part → Measure → Note (with voice attribute)`

**Why not create a new Part for every division:** Adding a new Part for a 2-measure S1/S2 split forces the user to manage an entire Part row, including layout, visibility, lyrics, and label. `voice: 2` is a lightweight annotation on existing notes. M1 renders `voice: 1` only.

**MusicXML alignment:** `<part>` in MusicXML = Part here. `<note><voice>` in MusicXML = `Note.voice` here.

---

### D3 — KeySignature struct + TonicMode

**Decision:** `Score.key: string` is replaced by `Score.keySignature: KeySignature` + `Score.tonicMode: TonicMode`.

```typescript
interface KeySignature { type: "fifths" | "fourths" | null; value: number; }
type TonicMode = "do" | "la" | "sol" | "mi" | "re" | "fa" | "ti";
```

**Header display algorithm:**
1. From KeySignature, get the major key tonic name (lookup table, 13 entries).
2. If `tonicMode === "do"`: show `"Do = <major_tonic>"`.
3. If `tonicMode === "la"`: compute the relative minor tonic and show `"La = <minor_tonic>"`.
4. Other modes: fall back to `"Do = <major_tonic>"` for M1.

**Why not store the display name directly:** Storing "C" or "G" as a string loses round-trip fidelity with MusicXML, which uses `<fifths>` numerically.

**TonicMode is extensible:** Adding "sol" (Mixolydian) only requires adding the mode-to-tonic-offset logic to `formatKeyLabel()` — no schema migration needed.

---

### D4 — Dynamic measure division via LCM; TickSlot replaces BeatColumn; DEFAULT_DIVISION = 120

**Decision:** Per-measure `division` (ticks per quarter note) = `lcm(120, d1, d2, ...)` where each `di` is the tuplet `ratio.actual` denominator for notes in that measure. Default is 120 (no tuplets). `BeatColumn` is renamed `TickSlot`. A TickSlot represents one unique `tickOffset` where at least one note begins.

**Tick duration formula:**
- Non-tuplet note of base duration `b`: `ticks = 4 × division / denominator_of_b`
  - Quarter: `division`; Eighth: `division / 2`; 32nd: `division / 8`
- Tuplet note with ratio `{actual, normal}` at base duration `b`: `ticks = base_ticks × normal / actual`
  - Triplet eighth (3:2): `ticks = (division/2) × 2/3 = division/3`
  - Septuplet quarter (7:4): `ticks = division × 4/7`
- Dot note (type "dot"): tick duration = `base_ticks` where `base_ticks` is computed from the dot note's own `duration` field. Dot slot at `tickOffset + baseDuration_ticks_of_preceding_note`.

**Why 120 as default:** 120 = 2³×3×5. This natively covers: 32nd notes (÷8), triplets (÷3), quintuplets (÷5), compound subdivisions — without requiring an LCM adjustment for the most common cases. A septuplet is the first tuplet requiring LCM adjustment: `lcm(120, 7) = 840`.

**Why TickSlot (not proportional x):** Proportional spacing wastes space (a whole note would be 32× wider than a 32nd). Per-slot widths based on note glyph widths are more legible.

**Alternative considered:** Hardcoded 840 (LCM of 2–7 plus 8) as fixed universal division. Rejected because wasteful when no tuplets are used, and still doesn't handle future tuplets gracefully.

---

### D5 — Overline algorithm: top-down stacking, tuplet-always-connected, measure-first input; tickOffset pre-computed by Pass 1

**Decision:** See `specs/overline-algorithm/spec.md` for the full algorithm. Key decisions:

**Stacking direction — top-down:** Level 1 (primary) is the topmost overline (furthest from numeral). Higher levels sit progressively closer to the numeral. Formula: `level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)`. This matches hand-engraved not angka convention.

**Tuplet overlines always connected (Rule 2):** Tuplet notes form one unbroken beam group regardless of beat boundaries. Normal notes still group by tickOffset beat boundary (Rule 1).

**OverlineRenderer input — measure-first:** The renderer receives `MeasureOverlineData[]` — a flat array where each entry holds the measure's `division` and a `parts: Record<partId, NoteLayout[]>` map. `division` is a per-measure property; placing it at the measure level avoids duplication across parts.

**tickOffset belongs to Pass 1, not Pass 3:** All `tickOffset`, `x`, `y`, and `width` values in `NoteLayout` are pre-computed by the layout pass (Pass 1) and the note draw pass (Pass 2). The overline renderer does NOT compute tick offsets — it only reads them. This is why the overline spec no longer contains a tick-offset formula section.

**Dot notes in overlines:** A `type: "dot"` note follows the same duration-to-overlineCount mapping as all other notes. Dot notes with `overlineCount > 0` ARE included in beam groups. The dot TickSlot contributes horizontal space proportional to its duration, same as any other note slot.

**Alternative considered (part-first):** `Record<partId, Array<{measureIndex, division, notes}>>`. Rejected: `division` would need duplication per-part, and the rendering loop would need to re-group by measure for barlines.

---

### D6 — Accidental slash rendering

**Decision:** M1 renders sharp as `/` (forward-diagonal SVG line over the numeral) and flat as `\` (backward-diagonal). Natural stays `♮` (text). The slash fits within the numeral bounding box — no extra slot width needed for sharp/flat.

**Future style toggle:** `ScoreDisplaySettings.accidentalStyle: "slash" | "symbol"` reserved for a future milestone. The data model's `Note.accidental` is renderer-agnostic.

---

### D6b — Tuplet ratio-only (no type enum)

**Decision:** `Note.tuplet.type` (the `"duplet" | "triplet" | ...` enum) is removed entirely. The tuplet is described only by `ratio: { actual: number, normal: number }` and `position: "start" | "middle" | "end"`. The bracket numeral shown above the group is `ratio.actual`.

**Rationale:** The enum was a redundant encoding of information already present in `ratio.actual`. Removing it eliminates a mapping layer, allows arbitrary tuplet ratios (custom values, mixed irregular groupings), and avoids an enum extension every time a new tuplet type is added. The UI uses keyboard shortcuts `Ctrl+2`–`Ctrl+7` to set `ratio.actual`; the controller derives the correct `ratio.normal` from musical convention.

**Standard ratios:**
| Shortcut | actual | normal |
|---|---|---|
| Ctrl+2 | 2 | 3 |
| Ctrl+3 | 3 | 2 |
| Ctrl+4 | 4 | 3 |
| Ctrl+5 | 5 | 4 |
| Ctrl+6 | 6 | 4 |
| Ctrl+7 | 7 | 4 |

**Septuplet across 3 beats:** `{ actual: 7, normal: 6 }` — 7 notes in the space of 6 eighth notes (3 quarter beats). `ratio.normal` must be adjusted from the table above for this case.

---

### D7 — Dotted note as two independent Note objects; dot is a first-class Note type

**Decision:** A dotted note is stored as two consecutive `Note` objects in `measure.notes`:
1. Base note: `{ type: "note", duration: "quarter", ... }`
2. Dot note: `{ type: "dot", duration: "eighth", ... }` (duration = half the base duration)

`Note.type` union is `"note" | "rest" | "dot"`. `Note.dotted: boolean` does NOT exist.

The dot note occupies its own TickSlot (at `tickOffset + baseDuration_ticks`). The augmentation dot `<circle>` renders in that slot, not adjacent to the numeral.

**Validation:** A dot note at position 0 in a measure (no preceding note) or immediately after a `type: "rest"` is invalid. The editor prevents creation in these positions via keyboard input guards. The renderer renders the dot circle as-is regardless of position — no override to rest style.

**Why not place the dot beside the numeral:** Placing the dot adjacent causes beat misalignment when voice 1 has a dotted eighth and voice 2 has two sixteenths. The dot slot occupies space proportional to its musical duration; subsequent notes align correctly.

**Why independent Note object instead of `dotted: boolean`:** Each Note maps to exactly one TickSlot. A dotted note needs two TickSlots; making the dot an independent Note naturally gives it its own slot, tickOffset, and overline count based on its duration — no special-case logic in the layout engine.

**Impact on overline algorithm:** A `type: "dot"` Note follows the same duration-to-overlineCount mapping as all other notes. A dot with `duration: "eighth"` has `overlineCount = 1`; a dot with `duration: "sixteenth"` has `overlineCount = 2`. Dots participate in beam groups when their overlineCount is > 0, exactly as any other note would.

---

### D8 — Renderer as a pure React component, not a raw function

**Decision:** `ScoreCanvas` is a React component (`React.FC<ScoreCanvasProps>`) that returns an `<svg>` element. No internal state.

**Rationale:** React handles re-render diffing. Wrapping in a component keeps it compatible with the existing shell without structural changes.

---

### D9 — Five-pass rendering pipeline with explicit data contracts

**Decision:** The renderer performs five distinct passes in order:
1. **Layout pass** — `computeLayout(score, canvasWidth): LayoutPlan` — row assignments, measure x-positions, TickSlot x-positions, dynamic division, lyric widths.
2. **Note draw pass** — `renderNotes(score, plan): { elements: ReactElement[], measureData: MeasureOverlineData[] }` — SVG elements for all numerals, octave dots, accidentals, articulations, ties. Also produces `MeasureOverlineData[]` for Pass 3.
3. **Overline pass** — `renderOverlines(data: MeasureOverlineData[]): ReactElement[]` — beam grouping and SVG line elements.
4. **Barline pass** — `renderBarlines(score, plan): ReactElement[]` — vertical barlines and bar number boxes.
5. **Header pass** — `renderHeader(score, plan): ReactElement[]` — title, subtitle, key+time+tempo line, part labels, inline key change annotations.

**Rationale:** Trying to compute positions and draw simultaneously leads to the beat-misalignment bug in the prototype. Separating layout from drawing makes each pass independently testable. Five passes allow barlines and headers to share the same `LayoutPlan` without re-computing positions.

### D9b — Single LayoutPlan for all parts; partTops in RowLayout

**Decision:** There is ONE `LayoutPlan` for the entire score, shared across all parts. `RowLayout` includes `partTops: Record<string, number>` — a mapping from `partId` to the absolute SVG y of that part's note row top.

```typescript
interface RowLayout {
  rowIndex: number
  y: number
  height: number
  partTops: Record<string, number>  // partId → absolute SVG y
  measures: MeasureLayout[]
}
```

**Rationale:** TickSlots are shared across parts (cross-part beat alignment). Putting all layout information in one plan eliminates redundant position computation and makes cross-part alignment trivially correct.

### D9c — Row packing with overflow: measuresPerRow is a maximum

**Decision:** `score.measuresPerRow` is a **maximum** — the layout engine may place fewer measures per row when they don't fit. Overflow is detected by comparing the total minimum width of all measures in a candidate row against `maxRowWidth`:

```
maxRowWidth = canvasWidth − margins.left − margins.right − voiceLabelWidth − BAR_NUMBER_BOX_WIDTH
```

The row packing algorithm is a greedy pop-last-measure retry:
1. Accumulate measures into a current row.
2. If count >= `measuresPerRow` OR total minWidth > `maxRowWidth`: pop the last measure, emit the row, start a new row with the popped measure.
3. Special case: if a single measure alone exceeds `maxRowWidth`, emit it anyway (no infinite retry).
4. Forced breaks (`score.lineBreaks`) always emit the current row and start a new one.

**Lyric width in Pass 1:** TickSlot widths already incorporate lyric syllable widths (`measureText()` calls). Row overflow detection therefore automatically accounts for lyric-wide slots. Syllable widths are pre-computed and cached by string before the slot construction loop to avoid redundant DOM calls.

**Why A4:** Default canvas width = 794px (A4 at 96dpi). Future milestones may parameterize canvas size.

---

### D10 — No Zustand yet, plain `useState`

**Decision:** M1 uses `useState` in `App.tsx` to hold the hardcoded `Score`. The Zustand store is M2 work.

**Rationale:** Zustand + zundo setup is non-trivial; adding it to M1 scope risks the milestone. The store contract is easier to design once the data model is stable.

---

### D11 — Vite migration strategy

**Decision:** Create a fresh Vite scaffold (`pnpm create vite@latest`), then manually move `components/`, `app/` → `src/`, and `public/`. Delete Next.js-specific files.

**Rationale:** A fresh Vite scaffold is cleaner than patching `next.config.mjs`. The component code is framework-agnostic; only the entry point and routing differ. Tailwind v4 with Vite requires `@tailwindcss/vite` plugin, not the PostCSS approach.

## Risks / Trade-offs

| Risk | Mitigation |
|---|---|
| Overline algorithm is complex; edge cases may surface during implementation | Spec the algorithm in detail before implementation. See `specs/overline-algorithm/spec.md`. |
| LCM can get large for exotic tuplets (e.g. 7-tuplet: lcm(120,7)=840; 11-tuplet: lcm(120,11)=1320) | Acceptable — large divisions only increase coordinate precision, not rendering complexity |
| Dotted-note two-slot approach wastes horizontal space vs. adjacent dot | Intentional — the dot represents real musical duration. Scores will be slightly wider for dotted-note-heavy passages |
| Slash accidental is unconventional vs. `#`/`b` | It's the native not angka convention. The future style toggle addresses users who prefer `#`/`b` |
| `Voice`→`Part` rename is a breaking change on the prototype data | The prototype is not persistent data — no migration needed before M1 implementation |
| Vite migration may break Tailwind CSS v4 config | Test the build immediately after scaffold setup. Use `@tailwindcss/vite` plugin, not PostCSS. |
| Demo score may not cover all rendering edge cases | Design the demo score explicitly against the feature checklist in `specs/score-data-model/spec.md`. |
| `measureText()` for lyric widths has browser DOM overhead | Pre-compute all syllable widths in one pass before slot construction; cache by string. |
| Row packing retries may be O(M × measuresPerRow) in worst case | Acceptable for M1. Future improvement: binary search for optimal measure count per row. |
| Dot note validation (dot after rest) must be enforced at the editor layer | Keyboard guard is the primary prevention. The renderer does not override invalid dot positions — it renders the dot circle as-is. |

## Open Questions

*(none — all design decisions resolved above)*
