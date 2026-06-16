# M3 Slur, Tie, Articulation — Exploration Notes
**Date:** 2026-06-16  
**Status:** All decisions resolved. Ready to propose.  
**Next action:** `opsx:propose` a single change — M3 (slur input + renderer, range selection, row-split arcs for ties & slurs). All design decisions are in §2 and §6. Spec will be bumped during the proposal (slur/tie/selection sections + Pass 8 slur renderer + row-split note).

---

## 1. Codebase Assessment (as of M2 completion)

The headline finding: **M3 is ~70% already built.** Most of the nominal M3 deliverable ("tie arcs across barlines, slur input + renderer, accent/staccato/fermata") shipped in M1 and M2b. The real remaining work is **slurs, end to end**, plus a row-split fix for the existing tie renderer.

### M3 deliverables — current status

| M3 deliverable | Status | Where |
|---|---|---|
| Accent / staccato / fermata render | ✅ DONE | Pass 4 `articulation-renderer.tsx` |
| Articulation toggles | ✅ DONE | `toggleArticulationOnNote` + `Shift+A/D/E` + toolbar buttons |
| Tie data + toggle (`-`) | ✅ DONE | `toggleTiedOnNote`, keyboard `-` |
| Tie arc render | ✅ DONE | `renderTieArc` (`note-renderer.tsx:155`) |
| Tie across a **barline** | ✅ DONE | `nextNoteId` map resolves cross-measure next note (`note-renderer.tsx:201`) |
| Tie/slur across a **row break** | ❌ BROKEN | `renderTieArc` draws one Bézier between absolute coords → broken diagonal across whitespace when the two notes are on different rows |
| Slur data model | ✅ EXISTS | `Slur` interface (`types.ts:93`); `DEMO_SCORE.slurs` has `slur-1` (`demo-score.ts:411`) |
| Slur **renderer** | ❌ MISSING | No pass renders `Score.slurs`; `slur-1` is invisible |
| Slur **input** | ❌ MISSING | `isSlurActive` is a fake local UI flag (`App.tsx:41`); `onSlurToggle` just flips it |
| Range **selection** | ❌ MISSING | `editorState.selection: string[]` only ever holds one id; `Shift+←/→` is an M7 no-op (`useKeyboardHandler.ts:81`) |
| Slur **mutations** | ❌ MISSING | No add/remove slur in `mutations.ts` |

### Stale artifacts found
- **`App.tsx:40` comment** says "Real slur creation is M4" — contradicts the milestone table (slurs are **M3**). Comment + the fake `isSlurActive` flag to be removed.
- **`UiState.panelMode`** already includes a `"slur"` slot — unused; stays unused in M3 (see §6f).
- **`useKeyboardHandler.ts:73-84`** consumes `Ctrl+A/D/C/V/X` and `Shift+←/→` as M7 no-ops. M3 reclaims `Shift+←/→` (selection) and adds `Ctrl+Shift+S`; the rest stay M7 no-ops.

### What exists and is correct (build on it)
- 7-pass renderer: layout → notes → overlines → articulations → barlines → header → cursor.
- `cursor-renderer.tsx` (Pass 7) — single-note cursor overlay; extend for multi-note selection highlight.
- `layout.ts` `aboveSpaceForNote` (line 180) reserves row height for overlines + tuplet bracket + articulations — **but not slurs**. This is the integration point for the dedicated slur band (§6c).
- `note-renderer.tsx` `nextNoteId` map already resolves cross-measure next notes for ties — reuse the same resolution path for the row-split logic.

---

## 2. Design Decisions Made in This Session

### 2a. Slur input via minimal range selection (keyboard-first) — Decision 1 = Option A

Slur input is **selection-first** per spec §3.7. M3 pulls a **minimal** range-selection mechanism forward from M7 — just enough to drive slur creation:

- `Shift+→` / `Shift+←` extend a contiguous range from the cursor.
- `Ctrl+Shift+S` applies/removes the slur over the selection.
- M7 later generalizes selection for copy/paste/cut and `Ctrl+A`. Those stay M7 no-ops in M3.

**Selection scope (§6a):** a contiguous range within **one part + one voice**. May cross measures/barlines and row breaks; **may not cross parts or voices**. A plain (non-shift) arrow collapses selection to the cursor. `Shift+arrow` works in both `select` and `input` mode; typing a note collapses the selection first, then does normal entry.

**Selection anchor:** add a `selectionAnchor: CursorPosition | null` to `editorState`. On first `Shift+arrow`, anchor = current cursor; the range is `[min(anchor,cursor) .. max(anchor,cursor)]` resolved to the flat note sequence of that part+voice. `selection: string[]` is repopulated with the in-range note ids on every extend.

