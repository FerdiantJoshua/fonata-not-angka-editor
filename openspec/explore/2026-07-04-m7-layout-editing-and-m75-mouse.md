# Exploration: M7 (Layout control + editing conveniences) & M7.5 (Mouse editing conveniences)

Status: **All 15 decisions made — ready for spec v20 refinement turn + the two OpenSpec proposals**
Last updated: 2026-07-04

## What We're Exploring

Scoping M7 and M7.5 from `not-angka-editor-spec-v19.md` §8, ahead of an OpenSpec change proposal. User intent: handle both milestones, "enable lots of mouse capabilities", surface ambiguous requirements, and fix existing spec inconsistencies.

## Context Gathered

### M7 items that are ALREADY implemented (stale in the §8 M7 row)

| §8 M7 item | Actual status |
|---|---|
| Bar number rendering | ✅ Shipped in M1 (`barline-renderer.tsx` bar number boxes) |
| Measures-per-row setting | ✅ `Score.measuresPerRow` honored by `packMeasuresIntoRows` (`src/renderer/layout.ts:728`); editable input already in `components/editor/properties-panel.tsx:330` |
| Selection range (`Shift+←/→`) | ✅ Shipped in M3 (`extendSelection`) |
| Manual line breaks — layout side | ✅ `Score.lineBreaks` already consumed by `packMeasuresIntoRows` (demo score uses `[4, 21, 25]`). Missing: the `Ctrl+Shift+Enter` toggle, the marker icon, and click-to-remove. |

### M7 items genuinely remaining

