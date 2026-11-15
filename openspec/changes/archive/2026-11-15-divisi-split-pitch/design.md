# Design

## Context

See `proposal.md` for motivation. Facts from the code that shape the approach:

- `Note.voice` exists but every path treats a measure's `notes` as one line: tick sums, slot building, cursor `noteIndex`, delete, fill, clipboard, navigation. Extra `Note`s for a second voice would be counted as rhythm everywhere.
- `NoteLayout` (`src/renderer/layout.ts`) has `y` (numeral baseline) and `topY` (top of the note's visual content). Overline groups already draw at `Math.min(topY)` of the group (`overline-renderer.tsx`). Articulations anchor to `topY` too.
- Slurs anchor above via `topY` (`noteAboveAnchorY`) and below via `y` plus the note's octave (`noteBelowAnchorY`).
- Note clicks resolve through the geometric `hitTest`, not a `data-hit` attribute. `CursorPosition` is `{ partId, measureIndex, noteIndex }` in `useEditorStore.ts`.
- Copy, paste and duplicate clone note objects with a spread (`remapNoteIds`), so an extra field on `Note` travels for free.
- The toolbar reads the cursor note through `ToolbarNoteState` and shares one dispatch vocabulary with the properties panel. Natural and Accent are adjacent in `components/editor/toolbar.tsx`.
- `Alt+↑/↓` is handled only inside the annotation-mode handler. It is free in select and input mode.
- MusicXML export / import is not implemented.
- After `notation-polish-batch`, the format version is `"3.6"`.

## Goals / Non-Goals

**Goals:**

- A split never changes rhythm, tick math, cursor indexing or clipboard behaviour.
- Rows without a split render pixel-identically.
- Line 1 behaviour is untouched everywhere (regression-safe).

**Non-Goals:**

- Any use of `Note.voice`.
- Per-line ties, slurs, lyrics or articulations.

## Decisions

### D1. Data: extra pitches on the host note

```ts
interface DivisiPitch {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7
  octave: number
  accidental: Accidental | null
}
interface Note {
  // ...existing fields
  divisi?: DivisiPitch[]   // 1–2 entries. [0] = voice line 2, [1] = voice line 3. Absent when unsplit.
}
```

- Named constant `MAX_VOICE_LINES = 3` in `src/model/constants.ts`.
- Invariants: only on `type: "note"`; length 1–2; never an empty array.
- Read helpers in `src/model/accessors/access.ts`, exported through the barrel:
  - `voiceLineCount(note)` → 1–3
  - `voiceLinePitch(note, line)` → `{ degree, octave, accidental }` for line 1–3, or `null`
- **Why not `Note.voice` notes:** rhythm would be duplicated and could drift, and every tick sum, cursor index and mutation would need a voice filter. With `divisi` there is one rhythm, so those paths don't change.
- **Trade-off:** independent rhythms later need a migration (each split pitch → its own note with the host's duration). It is mechanical.

### D2. Mutations: one new file, plus a strip rule

- New `src/model/mutations/divisi.ts`, exported through the mutations barrel:
  - `setDivisiPitch(score, cursor, line, degree)`: sets line 2/3. Creates the entry (host's octave, no accidental) only when `line === voiceLineCount + 1`. Rejects other gaps and non-`note` hosts.
  - `updateDivisiPitch(score, cursor, line, patch)`: octave shift or accidental toggle on an existing entry.
  - `removeDivisiLine(score, cursor, line)`: removes the entry, lower entries move up, deletes the field when empty.
- Strip rule: one helper `withoutDivisi(note)` applied wherever a note becomes or is replaced by a rest or dot: `replaceInPlaceAtCursor` (rest), `deleteAtCursor`, range delete, cut, and any rest/dot constructors that spread an existing note. `makeRest` / `makeDot` build fresh objects and are already clean.
- Duration, tuplet and tie mutations keep the field (they spread the note). Tests pin that.
- Every mutation is one `setScore`, so one undo step.

### D3. Editor state: `cursorVoiceLine`

- `EditorState.cursorVoiceLine: 1 | 2 | 3`, default 1. Not part of undo history, like `cursorPosition`.
- One pure helper `clampVoiceLine(score, cursorPosition, wanted, allowEmpty)` in `src/model/mutations/navigation.ts`:
  - `Alt+↓/↑`, toolbar and panel picks: `allowEmpty = true`. Max is `min(voiceLineCount + 1, MAX_VOICE_LINES)` for a `note`, 1 otherwise.
  - Cursor moved to another note: `allowEmpty = false`. Keep the line if it exists there, else 1.
- Reset to 1 on: part change (`↑/↓`, `Shift+↑/↓`), mode change (`enterMode`), any range selection start, `Escape`, and new score / file open.
- The store applies the clamp centrally where `cursorPosition` is patched, so no caller can leave a stale line.
- **Alternative rejected:** keep line 2 "sticky" across unsplit notes for fast serial entry. A forgotten sticky line would turn a pitch replacement into an unwanted split. The user's splits are one or two notes long.

### D4. Layout (Pass 1): per-row, per-part line step

- For each row and part: `maxLines` = the largest `voiceLineCount` of that part's notes in the row. If it is 1, nothing changes.
- Line step for that row and part:
  `linePitch = fontSize × DIVISI_LINE_PITCH_SCALE + innerDotExtent`, where `innerDotExtent` is the largest (dots below of an upper line + dots above of the line under it) found in that row and part, using the existing `OCTAVE_DOT_STEP` / `OCTAVE_BELOW_EXTRA` constants.
- Per note with `n` lines: baseline of line `i` (0-based) = `partBaseline + (i − (n − 1) / 2) × linePitch`.
- `NoteLayout` changes:
  - `lineYs: number[]`: baseline per voice line (length `n`).
  - `y`: stays the baseline of **line 1** (= `lineYs[0]`). For an unsplit note this is the part baseline, as today.
  - `topY`: computed from line 1's baseline and line 1's octave (same function as today), so overlines, articulations, tuplet brackets and `above` slurs follow with no change.
  - `bottomY`: baseline of the last line (= `y` when unsplit).
  - `linePitch`: the row/part step, so the cursor pass can place an empty line.
- Band budgets: the part's above-baseline budget and below-baseline budget each grow by `((maxLines − 1) / 2) × linePitch`, folded into the existing per-part budget computation, plus the outer lines' own octave-dot extents (the existing per-note logic, fed with the top and bottom lines).
- `RowLayout.partBaselines` keeps meaning "the unsplit baseline". Lyric bands and the next part hang off the grown below-budget.

### D5. Rendering

- **Pass 2 (notes):** loop over `lineYs`, drawing numeral, octave dots and accidental per line with `voiceLinePitch`. Rests and dots are untouched. Tie arcs keep their current anchoring.
- **Pass 3 (overlines) and Pass 4 (articulations):** no code change expected. They use `topY`, and the group already takes the minimum. Tests pin the mixed-group case.
- **Pass 7 (cursor / selection):** the cursor mark uses `lineYs[line − 1]`. For an empty line it uses `bottomY + linePitch` (or `y + DIVISI_LINE_PITCH_SCALE × fontSize` when the row has no stack yet). Overlay only, no reflow. The range highlight spans `topY` to below `bottomY`.
- **Pass 8 (slurs):** `noteBelowAnchorY` uses `bottomY` and the bottom line's octave. `above` is unchanged.
- **Pass 10 (lyrics), Pass 11 (annotations):** positions come from the band tops in the plan. No pass change.

### D6. Input

- `useKeyboardHandler.ts`, select and input handlers:
  - `Alt+↓/↑` (no Ctrl/Shift/Meta): `clampVoiceLine(…, line ± 1, true)`, `preventDefault`.
  - When `cursorVoiceLine > 1`, before the normal branches:
    - `1`–`7` → `setDivisiPitch`. No cursor move, also in input mode.
    - octave keys → `updateDivisiPitch`. Accidental keys → `updateDivisiPitch`.
    - `Delete` / `Backspace` → `removeDivisiLine`, then re-clamp the line.
    - `0` → ignored.
    - anything else falls through to the existing handlers unchanged.
- Help dialog: add the rows to the note-writing group. If `notation-polish-batch`'s Modes layout is in place, the rows carry Select and Input labels.

### D7. Toolbar and panel

- Toolbar: a `DropdownMenu` button (existing `components/ui/dropdown-menu.tsx`) between Natural and Accent. It shows the current line number. Items: "Line 1 (main)", "Line 2", "Line 3", each enabled per `clampVoiceLine`. Disabled with no cursor or a non-`note` cursor. `aria-label` "Voice line".
- `ToolbarNoteState` gains `voiceLine` and `voiceLineCount`. Its `octave` / `accidental` describe the cursor line's pitch, so the existing inspector buttons light up correctly. Their handlers in `App.tsx` route to `updateDivisiPitch` when the line is above 1.
- Note Properties: a "Split pitches" block listing the lines (numeral with octave and accidental), the cursor's line marked, a select action per line, a remove action on lines 2 and 3, and an "Add line" action while under the maximum.
- Both surfaces call the same App-level handlers (`handleVoiceLineSelect`, `handleVoiceLineRemove`), in keeping with the shared dispatch vocabulary.

### D8. Hit testing

- `HitRegion`'s `note` variant gains `voiceLine: number`.
- In `hitTest`, after the note is resolved: pick the index of the `lineYs` entry nearest to the click's y (compared against each line's numeral centre). One line → 1.
- The part band used to find `bandPartId` already follows the grown band from D4, because it reads the plan's part tops.
- `App.tsx` `handleCanvasHit` sets `cursorVoiceLine` from the region on a plain click. Shift+click, double-click and the context menu ignore it (line 1).

### D9. MusicXML mapping (documentation only)

Written into `fonata-spec-v34.md` §4.4:

- Export: host note, then each split pitch as a `<note>` with `<chord/>` and the host's duration, type, time-modification and voice. Ties, slurs, articulations and lyrics on the host only.
- Import: a `<chord/>` note becomes a split pitch on the preceding note. Own files keep file order. Foreign chords are sorted high to low. More than 3 pitches: keep the top 3 and warn.
- A chord cannot hold a rest, which is why `DivisiPitch` has no rest.

### D10. Fixtures

- `DEMO_SCORE` (`src/model/demo-score.ts`) gains one two-line note and one three-line note in a beamed group, with an inner octave dot. `sample/demo-score-sample.json` is updated to match (CLAUDE.md: keep in sync).

## Risks / Trade-offs

- [A path that rebuilds notes field by field drops `divisi`] → Tests cover copy/paste, duplicate measure, duration change, tuplet apply/remove, tie toggle and file round trip.
- [A path that turns a note into a rest forgets to strip] → The schema rejects `divisi` on rests, so it would surface as a soft load failure. `withoutDivisi` plus tests on every delete path prevent it.
- [Row height grows when a split is added, so pagination can shift] → Expected. Same class as adding a lyric verse.
- [`Alt+↑/↓` means two things by mode] → Same idea in both: move within a vertical stack. Documented in the help dialog.
- [The empty-line cursor overlaps a lyric for a moment] → Overlay only, gone after typing or moving. Accepted to avoid reflow on a cursor move.
- [Tie arc position on a split note is unspecified] → Kept as today. Checked visually in the integration task. Per-line ties are a non-goal.
- [Both in-flight changes modify the "Format version constant" requirement] → Implement and archive `notation-polish-batch` first. If the order is reversed, this change's version becomes `"3.6"` and the other's `"3.7"`, and both deltas must be edited.

## Migration Plan

- No data migration. `3.6` files load unchanged.
- Rollback: revert the change. Files saved with split pitches then go through the version gate's existing newer-version rule.
