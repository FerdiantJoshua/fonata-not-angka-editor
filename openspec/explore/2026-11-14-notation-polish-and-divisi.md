# Exploration: Notation polish batch (items 1–6) + divisi split pitches (item 7)

**Status:** Complete. Handed off to changes `openspec/changes/notation-polish-batch/` and `openspec/changes/divisi-split-pitch/` (implement and archive in that order).
**Last updated:** 2026-11-15

> Naming: this file first said "voices". The feature is **divisi** (split pitches on one note), not `Note.voice`. "Voice line" below means one numeral line of a stack.

Sequence diagrams: [2026-11-14-notation-polish-and-divisi-sequence-diagram.md](2026-11-14-notation-polish-and-divisi-sequence-diagram.md)

**Two proposals come out of this one exploration:**

- **Proposal A — notation polish batch:** items 1–6. Change: `openspec/changes/notation-polish-batch/`.
- **Proposal B — divisi (split pitches):** item 7, on its own. Change: `openspec/changes/divisi-split-pitch/`.

## What We're Exploring

Seven requests:

1. **Modulation cue syntax.** Inside a `modulationCue` value:
   - `5/` or `5\` draws the slash / backslash over the previous numeral.
   - `5.` or `5..` draws dots above the previous numeral.
   - `.5` or `..5` draws dots below the next numeral.
   - Add it to the help dialog.
2. **Italic / bold toggles** in the key-change and time-signature-change dialogs.
3. **Multi-line credits.** Composer / arranger / lyricist text on more than one line.
4. **Slurs across rows** should look like slurs inside a row. Reference: bar 98 of `sample/How Can I Keep from Singing.fonata`, A4 page view, page 5.
5. **Click header / footer → Score Settings.** On any page, not just page 1.
6. **Help dialog.** All mode-change shortcuts in one section. Make it obvious which other section to read for each mode.
7. **Voices.** Up to 3 voices per part. Short splits only (e.g. S → S1 + S2 for one beat).

## Context Gathered

### Blast radius per item

| # | Item | Size | Touches |
|---|---|---|---|
| 1 | Cue syntax | Small–medium | `src/renderer/annotation-renderer.tsx` (point-annotation pass), help dialog |
| 2 | Label styling | Small + format bump | `KeyChange` / `MeasureProperty.timeSignatureChange` types, schema, both dialogs, `renderKeyChangeLabels` |
| 3 | Multi-line credits | Small–medium | `properties-panel.tsx` inputs, `renderHeader`, `estimateHeaderHeight` |
| 4 | Split slurs | Small | `renderSplitSlur` in `src/renderer/slur-renderer.tsx` |
| 5 | Header/footer click | Small | `hitTest` in `src/renderer/hit-testing.ts` (maybe `data-hit` on running head + footer) |
| 6 | Help dialog | Small | `components/editor/keyboard-shortcuts-modal.tsx` |
| 7 | Voices | Medium–large (depends on data model, see below) | layout band height, note/overline/slur/lyric passes, entry, navigation, properties panel |

### 1. Modulation cue today

- Stored as `Annotation { type: "modulationCue", value: string }`. Free text.
- Drawn as one plain `<text>` in the point-annotation loop (`annotation-renderer.tsx` ~line 216).
- Real values in samples: `[5=3]`, `[6=5]`, `[2=7]`, `[1=7]`, and `[1#=1]` in the demo score.
  - So users already invent their own sharp mark (`#`). `#` stays literal.
- Notes already draw accidentals the not-angka way (`note-renderer.tsx` `renderAccidental`):
  - sharp = `/` line through the numeral
  - flat = `\` line through the numeral
  - The cue renderer can reuse the same geometry. Same for octave dots (`renderOctaveDots`).
- Today the cue is one `<text>`, so the hit box and stacking use one measured width. Parsed glyphs need per-segment x layout.

### 2. Key / meter change labels today

- Key change lives in `MeasureProperty.keyChange: { key, tonicMode }`.
- Meter change lives in `MeasureProperty.timeSignatureChange: { numerator, denominator } | null`.
- Neither is an `Annotation`, so neither has `italic` / `bold`.
- `renderKeyChangeLabels` (`header-renderer.tsx` ~line 338) hard-codes:
  - key label: italic, not bold
  - meter label: italic **and** bold
- Its `measureText` helper always measures as italic. It must learn bold/italic to keep the side-by-side gap right.
- Dialogs: `key-change-dialog.tsx` `onConfirm(keyName, tonicMode)`, `time-signature-dialog.tsx` `onConfirm({ numerator, denominator })`.

### 3. Credits today

- `Score.lyricist`, `composer`, `composerLabel`, `arranger`: plain `string | null`, edited with single-line `Input`s.
- Layout in `renderHeader`:
  - lyricist: left
  - composer (with `composerLabel: ` prefix): right, same line
  - arranger: right, next line, auto-prefixed `Arr. `
- **Existing gap:** `estimateHeaderHeight` (`layout.ts:260`) reserves only **one** credits line. The arranger line is not counted. With an arranger, the header can already crowd the first row.

### 4. Split slurs — confirmed in the user's copy

- The user's copy has bars 1–3 collapsed into a multi-rest. That shifts row packing, so bar 98 ends a row. (The repo file alone does not show it.)
- Four `below` slurs (S, A, T, B; bar 98 → 99) cross the row break.
- What a split slur looks like now (`renderSplitSlur`):
  - **Start segment** (note → row's right edge): asymmetric arc. The edge end is pushed 6px (`SLUR_RISE`) further out. For a `below` slur it reads as a **downward hook**.
  - **End segment** (row's left edge → note): the note is first in the row, so the span is about 18px. It draws as a tiny `(` curl.
  - Neither segment samples the notes it passes over. The in-row arc does (`notesInRowSpan`).
- In-row slurs: symmetric dome, both ends on one baseline taken from all spanned notes, apex = `arcHeight(span)`.

```
in-row (good)         split today                       wanted
 5 . . 5 . . | 5      5 . . 5 . . |   | 5               5 . . 5 . . |   | 5
       \_____/              \______\  (                       \______    ___/
                                    hook  curl                  open      open
```

### 5. Header / footer click today

- `hitTest` returns `{ kind: "header" }` only when `y` is above the **first row of the score** (page 1).
- `App.tsx` `handleCanvasHit` already maps `header` → `panelMode: "score"`.
- On pages 2+, the running head and footer fall through to `deadSpace`.
- Fix is local: check each page's running-head band and footer band. `LayoutPlan` already has `pages[].y/height`, `marginsPx`, `runningHeadHeight`.

### 6. Help dialog today

- Four editor modes: `select`, `input`, `lyrics`, `annotation`.
- Mode-change keys are scattered:
  - Navigation: `Enter`, `Ctrl+Alt+I`, `Ctrl+Alt+S`, `Escape`
  - Annotations: `Ctrl+Alt+K`
  - Lyrics: `Ctrl+Alt+L`, `Enter` (exit)
- Annotation-mode keys (`Enter`, `Escape`, `Delete`, `Shift+←/→`) are **not listed at all**.
- Structure: `shortcutGroups` → `sections` (6) + `Essentials` (top) + `Emergency` (bottom, collapsed).

### 7. Voices today

- `Note.voice: number` (1-based). Every note in every sample is `voice: 1`.
- Every path that reads `Measure.notes` assumes one note line per part:
  - tick sums, slot building, bar-length check (voice 1 only)
  - `resolveNoteSequence`, cursor `noteIndex`, `deleteAtCursor`, `greedyFill`, clipboard runs, anacrusis
- The sample shows the real need. It has six parts: `S & A`, `S`, `A`, `T & B`, `T`, `B`, all `hideWhenEmpty`. Splits are faked by switching parts.
- The user's need: S splits into S1/S2 twice, for about one beat each (e.g. the last beat of a 3/4 bar). Same rhythm, same syllable.

## Divisi design (Proposal B)

### User's rules so far

- Max **3 voices** per part, counting the original.
- Extra voices **follow voice 1's rhythm and syllables**. They piggy-back on voice 1.
- Vertical placement, measured in "note lines" (one numeral line with its overlines and dots):

```
1 voice            2 voices                      3 voices

                   v1  ----  (half line up)      v1  ----  (one line up)
v1 ---- baseline                                 v2  ----  baseline
                   v2  ----  (half line down)    v3  ----  (one line down)
```

- The part band grows only in rows that contain a split. Rows without a split are unchanged.

### Main concern: `Note.voice` is the wrong shape for "same rhythm"

If voice-2 notes are stored as extra `Note`s in `Measure.notes` with `voice: 2`:

- every tick sum counts them twice → every bar looks overfull
- cursor `noteIndex`, delete, fill, clipboard, navigation all walk them as if they were voice 1
- each voice-2 note copies duration / tuplet / tie, and those copies can drift out of sync with voice 1

So the dormant `Note.voice` field would force touching nearly every mutation.

**Alternative (recommended): extra pitches on the voice-1 note.**

```ts
interface Note {
  ...
  // Extra stacked voices. Index 0 = voice 2, index 1 = voice 3. Max 2.
  // Duration, tuplet, tie, slurs, articulations, lyrics all come from this note.
  divisi?: DivisiPitch[]
}
interface DivisiPitch {
  degree: 1|2|3|4|5|6|7          // always a pitch. No rests: a MusicXML chord can't hold one.
  octave: number
  accidental: Accidental | null
}
```

| | Extra `Note`s with `voice: 2/3` | `divisi` on the voice-1 note (recommended) |
|---|---|---|
| Rhythm stays in sync | must be enforced everywhere | automatic: there is only one rhythm |
| Tick math, cursor, delete, fill, clipboard | all need voice filters | untouched (copying a note copies its divisi) |
| Lyrics, slurs, ties, articulations | need voice rules | inherited from the host note |
| Format change | none (field exists) | additive optional field (v3.x) |
| Later: independent rhythms per voice | already the right shape | needs a migration: each divisi pitch → its own note with the host's duration (mechanical) |
| Matches MusicXML "voice" | yes | no (closer to a chord) |

- `Note.voice` stays dormant and reserved for real independent voices later.
- The spec's terminology note (§4.3) would gain a line saying divisi is not `Note.voice`.

### MusicXML round trip

MusicXML export/import is not built yet (spec only). The mapping is designed here so `divisi` doesn't block it.

- A divisi note **is a MusicXML chord**: several pitches, one duration, one voice.
- Export: write the host note, then each divisi pitch as a `<note>` with `<chord/>` and the same `<duration>` / `<type>` / `<time-modification>`.
- Import: a `<note>` with `<chord/>` becomes a divisi pitch on the note before it.

```xml
<note><pitch>..G4..</pitch><duration>120</duration><voice>1</voice></note>           <!-- host, voice line 1 -->
<note><chord/><pitch>..E4..</pitch><duration>120</duration><voice>1</voice></note>   <!-- divisi[0], line 2 -->
```

- Order: export top line first. Import keeps file order for our own files. For foreign files, sort the chord by pitch, highest = host.
- Limits to state in the spec:
  - A foreign chord with more than 3 pitches: keep the top 3, warn.
  - Ties, slurs, articulations, lyrics are written on the host note only. That matches "extra voices follow voice 1".
  - A foreign file with real `<voice>2` lines (independent rhythm) is a different feature. It is not mapped to divisi.
- This is why `DivisiPitch` has no rest: a chord can't contain one. An unsplit voice is simply absent.

### Settled design points

- **Overlines:** drawn once, above the top-most numeral of the stack.
- **No repeating:** an unsplit note is drawn once. Nothing is copied onto other lines.
- **Dot notes (`.` sustain):** a dot in voice 1 means every voice holds. A voice can't change pitch on a dot.
- **Slurs:** `above` anchors to the top line, `below` to the bottom line.
- **Lyrics:** below the bottom line. Articulations and annotations: above the top line.
- **Toolbar:** a dedicated voice button between "natural" and "accent". The same control appears in Note Properties.

### Decided: unsplit notes stay on the old baseline (option 1)

The row's part band gets taller either way. The question is only whether the unsplit notes move.

```
(1) unsplit notes stay on the old baseline        (2) unsplit notes move up to the voice-1 line
    (recommended)

          5                                        1   2   5   |
  1   2       |    <- baseline                                 |
          3                                                3   |
```

- (1) fits the "push half a line up, half a line down" model: only the split note is pushed.
- With (1), an overline that joins a split note and an unsplit note is drawn at the height of the tallest note in the beam group, so the line never steps.

### Decided: entry flow

- The cursor gets a **voice line** (1, 2 or 3) on top of its note position.
- The toolbar button picks the line (small 1 / 2 / 3 menu). Line 3 is offered only when line 2 exists.
- On line 2 or 3, typing `1`–`7` sets that pitch in place (creates it if missing). Octave and accidental keys act on that pitch. `Delete` removes it.
- Typing never changes rhythm on lines 2 and 3.
- **Mouse:** clicking a stacked numeral puts the cursor on that note **and** that voice line. The note hit target (`data-hit` in `hit-testing.ts`) carries the line index. Clicking an unsplit note gives line 1.
- Shortcut: `Alt+↓` / `Alt+↑` move the cursor down / up the stack. In annotation mode the same keys already cycle stacked annotations, so the meaning ("move within a vertical stack") stays consistent.

## Open Questions

(none — all resolved)

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Q1a — where the cue syntax applies | `modulationCue` only | `text` annotations are prose. `5.` there is a full stop, not a dot. |
| 2 | Q1b — combined marks | Dots and slash can combine on one numeral (e.g. `.5/`). Slash may come before or after the high dots. Parsed greedily, left to right. A dot that can't attach (e.g. the trailing one in `.5.`) stays literal text. | User confirmed. Greedy keeps the parser trivial. |
| 3 | Q1c — valid numerals | `1`–`7` only. `0` and other digits stay literal. | User confirmed. |
| 4 | Q2 — label styling scope | Per change: `italic?` / `bold?` on `KeyChange` and on `timeSignatureChange` | Matches "set it in the dialog". Absent = today's look (key: italic; meter: italic + bold). |
| 5 | Q3 — multi-line credits | Option A: fields become auto-growing textareas; `Enter` adds a line; `\n` stored in the string; rendered WYSIWYG | No format change. Full control over break points. |
| 6 | Q4 — split slur symptom | Confirmed: hook at the row's end + tiny curl at the next row's start | Seen in the user's copy (bars 1–3 collapsed shift the rows). |
| 7 | Q7b — packaging | One exploration, two proposals: items 1–6 together, voices alone | Voices are much bigger. Keeps the small fixes unblocked. |
| 8 | Voice count | Max 3 per part, counting the original | User's current need is 2. 3 leaves room. |
| 9 | Voice rhythm and lyrics | Extra voices follow voice 1's duration and syllables | User need: short S1/S2 splits with the same words. Much simpler. |
| 11 | Q7c — voice data model | `Note.divisi?: DivisiPitch[]` (max 2 extra pitches) on the voice-1 note. `Note.voice` stays dormant. No rest inside divisi. | Rhythm can't drift. Tick math, cursor, delete, clipboard untouched. Maps 1:1 to a MusicXML chord, so round trip works. |
| 12 | Q7f — overlines | Once, above the top-most numeral | Rhythm is shared. |
| 13 | Q7d — unsplit notes | Drawn once, never repeated on other lines | User preference. |
| 14 | Voice control placement | Dedicated toolbar button between "natural" and "accent", mirrored in Note Properties | User request. |
| 15 | Q7e — unsplit notes in a split row | Stay on the old baseline. Only split notes stack around it. A beam group's overline sits at the height of its tallest note. | Matches the "push half a line up and down" model. No stepped overlines. |
| 16 | Q7g — entry flow | Cursor carries a voice line (1–3). Toolbar button picks it. `Alt+↓/↑` moves along the stack. Mouse click on a stacked numeral selects that line. `1`–`7` set the pitch in place, `Delete` removes it. | User confirmed. Mouse must work too. |
| 10 | Voice vertical placement | 2 voices: v1 half a line up, v2 half a line down. 3 voices: v1 one line up, v2 on the baseline, v3 one line down. Band grows only in rows with a split. | User's model. Centred on the old baseline. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Cue syntax changes how existing cues with `.` or `/` next to a digit render | Low | Accepted — none in samples |
| Dotted cues are taller than one text line → stacked annotations may overlap | Low | Open — check `STACK_STEP` during design |
| `estimateHeaderHeight` already undercounts the arranger line | Low | Found — fix in Proposal A (item 3) |
| Bold meter label: an absent `bold` must keep today's bold default, not flip to `false` | Low | Handled by decision 4 |
| Credits textarea: `Enter` must not trigger editor shortcuts | Low | Open — verify panel inputs stop propagation |
| Using `Note.voice` for same-rhythm voices breaks tick math, cursor, delete, fill, clipboard | High | Avoided — decision 11 |
| `divisi` is not MusicXML "voice"; real independent voices later need a migration | Low | Accepted — migration is mechanical |
| MusicXML round trip of divisi is designed but untestable until export/import exists | Low | Open — mapping recorded above |
| Foreign MusicXML chords with more than 3 pitches lose notes on import | Low | Accepted — warn on import |
| Overline stepping between split and unsplit notes | Low | Handled — decision 15 |
| `Alt+↑/↓` now means two things by mode (annotation cycle vs voice line) | Low | Accepted — same idea: move within a vertical stack. Add to help dialog. |
| Row height grows when a split appears → pagination shifts | Low | Expected — same as `hideWhenEmpty` behaviour |

## Next Steps

- Both changes have proposal, specs, design and tasks. Implement `notation-polish-batch` first, then `divisi-split-pitch`.
- Format versions: `notation-polish-batch` → v3.6, `divisi-split-pitch` → v3.7.
- Decided during proposal writing (not discussed in the exploration):
  - The cursor keeps its voice line when it moves to a note that has that line. Otherwise it returns to line 1. No "sticky" line across unsplit notes.
  - A new split pitch starts in line 1's octave, with no accidental.
  - `0` does nothing on a split line. A split line is always a pitch.
  - Footer and running-head clicks reuse the existing `header` hit region. No separate footer region.
