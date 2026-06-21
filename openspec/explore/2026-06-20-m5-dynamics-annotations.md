# M5 — Dynamics & Annotations — Exploration Notes

**Date:** 2026-06-20
**Status:** 🟢 ALL DECISIONS RESOLVED (Q1–Q11). Recheck pass clean (§10). Ready for `opsx:propose`.
**Next action:** Run `opsx:propose` to scaffold change `m5-dynamics-annotations` (proposal/design/
tasks/specs). Bump product spec v16 → v17 on that turn. See §8 (layout), §9 (keymap), §10 (recheck).

This checkpoint is written so any AI agent can resume. Read §1 (what exists) and §2 (the core gap) first, then §3 (open decisions — the heart of the discussion).

---

## 1. Codebase Assessment (as of M4 completion)

Annotations are **data-model-complete but entirely unrendered and uneditable** — this is M1 known-limitation #2. The `Annotation[]` array exists, demo data is populated, but nothing renders it and there is no input path.

### What already EXISTS

| Piece | Status | Where |
|---|---|---|
| `Annotation { id, partId, measureIndex, noteId, type, value, italic }` | ✅ | `src/model/types.ts:101` |
| `AnnotationType = "dynamic" \| "text" \| "keyChange" \| "modulationCue" \| "tempoChange"` | ✅ | `src/model/types.ts:10` |
| `DynamicValue = "pp"\|"p"\|"mp"\|"mf"\|"f"\|"ff"\|"sfz"` | ✅ | `src/model/types.ts:12` |
| `Score.annotations: Annotation[]` | ✅ | `src/model/types.ts:46` |
| Demo data: 3 dynamics, 3 text, 1 keyChange | ✅ | `demo-score.ts:396-407` |
| Right-panel `panelMode: "annotation"` | ⚠️ STUB — only a header label `"Annotation"`, no body | `properties-panel.tsx:26,112`; `useEditorStore.ts:53` |
| `Measure.keyChange: string \| null` + `renderKeyChangeLabels()` | ✅ rendered | `types.ts:67`; `header-renderer.tsx:228` |

### What is MISSING (the M5 deliverable)

| Missing piece | Notes |
|---|---|
| **Annotation render pass** | No SVG for dynamics/text. Need a new renderer pass (Pass 10). |
| **Vertical annotation zone in layout** | `computeLayout` reserves NO space above the row for dynamics/text. `maxAbove` only budgets notes/overlines/articulations/tuplets/slurs. See §2. |
| **Placement UI** | No way to create an annotation. Spec §3.11 says click-zone + palette/toolbar. |
| **Repositioning** | Spec §3.11 says drag horizontally. Model has NO position field — only `noteId` anchor. See §3 Q5. |
| **Delete / select** | Spec: select + `Delete`. No annotation-selection concept exists (selection is note-IDs only). |
| **`Ctrl+K` key change dialog** | Not implemented anywhere (grep: no `Ctrl+K` handler). |

### Renderer pipeline today (9 passes, in `ScoreCanvas.tsx`)
```
layout → notes → overlines → articulations → barlines → header → cursor → slurs → lyrics
```
Annotation pass would slot in above the row — likely Pass 10 after lyrics, before cursor in DOM order (or wherever z-order dictates).

---

## 2. The Core Architectural Gaps

### Gap A — Layout reserves no annotation zone (vertical space)

`computeLayout` (`layout.ts:399-425`) computes `maxAbove[partId]` from note content only
(numeral cap + overlines + tuplet bracket + articulations + slur clearance). Dynamics and
text annotations sit ABOVE all of that and currently have **zero reserved height**. Adding
them naively would make them collide with overlines/articulations/slurs/bar-number boxes.

