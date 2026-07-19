# Tasks: select-mode-editing-and-layout-fixes

## 1. Spec bump (v23 → v24)

- [x] 1.1 `git mv not-angka-editor-spec-v23.md not-angka-editor-spec-v24.md`; bump `Version:` header, `Last updated:`, and closing footer; update references in `openspec/config.yaml` and `CLAUDE.md`
- [x] 1.2 Rewrite spec sections: §3.4/§7.1 select-mode editing semantics (1–7/0 replace, Shift+1–6 re-place, cursor stays put, entered notes are plain — no pre-armed accidental/articulation), toolbar-as-inspector behavior (§2.x toolbar), §3.13 block-aware line break, §2.4 per-key-change tonic mode + `KeyChange` shape (§4.3), §4.5 label band reservation; add a milestone-table row in §8

## 2. Model — key change shape (item 6)

- [x] 2.1 `src/model/types.ts`: add `KeyChange` interface; `Measure.keyChange: KeyChange | null`; export from `src/model/index.ts`
- [x] 2.2 `src/model/mutations/annotations.ts`: `setMeasureKeyChange(score, measureIndex, change: KeyChange | null)` — never touches `Score.tonicMode`
- [x] 2.3 `src/model/accessors/access.ts`: `effectiveTonicMode(score, measureIndex)` (forward walk, falls back to `score.tonicMode`); unit tests in `access.test.ts`
- [x] 2.4 `src/store/useEditorStore.ts` hydration: `normalizeKeyChange` tolerant read — legacy string `s` → `{ key: s, tonicMode: score.tonicMode }`
- [x] 2.5 Update `src/model/demo-score.ts` + `sample/demo-score-sample.json` (index-9 `"Db"` entries → object shape, kept in sync); fix any other compile sites reading `keyChange` as a string
- [x] 2.6 `components/editor/key-change-dialog.tsx` + `App.tsx`: dialog seeds tonic mode from `effectiveTonicMode` at the target measure; `handleKeyChangeConfirm` passes `{ key, tonicMode }` and no longer writes `score.tonicMode`
- [x] 2.7 `src/renderer/header-renderer.tsx`: `renderKeyChangeLabels` formats with the change's own `tonicMode`; header keeps `score.tonicMode`

## 3. Model — select-mode edit mutations (items 1–2)

- [x] 3.1 `src/model/mutations/entry.ts`: `replaceInPlaceAtCursor` returns the unchanged cursor (drop `moveCursor(..., "right")`)
- [x] 3.2 `src/model/mutations/entry.ts`: new `replaceDurationAtCursor(score, cursor, duration)` — identity-seeded insert sequence, `handleBeatCrossing` + `placeSequence` (or `insertIntoTupletGroup` on tuplet members), dot-slot no-op, cursor clamped-not-advanced, warnings propagated
- [x] 3.3 Unit tests in `entry.test.ts`: pitch replace keeps duration/tuplet + cursor; duration lengthen consumes next note; shorten rest-fills; identity (accidental/articulation/tie) survives; dot-slot no-op; tuplet-member re-place; rest re-place

## 4. Keyboard handler (items 2–4)

- [x] 4.1 `useKeyboardHandler.ts`: `1`–`7`/`0` branch gains select-mode path (replace via `replaceInPlaceAtCursor` builders, cursor unchanged); input-mode path unchanged
- [x] 4.2 `Shift+1`–`6` branch: input mode sets `activeDuration` only (unchanged); select mode calls `replaceDurationAtCursor` (toast on warning) and also updates `activeDuration`
- [x] 4.3 Remove `activeAccidental`/`activeArticulations` from `EditorState` (`useEditorStore.ts`), `insertNoteAtCursor` options, and all keyboard/App references; entered notes are plain (`accidental: null`, `articulations: []`)
- [x] 4.4 Update `useKeyboardHandler.test.ts`: select-mode replace dispatch, cursor-stays assertions, no-sticky-accidental entry, Shift+digit mode split

## 5. Toolbar + properties panel (items 1, 3, 4)

- [x] 5.1 `App.tsx`: single `applyNoteEdit(property, value)` dispatcher (degree/rest/duration/octave/accidental/articulation/tie) with collapsed-block expand-first guard; implement `handleNotePropertyChange` on top of it
- [x] 5.2 `components/editor/toolbar.tsx`: mode-dependent props — select mode reflects the cursor note's state (`noteProperties`) and applies immediately; input mode keeps `activeDuration` sticky for duration buttons and applies accidental/articulation/octave/tie to the cursor note; enablement rules (rest/dot restrictions) per spec; tie button wired to real `tied` state (replace hardcoded `tieActive={false}`)
- [x] 5.3 `components/editor/properties-panel.tsx`: confirm `NotePropertiesForm` emits the dispatcher's property vocabulary; adjust prop names/types as needed

## 6. Line break on collapsed blocks (item 5)

- [x] 6.1 `src/model/mutations/measure-ops.ts`: `toggleLineBreakAfterMeasure` block-aware mapping — if the target measure or stored index `N+1` falls inside a collapsed group, toggle the group head instead (use `groupHeadAndSize`)
- [x] 6.2 `App.tsx` context-menu label check updated with the same mapping so toggle-off round-trips
- [x] 6.3 Unit tests in `measure-ops.test.ts`: block-targeted toggle stores the group head, is symmetric, and never stores an interior index

## 7. Label band reservation (item 7)

- [x] 7.1 `src/renderer/layout.ts`: per-row detection of `keyChange`/`timeSignatureChange` in the row group; fold conditional `labelBandH` into the first part's above-budget (annotation-band pattern; system annotation band shifts below it); export any constant the renderer must share
- [x] 7.2 `src/renderer/header-renderer.tsx`: verify/adjust `renderKeyChangeLabels` anchor so labels sit inside the reserved band in rows that have it
- [x] 7.3 Verify label-free rows are pixel-identical (layout output comparison on a label-free score)

## 8. Verification

- [x] 8.1 `pnpm build` and `pnpm test` clean
- [x] 8.2 QA — **no browser automation tool was available this session** (no Chrome DevTools/Playwright MCP), so literal in-browser click-driven QA per the task's original scope was not possible. Did the closest available substitute: module-level integration checks against the real mutation modules and `DEMO_SCORE` (select-mode pitch replace incl. on a tuplet member — duration/tuplet preserved, cursor unchanged; Shift+digit duration re-place — cursor unchanged, no warning; key change with localized tonic mode — `Score.tonicMode` unchanged, `effectiveTonicMode` resolves the new change; label-band layout computes without throwing across all demo rows including its existing key/meter-change rows), plus the dedicated unit tests (Group 6, block-aware line break: 5 tests). Toolbar reflect/click-equals-shortcut behavior and legacy-string `keyChange` localStorage hydration were verified by code inspection only, not exercised live — flagged as a follow-up gap for a session with browser tooling available.
- [x] 8.3 Update `CLAUDE.md` implementation-status section for this change
