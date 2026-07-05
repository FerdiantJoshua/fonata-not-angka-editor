# Exploration: M7 (Layout control + editing conveniences) & M7.5 (Mouse editing conveniences)

Status: **M7 shipped & archived. All 23 decisions made (M7.5 questions resolved 2026-07-05) — ready for the v20 → v21 spec refinement turn + the m7.5-mouse-editing proposal**
Last updated: 2026-07-05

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

### M7 outcome (2026-07-05 update)

All of the "genuinely remaining" M7 items above shipped in change `2026-07-04-m7-layout-editing-conveniences` (archived): internal clipboard + system mirror, `Ctrl+A`/`C`/`X`/`V`/`D`, `Ctrl+Shift+Enter` line-break toggle + `↵` marker, measure-column collapse/expand (`Ctrl+Shift+M` + toolbar, thick-bar block rendering, single-navigation-stop + auto-expand-on-edit). Spec bumped to v20. Inconsistencies 1–5 below were fixed in v20; **inconsistency 6 (§5.2 annotation-zone click) was NOT — see 7 below.**

## Inconsistencies Found (proposed fixes)

| # | Inconsistency | Proposed fix |
|---|---|---|
| 1 | §8 M7 row lists shipped items (bar numbers, Shift+arrow selection, measures-per-row setting, layout-side line breaks) | Rewrite M7 row to remaining scope only; note prior delivery |
| 2 | §3.11 (lines 424, 434) says mouse click-to-place / drag-to-reposition annotations are "deferred to **v2**", but §8 M7.5 row includes them | Update §3.11 references from v2 → M7.5 |
| 3 | §2 (line 182) says "a **voice** may have many consecutive empty measures" → per-voice collapse; but Mode A layout has aligned barlines across all parts — collapsing one part's measures while another plays is geometrically impossible | Specify collapse applies to the **measure column**: allowed only when the range is all-rests in **every** part; `collapsed` flag set consistently across parts (invariant) — pending user confirmation |
| 4 | §3.15 multi-rest collapse is specced **only** via right-click context menu (mouse), yet sits in M7 while M7.5 claims "all mouse-driven editing UX" | Decide the M7/M7.5 boundary: e.g. M7 = model + rendering + keyboard/toolbar command; M7.5 = context menu. Pending user preference |
| 5 | Copy/paste/cut listed in §3.8 with zero behavioral spec | Write full semantics in the change (see open questions) |
| 6 | §5.2 "Click in annotation zone: place an annotation" predates M5's keyboard annotation mode; unclear what clicking an *existing* annotation does, or which type a bare click places | Spec: click existing annotation → select it (enter annotation mode); click empty band space → enter annotation mode at that slot (placement then via toolbar palette), rather than placing a default-type annotation blind — pending confirmation |
| 7 | **Still open in v20** — §5.2 line 1175 still reads "Click in annotation zone: place an annotation"; the fix proposed in #6 (and Decision 14's lyric-syllable click) never landed because the v20 bump only covered the M7-scope sections | Fold into the M7.5 spec refinement turn (v20 → v21) |
| 8 | §5.2 context menu (line 1176) still says "insert measure, delete measure, collapse rests, force line break, **etc.**" while §8's M7.5 row carries the full Decision-15 list (adds duplicate measure, expand, remove line break) | Align §5.2 to the §8 enumeration; drop the "etc." |
| 9 | §4.5 line 1126: "each rendered note element **tracks its bounding box** so mouse clicks can resolve to a specific note" — implies DOM-side bbox tracking; the agreed design is a pure inverse-lookup function over `LayoutPlan` (`NoteLayout.slotX/slotWidth/topY`, `RowLayout.partTops`), no DOM measurement | Reword §4.5 to the LayoutPlan hit-test function |
| 10 | §3.7 line 334: "click the slur arc and press `Delete`" implies a *selected slur* state, but `EditorState` has no such concept (`selection` is note IDs; `Delete` on notes converts them to rests — dangerously wrong if reused) | Needs a decision: dedicated `selectedSlurId` state (analogous to `selectedAnnotationId`) vs. select-the-covered-notes + contextual Delete — **open question** |
| 11 | §5.2 predates M7's collapsed multi-rest blocks and `↵` line-break markers — no click behavior is defined for either (only §3.13 assigns marker click-to-remove to M7.5, with no interaction detail) | Spec in M7.5: block click/double-click semantics, marker removal gesture — **open questions** |

## Open Questions

