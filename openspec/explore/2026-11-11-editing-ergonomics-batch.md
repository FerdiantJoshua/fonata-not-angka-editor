# Exploration: Editing ergonomics batch (items 1–7)

**Status:** Complete — handed off to change `openspec/changes/editing-ergonomics-batch/` (all 4 artifacts done, validates `--strict`).
**Last updated:** 2026-11-11

Sibling exploration: [2026-11-11-anacrusis.md](2026-11-11-anacrusis.md) (item 8). Do this batch **first** — item 5 rewires the bar-number box, and anacrusis builds on that.

## What We're Exploring

Seven small-to-medium adjustments, one proposal:

1. Configurable lyrics font size (today only the global `fontSize` exists).
2. Copy lyrics.
3. Delete multiple notes (range selection + Delete).
4. Delete multiple lyrics.
5. Move the bar-number box down to the level of the top-most annotation (still above notes + articulations).
6. Toolbar mode buttons: select / input / annotation / lyrics.
7. Keyboard shortcut for measure properties — plain **`B`** (decided; `Ctrl+Alt+B` and `Shift+B` dropped).

## Context Gathered

### Blast radius per item

| # | Item | Blast radius | Touches |
|---|---|---|---|
| 1 | Lyric font size | Medium | `ScoreDisplaySettings`, schema (v3.3), `layout.ts` lyric band, `lyric-renderer.tsx`, properties panel |
| 2 | Copy lyrics | Medium | lyrics-mode keys, new lyric clipboard slot in `src/model/clipboard.ts` |
| 3 | Delete multiple notes | Small | `useKeyboardHandler.ts`, `clipboard-ops.ts` |
| 4 | Delete multiple lyrics | Small (after 2's selection work) | lyrics-mode keys, `lyrics.ts` |
| 5 | Bar-number position | Medium — layout | `layout.ts` Phase 3b/3c, 5 consumers anchored on `barNumberBoxBottom` |
| 6 | Mode buttons | Small–medium | `toolbar.tsx`, `App.tsx`, mode-entry logic extraction |
| 7 | `B` | Tiny | `useKeyboardHandler.ts`, shortcuts modal |

Items 2 + 4 share one prerequisite: **range selection inside lyrics mode**. Build it once.

### Item 1 — lyric font size

- Lyric size today = `displaySettings.fontSize * LYRIC_FONT_SCALE` (0.82) — `src/renderer/lyric-renderer.tsx:10,52`.
- **Line spacing is a fixed px constant**, not font-relative:
  - `LYRIC_LINE_H = 14`, `LYRIC_FIRST_BASELINE_GAP = 12` — `src/renderer/layout.ts:289-290`.
  - At default 16px the lyric text is 13.1px in a 14px line. Bump only the font → verses overlap.
  - So the lyric band geometry must scale with the new size.
- **Latent drift found:** layout measures syllable width at a different size than it renders.
  - Layout: `getSyllableWidth` → `measureText(text, fontSize * CANVAS_MEASURE_FONT_SCALE)`, and `defaultMeasureText` applies `CANVAS_MEASURE_FONT_SCALE` (0.85) *again* → ~0.72 × fontSize (`layout.ts:213-222, 339-341`).
  - Render: 0.82 × fontSize.
  - Syllables are under-measured today. The lyric size must feed **one** value to both.
- Format: additive field → `CURRENT_VERSION` 3.2 → 3.3, `.default(null)` in `displaySettingsSchema` (`src/io/score-schema.ts:113`). No migration function (same major).

### Item 2 — copy lyrics

- Copying **notes** already carries lyrics:
  - `buildClipboardPayload` collects `lyrics: { verseIndex, noteId, syllable }[]` (`clipboard-ops.ts:114-126`).
  - `pasteAtCursor` re-attaches them via the id map, adding verses if needed (`clipboard-ops.ts:213-221`).
- What's missing is **lyrics-only** copy: take the words of the active verse in a range and drop them on other notes (another verse, another part, a repeat) without touching pitches.
- Lyrics mode today has **no** range selection, no Ctrl+C/V. Any Ctrl+key is swallowed by the "consume everything" tail (`useKeyboardHandler.ts:427-433`). No conflict.
- `extendSelection` is already mode-agnostic and used by annotation mode (`selection.ts:11`, `useKeyboardHandler.ts:233-238`). Lyrics mode reuses it.
- Lyric slots = every note in the voice's sequence, rests and dots included (`cursorSlotStep`, `navigation.ts:250-264`).
- **What a slot carries (confirms the 1:1 decision):**
  - `setSyllable` keeps `{ text: "", connector: "extend" }` and `{ text: "", connector: "hyphen" }` — only `"" + "none"` deletes the key (`lyrics.ts` `setSyllable`).
  - So melisma/hyphen-only markers are real syllables and get copied like any other.
  - A slot with **no** syllable is copied as a gap. On paste, a gap **clears** the target slot. Result: the pasted range ends up exactly like the source range, slot for slot.
  - Paste that runs past the end of the part stops there (no measures appended).

### Item 3 — delete multiple notes

- `Delete`/`Backspace` in select/input acts on the cursor note only (`useKeyboardHandler.ts:822-828` → `deleteAtCursor`).
- `cutSelection` already does "turn a range into rests + detach slurs/annotations/lyrics" (`clipboard-ops.ts:227-254`). Delete-range = cut without writing the clipboard. Extract the shared part.
- Tuplet safety: `normalizeSelectionForClipboard` expands a partial tuplet to its whole group. Reuse it.
- **Bug found in single-note delete (fix in this change):** `deleteAtCursor` gives the rest a new id (`entry.ts:647`) but never calls `detachNotes`. The old id's lyrics, slurs, and annotations stay behind pointing at a missing id. Single delete becomes "range of one" through the same path.

### Item 4 — delete multiple lyrics

- Single clear today: lyrics mode, empty draft + `Backspace` → `setSyllable(..., "", "none")` (`useKeyboardHandler.ts:415-423`).
- Range clear = remove the active verse's syllable for every selected note id, in one score write (one undo step). Other verses untouched.
- Note-range delete (item 3) already wipes lyrics through `detachNotes`. Item 4 is the **keep-the-notes, drop-the-words** case.

### Item 5 — bar-number box position

Today's vertical stack in a row (top → down):

```
row.y
 +-- BAR_NUMBER_BOX_TOP_MARGIN
 +-- [bar-number box]                <- always reserved, every row
 +== barNumberBoxBottom ==========   <- everything below anchors here
 +-- key/meter-change label band     (labelBandH)
 +-- volta band                      (voltaBandH)
 +-- system annotation band          (sysAnnotationBandH)
 +-- first part's annotation band
 +-- first part notes (+ octave dots, articulations)
```

Decided target:

```
row.y
 +-- top margin
 +== bandStackTop ================   <- new anchor for the bands
 |  [box]  key/meter label band      <- box top = top of highest band present
 |         volta band
 |         system annotation band
 |         first part annotation band
 +-- first part notes                <- no bands: box sits right above notes
 reserved height = max(box, bands)   (was box + bands)
```

- Horizontally the box lives in the **left gutter** (`row.contentX - BAR_NUMBER_BOX_WIDTH`, `barline-renderer.tsx:78`). Nothing else draws in that column at that height, so it can share height with the bands.
- Reservation today is a **sum** (`layout.ts:845-854`). It becomes a **max**.
- **5 consumers anchor on `barNumberBoxBottom`** and move to the new anchor:
  - `layout.ts:881-888` — `voltaBandTop`, `systemAnnotationTop`
  - `header-renderer.tsx:351` — key/meter-change label
  - `volta-renderer.tsx:50` — volta line fallback
  - `barline-renderer.tsx:227` — repetition-count label
  - `annotation-renderer.tsx:368` — system annotation fallback
- Rows without annotations get shorter by about one box height (~22px at 16px). Pagination shifts. Expected — tests pinning row heights will move.

### Item 6 — mode buttons

- Modes: `"select" | "input" | "lyrics" | "annotation"` (`useEditorStore.ts:79`).
- The toolbar's read-only mode indicator (`toolbar.tsx:53-57, 364-370`) is replaced by four buttons.
- Plain toolbar buttons with `aria-pressed` + `onMouseDown={preventDefault}` — **not** a Radix radio group, which would move focus with arrow keys while the global listener also moves the score cursor.
- Mode entry has side work, today all inline in the key handler. Extract into pure helpers that keys and buttons both call (same pattern as `resolveVoltaAction` / `applyVoltaAction`):
  - input: create a cursor if none (`useKeyboardHandler.ts:482-497`).
  - annotation: cursor fallback, `annotationBand: "part"`, pick the annotation at the slot, clear selection, `panelMode: "annotation"` (`:131-155`).
  - lyrics: cursor fallback, `ensureFirstVerse` (a score write = undo entry), load the draft (`:453-479`).
  - **Leaving lyrics commits the draft.** The `commit` closure inside `handleLyricsModeKey` (`:314-329`) moves out into a shared helper, or a button click would lose the typed syllable.

### Item 7 — measure properties shortcut: `B`

- Measure panel opens today via barline click (`App.tsx:441-443`) or context menu (`App.tsx:557-558`): `selectedMeasureIndex = i`, `panelMode: "measure"`.
- Shortcut families ruled out:
  - `Ctrl+Alt+<key>` = change mode (`Ctrl+Alt+K` annotation, `Ctrl+Alt+L` lyrics). Opening a panel isn't a mode change.
  - `Shift+<letter>` = modify the cursor note (`Shift+S/F` accidentals, `Shift+A/D/E` articulations). Opening a panel doesn't modify a note.
- Plain `B` check:
  - Free in the app — grep of `src/` finds no `b`/`KeyB` binding. The only B binding is `Ctrl+Shift+B` (volta, `useKeyboardHandler.ts:637`), which requires Ctrl.
  - Precedent for plain letters: `i` (enter input from select), `n` (natural), `x` (flip selected slur).
  - Lives in `handleNoteEntryModeKey`, so select + input only. Annotation and lyrics modes never reach it (in lyrics mode `b` is typed text).
  - Match on `e.code === "KeyB" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey`. Using `e.code` means Caps Lock (which turns `e.key` into `"B"`) still works, and `!e.shiftKey` keeps `Shift+B` free for a future note modifier.
- Behaviour: opens the panel for the cursor's measure. Existing transient rule kept — moving the cursor or `Escape` closes it (`useEditorStore.ts:179-186`, `useKeyboardHandler.ts:499-502`). `B` on another measure re-targets.

## Open Questions

None.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | How to split the 8 items | Two proposals: items 1–7, then item 8 | Item 8 touches data model, schema, validation, numbering. Items 1–7 are UI/layout. |
| 2 | Order | This batch first | Item 5 rewrites bar-number box placement; anacrusis changes the number in it. |
| 3 | Lyric size shape | `ScoreDisplaySettings.lyricFontSize: number \| null`, `null` = `fontSize * 0.82` | Old files render identically and keep following the global slider. Feed the one value to both layout measuring and rendering. |
| 4 | Lyric paste slot mapping | 1:1 over **every** slot, rests and dots included | Predictable, easy to understand and tweak. Empty-text hyphen/extend markers are copied too; a source gap clears the target slot. |
| 5 | Lyric copy to OS clipboard as text / paste from text | Deferred to a later change | Needs a text → syllable parser; not needed for in-score copy. |
| 6 | Lyric clipboard storage | Separate in-memory slot, apart from the note clipboard | Lyrics-mode Ctrl+C never clobbers a note copy; `ClipboardPayload` v1 untouched. |
| 7 | Range lyric delete scope | Active verse only | Lyrics mode is verse-scoped everywhere else. |
| 8 | Single-delete orphan bug | Fix in this change | Single delete = range of one through the shared delete path. |
| 9 | Bar-number box anchor | Box top = top of the highest band present; no bands → directly above the first part's notes; reserve `max(box, bands)` | Saves a box height per row, keeps the box above notes and articulations. |
| 10 | Measure-properties shortcut | Plain `B` (`e.code === "KeyB"`, no modifiers), select + input modes only | `Ctrl+Alt+*` = change mode; `Shift+<letter>` = modify a note. Plain `B` is free; annotation/lyrics modes don't read it. |
| 11 | Panel after `B` | Follow current transient rule: cursor move or `Escape` closes; `B` re-targets | Same rule as slur/volta selection; no store change. |
| 12 | Mode switcher widget | Plain toolbar buttons (`aria-pressed`), focus never leaves the canvas | Radix radio/toggle groups take arrow keys → double action with the global listener. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Lyric band geometry is fixed px; scaling only the font makes verses overlap | High | Mitigated by design — line height and first-baseline gap scale with lyric size |
| Syllable width measured at ~0.72×fontSize, rendered at 0.82× | Medium | Mitigated by decision 3 — one size feeds both |
| 5 consumers anchor on `barNumberBoxBottom`; missing one leaves a label floating | Medium | Known — grep `barNumberBoxBottom` to zero before closing |
| Shorter rows (item 5) shift pagination; tests pinning row heights break | Low | Expected — update tests |
| Leaving lyrics mode via button drops the uncommitted draft | High | Mitigated by design — shared commit helper |
| Lyric paste past the end of the part | Low | Decided — stop at the end, no measure append |

## Refinements made while proposing

- **Bar-number box geometry tightened.** "Box top = top of highest band" can't hold when the bands are shorter than the box without pushing the box into the notes. Final rule: reserve `max(box, bands)`; bands bottom-align on the notes; the box sits at the top of the reserved region. So it's level with the highest band when the bands are at least box height, otherwise its bottom rests on the notes.
- **Lyric width fix isn't pixel-neutral.** Measuring syllables at the rendered size slightly widens lyric slots in existing scores. Verse *spacing* stays identical at the default size and never shrinks.

## Next Steps

1. Review `openspec/changes/editing-ergonomics-batch/`, then `/opsx:apply`.
2. After it lands, propose anacrusis from [2026-11-11-anacrusis.md](2026-11-11-anacrusis.md).
