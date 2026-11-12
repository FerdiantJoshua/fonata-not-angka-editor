# Proposal

## Why

Everyday edits are slower than they need to be. Lyrics can only be sized via the global font. Lyrics can't be copied without notes. Notes and lyrics delete one slot at a time. The bar-number box costs a row of height everywhere. Mode switching and measure properties have no button or single key. All seven fixes are UI/layout with no measure-model change, so they ship together, before anacrusis (which renumbers the same box).

Exploration: `openspec/explore/2026-11-11-editing-ergonomics-batch.md`.

## What Changes

1. **Lyric font size.** New `ScoreDisplaySettings.lyricFontSize: number | null`. `null` (the default, and what older files read as) keeps today's `fontSize × 0.82`. Verse spacing scales with it. Format 3.2 → 3.3, additive.
2. **Copy lyrics.** In lyrics mode, `Ctrl+C/X/V` copy, cut, paste the active verse's syllables over a slot range. Paste maps 1:1 per slot (rests and dots included), keeps empty hyphen/extend markers, and clears slots the source left empty. Separate clipboard slot; the note clipboard is untouched.
3. **Delete multiple notes.** `Delete`/`Backspace` on a range selection turns it into same-duration rests in one undo step. Partial tuplets expand to the whole group. Delete also removes the deleted note's lyrics, slurs and annotations — single delete leaves them orphaned today.
4. **Delete multiple lyrics.** Lyrics mode gains `Shift+←/→` range selection. `Delete`/`Backspace` clears the active verse's syllables in the range; notes stay.
5. **Bar-number box position.** The box stops reserving its own height. Its top aligns with the highest band in the row. With no bands, it sits right above the first part's notes. Rows without annotations get about one box height shorter.
6. **Mode buttons.** Four toolbar buttons (Select / Input / Annotation / Lyrics) replace the read-only indicator. Each does exactly what its keyboard entry does; leaving lyrics mode commits the draft. Clicks don't steal focus from the score.
7. **`B` opens measure properties.** Plain `B` in select/input opens the measure panel for the cursor's measure. Cursor move or `Escape` closes it, as after a barline click.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `score-data-model`: `lyricFontSize` display setting.
- `score-renderer`: lyric band scales; bar-number box shares height with the top bands.
- `lyric-renderer`: resolved lyric size; lyric range highlight.
- `lyric-input`: range selection and range clear.
- `clipboard-editing`: lyrics-only copy/cut/paste.
- `keyboard-input`: lyrics-mode key table, clipboard keys in lyrics mode, `B`.
- `score-mutations`: range delete with attachment cleanup.
- `editor-state-management`: toolbar mode buttons.

Product spec sections: §3.8, §3.9, §3.10, §3.12, §4.3, §4.5, §5.3. No §7 open questions resolved or introduced.

**Spec gap flagged, not propagated:** `lyric-input` and `keyboard-input` still say `Ctrl+Shift+L` enters lyrics mode; code uses `Ctrl+Alt+L`. Code wins; this change doesn't rewrite those requirements.

## Non-goals

- Pasting lyrics from plain text, or writing them to the OS clipboard as text. Deferred.
- Clearing all verses at once.
- `B` in annotation or lyrics mode; a measure panel that follows the cursor.
- Anacrusis — separate change.

## Impact

- **Model/IO:** `types.ts`, `score-schema.ts`, `constants.ts` (3.3), `demo-score.ts` + `sample/demo-score-sample.json`.
- **Mutations:** `entry.ts`, `clipboard-ops.ts`, `lyrics.ts`, a new mode entry/exit helper. **Clipboard:** `clipboard.ts`.
- **Keys:** `useKeyboardHandler.ts`, `keyboard-shortcuts-modal.tsx`.
- **Renderer:** `layout.ts` (Pass 1), barline (5), header (6), cursor (7), volta (9), lyric (10), annotation (11).
- **UI:** `toolbar.tsx`, `properties-panel.tsx`, `App.tsx`.
- **Side effect:** shorter rows move page breaks in existing scores; row-height tests need updating.
