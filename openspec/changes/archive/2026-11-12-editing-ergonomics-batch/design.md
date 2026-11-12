# Design

## Context

See `proposal.md` for why. Full code map: `openspec/explore/2026-11-11-editing-ergonomics-batch.md`.

Code facts that shape the approach:

- **Lyric geometry is fixed px.** `LYRIC_LINE_H = 14` and `LYRIC_FIRST_BASELINE_GAP = 12` (`src/renderer/layout.ts:289-290`) don't depend on any font size.
- **Syllable widths are measured too small.** `getSyllableWidth` measures at `fontSize × 0.85`, and `defaultMeasureText` applies `× 0.85` again, giving about 0.72× (`layout.ts:213-222, 339-341`). The lyric pass renders at 0.82× (`lyric-renderer.tsx:10,52`).
- **Five consumers position themselves from `RowLayout.barNumberBoxBottom`:** `layout.ts:881-888` (volta and system band tops), `header-renderer.tsx:351`, `volta-renderer.tsx:50`, `barline-renderer.tsx:227`, `annotation-renderer.tsx:368`.
- **The first part's above-notes budget is a sum:** box + label band + volta band + system band (+ part band) (`layout.ts:845-854`).
- **Delete already has a range-capable sibling.** `cutSelection` turns a range into rests and runs `detachNotes`. `deleteAtCursor` does neither the range nor the detach (`entry.ts:637-654`).
- **Mode entry/exit lives inline in `useKeyboardHandler.ts`:** input `:482-497`, annotation `:131-155`, lyrics `:453-479`. The lyric `commit` closure is local to `handleLyricsModeKey` (`:314-329`).
- **Selection is already shared.** `extendSelection` / `collapseSelection` are mode-agnostic (`src/model/mutations/selection.ts`), and annotation mode already uses them.

## Goals / Non-Goals

**Goals:**

- One source of truth for each shared behaviour:
  - one lyric-size resolver
  - one clear-to-rests step for delete and cut
  - one mode entry/exit helper for keys and buttons
- Rows that have no annotations get shorter. Every other row's band order is unchanged.

**Non-Goals:**

- Fixing slur overflow into the lyric band (a known limitation).
- Reworking the selection model. Lyrics mode reuses the existing `selection` / `selectionAnchor` fields.

## Decisions

### D1. Lyric size resolves in one place

Add `resolveLyricFontSize(displaySettings) = lyricFontSize ?? fontSize × LYRIC_FONT_SCALE` and export it from the model barrel. Move `LYRIC_FONT_SCALE` (0.82) out of `lyric-renderer.tsx` into `src/model/constants.ts`.

Layout uses the resolved size for three things:

- **Verse line height:** `max(LYRIC_LINE_H, round(lyricSize × LYRIC_LINE_H_RATIO))`.
- **First-baseline gap:** the same formula with its own ratio.
- **Syllable width:** measured at `lyricSize`, with `CANVAS_MEASURE_FONT_SCALE` applied once.

The ratios are derived from today's constants at the reference size (13.12px = 16 × 0.82). So at the default size the output equals today's values, and the `max` means spacing never shrinks. All three are named constants (magic-number policy).

- *Alternative: plain `number`, default 13.* Rejected. Old files would stop following the global font slider (decision 3 in the exploration).
- *Alternative: scale line height linearly with no floor.* Rejected. Scores with `fontSize` < 16 would get tighter verse spacing than they have today.

The width fix widens lyric slots slightly in existing lyric scores. That's intentional: it closes a latent collision. The spec records it.

### D2. Bar-number box: max budget, bands at the bottom, box at the top

In `computePartHeightBudgets`, the first part's floor becomes:

```
bandsH   = labelBandH + voltaBandH + sysAnnotationBandH + firstPartBandH (+ existing gaps)
reserveH = max(BAR_NUMBER_BOX_H, bandsH)          // was boxH + bandsH
```

`computeRowPositions` exposes two values:

- `bandStackTop = notesTop − bandsH`. It replaces `barNumberBoxBottom` as the anchor for the label band, volta band, system band and repetition-count label. They keep their relative order and their current distance to the notes.
- `barNumberBoxTop = notesTop − reserveH`. The box's bottom never goes below `notesTop`.

Then delete `RowLayout.barNumberBoxBottom` and move all five consumers to `bandStackTop`. Deleting the field, rather than keeping a deprecated alias, makes the compiler find every consumer.

- *Alternative: put the bands at the top of the reserved region (`row.y`).* Rejected. In a row where the box is taller than the bands, annotations would float away from their notes.
- *Alternative: keep `barNumberBoxBottom` and add an offset.* Rejected. Its name would describe something it no longer is.

### D3. Delete shares the clear-to-rests step with cut

Extract `clearRangeToRests(score, partId, noteIds) → { score, firstCursor, lastCursor }` from `cutSelection`. It does rest conversion plus `detachNotes`.

- `cutSelection` keeps its current cursor behaviour (`lastCursor`).
- A new `deleteSelection(score, partId, ids)` returns `firstCursor`.
- `deleteAtCursor` becomes `deleteSelection` over the cursor note's id.

