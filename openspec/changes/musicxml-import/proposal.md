# Proposal: MusicXML import

## Why

Most hymn and choir scores exist as staff notation, so Fonata users retype them by hand. File → Import MusicXML is disabled (spec §3.19). This is change 2b of M8 (§8), after `musicxml-export` (2a). Decisions: `openspec/explore/2026-11-17-musicxml-import-export.md`.

## What Changes

- **File → Import MusicXML…** opens a `.musicxml` / `.xml` file picker. `Ctrl+O` and Open stay own-format only. `.mxl` gets a clear "not supported yet" message.
- **Import dialog**, shown before anything is replaced:
  - **Key and tonic mode**, prefilled from the file's first `<key>`
  - **Base octave** (default 4)
  - one row per **part candidate** (each part + staff + voice in the file): Include, Name, Octave shift
  - a live dot-range hint per row, flagging notes beyond ±4 dots
  - at most 10 included candidates
- **Conversion**:
  - pitch becomes degree + octave + a per-note accidental (`<alter>` against the key), keeping the file's spelling.
  - Durations come from `<type>`, dots and tuplets, using the §4.4.1 import table.
  - Notes are split at beats into note + sustain dots, as typing them would.
  - A tie between two notes of the same pitch becomes sustain dots, also across a barline.
  - Every other model feature comes in too (divisi, lyrics, slurs, repeats, voltas, annotations, chord symbols, credits…).
- **Conversion report** (modal) lists everything dropped, rounded or guessed. Only unreadable XML fails outright.
- **The import replaces the current score** behind the unsaved-changes prompt. The current score goes to File → Recent first. The chosen octave settings are saved to `exportPrefs.musicxml`, so a later export uses them.
- **Range octave shift**: `Ctrl+↑` / `Ctrl+↓` and the toolbar octave buttons move every note in a range selection by one octave. This is blocked if a note would pass ±4 dots. A note already beyond ±4 is never pulled back toward the limit.
- **Product spec updates:** §3.19 Import rewritten, §4.4 "Import: not yet" notes removed, §4.4.1 tie and beat rules, §3.3 range shift.

## Capabilities

### New Capabilities

- `musicxml-import`: turning a MusicXML file into a `Score`. Covers the import dialog, part candidates, pitch and rhythm conversion, every mapping rule, and the conversion report.

### Modified Capabilities

- `score-mutations`: octave shifting gains a range form. The single-note form stops pulling notes that are beyond ±4 dots toward the limit.
- `keyboard-input`: `Ctrl+↑` / `Ctrl+↓` act on the whole range when one is selected.

## Non-goals

- Compressed `.mxl`, `score-timewise`, and MusicXML through `Ctrl+O` or drag-and-drop.
- `Note.voice` above 1. Each voice becomes its own part instead.
- Guessing a part's octave shift from its clef or range. Tenor and bass are set by hand (decision 5).
- Importing layout: system and page breaks, page size, margins, staff spacing (decision 22).
- Grace and cue notes, 64ths and shorter, chords above 3 pitches, percussion and tablature. These are dropped or rounded, and reported.
- Telling `modulationCue` apart from text. It comes back as `text` (decision 8).
- Merging two files into one score.

## Spec references and open questions

- **Sections touched** (`fonata-spec-v38.md`): §3.3, §3.18, §3.19, §4.4, §4.4.1, §8.
- **Resolved:**
  - §3.19 "up to 5 voices" becomes 10 candidates.
  - §4.4.1's "tied chains import as-is" is revised by the user (2026-11-20).
- **Introduced:** none. The new default calls are listed in design.md for review.

## Impact

- **New files:**
  - `src/io/musicxml/import/` (read, candidates, pitch, rhythm, directions, build, report) and their tests
  - `components/editor/musicxml-import-dialog.tsx`
  - `components/editor/conversion-report-dialog.tsx`
- **Edited files:**
  - `src/App.tsx`
  - `components/editor/top-bar.tsx` (Import enabled)
  - `src/model/mutations/entry.ts` (range octave shift)
  - `src/hooks/useKeyboardHandler.ts`
- **Dependency:** `fast-xml-parser`, already installed. It becomes a runtime dependency.