### 2b. Slur renderer — new Pass 8 (Bézier arc, above everything)

A new `src/renderer/slur-renderer.tsx` runs **after** the cursor pass conceptually but is composed in `ScoreCanvas` so the arc sits above notes/overlines/articulations in both geometry and DOM order.

- Input: `LayoutPlan`, `Score.slurs`, and an above-stack anchor per note.
- For each `Slur`, resolve `startNoteId`/`endNoteId` → `NoteLayout`s.
- Arc is a thin, smooth Bézier **above** the notes (direction `"above"` only in M3), clearing the tallest above-stack element under the slur's horizontal span (§6c).

### 2c. Row-split arcs for ties AND slurs — Decision 2

`renderTieArc` (and the new slur renderer) must handle endpoints on **different rows**:

- **Same row:** one Bézier (current behavior).
- **Start row R, end row R+1:** two segments — start note → row R right content edge; row R+1 left content edge → end note.
- **3+ rows (slurs only; rare):** first row trailing segment + shallow full-width segments on each middle row + last row leading segment.
- Ties only ever connect two adjacent notes, so a tie is at most a 2-row split.

This requires per-row clamping of the arc endpoints to the row's content extent. The renderer must know, for each spanned note, which `RowLayout` it belongs to (already derivable from `plan.rows`).

### 2d. Slur mutations (pure, in `mutations.ts`)

- `toggleSlurOnSelection(score, selection, partId) → { score }`
  - Trim endpoints inward to the nearest `type:"note"` (skip rests/dots) (§6b).
  - If fewer than 2 notes remain → no-op (return score unchanged).
  - **Toggle-off rule (Decision 4):** if **every** selected note falls inside an existing slur on that part → remove that slur. Otherwise → create a new `Slur{ id, partId, startNoteId, endNoteId, direction:"above" }` from the trimmed min→max notes.

### 2e. Selection visual

Extend Pass 7 (`cursor-renderer.tsx`) to render a **lighter highlight** on every note in `selection[]`, with the cursor note still rendered distinctly on top.

---

## 3. Data Model & State Changes

No change to `Slur` (already canonical). `EditorState` gains one field:

```typescript
interface EditorState {
  mode: "select" | "input"
  cursorPosition: CursorPosition | null
  selectionAnchor: CursorPosition | null   // NEW — anchor for Shift+arrow range
  selection: string[] | null               // now holds the full in-range note ids
  activeDuration: Duration
  activeAccidental: Accidental | null
  activeOctaveShift: number
  activeArticulations: ArticulationMark[]
  activePart: string | null
}
```

`Slur` (unchanged, for reference):
```typescript
interface Slur {
  id: string
  partId: string
  startNoteId: string
  endNoteId: string
  direction: "above" | "below"   // M3 writes "above" only
}
```

---

## 4. Slur Renderer (Pass 8)

**New pass:** `renderSlurs(plan, score, slurAnchors) → SVG elements`, composed in `ScoreCanvas` above all other content.

Lookup path per slur:
```
Slur { startNoteId, endNoteId, partId }
  → plan note layouts for both ids → NoteLayout { x, y, slotX, slotWidth, topY }
  → determine row(s) each endpoint belongs to
  → if same row: one Bézier above the span, clearing maxAboveStack under the span
  → if different rows: split into per-row segments clamped to row content edges
```

**Vertical placement:** the arc apex sits above `slurBandTop` for the row — a y computed from the tallest above-stack element (numeral cap + octave dots + overlines + tuplet bracket + articulations) of any note under the slur's horizontal extent, plus a clearance gap and the arc bulge.

---

## 5. Layout Integration — dedicated slur band (Decision 3)

Slurs get **dedicated vertical space** that grows bar & row height (prioritized last in the milestone, but done properly — the arc must never overlap octave dots, overlines, or articulations).

Approach:
- Today `aboveSpaceForNote` (`layout.ts:180`) reserves per-note above-space (overlines + tuplet bracket + articulations).
- Add a **per-row slur band**: for each row, find all notes under any slur's horizontal span; the band height = `max(above-stack of those notes) + slur clearance gap + arc thickness`. This band is added on top of the row's `maxAbove` for the relevant part(s).
- Barlines (which span `partTops[firstPartId] → rowContentBottom`) inherit the taller row automatically since `partTops` shift down.

> The slur band is the most involved piece. It is sequenced **last** in the M3 task list: slurs can be rendered with naïve clearance first, then the dedicated-band reservation added so row heights formally accommodate the arc.

---