```
   TODAY (no annotation zone)            DESIRED (zone above each part's notes)
   ┌─────────────────────────┐          ┌─────────────────────────┐
   │ [bar#] ‾‾‾ > overlines   │          │   mf      cresc.         │ ← annotation band
   │ Sop.   1 2 3 4           │          │ [bar#] ‾‾‾ > overlines   │
   │        In-do-ne-sia      │          │ Sop.   1 2 3 4           │
   └─────────────────────────┘          │        In-do-ne-sia      │
   dynamics have nowhere to go          └─────────────────────────┘
```

The spec (§2.6) says *"Each row has its own dynamics zone above it."* So the zone is **per-part**,
above that part's note content. But `partId: null` annotations (`unis.`, `rit.`) are *"above all
parts"* — placement TBD (above the top part? above the whole row?). See §3 Q2.

### Gap B — First mouse interaction in a keyboard-first app

M1–M4 are **keyboard-first**; the canvas is a pure SVG renderer and `onNoteClick` is a
deliberate no-op (M1 limitation #7). Spec §3.11 describes M5 as **click-to-place + drag-to-
reposition** — the first feature that genuinely needs pointer hit-testing, drag state, and
layout-coord ↔ screen-px mapping (through `viewBox` scale × `zoom` × scroll offset).

The M4 exploration already analyzed this exact coordinate-mapping cost (it flagged the HTML-
overlay path as MED/HIGH complexity for that reason) and chose the keyboard path. M5 is where
that decision returns with teeth. **This is the pivotal question — see §3 Q1.**

### Gap C — `keyChange` is represented twice (data redundancy)

- `Measure.keyChange: "Db"` at measure index 9 — **already rendered** by `renderKeyChangeLabels()`.
- `Annotation { type:"keyChange", value:"Db", measureIndex:9 }` (`ann-key-9`) — **never rendered**, redundant.

A key change has structural meaning (it changes how degrees map to pitch / the inline label),
so `Measure.keyChange` is the natural SSOT. The `keyChange` annotation type looks like stale/
leftover modeling. **Decision needed — see §3 Q3.**

---

## 3. Open Design Questions (NEEDS USER INPUT)

> Status legend: 🔴 unresolved · 🟡 leaning · 🟢 resolved

### Q1 🟢 Interaction model — RESOLVED: keyboard-first (place at cursor)
**Decision: (b) keyboard-first.** A shortcut places an annotation anchored at the *current note
cursor*; type chosen via toolbar/palette; reposition by re-anchoring with arrows; `Delete`
removes. No canvas hit-testing, no coordinate mapping — consistent with M1–M4. Diverges from
spec §3.11's "click/drag" wording → **spec §3.11 must be updated** to describe the keyboard flow
(drag-to-reposition becomes a deferred v2 enhancement). This also resolves Q5 → **(a) note-anchor,
no `xOffset` field** (reposition = re-anchor to an adjacent slot via arrows).

### Q2 🟢 Vertical placement of the annotation zone — RESOLVED
**Two reserved bands per row:**
1. **Full-width system band** at the very top of each row → all `partId:null` annotations
   (`unis.`, `rit.`, `modulationCue`, `tempoChange`). Spans the whole system width.
2. **Per-part annotation band** above each part's note content (above that part's `maxAbove`),
   matching §2.6 "each row has its own dynamics zone above it" → `dynamic` + per-part `text`.
- keyChange stays a separate INLINE label near the top (Q3), not in either band.
- Both bands are reserved ABOVE existing budgets, pushing `partTops` down. See §8 vertical stack.

### Q3 🟢 Resolve the `keyChange` duplication — RESOLVED: keep it on the Measure
**Decision (reversed in turn 5): (a) `Measure.keyChange` stays the SSOT; DROP `keyChange` from
`AnnotationType`.** User rationale: key changes are measure-boundary events in real scores
(mid-measure pitch shifts are written as accidentals, not key changes), so a measure-level field
is the correct structural home — no need for a free-floating, note-anchored annotation.
- `Measure.keyChange: string | null` and `renderKeyChangeLabels()` (`header-renderer.tsx:228`)
  stay **exactly as they are** — already rendered inline above the measure via
  `nameToKeySignature` → `formatKeyLabel(ks, tonicMode)` → `(Do=Db)`, modality-aware. No change.