- `Ctrl+Shift+Enter` toggle line break before cursor measure + marker icon (+ click-to-remove = mouse, overlaps M7.5)
- `Ctrl+A` select all notes in current part
- `Ctrl+C` / `Ctrl+V` / `Ctrl+X` copy/paste/cut — **semantics entirely unspecced** (see Open Questions)
- `Ctrl+D` duplicate measure — scope unspecced (column vs part; what metadata is copied)
- Multi-rest collapse/expand: `Measure.collapsed` / `collapseGroupSize` exist in the model since M1 but are **never rendered** (M1 known limitation #8) and there is no command to set them

### M7.5 scope gathered from spec (§5.2, §3.7, §3.11, §8)

- Hit testing (§4.5 line 1108) — resolve click → (partId, measureIndex, noteId). `onNoteClick` today is a stub: `ScoreCanvas.tsx:137` calls `onNoteClick("", -1, "")` on any SVG click.
- Single click note → select; double click → input mode; click empty measure space → input mode there (§5.2)
- `Shift+Click` range selection (§3.7 line 330)
- Click slur arc → select, `Delete` removes (§3.7 line 333)
- Click annotation zone → place annotation; drag-to-reposition annotations (§5.2, §8)
- Right-click context menu: insert/delete measure, collapse rests, force line break (§5.2)
- Part drag-and-drop reorder in voice panel (grip handle exists, decorative; `onVoiceReorder` plumbing exists in `src/App.tsx` / `voice-panel.tsx`)

### Relevant code infrastructure

- `LayoutPlan` already has full geometry (`NoteLayout.slotX/slotWidth/topY`, `RowLayout.partTops/partContentTops/rowContentBottom`) → hit testing can be a pure function over the plan, no DOM bounding-box tracking needed.
- Tick-entry engine (`src/model/mutations.ts`) keeps measures complete by construction — paste semantics should probably reuse its greedy consume model.
- Selection model is a contiguous note-ID range within ONE part (`selectionAnchor` + `selection: string[]`).

## Inconsistencies Found (proposed fixes)

| # | Inconsistency | Proposed fix |
|---|---|---|
| 1 | §8 M7 row lists shipped items (bar numbers, Shift+arrow selection, measures-per-row setting, layout-side line breaks) | Rewrite M7 row to remaining scope only; note prior delivery |
| 2 | §3.11 (lines 424, 434) says mouse click-to-place / drag-to-reposition annotations are "deferred to **v2**", but §8 M7.5 row includes them | Update §3.11 references from v2 → M7.5 |
| 3 | §2 (line 182) says "a **voice** may have many consecutive empty measures" → per-voice collapse; but Mode A layout has aligned barlines across all parts — collapsing one part's measures while another plays is geometrically impossible | Specify collapse applies to the **measure column**: allowed only when the range is all-rests in **every** part; `collapsed` flag set consistently across parts (invariant) — pending user confirmation |
| 4 | §3.15 multi-rest collapse is specced **only** via right-click context menu (mouse), yet sits in M7 while M7.5 claims "all mouse-driven editing UX" | Decide the M7/M7.5 boundary: e.g. M7 = model + rendering + keyboard/toolbar command; M7.5 = context menu. Pending user preference |
| 5 | Copy/paste/cut listed in §3.8 with zero behavioral spec | Write full semantics in the change (see open questions) |
| 6 | §5.2 "Click in annotation zone: place an annotation" predates M5's keyboard annotation mode; unclear what clicking an *existing* annotation does, or which type a bare click places | Spec: click existing annotation → select it (enter annotation mode); click empty band space → enter annotation mode at that slot (placement then via toolbar palette), rather than placing a default-type annotation blind — pending confirmation |

## Open Questions

*(none — all resolved; see Decisions Made)*

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Paste model | **Overwrite from cursor** — greedy tick consume, same rules as note entry, crossing measures and auto-appending | Keeps measures complete by construction; reuses proven engine |
| 2 | Multi-rest collapse scope | **Measure column** — allowed only when the range is all-rests in every part; `collapsed` set consistently across parts | Mode A aligned barlines make per-part collapse geometrically impossible |
| 3 | Annotation drag | **Snap to slot** re-anchoring (mouse twin of arrow-key re-anchor) | No model change; free-pixel `xOffset` stays v2 |
| 4 | Change structure | **Two sequential OpenSpec changes**: M7 (commands/model/rendering) then M7.5 (hit testing + mouse UX incl. context menu) | Independently shippable and reviewable |
| 5 | `Ctrl+D` duplicate measure | **Full column (all parts), everything except `keyChange`/`timeSignatureChange`** — notes (fresh IDs), `barlineEnd`, lyrics, **slurs fully inside the measure and annotations anchored in it MUST be duplicated** (remapped to the fresh note IDs) | User decision — duplicating key/timeSig point events would corrupt the event stream; everything else is "true" duplication |
| 6 | Clipboard storage | **Both**: internal clipboard as source of truth, mirrored to system clipboard as JSON. **Keep the system-clipboard side simple** — don't chase edge cases; instead add intensive logging and/or UI feedback (toast) whenever clipboard behavior deviates from expectation (permission denied, foreign/unparseable payload, stale mirror) | User decision — pragmatic cross-tab support without over-engineering |
| 7 | Partial tuplet / dot-run in copy/cut | **Auto-expand** the effective range outward to whole tuplet groups and whole note+dot runs on `Ctrl+C`/`X` | Always yields a musically valid payload; no error states |
| 8 | Cursor at collapsed multi-rest | **Single navigation stop; any content-changing key auto-expands the group first** | Simple mental model, no hidden edits |
| 9 | Cut semantics | **Copy + delete-to-rest** (identical to `Delete` after copying), one undo step | Consistent with existing delete behavior |
| 10 | Paste payload fidelity | **Full fidelity**: notes carry pitch, octave, duration, accidental, articulations, ties, dots, tuplet groups — **plus slurs (fully inside the copied range), annotations anchored to copied notes, and lyric syllables under the copied notes**. All note-ID references remapped to the fresh pasted IDs (same remap machinery as `Ctrl+D`, Decision 5) | User decision — copy should preserve the musical phrase whole, not just pitches |
| 11 | Collapse command path in M7 | Toolbar button + keyboard shortcut (e.g. `Ctrl+Shift+M`) acting on a selection spanning rest-only measure columns; context-menu path arrives in M7.5 | M7 must be usable keyboard-first |
| 12 | Collapse rendering | Fixed-width block (~2 measure widths), thick horizontal bar, count above; bar numbers keep counting through hidden measures; invalid-measure flag cannot occur inside a collapsed group (all-rest precondition) | Matches §3.15 visual + reference scores |
| 13 | Marquee drag-select | **Out of M7.5 scope** — `Shift+Click` covers range selection; revisit post-v1 | Keeps hit-testing surface small |
| 14 | Clicking a lyric syllable | **Enters lyrics mode** at that slot/verse (mouse twin of `Ctrl+Alt+L`) — new spec addition to §5.2 | Natural mouse complement; currently unspecced |
| 15 | Context menu contents (M7.5) | Insert measure after, delete measure, duplicate measure, collapse/expand multi-rest, force/remove line break | Resolves the spec's "etc." |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Copy/paste across measures interacts with tick-completeness engine (auto-append, greedy consume) — edge cases multiply | High | Mitigated — overwrite-from-cursor reuses the proven entry-engine rules (Decision 1); auto-expand removes ragged payloads (Decision 7) |
| Collapsed multi-rest touches layout (row packing, slot generation), bar numbers, cursor navigation, validation flag — widest blast radius of M7 | High | Reduced — column-scope + single-stop/auto-expand decided (Decisions 2, 8); rendering details still open (OQ 4) |
| `Ctrl+D` duplicating slurs + annotations requires remapping note-ID references to fresh IDs; slurs crossing the measure boundary need a rule (duplicate only fully-inside slurs) | Medium | Open — handle in M7 design |
| Full-fidelity paste (Decision 10): overwrite-paste must also clean up the TARGET side — slurs/annotations/lyrics attached to notes consumed by the paste must be dropped or trimmed; lyric verse mapping when source part has more verses than target (propose: same verse index, lazily create verses); tuplet payloads pasted at positions that misalign with beat boundaries | Medium | Open — handle in M7 design |
| System-clipboard mirror: async API, permissions, foreign payloads | Low | Mitigated by design — best-effort mirror, internal clipboard is SSOT, log/toast on deviation (Decision 6) |
| `Ctrl+D` is browser bookmark, `Ctrl+A` is select-all — both interceptable via `preventDefault` (unlike `Ctrl+N`) | Low | Understood |
| Right-click context menu needs a UI framework choice (Radix `ContextMenu` is already in `components/ui/`) | Low | Understood |
| Hit testing via LayoutPlan requires an inverse-lookup function (x,y → slot); rounding at slot boundaries and multi-part bands need care | Medium | Open |
| Part drag-and-drop reorder: `onVoiceReorder` plumbing exists but reorder mutation must also keep `activePart`, cursor, selection coherent | Medium | Open |

## Next Steps

1. Spec refinement turn: bump `not-angka-editor-spec-v19.md` → v20 fixing inconsistencies 1–6 and folding in Decisions 1–15.
2. Create OpenSpec change **m7-layout-editing-conveniences** (clipboard engine, Ctrl+A, Ctrl+D, line-break toggle, collapse model+rendering+keyboard/toolbar command).
4. After M7 lands: create OpenSpec change **m7.5-mouse-editing** (hit testing over LayoutPlan, click/double-click/Shift+Click, slur-arc click, annotation click/drag re-anchor, right-click context menu, voice-panel drag reorder).
