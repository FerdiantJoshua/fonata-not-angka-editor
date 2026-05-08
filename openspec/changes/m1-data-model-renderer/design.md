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
- Dot note (type "dot"): tick duration = `base_ticks` where `base_ticks` is computed from the dot note's own `duration` field, using the same non-tuplet formula as any other note. The dot's `tickOffset` is the running sum like any other note — there is no special "preceding note" coupling.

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

### D7 — Dot is a fully independent Note type; no "dotted note" concept in the data model

**Decision:** The data model has **no concept of a "dotted note"**. A dot is just a `type: "dot"` Note with its own `duration` field, sitting next to other notes in `measure.notes`. A traditional dotted quarter happens to be representable as `[{ type: "note", duration: "quarter" }, { type: "dot", duration: "eighth" }]`, but the data layer does not assume the duration relationship — the dot's duration is whatever was stored, with no formula tying it to the preceding note.

`Note.type` union is `"note" | "rest" | "dot"`. `Note.dotted: boolean` does NOT exist.

The dot note occupies its own TickSlot, with width derived from its own `duration` (like any other note). The dot `<circle>` renders in that slot, not adjacent to the numeral.

**Keyboard input:** Pressing `.` in note input mode inserts a `type: "dot"` Note carrying the **currently-active duration** (just like pressing `1`–`7`). This is symmetric with note input — the sticky duration drives the dot's duration just as it drives a note's duration.

**Validation:** A dot note at position 0 in a measure (no preceding note) or immediately after a `type: "rest"` is rejected by the editor input guards. **Dot-after-dot is allowed** — required to represent double-dotted (or triple-dotted) notes such as `[half, dot quarter, dot eighth]`. The renderer draws the dot `<circle>` as-is regardless of position; it does not override invalid positions to rest style.

**Why fully independent (no formula):** Coupling the dot's duration to the preceding note would force the editor to recompute the dot whenever the preceding note's duration changes, and would prevent representing non-standard durations a user might intentionally want. Decoupling makes the data layer trivial and uniform — every note (including dots) has its own duration; nothing is implicit. It also leaves room for a future "press `.` to insert half the selected note's duration" convenience (see §6 of the product spec) without any data-model change.

**Why independent Note object instead of `dotted: boolean`:** Each Note maps to exactly one TickSlot. A dotted note needs two TickSlots; making the dot an independent Note naturally gives it its own slot, tickOffset, and overline count based on its duration — no special-case logic in the layout engine.

**MusicXML round-trip is the only place the "dotted note" pattern is recognized:**
- **Export.** The serializer scans for runs of `[note, dot, dot, ...]`. If the dot durations form the canonical halving sequence (`base/2`, `base/4`, ...), it emits a single `<note>` with N `<dot/>` elements. If any dot deviates from the halving sequence, the serializer emits the run as **tied notes** instead, preserving the user's exact durations.
- **Import.** A `<note>` with N `<dot/>` is split into `[base, dot d/2, dot d/4, ..., dot d/(2^N)]`. Tied note chains import as-is; the importer does not re-coalesce them into dot patterns.

**Impact on overline algorithm:** A `type: "dot"` Note follows the same duration-to-overlineCount mapping as all other notes. A dot with `duration: "eighth"` has `overlineCount = 1`; a dot with `duration: "sixteenth"` has `overlineCount = 2`. Dots participate in beam groups when their overlineCount is > 0, exactly as any other note would.

**Impact on lyrics:** A dot note is a syllable-bearing position. Common syllables on dots are `-` and `_`, but `Syllable.text` accepts any string (same as a note's lyric). The dot's TickSlot widens to accommodate the syllable using the same `max(slotMinWidth, lyric_syllable_width)` formula used for note slots — `slotMinWidth` for a dot is `fontSize × 0.35` (the circle's intrinsic width).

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

### D9c — Row packing: measuresPerRow is a maximum, with two distinct row-closing triggers

**Decision:** `score.measuresPerRow` is a **maximum** — the layout engine may place fewer measures per row when they don't fit. Two triggers close a row, with intentionally different mechanics:

```
maxRowWidth = canvasWidth − margins.left − margins.right − voiceLabelWidth − BAR_NUMBER_BOX_WIDTH
```

1. **Hard cap (count == measuresPerRow).** This is detectable *before* appending the next measure: if the current row already holds `measuresPerRow` measures, emit it immediately and start a new row. The incoming measure goes onto the fresh row. **No pop-and-retry is needed for this case** — there is nothing to "discover" because we know we have hit the cap before doing the append.
2. **Width overflow (count < measuresPerRow but appending would exceed maxRowWidth).** This can only be detected *after* appending. The algorithm pops the just-appended last measure, emits the shorter row, and starts a new row with the popped measure. The retry handles the edge case where lyric-wide or accidental-wide measures fill a row faster than `measuresPerRow` would suggest.
3. **Single measure too wide for any row.** If after a pop the row contains exactly one measure that *still* exceeds `maxRowWidth`, emit it anyway and reset — there is nothing smaller to fall back to.
4. **Forced break.** `score.lineBreaks` is consulted before each measure: if the upcoming measure's index appears in the array, emit the current row first and start fresh.

**Why two triggers instead of one:** An earlier draft used a single condition `count >= measuresPerRow OR sum(minWidth) > maxRowWidth` that always relied on append-then-pop. This is needlessly indirect for the hard-cap case — when we already know we are at the maximum, we should not append the next measure into the row only to immediately remove it. Splitting the triggers keeps the code straightforward: hard cap is handled by a pre-append check, width overflow by a post-append check.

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
| Row packing retries may be O(M × measuresPerRow) in worst case | Hard cap is now handled without a retry (pre-append check), so retries only happen for genuine width overflow. Acceptable for M1. Future improvement: binary search for optimal measure count per row. |
| Dot note validation (dot at position 0, dot after rest) must be enforced at the editor layer | Keyboard input guards reject those positions; dot-after-dot is intentionally allowed. The renderer does not override invalid dot positions — it renders the dot circle as-is. |
| Non-standard dot durations cannot map to MusicXML `<dot/>` | Serializer falls back to tied notes. The data model never coerces or rejects non-standard dot durations — they are valid first-class state. |

## Open Questions

*(none — all design decisions resolved above)*
