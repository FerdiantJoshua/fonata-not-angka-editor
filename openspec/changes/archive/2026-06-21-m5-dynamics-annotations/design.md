## Context

Annotations (`Score.annotations: Annotation[]`) are fully modeled and the demo score is populated,
but nothing renders them and there is no input path (M1 known-limitation #2). The app is
keyboard-first: the canvas is a pure SVG renderer, `onNoteClick` is a deliberate no-op, and prior
milestones (M2–M4) all avoided pointer hit-testing. M3 added slur bands *above* the staff; M4
added per-part lyric bands *below*. M5 reuses both patterns: a new keyboard mode (like lyrics) and
new reserved bands (like lyrics, but above).

The full decision history lives in `openspec/explore/2026-06-20-m5-dynamics-annotations.md`
(11 questions, turns 1–5). This document restates the decisions that shape the implementation.

Current `Annotation` shape (`src/model/types.ts:101`):
```ts
interface Annotation { id; partId: string|null; measureIndex; noteId: string|null; type; value; italic }
type AnnotationType = "dynamic" | "text" | "keyChange" | "modulationCue" | "tempoChange"  // keyChange dropped in M5
```

## Goals / Non-Goals

**Goals:**
- Render `dynamic`, `text`, `modulationCue`, `tempoChange` annotations as SVG above the staff.
- Keyboard-first creation/edit/delete via a new `annotation` mode (`Ctrl+Alt+K`).
- Reserve vertical space so annotations never collide with overlines, articulations, slurs, the
  bar-number box, or the key-change label.
- Keep `Measure.keyChange` as the single source of truth for key changes.

**Non-Goals:**
- Mouse click-to-place and drag-to-reposition (v2; would add an `xOffset` field).
- Hairpin `< >` graphics (v2). Playback effects (v3). MusicXML export of annotations (M8).
- Migrating key changes into annotations (explicitly rejected).
- Mode B (two voices per row) interactions.

## Decisions

### D1 — Keyboard-first, not mouse (Q1)
A new `mode: "annotation"` mirrors the proven lyrics mode. The annotation cursor reuses
`cursorPosition`; arrows navigate; the mode owns the arrow keys so there is no note-vs-annotation
overloading. **Alternative rejected:** spec-literal mouse click+drag — it forces layout-coord →
screen-px mapping (through SVG `viewBox` × `zoom` × scroll), the exact recurring cost the M4
exploration analyzed and avoided. Drag becomes a v2 enhancement; spec §3.11 is reworded.
Consequence: reposition = re-anchor to an adjacent slot via arrows → **no `xOffset` model field**.

### D2 — Two reserved bands per row (Q2)
- A full-width **system annotation band** at the row top holds `partId:null` annotations
  (`unis.`, `rit.`, modulation cues, score-wide tempo).
- A **per-part annotation band** sits above each part's note content for that part's dynamics/text.
- The cursor's current band determines `partId` on creation (system band → `null`), so there is no
  separate "span all parts" toggle — navigating `↑` into the system band *is* the toggle.

Layout implementation mirrors M4's per-part lyric bands (`layout.ts:432-444`): each part adds band
height **above** its `maxAbove` the same way lyric bands add **below** `contentBottom`. The system
band is added once per row before the part loop. `RowLayout` exposes `systemAnnotationTop` and
`partAnnotationTops: Record<partId, number>` (mirror of `partLyricTops`). The bands must compose
with — not double-count — the existing bar-number box reservation (`layout.ts:417-421`) and the
key-change label row (`renderKeyChangeLabels`, drawn near the top).

### D3 — Key change stays on the Measure (Q3)
`Measure.keyChange` + `renderKeyChangeLabels` are unchanged. `"keyChange"` is dropped from
`AnnotationType`; the redundant `ann-key-9` demo annotation is deleted. The new `Ctrl+K` dialog
writes `Measure.keyChange` (key + `tonicMode` selector). **Rationale:** key changes are
measure-boundary events (mid-measure pitch shifts use accidentals), so a measure field is the
correct structural home; this is also the lower-churn path. The annotation renderer never sees a
keyChange. **Alternative rejected:** migrate to annotations (was briefly chosen in explore turn 3,
reversed turn 5).

### D4 — Type scope and `tempoChange` rendering (Q4)
In scope: `dynamic`, `text`, `modulationCue`, `tempoChange`. `tempoChange` is **text-only** for M5;
the renderer always prepends `♩=` (e.g. `value:"120"` → `♩=120`). Dynamics render bold-italic from
a fixed palette (`pp p mp mf f ff sfz`); text/modulationCue render per `Annotation.italic`. Richer
tempo UI deferred.

### D5 — Selection and undo isolation (Q6)
Add `selectedAnnotationId: string | null` to `EditorState` (outside `score`). Create/update/delete
mutate `score.annotations` (or `Measure.keyChange`) and ARE undoable via zundo; the transient
selection itself is not an undo step. `Delete`/`Backspace` in annotation mode removes the cursor's
annotation.

### D6 — Free-text entry & UI surfaces (Q8/Q9/Q11)
- Dynamics: toolbar palette buttons (place/replace at the cursor slot).
- Text/modulationCue/tempoChange values: edited in the **right-panel `"annotation"` mode** (already
  a `UiState.panelMode` value, currently a stub) — a text field plus presets (`cresc.`,
  `decresc.`, `a tempo`, `rit.`, `unis.`, `div.`) and an italic toggle. No new dialog, no inline
  canvas keystream (a rarely-typed field doesn't justify the renderer work).

### D7 — Shortcut conventions
`Ctrl+Alt+K` enters annotation mode (browser-conflict-free), establishing a `Ctrl+Alt+<letter>`
mode-entry convention (lyrics migrates to `Ctrl+Alt+L` in a later milestone, not M5). `Ctrl+K`
(key-change dialog) is browser-reserved but captured via `preventDefault()`; provisional, the user
may rebind after testing. The handler branches on `mode === "annotation"` first (lyrics-branch
pattern at `useKeyboardHandler.ts:126`).

### D8 — Annotation cursor: extent-encoded, on-the-fly, zero reservation
The annotation cursor is a transient overlay positioned each render — system band at the row top,
part band just above that part's notes — and reserves **no** layout space. Vertical space is
reserved only when a real annotation exists (D2). Therefore entering/exiting `annotation` mode
never reflows the score or changes pagination.

Because the empty system band and the empty top-part band share the same y, the cursor disambiguates
its target by **form + label**, not vertical position:
- System (`partId:null`) → a **full-width** guide labeled `ALL` (matches "above all parts").
- Part (`partId` set) → a **localized** caret at the slot, labeled with the part name.

`↑`/`↓` visibly transforms the cursor (full-width ⟷ localized), so navigation stays responsive even
though y is unchanged. **Alternatives rejected:** (a) reserving a minimal in-mode "system strip" —
adds height to every row while editing, so the last row can hop across a page boundary on each
enter/exit (the pagination-jitter problem); (b) anchoring to the active part with a hidden "system"
toggle — makes the all-parts target invisible and unreachable for re-selection. The extent/label
cursor solves disambiguation, responsiveness, and pagination-stability together.

### Render pass placement
New `src/renderer/annotation-renderer.tsx` is **Pass 10**, composed in `ScoreCanvas` after lyrics.
`renderKeyChangeLabels` remains its own pass. Annotations sit above the row (won't fight lyrics
below) but share "above" space with overlines/articulations/slurs/bar-number/key-change — D2's
band reservation guarantees clearance.

## Risks / Trade-offs

- **Layout double-counting the top region** (system band + bar-number box + key-change label all
  occupy the row top) → reserve them in one explicit top-down order (system band → key-change /
  bar-number row → first part's band) and assert no overlap, reusing the `firstPartNaturalAbove`
  bookkeeping already in `layout.ts:417-421`.
- **`Ctrl+K` capture reliability / AltGr** → `Ctrl+Alt+<letter>` can collide with AltGr character
  entry on international layouts, and `Ctrl+K` omnibox capture varies by browser. Guard for
  left-Alt where feasible; the shortcuts are provisional and reversible (D7).
- **Spec-divergence on interaction model** → §3.11 currently says "click/drag." Mitigation: rewrite
  §3.11 to the keyboard flow and explicitly list mouse drag as a v2 non-goal so the spec and code
  agree (avoids the stale-spec trap flagged in CLAUDE.md).
- **`partId` band semantics for single-part scores** → with one part, the system band and that
  part's band are visually adjacent; ensure both still reserve independently so `partId:null` vs
  per-part placement round-trips correctly through `.notangka`.

## Open Questions

None blocking. All 11 explore questions are resolved (see the checkpoint §3). `Ctrl+K` binding is
provisional by design and will be confirmed after the user tests it.
