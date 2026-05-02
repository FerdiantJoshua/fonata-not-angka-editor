## Context

The project has a UI baseline prototype (Next.js 16.2) whose types diverge from the spec. Spec v0.4 resolved all data model open questions. M1 must replace the prototype's ad-hoc types with the canonical model and produce a correct, spec-aligned SVG renderer — with no interaction yet. The renderer is the hardest part of the whole editor; getting it right now prevents compounding mistakes in later milestones.

Current state of `score-canvas.tsx`: beat alignment is broken, overlines are not beam-grouped, dynamic modifier spacing is not implemented, and the type definitions are inconsistent with the finalized spec.

## Goals / Non-Goals

**Goals:**
- Migrate scaffold from Next.js → Vite
- Define the canonical TypeScript data model in a dedicated `src/model/` module, exported from a single `index.ts`
- Implement the full SVG rendering pipeline as a pure function up through: layout engine (beat-column grid), note renderer (numeral + octave dots + accidentals + articulations), overline renderer (beam grouping algorithm), barline renderer, score header (title/subtitle/composer/lyricist/tempo/key)
- Produce a hardcoded multi-voice demo score that exercises all rendering features: all durations including 32nd, all octaves, accidentals, dotted notes, all articulations, double barlines, key change annotation
- Pass visual spot-check against reference Parnumation output (spec §1.2)

**Non-Goals:**
- No click/keyboard interaction
- No Zustand store (plain `useState` with hardcoded data)
- No slur/tie arcs, lyric rows, or annotation rendering
- No import/export, localStorage
- No print/PDF

## Decisions

### D1 — Data model in `src/model/`, not co-located with the page

**Decision:** Place all canonical types in `src/model/types.ts` and the demo score in `src/model/demo-score.ts`. `App.tsx` imports from there.

**Rationale:** When Zustand is introduced in M2, the store will import from `src/model/`. Co-locating types in `App.tsx` (prototype pattern) creates circular import risk and makes the model harder to find.

**Alternative considered:** Keep types in `App.tsx` temporarily, extract later. Rejected — "extract later" always costs more.

---

### D2 — Renderer as a pure React component, not a raw function

**Decision:** `ScoreCanvas` is a React component (`React.FC<ScoreCanvasProps>`) that returns an `<svg>` element. The props interface is the contract between the store and the renderer.

**Rationale:** React handles re-render diffing. The renderer itself contains no state. Wrapping it in a component (rather than a bare function returning an SVG string) keeps it compatible with the existing shell without structural changes.

---

### D3 — Two-pass rendering: layout first, draw second

**Decision:** The renderer performs two distinct passes:
1. **Layout pass** — computes `LayoutPlan`: row assignments, measure x-positions, beat-column x-positions per measure.
2. **Draw pass** — uses `LayoutPlan` to place every SVG element.

The overline renderer runs as a third pass after the draw pass, because it needs final note x-positions.

**Rationale:** Trying to compute positions and draw simultaneously leads to the beat-misalignment bug in the prototype. Separating layout from drawing makes each pass independently testable.

---

### D4 — Beat-column grid for note placement

**Decision:** Within each measure, time is divided into beat columns. Each beat column width = `max(natural widths of all notes landing on that beat, across all voices)`. Notes within a beat are left-aligned to their beat column.

**Implementation:** For a 4/4 measure, beat resolution is at the 32nd-note level (32 slots per measure). Each note occupies a slot range `[start, start + duration_in_32nds)`. For each slot index, collect the widest note across all voices and accumulate column widths left-to-right.

**Rationale:** This guarantees vertical beat alignment across all voices regardless of how many subdivisions each voice has per beat (spec §4.5 beat alignment requirement).

---

### D5 — Overline algorithm: beat-group span + partial secondary overlines

**Decision:** See `specs/overline-algorithm/spec.md` for full algorithm. Summary:
- Group notes by beat boundary. Each group gets one continuous primary overline segment spanning from the first note's left edge to the last note's right edge.
- For double-overline notes (sixteenth) within a beat group that also contains single-overline notes (eighth), a shorter secondary overline is drawn covering only the sixteenth notes.
- Triplet brackets sit above all overlines.

---

### D6 — Vite migration strategy

**Decision:** Create a fresh Vite scaffold (`pnpm create vite@latest`), then manually move `components/`, `app/` → `src/`, and `public/`. Delete Next.js-specific files (`next.config.mjs`, `app/layout.tsx`, `next-env.d.ts`).

**Rationale:** A fresh Vite scaffold is cleaner than patching `next.config.mjs`. The component code is framework-agnostic; only the entry point and routing differ.

---

### D7 — No Zustand yet, plain `useState`

**Decision:** M1 uses `useState` in `App.tsx` to hold the hardcoded `Score`. The Zustand store is M2 work.

**Rationale:** Zustand + zundo setup is non-trivial; adding it to M1 scope risks the milestone. The store contract (what actions it exposes) is easier to design once the data model is stable.

## Risks / Trade-offs

| Risk | Mitigation |
|---|---|
| Overline algorithm is complex; edge cases may surface during implementation | Spec the algorithm in detail (including edge cases) before implementation begins. The M1 subtask for the algorithm spec is a blocker for renderer implementation. |
| Beat-column layout may be slow for large scores (many voices × many measures) | Accept for M1 (performance is not a v1 concern). Add a debounce on the render call. Revisit if needed in M9. |
| Vite migration may break Tailwind CSS v4 + PostCSS config | Test the build immediately after scaffold setup before moving any components. Tailwind v4 with Vite requires `@tailwindcss/vite` plugin, not the PostCSS approach. |
| Demo score may not cover all rendering edge cases | Design the demo score explicitly against a checklist of all rendering features. Checklist is part of the tasks spec. |

## Open Questions

*(none — all design decisions resolved above)*
