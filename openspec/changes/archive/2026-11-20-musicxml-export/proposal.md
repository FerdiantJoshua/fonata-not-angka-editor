# Proposal: MusicXML export

## Why

MusicXML is Fonata's interchange format (spec §1 principle 5, §3.19, §4.4), but File → Export MusicXML is disabled and its handler in `src/App.tsx` does nothing. Users can't move a score into MuseScore, Sibelius or Finale. This is change 2a of M8 (§8). Export goes first because it is smaller than import and gives the import change (2b) a round-trip fixture. Decisions: `openspec/explore/2026-11-17-musicxml-import-export.md`.

## What Changes

- **Export dialog** with:
  - a score-wide **Base octave** (default 4: an undotted `1` is the tonic letter in octave 4)
  - a per-part **Octave shift** (−2…+2), set by hand for tenor and bass
  - a per-part **clef**
- **Settings saved in the envelope's `exportPrefs`**, so the next export opens with them filled in. They also survive a reload and travel with File → Recent entries. No `Score` change and no format version bump (stays 3.9).
- **Serializer** writes `score-partwise` with `version="4.0"`, using only elements common to 3.1 and later. It covers every model feature:
  - **Notes:** pitch, the §4.4.1 dot and rest rules, tuplets, ties (to the same notes the editor draws them to), slurs with `placement`, articulations, divisi as `<chord/>`
  - **Measures:** key and time changes, barline styles, repeats with counts, voltas (always closed, matching Fonata's hooks), pickup bar, line and page breaks
  - **Annotations:** dynamics, hairpins, segno, coda, D.C./D.S./Fine/To Coda, tempo, text, rehearsal marks, modulation cues (as plain text)
  - **Chords:** `<harmony>`, with the root and `/bass` parsed and the rest of the text displayed through `kind@text`
  - **Lyrics and credits:** every verse, and multi-line credits
- **Printed accidentals** follow Western bar rules, so the receiving app's staff shows ♮ where needed. The pitch is computed per note: not angka accidentals don't carry.
- **`<divisions>`:** one value per part, computed as lcm(120, every tuplet size used in that part).
- **Product spec updates:**
  - §2: the natural sign is a reminder only
  - §3.18: Open stays limited to Fonata's own formats
  - §3.19: no Bézier values and no custom namespace
  - §4.4: new mapping rows
  - §6: remove the MusicXML "not implemented" row

## Capabilities

### New Capabilities

- `musicxml-export`: turning a `Score` into a MusicXML file. Covers the export dialog, the octave and clef settings, every mapping rule, and the download.

### Modified Capabilities

- `file-io`: `exportPrefs` gains a defined `musicxml` entry (base octave, per-part octave shift and clef). It must survive save and open, and other keys must be kept.

## Non-goals

- Import, the import dialog, the conversion report and the range octave shift. These belong to change 2b, `musicxml-import`.
- Compressed `.mxl` files.
- Bézier slur points and any custom extension namespace.
- More than one voice per part (always written as `<voice>1`).
- Guessing the octave shift automatically.
- Changing how chords are entered.
- Opening MusicXML with `Ctrl+O`.
- Writing collapsed multi-rests as `<measure-rest/>` (§7.7). Part colours, `hideWhenEmpty` and display settings are not written.

## Spec references and open questions

- **Sections touched** (`fonata-spec-v37.md`): §2, §3.18, §3.19, §4.4, §4.4.1 (reused unchanged), §6, §7.4, §8.
- **Resolved:**
  - §7.4: no custom extension.
  - The §6 entry for `<wedge>`/`<segno>`/`<coda>`/`<words>`/slur `placement`.
- **Introduced:** whether MuseScore displays `kind@text` exactly as written. This is checked in the first task, with a fallback that uses only the `<kind>` table.

## Impact

- **New files:**
  - `src/io/musicxml/` (writer, prefs, pitch, rhythm, chord-text, timeline, export) and their tests
  - `components/editor/musicxml-export-dialog.tsx`
- **Edited files:**
  - `src/App.tsx`
  - `components/editor/top-bar.tsx`
  - `src/io/notangka-file.ts`
  - `src/store/useEditorStore.ts` (export settings autosave)
- **Dependency:** `fast-xml-parser`. In this change only tests use it; import uses it at runtime. The serializer is hand-written (§4.1).
