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

### D4 — Dynamic measure division via LCM; TickSlot replaces BeatColumn

**Decision:** Per-measure `division` (ticks per quarter note) = `lcm(60, d1, d2, ...)` where each `di` is the tuplet `ratio.actual` denominator for notes in that measure. Default is 60 (no tuplets). `BeatColumn` is renamed `TickSlot`. A TickSlot represents one unique `tickOffset` where at least one note begins.

**Tick duration formula:**
- Non-tuplet note of base duration `b`: `ticks = 4 × division / denominator_of_b`
  - Quarter: `division`; Eighth: `division / 2`; 32nd: `division / 8`
- Tuplet note with ratio `{actual, normal}` at base duration `b`: `ticks = base_ticks × normal / actual`
  - Triplet eighth (3:2): `ticks = (division/2) × 2/3 = division/3`
  - Septuplet quarter (7:4): `ticks = division × 4/7`
- Dotted note: total ticks = `base_ticks × 1.5`. Dot slot at `tickOffset + base_ticks` (separate TickSlot).

**Why 60 as default:** 60 is the LCM of 3, 4, 5, 6, 10, 12, 15 — covers most common simple and compound subdivisions. Dynamic adjustment handles tuplets.

**Why TickSlot (not proportional x):** Proportional spacing wastes space (a whole note would be 32× wider than a 32nd). Per-slot widths based on note glyph widths are more legible.

**Alternative considered:** Hardcoded 840 (LCM of 2–7 plus 8) as fixed universal division. Rejected because wasteful when no tuplets are used, and still doesn't handle future tuplets gracefully.

---

### D5 — Overline algorithm: top-down stacking, tuplet-always-connected, measure-first input

**Decision:** See `specs/overline-algorithm/spec.md` for the full algorithm. Key decisions:

**Stacking direction — top-down:** Level 1 (primary) is the topmost overline (furthest from numeral). Higher levels sit progressively closer to the numeral. Formula: `level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)`. This matches hand-engraved not angka convention.

**Tuplet overlines always connected (Rule 2):** Tuplet notes form one unbroken beam group regardless of beat boundaries. Normal notes still group by tickOffset beat boundary (Rule 1).

**OverlineRenderer input — measure-first:** The renderer receives `MeasureOverlineData[]` — a flat array where each entry holds the measure's `division` and a `parts: Record<partId, NoteLayout[]>` map. `division` is a per-measure property; placing it at the measure level avoids duplication across parts.

**Alternative considered (part-first):** `Record<partId, Array<{measureIndex, division, notes}>>`. Rejected: `division` would need duplication per-part, and the rendering loop would need to re-group by measure for barlines.

---

### D6 — Accidental slash rendering

**Decision:** M1 renders sharp as `/` (forward-diagonal SVG line over the numeral) and flat as `\` (backward-diagonal). Natural stays `♮` (text). The slash fits within the numeral bounding box — no extra slot width needed for sharp/flat.

**Future style toggle:** `ScoreDisplaySettings.accidentalStyle: "slash" | "symbol"` reserved for a future milestone. The data model's `Note.accidental` is renderer-agnostic.

---

### D7 — Dotted note as two independent tick slots

**Decision:** A dotted note occupies two TickSlots: the note slot (at `tickOffset`) and a dot slot (at `tickOffset + baseDuration_ticks`). The dot slot width = the natural width of the augmentation duration. The augmentation dot `<circle>` renders in the dot slot's x-range, not adjacent to the numeral.

**Why not place the dot beside the numeral:** Placing the dot adjacent causes beat misalignment when voice 1 has a dotted eighth and voice 2 has two sixteenths. The dot slot occupies space proportional to its musical duration; subsequent notes align correctly.

**Impact on overline algorithm:** The dot slot is NOT a `NoteLayout` entry — only actual notes have `NoteLayout` rows. The dot slot is a `TickSlot` with no associated note; it reserves horizontal space.

---

### D8 — Renderer as a pure React component, not a raw function

**Decision:** `ScoreCanvas` is a React component (`React.FC<ScoreCanvasProps>`) that returns an `<svg>` element. No internal state.

**Rationale:** React handles re-render diffing. Wrapping in a component keeps it compatible with the existing shell without structural changes.

---

### D9 — Two-pass rendering: layout first, draw second

**Decision:** The renderer performs distinct passes in order:
1. **Layout pass** — computes `LayoutPlan`: row assignments, measure x-positions, TickSlot x-positions per measure, dynamic division per measure.
2. **Draw pass** — uses `LayoutPlan` to place every SVG element (numerals, dots, slashes, articulations).
3. **Overline pass** — uses final note x-positions from the draw pass (via `MeasureOverlineData[]`).

**Rationale:** Trying to compute positions and draw simultaneously leads to the beat-misalignment bug in the prototype. Separating layout from drawing makes each pass independently testable.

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
| LCM can get large for exotic tuplets (e.g. 11-tuplet: lcm(60,11)=660) | Acceptable — large divisions only increase coordinate precision, not rendering complexity |
| Dotted-note two-slot approach wastes horizontal space vs. adjacent dot | Intentional — the dot represents real musical duration. Scores will be slightly wider for dotted-note-heavy passages |
| Slash accidental is unconventional vs. `#`/`b` | It's the native not angka convention. The future style toggle addresses users who prefer `#`/`b` |
| `Voice`→`Part` rename is a breaking change on the prototype data | The prototype is not persistent data — no migration needed before M1 implementation |
| Vite migration may break Tailwind CSS v4 config | Test the build immediately after scaffold setup. Use `@tailwindcss/vite` plugin, not PostCSS. |
| Demo score may not cover all rendering edge cases | Design the demo score explicitly against the feature checklist in `specs/score-data-model/spec.md`. |

## Open Questions

*(none — all design decisions resolved above)*
