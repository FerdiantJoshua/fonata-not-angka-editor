# Exploration: Chord symbols, rehearsal marks, arranger credit cleanup

**Status:** Settled. Captured as change `openspec/changes/chords-rehearsal-credits` (proposal, specs, design, tasks). Design added: chord ticks use a fixed unit derived as lcm(DEFAULT_DIVISION, tuplet sizes 2–11) = 27720 per quarter, since layout division varies per measure. Tuplet size limited to 2–11 (shared constants), schema-enforced.
**Last updated:** 2026-11-16

## What We're Exploring

Three features, from one request:

1. **Chord symbols.**
   - One score-wide chord line, drawn above the top part of each row. Chords follow the beat, never a part.
   - Can be hidden with one score-wide switch.
   - Typed in a new "Chord Mode" (`Ctrl+Alt+C`), the same way as lyrics: `Space` saves and moves to the next slot.
   - Sits below the system (all-part) annotations and above the top part's own annotations (band order Y).
2. **Rehearsal marks.**
   - A new annotation type.
   - At most 4 characters, drawn in a box.
   - On the very top of the row, just right of the measure's left barline.
3. **Arranger credit cleanup.**
   - Stop adding `Arr. ` in front of the arranger.
   - Draw the arranger at the same font size as the composer.
   - No migration. Old files that relied on the automatic `Arr. ` just lose it. The user accepts that.

## Context Gathered

### Credits (feature 3)

- `creditColumns(score)` in `src/renderer/layout.ts:282` builds the header's credit columns.
  - `left` = lyricist lines.
  - `right` = composer lines, then arranger lines. `arrangerStart` = where the arranger starts.
  - `ARRANGER_PREFIX = "Arr. "` (`layout.ts:260`) is put on the arranger's first line.
- The stacking the user asked for already works (spec v34, multi-line credits).
  - No composer: `right` starts with the arranger, so the arranger takes the composer's line.
  - With a composer: the arranger lines come after the composer lines.
  - Header height grows with the taller column (`estimateHeaderHeight`).
- The arranger is drawn smaller: `ARRANGER_FONT_SCALE = 0.85` vs `ATTR_FONT_SCALE = 0.9` (`src/renderer/header-renderer.tsx:14-16`, used at line 169).
- Work for feature 3:
  - Delete `ARRANGER_PREFIX` and its use.
  - Delete `ARRANGER_FONT_SCALE`, and draw arranger lines with `ATTR_FONT_SCALE`.
  - Update the spec (setup panel table row "Arranger", and the "Multi-line credits (v34)" note that says the `Arr. ` prefix goes on the first line).
  - Update the credit tests in `layout.test.ts` (~line 528).

### Tick slots (key to chord anchoring)

- Pass 1 builds `MeasureLayout.tickSlots: TickSlot[]` per measure (`layout.ts` ~line 490-545).
- Tick slots are the **union of note start times (ticks) across all visible parts**. One slot per distinct tick where any part has a note, dot or rest starting.
- Each slot's width = the widest of its notes and its lyric syllables (`lyricWidthAtTick`). Chord text widths can be added the same way.
- So a "slot" in the score-wide sense already exists. It is identified by `(measureIndex, tickOffset)`, not by a note.
- **The layout's tick unit varies per measure** (found during propose). `computeDivision` (`layout.ts:209`) starts at `DEFAULT_DIVISION = 120` ticks per quarter and takes the LCM with every tuplet's `actual`. A measure with a septuplet uses 840. So a layout tick can't be stored directly: adding a tuplet would move the chord. See decisions 20–21.
- `gcd` / `lcm` exist only as private helpers in `layout.ts:202-206`. There was no tuplet-range constant. `TUPLET_RATIOS` (`src/model/mutations/tuplets.ts`) covers entry keys `Alt+2` to `Alt+7`. The file schema accepted any `ratio.actual`.

### Lyrics (the model for chord input)

- Lyrics live per part: `Part.lyricLines[].syllables: Record<noteId, Syllable>`.
- Lyrics mode: typing goes into `editorState.lyricDraft`, saved on `Space` / `-` / `_`.
- The lyric cursor stops on every slot of one part, rests and dots included (`cursorSlotStep`, `src/model/mutations/navigation.ts:277`).
- Chord Mode differs: its cursor walks the score-wide tick slots, not one part's notes. Only `Space` moves. `-` and `_` are typed as text.

### Annotations (the model for rehearsal marks)

- `AnnotationType = "dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation"`.
- `Annotation.partId: null` = system band (above all parts). `noteId` can be `null`.
- Segno already left-aligns at the measure's left edge, in the system annotation band.
- The bar-number box is drawn at `row.contentX - BAR_NUMBER_BOX_WIDTH` (`barline-renderer.tsx:80`), i.e. left of the row's first barline, in the part-label column. Its top is the row's top.

