# Design: m7-layout-editing-conveniences

## Context

M7 adds the remaining keyboard editing conveniences (clipboard, select-all, duplicate measure, line-break command) and finally renders the multi-rest collapse model fields that have existed unrendered since M1. All behavioral decisions were made during exploration (`openspec/explore/2026-07-04-m7-layout-editing-and-m75-mouse.md`, Decisions 1–15); this design translates them into architecture. The mouse layer (hit testing, context menu) is deliberately excluded — it is the M7.5 change.

Current state relevant to this design:

- The tick-based entry engine in `src/model/mutations.ts` keeps measures complete by construction (greedy remainder fill / greedy rest consume, cross-measure, auto-append). Paste reuses this machinery.
- Selection is a contiguous note-ID range within one part (`selectionAnchor` + `selection: string[]`, `resolveNoteSequence`).
- `Score.lineBreaks` is already consumed by `packMeasuresIntoRows` (`src/renderer/layout.ts`); only the toggle command and marker are missing.
- `Measure.collapsed` / `collapseGroupSize` exist on the model and are cloned by `addPart`, but no code sets or renders them.
- zundo partializes on `score` only — anything stored outside `score` creates no undo entries.

## Goals / Non-Goals

**Goals:**

- Full-fidelity clipboard: copy/cut/paste of note runs including fully-inside slurs, anchored annotations, and lyric syllables, with all note-ID references remapped on paste.
- Overwrite-paste that can never produce an incomplete measure.
- `Ctrl+A`, `Ctrl+D`, `Ctrl+Shift+Enter`, and multi-rest collapse/expand reachable keyboard-first (toolbar as the secondary path).
- Collapsed multi-rest rendering that reflows layout correctly and behaves as a single navigation stop.
- Spec v19 → v20 refinement folding in the exploration decisions.

**Non-Goals:**

- Mouse interactions of any kind (M7.5), marquee select (post-v1), free-pixel annotation offset (v2), MusicXML serialization of the new preferences (M8), guaranteed cross-application clipboard interop.

## Decisions

### D1 — Clipboard payload: a self-contained `ClipboardPayload` type, not raw `Note[]`

```
ClipboardPayload {
  schemaVersion: 1
  sourcePartId: string            // provenance only; paste never requires it
  notes: Note[]                   // ordered run, auto-expanded (D2), IDs are ORIGINAL ids
  slurs: { startNoteId, endNoteId }[]        // only slurs fully inside the run
  annotations: AnnotationSeed[]              // annotations anchored to a note in the run (type/value/italic + noteId + relative measure offset)
  lyrics: { verseIndex, noteId, syllable }[] // syllables under run notes, per verse
  tickLength: number              // total run length, for validation/logging
}
```

Original note IDs inside the payload act as internal cross-references (slur endpoints, annotation anchors, lyric slots). On paste a single `remapIds(payload) → { notes, idMap }` helper generates fresh `makeId()` IDs and rewrites every reference. `duplicateMeasure` (D5) reuses the same helper — one remap implementation, two call sites.

*Alternative rejected:* copying only `Note[]` and reconstructing attachments heuristically — cannot express slur endpoints or verse mapping.

### D2 — Copy auto-expands to whole tuplet groups and note+dot runs

`normalizeSelectionForClipboard(score, selection)` widens the effective range outward until: no tuplet group is split (contiguous `position` start→…→end kept whole) and no `type:"dot"` note is separated from its head note. Applied identically by `Ctrl+C` and `Ctrl+X`. The visual selection in `editorState` is updated to the expanded range so the user sees what was actually copied.

### D3 — Paste = overwrite from cursor via the existing tick engine

`pasteAtCursor(score, cursor, payload)`:

1. Remap IDs (D1).
2. Consume `payload.tickLength` ticks forward from the cursor using the same greedy-consume/split rules as note entry — crossing barlines, auto-appending measures at score end. The payload's notes are written in as-is (durations preserved; no re-quantization), so completeness holds by construction.
3. **Target-side cleanup:** collect the IDs of every target note consumed/replaced; drop slurs with either endpoint in that set, drop annotations anchored to it, clear lyric syllables on it — *then* attach the payload's slurs/annotations/lyrics via `idMap`.
4. Lyric verse mapping: payload syllables land at the same `verseIndex` in the target part; missing verses are lazily created (mirrors M4's lazy verse-1 creation).
5. Returns `{ score, newCursor }` (cursor after the pasted run) — one undo step.

Edge rule: a tuplet group in the payload is written as an atomic unit; if the measure remainder cannot hold it contiguously, the group continues into the next measure only if the engine's existing tuplet rules allow, otherwise paste is rejected with a toast (logged) rather than silently mangling the tuplet.

### D4 — Clipboard storage: module-level singleton + best-effort system mirror

The internal clipboard is a module-level variable in a new `src/model/clipboard.ts` (not `editorState`: no rendering depends on clipboard contents, and keeping it out of the store avoids zundo/persistence questions entirely). On copy/cut it is also mirrored to `navigator.clipboard.writeText(JSON.stringify(payload))`, fire-and-forget. On paste: internal clipboard wins; if empty, try reading the system clipboard and parsing a `schemaVersion`-tagged payload. Every deviation — permission denied, unparseable/foreign payload, mirror write failure — is `console.warn`-logged and surfaced via the existing toast hook (`hooks/use-toast.ts`). Simple by decision; no retry logic, no `paste` DOM-event interception.

### D5 — `duplicateMeasure(score, measureIndex)` is column-wise and reuses the remap helper

Builds, for every part, a clone of measure `measureIndex` with fresh note IDs; copies `barlineEnd`, lyrics, fully-inside slurs, and annotations anchored in the measure; explicitly does **not** copy `keyChange` / `timeSignatureChange` (point events). Inserted after `measureIndex`; all subsequent `Measure.index` values, `Score.lineBreaks` entries, and annotation `measureIndex` anchors ≥ insertion point shift by +1 (same bookkeeping as the existing insert-measure mutation — audit it and share the shift helper).

### D6 — Line-break toggle is a trivial mutation + a marker glyph in the barline pass

`toggleLineBreak(score, measureIndex)` inserts/removes `measureIndex` in the sorted `Score.lineBreaks`. Marker: a small return-arrow glyph (`↵`) rendered by Pass 5 (`barline-renderer.tsx`) above the start barline of each measure listed in `lineBreaks` — screen-only decoration excluded from print/export rendering (consistent with cursor/highlight overlays). Click-to-remove arrives with M7.5 hit testing.

### D7 — Collapse: layout-level pseudo-measure, column invariant enforced by the mutation

- `collapseMeasures(score, startIndex, count)` validates the precondition — every note of every part in the range is a rest (voice 1; and no `keyChange`/`timeSignatureChange`/non-regular `barlineEnd` inside the range except on the last measure) — then sets `collapsed: true` on all measures in range **in every part**, and `collapseGroupSize: count` on the first measure of each part's group. `expandMeasures` clears them. Invalid preconditions → toast, no-op.
- **Layout:** `packMeasuresIntoRows` treats a collapsed group as one pseudo-measure of fixed width (`COLLAPSED_BLOCK_WIDTH` ≈ 2 × base measure width) that never splits across rows. Hidden measures produce no TickSlots. `computeInvalidMeasures` skips collapsed measures (all-rest precondition makes flagging impossible anyway).
- **Rendering:** a thick horizontal bar centered in each part's band across the block, with the measure count above the first part's band; normal barlines at both edges. Bar numbers keep counting through hidden measures (numbering is index-based already).
- **Navigation:** the cursor treats the block as a single stop — a synthetic cursor position at the group's first measure, first note. Any content-changing key while on the block first runs `expandMeasures`, then applies the edit (one undo step for the expand, one for the edit). Keyboard command: toolbar button + `Ctrl+Shift+M` (collapse selection-spanned rest columns / expand when on a block).

*Alternative rejected:* rendering collapsed measures at zero width but keeping their slots — leaks phantom slots into overline grouping, lyric layout, and hit testing later.

### D8 — `Ctrl+A` scope

Selects the full note sequence of the cursor's part (all measures, voice 1) via `resolveNoteSequence`; anchor = first note. Stays within the single-part contiguous selection model — no cross-part selection introduced.

## Risks / Trade-offs

- [Paste tuplet-vs-measure-boundary conflicts] → atomic-tuplet rule with explicit reject + toast (D3); scenario covered in specs and tests.
- [Target-side cleanup misses a reference kind] → cleanup is centralized in one `detachNotes(score, noteIds)` helper used by paste, cut, and (already-needed) future deletion paths; unit-tested against slurs, annotations, lyrics.
- [Index-shift bookkeeping in `duplicateMeasure` diverges from insert-measure] → extract and share the existing shift logic instead of duplicating it (D5).
- [Collapsed pseudo-measure interacts with `lineBreaks` and `measuresPerRow` counting] → the group counts as one measure for row packing; a `lineBreaks` entry pointing inside a group is treated as pointing at the group start; specced explicitly.
- [System-clipboard permissions vary by browser] → by decision: best-effort, internal SSOT, log + toast on deviation; no functionality depends on the mirror.
- [zundo undo granularity for expand-then-edit] → accepted: two undo steps (expand, then edit) — predictable and simpler than transaction batching.

## Open Questions

None — all 15 exploration decisions are incorporated; remaining details (exact glyph metrics, `COLLAPSED_BLOCK_WIDTH` value) are implementation-time choices within specced constraints.