- `Ctrl+K` (provisional shortcut) writes `Measure.keyChange` via a key+mode dialog (spec §3.11).
  The dialog is NEW (not yet implemented); the field + renderer already exist.
- Demo: **delete the redundant `ann-key-9` annotation** (`demo-score.ts:406`). Keep the
  `{ keyChange:"Db" }` on the two index-9 measures.
- The annotation renderer (Pass 10) does **NOT** handle keyChange — it never sees one.
- **M8 note:** MusicXML export reads `Measure.keyChange` → `<key>` (unchanged from today's model).

### Q4 🟢 Annotation TYPES in M5 scope — RESOLVED: three (keyChange removed)
- `dynamic` — palette buttons (pp p mp mf f ff sfz). ✅
- `text` — presets (cresc., decresc., a tempo, rit., unis., div.) + free text field. ✅
- `modulationCue` — `[1=7]` free text. ✅
- `tempoChange` — **text-only for M5; renderer always prepends `♩=`** (value stores the number/
  text, e.g. `"120"` → renders `♩=120`). Richer tempo UI deferred to a later milestone. ✅
- `keyChange` — **REMOVED from `AnnotationType`** (Q3); stays a `Measure` field, rendered by the
  existing header-renderer path. New enum: `"dynamic" | "text" | "modulationCue" | "tempoChange"`.

### Q5 🟢 Positioning model — RESOLVED by Q1: note-anchor, no new field
Keyboard-first (Q1b) → reposition = re-anchor to an adjacent slot via arrows. **No `xOffset`
field.** `Annotation` keeps anchoring via `measureIndex` + `noteId` only. Free-pixel drag is a
deferred v2 enhancement (would add `xOffset` then).

### Q6 🟢 Annotation selection + delete model — RESOLVED
Add `selectedAnnotationId: string | null` to `EditorState`. In annotation mode the cursor's
current slot/band identifies the annotation; `Delete`/`Backspace` removes it. The selected
annotation also drives the right-panel editor (Q8).

### Q7 🟢 Rendering details — RESOLVED (recommended defaults; refine in design.md)
- Dynamics: bold-italic serif, anchored at the note's x (left-aligned at slot, per the
  reference scores). Sized relative to `fontSize` (e.g. ~0.85×).
- Text / modulationCue / tempoChange: italic per `Annotation.italic`, left-aligned at anchor x.
  tempoChange renders `♩=` + value.
- keyChange: `(Do=Db)` italic inline at measure x (existing `renderKeyChangeLabels` styling).
- Stacking: if multiple annotations share a slot x within a band, stack vertically (small gap).
  Per-part band and system band are separate vertical zones so they never collide.

### Q8 🟢 Right-panel "annotation" mode — RESOLVED: YES
Flesh out `properties-panel.tsx` `"annotation"` mode: shows the selected annotation's type,
editable `value` (text field + presets cresc./decresc./a tempo/rit./unis./div.), `italic`
toggle, and delete. Free-text entry happens HERE (Q11), not on the canvas.

### Q9 🟢 Toolbar palette — RESOLVED: YES
`toolbar.tsx` gets a dynamics palette (pp p mp mf f ff sfz buttons) + a text-annotation button
group, following the existing slur/articulation button precedent. Clicking a dynamic button in
annotation mode places it at the cursor slot.

### Q10 🟢 Entry/editing flow — RESOLVED: dedicated annotation mode
Add `mode: "annotation"` to `EditorState` (mirrors lyrics mode). Entry shortcut converts the
current note cursor into an annotation cursor in the active part's band (contextual entry). The
mode owns the arrow keys (no overloading). See §9 keymap.

