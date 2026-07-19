# Exploration: Select-Mode Editing + Layout Fixes (7 items)

**Status:** Concluded — flowed into OpenSpec change `select-mode-editing-and-layout-fixes` (all 4 artifacts complete, ready for `/opsx:apply`)
**Last updated:** 2026-07-19

## What We're Exploring

Seven issues raised from hands-on use of the M7.5 build, explored together and merged into a single change:

1. `handleNotePropertyChange()` in `src/App.tsx` is an unimplemented stub — the properties panel's note form does nothing.
2. Select mode should edit: `1`–`7` replaces the cursor note's pitch in place; `Shift+1`–`6` re-places the cursor note at a new duration using insert-identical tick resolution, keeping the note's identity; cursor never moves.
3. Toolbar buttons should reflect the cursor note's state; all mutations apply immediately — except duration change in input mode, which stays deferred until the next insert.
4. Accidental/articulation toolbar buttons should behave identically to their shortcuts (`Shift+S/F`, `N`, `Shift+A/D/E`).
5. Forced line break on a collapsed multi-rest lands wrong — should map to the block's first bar.
6. A key change's tonic mode currently rewrites the whole score's `tonicMode` — should be localized to that key change.
7. Key-signature and time-signature change labels reserve no vertical space and overlap overlines/tuplet brackets.

## Context Gathered

- **Items 1–4 are one feature** ("select mode becomes the edit mode"), and most of the machinery already exists:
  - `replaceInPlaceAtCursor` (`src/model/mutations/entry.ts`) was deliberately built and left uncalled in the post-M7.5 session, reserved for exactly this edit-mode split. It preserves the slot's `duration`/`tuplet`/`voice`, making pitch replace tuplet-safe for free. It currently advances the cursor right — must change.
  - The per-note toggle shortcuts (`Shift+S/F`, `N`, `Shift+A/D/E`, `-`, `Ctrl+↑/↓`) **already work in select mode** — they only require `cursorPosition`, not `mode === "input"`. Only the toolbar disagrees (`disabled={editorMode != "input"}` on every note button).
  - The toolbar's accidental/articulation buttons set `editorState.activeAccidental`/`activeArticulations` (pre-armed entry state), while the equivalent shortcuts mutate the note directly — two conflicting sources of truth on the same buttons.
  - `placeSequence` is the engine duration re-place needs; `insertIntoTupletGroup` covers the tuplet-member path.
- **Item 5 root cause**: `toggleLineBreakAfterMeasure(head)` stores `head + 1`, an index *inside* the collapsed group. `pmHasForcedBreak` (`layout.ts`) treats interior indices as break-before-group while `drawLineBreakMarkers` renders the `↵` at the block's **right** edge — marker says "after", reflow says "before", and after a later expand the interior index breaks the row mid-former-block.
- **Item 6 root cause**: `Measure.keyChange` is `string | null` (key name only); `handleKeyChangeConfirm` in `App.tsx` writes `tonicMode` to the whole `Score`, so a "La = …" change at bar 20 silently relabels the opening "Do = …" header.
- **Item 7 root cause**: `renderKeyChangeLabels` draws at `barNumberBoxBottom − KEY_CHANGE_Y_GAP`; the first part's above-baseline budget (`minAboveForBox`) only guarantees the *numeral* clears the bar-number box. When overline stacks/tuplet brackets dominate `aboveH`, their tops reach the row top — straight through the label band. The conditional-band pattern (annotation bands) is the established fix shape.
- `NotePropertiesForm` (`components/editor/properties-panel.tsx`) emits `(property: string, value: unknown)` — matches a single App-level dispatcher.

## Open Questions

*(none — all resolved below)*

## Decisions Made

| # | Question | Decision | Rationale |
|---|----------|----------|-----------|
| 1 | Keep pre-armed `activeAccidental`/`activeArticulations` alongside note-state display? | **Remove both** (vestigial). Toolbar + shortcuts always apply to the cursor note in both modes. `activeOctaveShift` stays. | Two sources of truth on one button is hidden-mode UX. Mainstream notation editors (MuseScore, Sibelius) use enter-plain-then-modify — which the shortcuts already do. Octave shift is entry ergonomics (consecutive same-octave entries), unlike per-note accidental exceptions. |
| 2 | Duration re-place scope with a multi-note range selection? | **Cursor note only** — no batch range edit. | Cascade semantics are gnarly: a lengthened note consumes its neighbor which may also be selected, invalidating later selected IDs. |
| 3 | Does select-mode pitch replace move the cursor? | **No** — `replaceInPlaceAtCursor`'s `moveCursor(right)` is removed (existing implementation change, user-directed). | Editing, not entering. No current caller depends on the advance (function was uncalled). |
| 4 | `0` in select mode? | Replaces the cursor note with a rest of the same slot duration. | Natural dual of `1`–`7`. (Flagged in design.md as veto-able.) |
| 5 | `Shift+1`–`6` in select mode — also update `activeDuration`? | Yes, in addition to re-placing the cursor note. | Switching back to input mode continues from the last chosen duration. (Flagged as veto-able.) |
| 6 | Block-targeted line break: before or after the block? | **Break before** — stored index maps to the group head. "After block" gesture not offered. | Makes stored index, marker position, and reflow agree, and survives a later expand cleanly. |
| 7 | Key-change tonic mode: object field or sibling field? | `Measure.keyChange` becomes `KeyChange = { key, tonicMode }`. Legacy string values normalized once at localStorage hydration (`{ key: s, tonicMode: score.tonicMode }`). | The pair is atomic — a change without a mode is meaningless. One field to set/clear. |
| 8 | Label overlap fix approach? | Conditional per-row label band folded into the first part's above-budget (annotation-band pattern). One shared band for key + meter labels. Label-free rows pixel-identical. | Matches the codebase's established conditional-reservation pattern. Print/WYSIWYG deterministic (rejected pushing labels into inter-row spacing). |
| 9 | Duration re-place on a `type:"dot"` slot? | No-op with a toast ("select the note, not its sustain dot"). | A dot has no independent identity to re-place. |
| 10 | One change or several? | **Single OpenSpec change** `select-mode-editing-and-layout-fixes`, spec bump v23 → v24. | User-directed merge. Items 2/3/6 all change specified behavior, item 6 changes the model. |

## Risks & Unknowns

| Risk | Severity | Status |
|------|----------|--------|
| Duration re-place lengthening consumes the following note | Low | Accepted — identical to insert semantics by design, one undo step |
| Removing pre-armed accidental changes input-mode muscle memory | Low | Accepted — only the toolbar's pre-arm disappears, shortcuts already post-hoc, flagged for spec §7.1 |
| Legacy string `keyChange` in persisted localStorage scores | Medium | Mitigated — one-shot normalization at hydration, demo score + sample JSON regenerated in sync |
| Label band shifts vertical layout of affected rows | Low | Intended — that IS the fix, label-free rows verified pixel-identical |
| Cursor kept after duration re-place may point at a different note object at the same index | Low | Accepted — index-based `CursorPosition` semantics unchanged elsewhere, clamp when count shrinks |
| HMR stale-module gotcha during live browser verification | Low | Known — full page reload before any live-store verification (documented in CLAUDE.md) |

## Next Steps

- Run `/opsx:apply` to implement `openspec/changes/select-mode-editing-and-layout-fixes/` (24 tasks in 8 groups: spec bump → key-change model → edit mutations → keyboard → toolbar/panel → line break → label band → verification).
- During review, confirm or veto decisions #4 and #5 (the two judgment calls made while drafting).
