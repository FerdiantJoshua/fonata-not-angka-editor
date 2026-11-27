# Proposal: Extract Divisi

## Why

MuseScore files often put two choir parts on one staff and voice (S+A, T+B). Fonata's importer turns every `<chord/>` into a split pitch (`Note.divisi`), so the whole Alto line ends up stacked under Soprano and Bass under Tenor. Moving them out today means retyping every note by hand. In `sample/I Give You Praise - Cindy Berry.fonata`, that is 74 split notes in Soprano and 83 in Tenor across bars 75–106.

Users also don't know a fix exists, so the importer should point them to it when it sees this pattern.

## What Changes

- **New command: Extract divisi.** Found in the voice panel ⋯ menu of a part, as "Extract divisi…". It opens a dialog:
  - target picker: **New part** (created right after the source, named e.g. `S (lower)`) or any existing part. The default is the part below when it is mostly rests under the split notes, otherwise New part.
  - scope: whole part, or selected bars only (when a range is selected)
  - live preview: how many pitches will move, how many are skipped, and the first skipped bars
- **What it does.** For each split note in the source part, the **last** voice line moves to the target part as its main pitch (line 1). Lines before it stay on the source.
  - The unit moved is the note **plus its sustain dots**, which may cross a barline.
  - It moves only when the target is all rests over that whole time span. Otherwise it is skipped and left on the source, all-or-nothing per unit.
  - Copied: pitch, rhythm (duration, tuplet, sustain dots), articulations. The tie is copied only when the next unit also moves with the same pitch.
  - Not copied: slurs, lyrics.
  - **Copy unison notes** (checkbox, on by default): an unsplit note in a phrase (rest to rest) that has a split note is copied to the target too. The source keeps it.
  - One undo step, including the new part when one is created. A toast reports moved and skipped counts.
- **Post-import hint.** After File → Import MusicXML, Fonata checks each part. A part is a candidate when it has many split notes (at least 8, and at least 20% of its notes). Each candidate gets a suggested target: the part below if it is mostly rests under those notes, otherwise a new part. If there is any candidate, a small dialog:
  - names each candidate and its target (e.g. Soprano voice 1 → Soprano voice 2, or Men → new part Men (lower))
  - explains the menu path (voice panel ⋯ → Extract divisi…)
  - offers **Extract now**, which opens the Extract divisi dialog pre-filled for each candidate in turn, and **Not now**

  It shows after the conversion report closes, never stacked with it, and never on Open.
- No data model change and no file format bump. The command only uses existing fields.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `divisi`: adds the Extract divisi command. This covers how the last voice line moves to another part or a new part, the default target, new-part naming and position, the free-slot rule, copy rules, scope, preview and undo.
- `musicxml-import`: adds the post-import hint that detects parts with many split notes and links to Extract divisi.

## Spec sections touched

- `fonata-spec-v41.md` §2.6 (Multi-voice layout, divisi stacks) and §3.14 (Multi-voice editing): new Extract divisi subsection.
- §3.19 Import: the post-import hint, next to the conversion report.
- §5 UI layout: the voice-panel menu entry.
- §4.3 Data model: unchanged. `Note.divisi` stays as it is.
- Open questions: none are introduced. This change resolves the unwritten "how do I un-stack an imported shared staff" gap.

## Non-goals

- **No import-dialog option** to split chords into parts at import time. The hint plus the command cover discovery and doing it, without growing the import dialog.
- **No choice of which line to extract.** It is always the last line. Extracting line 2 out of a 3-line note is out of scope.
- **No merge into a target that has notes**, no overwriting of target notes, and no partial units.
- **No lyric, slur or chord copying.**
- **No reverse command** ("merge part into divisi").
- **No change to the import line order.** Foreign chords still sort high → low.

## Impact

- `src/model/mutations/parts.ts`: insert a part at an index (today `addPart` only appends).
- `src/model/mutations/divisi.ts`: new pure `planDivisiExtraction` and `applyDivisiExtraction`. A new pure detector in `src/model/accessors`. Both are re-exported through the barrels.
- `src/store/useEditorStore.ts`: one action that applies the extraction in a single `set()`, so it is one undo step.
- `components/editor/voice-panel.tsx`: new menu item.
- New `components/editor/extract-divisi-dialog.tsx` and `components/editor/divisi-split-hint-dialog.tsx`.
- `src/App.tsx`: runs the detector after an import and queues the hint after `ConversionReportDialog`.
- Tests: mutation and detector unit tests. A fixture check on the Cindy Berry sample.
- No dependency changes.