### Q11 🟢 Free-text value entry — RESOLVED: right-panel text field
Text/modulationCue/tempoChange values are typed in the right-panel annotation editor (Q8), not
via canvas keystream. Dynamics need no typing (palette). No new dialog component.

---

## 4. Files That Will Likely Change (preliminary)

| File | Change |
|---|---|
| `src/model/types.ts` | **Drop `keyChange`** from `AnnotationType` → `"dynamic"\|"text"\|"modulationCue"\|"tempoChange"` (Q3). No `xOffset` (Q5). Keep `Measure.keyChange`. |
| `src/store/useEditorStore.ts` | `EditorState` add `selectedAnnotationId` (Q6); maybe an annotation placement mode |
| `src/model/mutations.ts` | add/update/delete annotation; reposition |
| `src/hooks/useKeyboardHandler.ts` | placement shortcut, `Delete` annotation, `Ctrl+K` (Q3/Q4) |
| `src/renderer/annotation-renderer.tsx` | **NEW** Pass 10 — dynamics + text SVG |
| `src/renderer/layout.ts` | reserve per-part annotation band above `maxAbove` (Gap A / Q2) |
| `src/components/editor/ScoreCanvas.tsx` | compose annotation pass; pointer handlers if Q1a/c |
| `components/editor/properties-panel.tsx` | flesh out annotation panel (Q8) |
| `components/editor/toolbar.tsx` | dynamics palette / text buttons (Q9) |
| `src/model/demo-score.ts` | remove redundant `ann-key-9` (Q3); keep measures' `{ keyChange:"Db" }` |
| `src/renderer/header-renderer.tsx` | **unchanged** — `renderKeyChangeLabels` stays as-is (Q3) |

---

## 5. Spec Sections in Scope
- §2.5 Articulation & Expression (dynamics/cresc./unis. visual conventions)
- §2.6 Multi-voice Layout ("each row has its own dynamics zone above it")
- §3.11 Dynamics & Text Annotations (placement, palette, drag, delete, Ctrl+K, modulation cue)
- §4.3 data model — `Annotation` interface (~line 747)
- §4.5 renderer pipeline (~line 1087 "Later passes M5–M6: Annotation renderer")
- §8 milestone table — M5 row (line 1238)

---

## 6. Conversation Log
- **2026-06-20 (turn 1):** Initial exploration. Mapped existing `Annotation` model (complete) +
  demo data (populated) + total absence of render/input. Identified three core gaps: (A) no
  vertical annotation zone in layout, (B) M5 is the first real mouse-interaction feature in a
  keyboard-first app, (C) `keyChange` is duplicated between `Measure.keyChange` (rendered) and a
  redundant `keyChange` annotation (unrendered). Raised Q1–Q9; Q1 (interaction model) and Q3
  (keyChange dedup) flagged pivotal. Awaiting user decisions.
- **2026-06-20 (turn 2):** User decisions — **Q1 keyboard-first** (place at note cursor; reposition
  by re-anchor via arrows; no mouse hit-testing) → spec §3.11 must be reworded, drag = v2. **Q3
  migrate keyChange to annotations** (drop `Measure.keyChange`; annotation renderer special-cases
  keyChange inline above measure via `formatKeyLabel`; `Ctrl+K` edits the annotation; M8 export
  reads annotations). **Q4 all four types in scope**; tempoChange is text-only with a rendered
  `♩=` prefix for M5. **Q5 resolved** → note-anchor, no `xOffset`. Remaining: Q2, Q6, Q7, Q8, Q9
  + new Q10 (entry mode) / Q11 (free-text value input).
- **2026-06-20 (turn 3):** User decisions — **Q10 dedicated `mode:"annotation"`** (mirrors lyrics
  mode; owns arrow keys). **Q2 two bands**: full-width system band atop the row for `partId:null`
  + per-part bands for dynamics/text; cursor's band sets `partId` (no separate toggle). **Q11
  right-panel text field** for free-text values. Recommended-and-accepted: Q6 `selectedAnnotationId`,
  Q7 render defaults, Q8 flesh out right-panel annotation editor, Q9 toolbar dynamics/text palette.
  Added §8 vertical stack, §9 keymap (`Ctrl+Shift+D` entry, `Ctrl+K` keyChange), §10 recheck
  (clean). **ALL DECISIONS RESOLVED.** Status → ready to `opsx:propose`.
