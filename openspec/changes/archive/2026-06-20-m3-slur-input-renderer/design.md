## Context

M1 delivered the 7-pass SVG renderer and the canonical data model. M2a delivered Zustand state management. M2b delivered keyboard note entry and the cursor overlay (Pass 7). `Slur` is already in `types.ts` and `DEMO_SCORE.slurs` carries a sample slur — but no pass renders it and no input path creates one. The existing tie arc renderer also has a latent row-split bug: `renderTieArc` draws a single Bézier between two absolute coordinate pairs, producing a diagonal smear when the tied notes are on different score rows.

## Goals / Non-Goals

**Goals:**

- Render all `Score.slurs` as smooth Bézier arcs (Pass 8), sitting visually above every other score layer.
- Fix the tie arc row-split bug so ties crossing a line break render as two properly clamped arc segments.
- Reserve dedicated vertical space for slur arcs in the layout pass so arcs never overlap octave dots, overlines, or articulations.
- Provide a minimal keyboard-driven range selection (`Shift+←/→`) that feeds slur creation.
- Wire `Ctrl+Shift+S` to create or remove slurs over the selection.
- Extend the cursor/selection overlay (Pass 7) to highlight the full selection range.

**Non-Goals:**

- Slur direction other than `"above"` (M4).
- Slur properties panel; `panelMode:"slur"` stays unused (M4).
- Mouse or click-based selection / slur deletion (M7).
- `Ctrl+C/V/X`, `Ctrl+A`, `Ctrl+D` selection operations (M7).
- Tie direction change — ties remain downward (not planned).

## Decisions

### Decision 1 — Slur input: selection-first, keyboard-only (chose Option A)

**Options considered:**
- **A. Shift+←/→ selection + Ctrl+Shift+S toggle** — minimal, keyboard-first. Reuses the cursor machinery. Selection state lives in `editorState`.
- **B. Bracket-mode** — dedicated slur-entry mode; press `S` to mark start, press `S` again to mark end. Simpler state, but awkward for correcting the start after marking it.

**Chosen: A.** It is consistent with how most notation software works and aligns with the deferred M7 selection system (Shift+←/→ will later serve copy/cut/paste as well). The incremental cost of pulling Shift+←/→ forward from M7 is low; the keyboard handler already consumes but ignores those keys.

### Decision 2 — Row-split arc geometry

Ties and slurs crossing a row break are split into per-row segments. For a two-row split:
- **Start row:** arc from the start-note center, curving upward, terminating at the row's right content edge.
- **End row:** arc from the row's left content edge, curving upward, terminating at the end-note center.

For slurs crossing 3+ rows (possible because slurs span arbitrary note ranges), each interior row gets a shallow full-width arc segment. Ties only ever connect two adjacent notes, so a tie is at most a 2-row split.

Row membership is determined from `LayoutPlan.rows` by scanning each `RowLayout.measures` list for the measure index of each endpoint.

### Decision 3 — Slur vertical clearance: dedicated per-row band

**Options considered:**
- **A. Naïve fixed offset** — arc apex is always N pixels above the part top. Simple, but arcs will overlap articulations or overlines on tall rows.
- **B. Per-note clearance inline** — compute clearance per-slur on the fly in the renderer.
- **C. Dedicated per-row slur band in the layout pass** — layout precomputes the maximum above-stack height per row per part; the slur band reservation is part of row height so barlines and row spacing all inherit the taller measurement.

**Chosen: C.** This is the correct approach for print-quality output. The layout pass already aggregates per-note `aboveSpaceForNote`; extending it to include slur clearance keeps all geometry in one pass and ensures downstream passes (barlines, header Y positions) are automatically correct.

The slur band is computed last in the task list: slurs can be rendered with a naïve fixed clearance in the first working version, with the proper band reservation added in the final task.

### Decision 4 — Toggle-off rule for Ctrl+Shift+S

When `Ctrl+Shift+S` is pressed with a selection:
1. Trim the selection's endpoints inward to the nearest `type:"note"` (skip rests and dots).
2. If fewer than 2 notes remain → no-op.
3. If **every** note in the trimmed range already falls inside an existing `Slur` on the same part → **remove** that slur.
4. Otherwise → **create** a new `Slur` with `startNoteId`/`endNoteId` = the trimmed min→max notes, `direction: "above"`.

This single toggle path avoids a separate "remove slur" shortcut.

### Decision 5 — Selection scope constraint

A selection SHALL be contiguous within **one part and one voice**. It may cross measure boundaries and row breaks, but never cross parts or voices. This matches the scope of a slur (a `Slur` has a single `partId`). Voice 1 is the only voice in M3 (polyphony is M5+), so the cross-voice restriction is currently a no-op guard.

`selectionAnchor: CursorPosition | null` is added to `EditorState`. On the first `Shift+arrow`, the anchor is set to the current cursor. The `selection: string[]` array is repopulated with in-range note IDs every time the cursor moves with shift held. A plain (non-shift) arrow or a note entry collapses the selection (clears anchor, sets `selection` to `null` or `[cursorNoteId]`).

## Risks / Trade-offs

- **Slur band adds layout complexity** → Mitigation: sequenced last; the renderer works correctly (visually) without the band by using a naïve offset first.
- **Row membership scan is O(rows × measures)** — acceptable for typical score sizes (< 100 measures, < 20 rows), but could be precomputed into a `Map<measureIndex, rowIndex>` index for large scores.
- **Shift+←/→ reclaimed from M7 no-ops** — the M7 spec note that these are "reserved" is updated to document them as active in M3. No existing behavior changes; the keys were no-ops before.
- **Toggle-off removes an entire existing slur** even if the selection only partially overlaps it. This is the simplest rule; a partial-removal UI is deferred.

## Open Questions

None. All design decisions were resolved in the 2026-06-16 exploration session.