## 6. Resolved Decisions (from exploration session 2026-06-16)

### 6a. Selection scope ✅
Contiguous range within one part + one voice. Crosses measures/barlines and row breaks; never crosses parts or voices. Plain arrow collapses to cursor. `Shift+arrow` valid in both modes; note entry collapses selection first.

### 6b. Endpoints with rests/dots ✅
Trim the selection's endpoints inward to the nearest `type:"note"` (skip rests and `type:"dot"`). Fewer than 2 notes → `Ctrl+Shift+S` is a no-op. Rests/dots inside the span are fine.

### 6c. Slur vertical clearance ✅
Dedicated band above the tallest above-stack element under the slur span. Arc apex above all octave dots, overlines, and articulations. Affects bar & row height. Sequenced last.

### 6d. Multi-measure / cross-barline slurs ✅
Allowed, no measure-count limit. Single arc when both endpoints share a row; split-arc only when a row break falls between them.

### 6e. Row-split geometry ✅
Start row: start note → row right content edge. End row: row left content edge → end note. 3+ rows (slurs only): shallow full-width segment on each middle row. Ties: at most a 2-row split.

### 6f. Deferred scope ✅
- Tie **direction stays downward** (current M1 behavior); M3 only fixes its row-split, not its shape.
- **No slur-properties panel** in M3 — `panelMode:"slur"` stays unused; direction is `"above"` only.
- **Mouse interaction deferred** — no Shift+Click selection, no click-arc-to-delete. Keyboard `Ctrl+Shift+S` toggle-off is the only removal path in M3 (click selection / hit-testing remains an M1 limitation, see #7).
- Rewire toolbar Slur button to the real toggle; delete the stale "Real slur creation is M4" comment (`App.tsx:40`) and the `isSlurActive` flag.
- `Ctrl+C/V/X`, `Ctrl+A`, `Ctrl+D` remain M7 no-ops. M3 reclaims only `Shift+←/→` and adds `Ctrl+Shift+S`.

### 6g. Toggle-off rule ✅
If every selected note is inside an existing slur on the part → remove that slur. Otherwise → create a new slur over the trimmed selection.

---

## 7. Files That Change

| File | Change |
|---|---|
| `src/model/types.ts` | Add `selectionAnchor` to `EditorState` (lives in store) — no model type change to `Slur` |
| `src/store/useEditorStore.ts` | Add `selectionAnchor` to `EditorState`; init `null` |
| `src/model/mutations.ts` | **New** `toggleSlurOnSelection`; selection-range helpers (resolve part+voice note sequence, extend/collapse range) |
| `src/hooks/useKeyboardHandler.ts` | `Shift+←/→` → extend selection; `Ctrl+Shift+S` → slur toggle; collapse selection on plain arrow / note entry; remove `Shift+arrow` from M7 no-op block |
| `src/renderer/note-renderer.tsx` | `renderTieArc` → row-split aware (clamp endpoints to row content edges) |
| `src/renderer/slur-renderer.tsx` | **New** Pass 8 — Bézier slur arcs, single + split, above all content |
| `src/renderer/layout.ts` | Per-row slur band reservation in `maxAbove` (dedicated vertical space) |
| `src/renderer/cursor-renderer.tsx` | Render multi-note selection highlight in addition to cursor |
| `src/components/editor/ScoreCanvas.tsx` | Compose Pass 8 (slurs); pass slurs + anchors |
| `components/editor/toolbar.tsx` | Wire Slur button to real toggle (active state = selection has/forms a slur) |
| `src/App.tsx` | Remove `isSlurActive` flag + stale "M4" comment; wire real slur toggle |

---

## 8. Spec Sections Affected

When writing the proposal, sync the product spec (bump version per the spec-refinement rule):
- **§2.2.2 (Tied Notes)** — note row-split rendering across a line break.
- **§2.3 (Slur)** — confirm renderer pass, above-only in M3, row-split geometry.
- **§3.7 (Slur Input)** — reconcile with §3.8: `Shift+←/→` selection is **M3** (for slurs), not M7. Update §3.8 annotations: `Shift+←/→` becomes M3; `Ctrl+C/V/X`, `Ctrl+A`, `Ctrl+D` remain M7.
- **§4.5 / renderer pipeline** — add Pass 8 (slur renderer); note the per-row slur band in layout.
- **§4.6 / editor state** — add `selectionAnchor`; selection now holds a range.
- **§8 milestone table** — M3 description already matches; optionally annotate that ties/articulations landed early in M1/M2b and M3 is principally slurs + row-split.

Also fix CLAUDE.md M3 status once implemented (note ties/articulations were pre-delivered).