- **2026-06-20 (turn 4):** Shortcuts finalized. **Annotation mode entry = `Ctrl+Alt+K`** (browser-
  conflict-free); established `Ctrl+Alt+<letter>` mode-entry convention (lyrics → `Ctrl+Alt+L` in a
  later milestone, not M5). **Key change keeps `Ctrl+K` provisionally**, captured via
  `preventDefault()` (user noted browser chords are soft constraints — the app already overrides
  e.g. `Ctrl+Shift+D`); user will test and may rebind later. Flagged AltGr caveat for
  `Ctrl+Alt+<letter>`. §9 keymap + §10 recheck updated. Still ready to `opsx:propose`.
- **2026-06-20 (turn 5):** `opsx:propose` run → change `m5-dynamics-annotations` created (proposal,
  design, 7 specs, tasks; validated `--strict`). Capabilities: NEW `annotation-input`,
  `annotation-renderer`; MODIFIED `keyboard-input`, `editor-state-management`, `score-data-model`,
  `score-mutations`, `score-renderer`. Spec bump v16→v17 is task 1.1 (done at apply, not now).
- **2026-06-20 (turn 6):** Refined band-navigation cursor (post-proposal). Q: how to navigate
  system vs part bands, and how to disambiguate when the empty system band and empty top-part band
  share the same y? Decision (design.md **D8**): **option A** (`↑`/`↓` spatial band nav) + cursor
  computed **on-the-fly with zero reservation** + target encoded by **form & label** — full-width
  guide `ALL` for system (`partId:null`), localized caret + part name for a part band. Rejected the
  in-mode "system strip" because per-row reservation shifts cumulative y and makes the last row hop
  page boundaries on each enter/exit (pagination jitter). Net: entering/exiting annotation mode
  never reflows the score. Updated `annotation-input`, `annotation-renderer`, `score-renderer`,
  `design.md` (D8), `tasks.md` (5.3).
- **2026-06-20 (turn 5):** User **reversed Q3** → keep key change on `Measure.keyChange` (do NOT
  migrate to an annotation). Rationale: key changes are measure-boundary events in real scores;
  mid-measure pitch shifts use accidentals, not key changes — so a measure field is the right
  structural home. Consequences: **drop `keyChange` from `AnnotationType`** (now `dynamic | text |
  modulationCue | tempoChange`); `renderKeyChangeLabels` + `Measure.keyChange` stay unchanged;
  `Ctrl+K` writes the measure field; delete redundant `ann-key-9` demo annotation; annotation
  renderer never handles keyChange; no new M8 impact. tempoChange migration to annotation stands.
  Updated Q3, Q4, §4 files table, §9 keymap, §10 recheck (pts 1/6/7/8). **STILL READY to propose.**

---

## 7. Interaction-Model Complexity Sketch (for Q1)

The decisive context, carried from the M4 exploration: the canvas is a pure SVG renderer; the
app has never hit-tested pointer events. Coordinate mapping (layout-coords → screen-px through
SVG `viewBox` scale × `zoom` × `overflow-auto` scroll) is the real, recurring cost.

| | (a) Pure mouse | (b) Keyboard-first | (c) Hybrid |
|---|---|---|---|
| Place annotation | click zone + palette | shortcut at note cursor + palette | both |
| Reposition | drag (coord mapping + drag state) | re-anchor via arrows (note snap) | drag (fine) + arrows |
| Model change | likely `xOffset` (Q5b) | none (note anchor, Q5a) | `xOffset` |
| Coordinate mapping | required (new machinery) | none | required |
| Consistency w/ M1–M4 | breaks keyboard-first | preserves it | mixed |
| Spec fidelity | exact | diverges from wording | exact + more |
| Net complexity | HIGH | LOW | HIGHEST |