*(none — all resolved; see Decisions Made 16–23)*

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
| 16 | Slur-arc click model (2026-07-05) | **New `EditorState.selectedSlurId` field**, mirroring `selectedAnnotationId`; `Delete` branches on it *before* the note delete-to-rest path and removes only the slur | Matches §3.7 wording exactly; keeps note-Delete semantics untouched |
| 17 | Annotation-zone click (2026-07-05) | **Mouse selects/edits EXISTING annotations only** — click an annotation glyph → select it + enter annotation mode. **No click-to-create**: bands reserve no vertical space when unpopulated, so "empty band space" is usually unclickable; creation stays keyboard-first (`Ctrl+Alt+K` + palette) | User decision — resolves inconsistency 6/7 more conservatively than the original proposal; §5.2 line 1175 and the §8 M7.5 row's "click-to-place" must be rewritten to select/edit-only |
| 18 | Collapsed-block double click (2026-07-05) | **Expand the block** (one undo step) — mouse twin of `Ctrl+Shift+M` on the block; single click selects it (cursor on group head, keyboard single-stop equivalent) | Entering input mode on a collapsed block is meaningless without expanding first |
| 19 | Shift+Click across parts (2026-07-05) | **Ignore + toast** ("cross-part selection not supported yet"); selection unchanged | Matches keyboard (Shift+arrows can't cross parts); user intends to support cross-part selection later, toast keeps the limitation discoverable |
| 20 | Empty-measure-space click target (2026-07-05) | Cursor lands on the **slot whose x-range contains the click** in the clicked part's band; clicks past the last note snap to the measure's last note; enters input mode per §5.2 | Feels like clicking "into" the music; pure LayoutPlan lookup |
| 21 | `↵` marker removal gesture (2026-07-05) | **Immediate toggle-off on plain click** (undoable) | Marker is tiny + screen-only; misclick cost is one Ctrl+Z |
| 22 | Annotation drag re-band (2026-07-05) | **Yes** — drag is the full mouse twin of arrow-key re-anchoring: horizontal = slot snap, vertical = band (system ↔ part) | One consistent gesture |
| 23 | Rest double click (2026-07-05) | **Same as note** — enter input mode at that position | Rests are ordinary cursor stops in the entry engine |
| 24 | Score-header click (2026-07-05, new scope) | Clicking the score header block (title/subtitle/composer/key line, Pass 6 region above the first row) **re-selects score settings** (`panelMode: "score"`) in the right panel | User request — score settings shows on load but becomes unreachable once `panelMode` switches to note/annotation/lyrics; the M7.5 hit-test must return a `header` region. Today's stub makes it worse: ANY canvas click fires `onNoteClick("", -1, "")` → `handleNoteClick` sets `panelMode:"note"`, `activePart:""`, `cursorPosition:null` (`src/App.tsx:96`, `ScoreCanvas.tsx:137`); the never-wired `handleCanvasClick` (`src/App.tsx:107`) was presumably meant to do this and is dead code — fold its intent into the hit-test's region dispatch |

## Bug Found During Exploration (2026-07-05) — toolbar Undo/Redo crash

`Uncaught TypeError: can't access property "score", state is undefined` when the top-bar Undo menu item is clicked.

- **Root cause:** `src/App.tsx:312` passes zundo's raw `undo`/`redo` straight into `onUndo`/`onRedo`, and `components/editor/top-bar.tsx:117/122` binds them as `onClick={onUndo}` — so the click handler calls `undo(mouseEvent)`. zundo's signature is `undo(steps: number = 1)`; the MouseEvent makes the internal `pastStates` index arithmetic produce `NaN`, an `undefined` past state gets applied, and the store's `equality: (a, b) => a.score === b.score` (`useEditorStore.ts:111`) dereferences `.score` on `undefined` → crash. Keyboard `Ctrl+Z` works because `useKeyboardHandler` calls `undo()` with no arguments.
- **Fix:** ✅ applied 2026-07-05, same session — `onUndo={() => undo()}` / `onRedo={() => redo()}` in `src/App.tsx` (outside any OpenSpec change; not part of M7.5 scope).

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

1. ~~Spec refinement turn v19 → v20~~ ✅ done (M7-scope sections only).
2. ~~Create + implement OpenSpec change **m7-layout-editing-conveniences**~~ ✅ done, archived 2026-07-04.
3. ~~Resolve the M7.5 open questions with the user~~ ✅ done 2026-07-05 (Decisions 16–23).
4. Spec refinement turn v20 → v21: fix inconsistencies 7–11 + fold in Decisions 16–23 (rewrite §5.2 including annotation click = select/edit-only, §4.5 hit-testing wording → LayoutPlan function, §3.7 slur-click via `selectedSlurId`, add lyric-syllable click per Decision 14, collapsed-block + `↵`-marker mouse behavior, cross-part Shift+Click reject+toast). Note: §8 M7.5 row's "click-to-place annotations" wording must also change per Decision 17.
5. Create OpenSpec change **m7.5-mouse-editing** (hit testing over LayoutPlan, click/double-click/Shift+Click, slur-arc click via `selectedSlurId`, annotation click-select + drag re-anchor/re-band, lyric-syllable click, header-click → score settings (Decision 24, replacing the `onNoteClick("", -1, "")` stub + dead `handleCanvasClick`), right-click context menu, click-to-remove line-break marker, voice-panel drag reorder).
6. ~~Quick standalone fix: the toolbar Undo/Redo crash~~ ✅ fixed directly 2026-07-05 (see Bug Found section).