### Vertical stack above the top part's notes (decided: order Y)

```
bandStackTop
  +-- [NEW] rehearsal band            topmost, boxed, at measure left edge
  +-- key/meter-change label band
  +-- volta band
  +-- system annotation band   (partId: null, segno lives here)
  +-- [NEW] chord band          score-wide chord line
  +-- part annotation band     (top part's own annotations, closest to its notes)
notes of the top part
```

Other parts (not the top part of the row) get no chord band: `partTop -> [part annotation band] -> notes`, unchanged.

"Top part" = the first part drawn in that row (`RowLayout.partOrder[0]`). It can change per row when `hideWhenEmpty` hides a part.

## Chord anchoring: options

| Option | Anchor | Every slot? | Survives note edits? | Notes |
|---|---|---|---|---|
| A. Top-part note id | `noteId` in the top part | No. When the top part holds a long note, the alto/bass may move beneath it, and there is no top-part note to hang a chord on. | No. Deleting or retyping that note drops the chord. | Breaks when the top part is hidden in a row. |
| B. Any-part note id | `noteId` of whichever part starts at that tick | Yes | Weak. Tied to one note in one part. | Has to pick a "winning" part per tick. Confusing. |
| C. Beat grid | `(measureIndex, beatIndex)` | No. Beats only, no off-beats. | Yes | Simplest, but the user wants every slot. |
| **D. Measure + tick (recommended)** | `{ measureIndex, tickOffset }` | Yes. Exactly the score-wide tick slots layout already builds. | Yes. The chord stays at its beat, whatever notes change around it. | Matches "a chord is beat-level, not part-level". Width plugs into slot width like lyrics. |

**Proposed shape for D:** `Score.chords: ChordSymbol[]`, each `{ id, measureIndex, tickOffset, text }`. Score-level, like `slurs` / `annotations` / `voltas`.

**Orphan question under D:** a note edit can leave a chord on a tick where no part starts a note any more. Choices:
- (i) Layout adds a slot for that tick anyway, so the chord keeps its place. Recommended: nothing is lost, and spacing barely changes.
- (ii) Draw the chord at the nearest earlier slot.
- (iii) Delete the chord.

Other mutations that must move chords like they move annotations: insert / delete / duplicate measure (shift `measureIndex`), and a time-signature or partial-bar change that makes `tickOffset` fall outside the measure (decided: drop, decision 22).

## Rehearsal mark: review of the placement

- **Segno:** same x, different band (segno is in the system annotation band, lower down). No overlap.
- **Key/meter-change label:** same x, directly below the rehearsal band. No overlap, but the two stack at one spot. Fine.
- **Bar-number box:** left of the barline, rehearsal box right of it. At a row start this draws two boxes side by side, `[12] | [A]`. Readable, but worth a visual check. Some engravers hide the bar number when a rehearsal mark is there.
- **Width:** a bold 4-character box can be wider than a short measure, such as a collapsed multi-rest block. It sits in its own band, so it only overlaps the next measure's rehearsal mark. Allow one rehearsal mark per measure.
- **Collapsed multi-rest blocks:** a mark on a measure in the middle of a block has no place to draw. Either refuse to collapse across it, or split the block there (conventional engraving splits).
- **Storage:** `Annotation` with `type: "rehearsal"`, `partId: null`, `noteId: null`, and `measureIndex` as the anchor. The system band's level packing (`packSpanLevels`) must skip it, since it has its own band.
- **Auto-suggest:** take the closest earlier rehearsal mark in measure order. A letter suggests the next letter (Z then AA). A number suggests +1. No earlier mark suggests `A`. Only a suggestion: inserting a mark between A and B suggests `B` again, and nothing is renumbered.

## Chord Mode cursor: shared cursor (round 3)

- Today's cursor: `CursorPosition = { partId, measureIndex, noteIndex }` (`src/store/useEditorStore.ts:110`). It points at a note in one part.
- A chord slot can be a tick where the active part starts nothing:
  - The soprano holds a note while the alto moves underneath.
  - A kept orphan slot where no part starts anything.
  - So `noteIndex` alone can't name every chord slot.
- Proposed: **one cursor, plus a tick refinement used only in Chord Mode.**
  - Add `chordTickOffset: number | null` to `EditorState`. It is non-null only in Chord Mode.
  - Entering Chord Mode: `chordTickOffset` = the start tick of the note under the cursor.
  - Moving in Chord Mode (`Space`, arrows): step `chordTickOffset` through the score-wide slots. Also keep `cursorPosition` on the active part's note that is **sounding** at that tick (the one that covers it), crossing into the next measure as needed.
  - Leaving Chord Mode: drop `chordTickOffset`. The note cursor is already on the right note, so no jump.