Open recommendation (pending user): **keyboard-first (b) for placement + delete now**, with
drag-to-reposition (a/c) deferred or added as a thin enhancement — mirrors the M4 decision to
keep the keyboard-first, pure-SVG model and avoid coordinate-mapping until it's truly required.
But the spec wording leans mouse, so this needs an explicit user call.
**→ RESOLVED turn 2: keyboard-first (b).**

---

## 8. Resulting Vertical Stack (per system row)

Two new reserved bands (system band + per-part bands), plus keyChange inline near the top.
Compare to M4's per-part *lyric* bands (below notes) — these are the mirror above.

```
 ┌──────────────────────────────────────────────────────┐
 │  unis.        rit.        [1=7]      ♩=120            │ ← SYSTEM annotation band (partId:null), full width
 │  (Do=Db)  ← keyChange inline at measure x             │ ← keyChange labels (special, near top)
 │  [1]  ← bar number box                                │
 │  ─ mf ──────── cresc. ──── per-part band (Soprano) ─  │ ← PER-PART annotation band
 │  Sop.  ‾‾‾ > overlines/articulations                  │
 │  Sop.  1 2 3 4   (numerals)                           │
 │        In-do-ne-sia            (M4 lyric band)        │
 │  ─ per-part band (Alto) ───────────────────────────   │ ← PER-PART annotation band
 │  Alto  5 6 7 1                                         │
 └──────────────────────────────────────────────────────┘
```

**Layout work (`layout.ts`):**
- Reserve a `systemAnnotationBandH` at row top when any `partId:null` annotation falls in the row.
- For each part, add a per-part annotation band height above that part's `maxAbove`
  (analogous to how `partLyricTops` reserves below — see `layout.ts:436-443`).
- Expose `systemAnnotationTop` + `partAnnotationTops: Record<partId, number>` on `RowLayout`
  (mirror of `partLyricTops`) so the renderer + annotation cursor can position.
- Order at row top (top→down): system band → keyChange/bar-number row → first part's band.
  Bar-number box + keyChange already consume top space (`layout.ts:417-421`, `barlineTop`) —
  the new bands must compose with them, not double-count.

---

## 9. Annotation-Mode Keymap — RESOLVED (finalize wording in design.md)

**Mode-entry convention (user-established):** `Ctrl+Alt+<letter>` enters a mode. M5 lands
annotation on this; lyrics migrates `Ctrl+Shift+L` → `Ctrl+Alt+L` in a LATER milestone (not M5).

Entry: **`Ctrl+Alt+K`** — browser-conflict-free (verified vs Chrome/Edge/Firefox Windows
defaults). Converts the current note cursor into an annotation cursor at the same slot in the
active part's band (contextual, like the lyrics-mode entry).