The key handler expands the range with `normalizeSelectionForClipboard`, then collapses the selection.

One deliberate difference from today: `deleteAtCursor` currently mints a new id for the rest. `clearRangeToRests` does the same, so slot ids are still never reused for different content.

### D4. Lyrics mode reuses the note selection fields

In lyrics mode, `Shift+←/→` commits the draft, then applies `extendSelection(score, editorState, dir, isPartShownAt)`. Plain arrows, `Tab`, `↑/↓` and exit call `collapseSelection`.

Entering lyrics mode already clears the selection (`useKeyboardHandler.ts:475-476`). With a selection present, `Delete` and `Backspace` call the new `clearSyllables(score, partId, verseIndex, noteIds)` in `lyrics.ts`: one score write that deletes the keys.

The highlight is drawn by the lyric pass (Pass 10), not the cursor pass. Only the lyric pass knows the per-verse baselines (`partLyricTops`). It is one `<rect>` per slot carrying the `screen-only` class, which `src/index.css`'s `@media print` hides. Line-break markers use the same mechanism.

### D5. Lyric clipboard: a second slot in `src/model/clipboard.ts`

Add a type to `types.ts`:

```
LyricClipboard = { entries: (Syllable | null)[] }
```

`clipboard.ts` gets `setLyricClipboard` / `getLyricClipboard` beside the existing note-clipboard functions. The slot is in-memory only. It has no system-clipboard mirror (that's deferred with text paste).

New pure functions in `lyrics.ts`:

- `copySyllables(score, partId, verse, noteIds) → LyricClipboard`
- `pasteSyllables(score, cursor, verse, clip, isPartShownAt?) → { score, newCursor }`

`pasteSyllables` walks slots with `cursorSlotStep`, the same sequence the lyric cursor walks. It stops at the part end. A `null` entry deletes the target key; a syllable entry is set as-is. Cut = copy + `clearSyllables`.

- *Alternative: a `kind` discriminator in `ClipboardPayload`.* Rejected. It changes a persisted-to-system-clipboard schema (v1) for a feature that never goes there.

### D6. Mode entry/exit becomes pure helpers

Add `src/model/mutations/modes.ts`:

```
enterMode(score, editorState, target, isPartShownAt?) → { score, editorStatePatch, uiStatePatch }
commitLyricDraft(score, editorState, connector) → Score
```

Both the key handler and the toolbar call `enterMode`. `enterMode` calls `commitLyricDraft` whenever it leaves `lyrics`. The existing `commit` closure moves into `commitLyricDraft` unchanged. Keep the "return the same score when nothing changed" rule, so a pure mode switch adds no undo entry.

This follows the existing `resolveVoltaAction` / `applyVoltaAction` pattern: one shared function, so keys and toolbar can't disagree.

`editorState`'s type is the store's `EditorState`. The model already imports it for `extendSelection`, so this adds no new dependency direction.

### D7. Toolbar mode buttons are plain buttons

Use four `ToolbarButton`s with `aria-pressed` and `onMouseDown={(e) => e.preventDefault()}`, so focus stays where it was. Don't use a Radix `RadioGroup` / `ToggleGroup`: its roving focus captures arrow keys while the window `keydown` listener also moves the score cursor.

The buttons go where the mode indicator is now (`toolbar.tsx:364-370`). They keep its colour dots.

### D8. `B` lives in `handleNoteEntryModeKey`

Match on `e.code === "KeyB" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey`. Place the check after the `Ctrl+Shift+B` volta branch, so the two can never collide. It sets `selectedMeasureIndex = cursorPosition.measureIndex` and `panelMode: "measure"`, which is the same patch the barline click sends (`App.tsx:441-443`).

With no cursor it does nothing. The existing transient-clear rule in `setEditorState` handles closing, so there's no store change.

## Risks / Trade-offs

- **Shorter rows move page breaks in existing scores.** Snapshot and row-height tests change. → Expected. Update the assertions in the same task, and say so in the task.
- **Missing a `barNumberBoxBottom` consumer.** → Removing the field makes it a compile error (D2).
- **The `commit` closure moving out of the key handler changes behaviour in subtle ways.** → Move it verbatim. The existing `useKeyboardHandler.test.ts` lyric tests must pass unchanged before the toolbar is wired.
- **Lyric paste overwrites with empty entries (1:1 mapping).** A user pasting a short copy into a populated verse loses target syllables wherever the source had gaps. → This is the decided behaviour. It's one undo step.
- **`Backspace` meaning depends on whether a range exists in lyrics mode** (range → clear, else trim the draft). → Same split already used by `Escape` in annotation mode. Documented in the key table.
- **Spec gap: the `Ctrl+Shift+L` wording in lyric-input / keyboard-input.** → Flagged in the proposal. Not changed here.

## Migration Plan

1. `CURRENT_VERSION` 3.2 → 3.3. Schema: `lyricFontSize: z.number().nullable().default(null)`.
2. No migration function (same major). Older files read `null` and render at today's lyric size.
3. Rollback: a 3.2 build rejects 3.3 files through the existing version gate. Nothing else is persisted.