- "Double action" on arrows can't happen anyway. `useKeyboardHandler` runs exactly one handler per mode, and the Chord Mode handler consumes the arrows (as lyrics mode does). Sharing the cursor just keeps the position in sync across modes.

## Band order around the chord line (round 3)

What each band holds:
- **System annotations** (`partId: null`): tempo changes (`rit.`, new tempo), navigation (D.S., Coda, Fine), modulation cues, score-wide text.
- **Top part's own annotations** (`partId` = the top part): that part's dynamics (`mf`), hairpins, part text (`solo`).

Possible orders, top to bottom (rehearsal, key/meter label and volta always stay above):

| Order | Stack above the notes | Fits |
|---|---|---|
| X (round 2 draft) | system -> part -> **chord** -> notes | Chord closest to the notes. But a soprano `mf` floats above the chords, away from the notes it belongs to. |
| **Y (recommended)** | system -> **chord** -> part -> notes | Score-wide text (tempo, D.S.) stays at the top with the other score-wide marks. The soprano's own dynamics stay next to the soprano notes. |
| Z | **chord** -> system -> part -> notes | Every annotation is below the chords. Tempo and navigation marks get split from rehearsal/volta/key label by the chord line. |

## Open Questions

None. Small details left for the proposal's design.md:
- Chord font size and style (suggested: same scale as annotations, not italic).
- Chord Mode cursor look on the chord band.
- Chord Mode entry and exit keys beyond `Ctrl+Alt+C` (e.g. `Enter` / `Escape` back to select, as in lyrics mode).
- Toolbar mode button for Chord Mode (`src/model/mutations/modes.ts` handles the toolbar mode buttons).

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Migrate old arranger values to keep `Arr. `? | No migration. Old files lose the automatic prefix. | User: early version, regression is expected and accepted. |
| 2 | Rehearsal mark storage | New `Annotation` type (likely `"rehearsal"`), max 4 characters, bordered. | User's suggestion. Reuses annotation CRUD and hit-testing. |
| 3 | Chord storage scope | One score-wide chord line, drawn above the top part of each row. | User: a chord is beat-level, never part-level. |
| 4 | Hiding chords | One score-wide switch (e.g. `ScoreDisplaySettings.showChords`). | User confirmed. |
| 5 | Which slots take a chord | Every slot (every distinct tick where any part starts a note, dot or rest). | User. Chords change on rests and held dots too. |
| 6 | Chord text rendering | Free text as typed, plus `b` -> flat sign and `#` -> sharp sign. | User accepted the recommendation. |
| 7 | Chord entry | New "Chord Mode", `Ctrl+Alt+C`. Only `Space` moves to the next slot. `-` and `_` are typed as text. | User. |
| 8 | Rehearsal mark position | Topmost band (above key/meter-change labels), left-aligned just right of the measure's left barline, same x as segno. | User. Reviewed above, no blocking conflict. |
| 9 | Rehearsal mark default | Auto-suggest the next letter, the way voltas suggest the next number. | User. |
| 10 | Arranger look | No `Arr. ` prefix, same font size as the composer. Stacking stays as it is. | User. The stacking already works since v34. |
| 11 | Chord anchor | Option D: `Score.chords: ChordSymbol[]`, each `{ id, measureIndex, tickOffset, text }`. | Beat-level, survives note edits, reuses the layout's score-wide tick slots. |
| 12 | Chord on a tick that lost its last note | Keep the slot. Slots = note starts in any visible part, plus ticks that hold a chord. Once that chord is removed, the slot is gone. It comes back only if a note starts at that exact tick again. | User. Falls out naturally from the slot rule, no extra state. |
| 13 | Rehearsal mark inside a collapse range | Refuse the collapse. Show a short message that tells the user to split the range at the mark. Draft: `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.` | User. Splitting automatically would surprise. |
| 14 | Bar number at a row start with a rehearsal mark | Never hidden. Only the global `showBarNumbers` setting hides it. | User. No overlap: the bar number is left of the barline, the rehearsal mark right of it. |
| 15 | Rehearsal mark entry | Existing annotation input (toolbar). No shortcut for now. | User. |
| 16 | Chord clipboard | Copy / cut / paste chords in Chord Mode, like lyrics mode (own clipboard kind, one entry per slot, empty slot clears its target). | User. |
| 17 | MusicXML | Out of scope for code: MusicXML import/export isn't built yet (menu items exist but are disabled). Only add the mapping to spec §4.4 (`<harmony>` for chords, `<direction><rehearsal>` for rehearsal marks), so the future MusicXML work covers them. | User agreed to descope. Spec §3.19/§4.4 already plan MusicXML. |
| 18 | Band order around the chord line | Y: rehearsal -> key/meter label -> volta -> system annotations -> **chord** -> top part's annotations -> notes. | User. Score-wide marks stay together at the top, and a part's own dynamics stay next to its notes. |
| 19 | Chord Mode cursor | One shared cursor. `EditorState` gains `chordTickOffset: number \| null`, set only in Chord Mode. `cursorPosition` follows the active part's note sounding at that tick. Leaving the mode drops the tick, and the note cursor stays put. | User. One source of truth for position across modes. Arrow keys can't act twice because only the Chord Mode handler runs. |
| 20 | Chord position unit | Store `tickOffset` in one fixed unit, `CHORD_TICKS_PER_QUARTER` = `lcm(DEFAULT_DIVISION, MIN_TUPLET_ACTUAL..MAX_TUPLET_ACTUAL)` = 27720 today. Derived in code, never written as a literal. Layout converts with `layoutTick * (CHORD_TICKS_PER_QUARTER / division)`, which is always a whole number. | Layout division varies per measure, so its ticks aren't a stable address. User asked to reuse existing constants so a change to `DEFAULT_DIVISION` updates everything together. |
| 21 | Tuplet size limit | `ratio.actual` must be a whole number from 2 to 11, via new constants `MIN_TUPLET_ACTUAL = 2` / `MAX_TUPLET_ACTUAL = 11` in `src/model/constants.ts`. Enforced by the file schema. Entry keys stay `Alt+2` to `Alt+7`. `gcd` / `lcm` move to `src/model/accessors/ticks.ts`, one copy only. | User chose 11. Keeps the chord unit exact for every file that loads. No duplicated constants or helpers. |
| 22 | Chords past a shortened measure's end | Meter or partial-bar changes delete the measure's chords at or past the new length. Layout ignores a chord past the content end. | Proposal default. Avoids invisible stored data. |
| 23 | Rehearsal mark on a collapse range's first bar | Allowed: it draws at the block's left edge. Only marks on later bars refuse the collapse. | Proposal default, not discussed. User may override. |
| 24 | Chords inside a collapse range | The collapse is refused ("range has chords"). | Proposal default. A collapsed block has no chord slots. |
| 25 | Chord Mode while Show chords is off | Entry is refused with a short message pointing to the setting. | Proposal default. Avoids typing chords you can't see. |
| 26 | Chord look | Upright (not italic), regular weight, left edge on the slot's numeral left edge. Sizes tuned during implementation. | Proposal default. Reads apart from italic annotations. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Chord band adds height to rows that have chords. Row height, row packing and page budget must include it, or rows overlap. | Medium | Open |
| Chord text is wider than a slot (e.g. `F#m7b5`). Slot width must include it, like lyric widths. | Medium | Planned (add to tick-slot width) |
| A chord's tick can lose its last note after an edit (orphan). | Medium | Resolved (decision 12) |
| Chord clipboard pastes into a different measure layout: a target slot set may differ from the source. Paste walks target slots in order, one entry per slot, like lyrics. | Low | Noted |
| The top part changes per row with `hideWhenEmpty`. The chord band must follow the row's first drawn part. | Low | Noted |
| Measure insert/delete/duplicate and time-signature changes must move or drop chords. | Medium | Open |
| Rehearsal mark inside a collapsed multi-rest block has no place to draw. | Medium | Resolved (decision 13) |
| Two boxes side by side at a row start (bar number + rehearsal). Looks only, no overlap. | Low | Accepted (decision 14) |
| The chord unit depends on `DEFAULT_DIVISION` and `MAX_TUPLET_ACTUAL`. Changing either needs a migration that rescales stored chord ticks. | Low | Noted in design; a unit test pins the value |
| The schema now rejects tuplets outside 2–11. Only hand-edited files can hit it. | Low | Accepted |
| A new `AnnotationType` value plus `Score.chords` and `showChords` need a format version bump and `score-schema.ts` updates. Old files load with no chords and the toggle on. | Low | Open |
| MusicXML export/import of chords (`<harmony>`) and rehearsal marks (`<rehearsal>`). | Low | Descoped (decision 17), spec mapping only |

## Next Steps

- Change `openspec/changes/chords-rehearsal-credits` holds proposal, specs (2 new, 6 modified), design and tasks. It passes `openspec validate --strict`.
- Review it, especially decisions 23–26 (proposal defaults the user hasn't explicitly confirmed).
- Then `/opsx:apply`.