| Key | Action |
|---|---|
| `←` / `→` | move annotation cursor to prev/next slot in the current band |
| `↑` / `↓` | move between bands: system band ↔ part-1 band ↔ part-2 band … (cursor's band sets `partId`; system band = `partId:null`) |
| dynamic palette button (toolbar) | place/replace a `dynamic` at the cursor slot |
| (right panel) type + value | create/edit a `text` / `modulationCue` / `tempoChange` |
| `Delete` / `Backspace` | remove the annotation at the cursor slot |
| `Enter` / `Esc` | exit to `select` mode |
| **`Ctrl+K`** (provisional) | open key-change dialog → write `Measure.keyChange` (NOT an annotation; rendered by the existing `renderKeyChangeLabels`). Browser-reserved (omnibox) but **overridden via `preventDefault()`**. User will test and may rebind later. |

The band the cursor is in determines `partId` (system band → `null`), so no separate "span all
parts" toggle is needed — navigating `↑` into the system band IS the toggle.

Handler branches on `mode === "annotation"` first (same pattern as the lyrics branch at
`useKeyboardHandler.ts:126`), so no collision with note-input keys.

**Shortcut principle (user note):** browser-default chords are *soft* constraints — the global
keydown handler can `preventDefault()` to capture most of them (e.g. the app already overrides
`Ctrl+Shift+D`). So conflicts inform DEFAULT choices but don't hard-block reuse. Caveats: a few
chords are unreliable to capture, and `Ctrl+Alt+<letter>` can collide with **AltGr** character
entry on international layouts — guard for left-Alt or accept the minor risk.

---

## 10. Consistency / Recheck Pass (pre-proposal)

Checked resolved decisions against the actual code for landmines:

1. **keyChange stays on the Measure (no migration)** — `Measure.keyChange` is consumed in exactly
   one place (`renderKeyChangeLabels`, `header-renderer.tsx:236`), written via the factory opt and
   the demo (`demo-score.ts:160,322`). All of that stays unchanged. M5's only keyChange touch:
   delete the redundant `ann-key-9` annotation (`demo-score.ts:406`) and drop `keyChange` from
   `AnnotationType`. The `Ctrl+K` dialog (new) writes `Measure.keyChange`.
2. **Layout band reservation mirrors M4 lyric bands** — the `partY` advance loop
   (`layout.ts:432-444`) is the proven template. Per-part annotation bands add above `maxAbove`
   the same way lyric bands add below `contentBottom`. The full-width system band is new (added
   once per row before the part loop). Expose tops on `RowLayout` like `partLyricTops`.
3. **Mode-branch pattern exists** — `useKeyboardHandler` already branches by `mode` (lyrics
   branch ~`:126`, input/select below). Adding an `annotation` branch is the same shape. Entry
   `Ctrl+Alt+K` (browser-free); keyChange `Ctrl+K` (provisional, captured via `preventDefault`).
   Mode-entry convention `Ctrl+Alt+<letter>` established (lyrics → `Ctrl+Alt+L` later, not M5).
4. **Right-panel annotation mode is a stub** — `properties-panel.tsx:112` only renders the header
   label "Annotation". Body must be built (type display, value field + presets, italic, delete).
   `UiState.panelMode` already includes `"annotation"` (`useEditorStore.ts:53`) — no enum change.
5. **Selection state is additive** — `selectedAnnotationId` is new on `EditorState`; it lives
   OUTSIDE `score`, so zundo (partialize: score only, `useEditorStore.ts`) won't record it as an
   undo step. Annotation create/edit/delete DO mutate `score.annotations` → those are undoable.
6. **Render pass placement** — new `annotation-renderer.tsx` as Pass 10, composed in
   `ScoreCanvas` after lyrics. `renderKeyChangeLabels` stays a SEPARATE pass (unchanged) — the
   annotation renderer never handles keyChange. Annotations are above the row so they won't fight
   lyrics (below) — but DO share "above" space with overlines/articulations/slurs/bar-number AND
   the keyChange label row; layout must reserve and compose all of them.
7. **MusicXML (M8) impact: none new** — key changes stay on `Measure.keyChange`; M8 export reads
   the measure field → `<key>` exactly as the current model already implies. No M5 change.
8. **Spec §3.11 rewrite required** — current wording is mouse-first ("click the zone… drag
   horizontally"). Rewrite to the keyboard-mode flow; move drag-to-reposition to v2. Also update
   §2.6 (two annotation bands), §4.3 `Annotation` interface (drop `keyChange` from the type union;
   `Measure.keyChange` stays), §8 milestone M5 row, renderer pipeline (~§4.5 add annotation pass),
   §4.6 editor state (`mode:"annotation"`, `selectedAnnotationId`). Bump v16 → v17 on the proposal
   turn.

**No blocking inconsistencies found. Cleared to propose.**
