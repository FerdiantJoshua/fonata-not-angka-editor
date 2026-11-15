# Fonata

**A keyboard-first web editor for *not angka*, the Indonesian numeral music notation (1–7).**
Type a score, see exactly what will print, and export it. No account, no install, works offline.

> Status: early development (v0.1). The v1 goal is a print-ready WYSIWYG score editor.

## Why

Not angka (solmisasi) is the dominant notation in Indonesian choirs, schools and folk music, yet writing it digitally is still painful: Word macros are slow, LilyPond needs code, and the existing apps are unmaintained or platform-locked. Fonata aims to be a fast, maintained, cross-platform editor where you think in numbers, never in staff positions.

## Features

- **Keyboard-first entry:** every note-entry action has a shortcut; the mouse is optional.
- **WYSIWYG canvas:** a custom SVG renderer; what you see is what prints (Export PDF uses the browser's print).
- **Multi-part scores:** SATB-style parts, polyphony voices within a part, optional hiding of empty parts per row.
- **Notation coverage:** durations with overlines, dots, rests, octave dots, accidentals, tuplets, ties and slurs, articulations (accent, staccato, fermata).
- **Structure:** key and time-signature changes, repeats with repetition counts, 1st/2nd-ending voltas, multi-measure rest collapsing, line breaks.
- **Annotations:** dynamics, hairpins, text, tempo, modulation cues, navigation marks (segno, coda, etc.).
- **Lyrics:** multiple verses, hyphens and melisma lines.
- **Editing:** undo/redo, select mode, copy/cut/paste, duplicate measure.
- **Local-first:** auto-saves to `localStorage`; save/open files on disk (`.fonata`; legacy `.notangka` and `.json` can still be opened).

## Getting started

Requires Node.js and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm dev        # start the dev server
pnpm test       # run the unit tests (Vitest)
pnpm build      # type-check and build for production
pnpm lint       # run ESLint
```

Open the **Keyboard Shortcuts** dialog inside the app for the full key reference. Sample scores are in [`sample/`](sample).

## Tech stack

Vite 6, React 19, TypeScript (strict), Tailwind v4, Radix UI / shadcn, Zustand + zundo (state and undo), and a custom pure-SVG score renderer.

## Project layout

| Path | What lives there |
|---|---|
| `src/model/` | Score data model, accessors, and all mutations |
| `src/io/` | File parsing, serialization, schema validation, format migrations |
| `src/renderer/` | The multi-pass SVG renderer (layout, notes, beams, barlines, slurs, lyrics, annotations, hit-testing) |
| `src/components/`, `components/` | Editor UI (canvas, toolbar, panels, dialogs) |
| `src/store/`, `src/hooks/` | Editor state, keyboard handling, layout hook |
| `openspec/` | Capability specs and change history |

## Documentation

- [`fonata-spec-v34.md`](fonata-spec-v34.md): the product spec (source of truth)
- [`decision-history.md`](decision-history.md): why things are the way they are
- [`CLAUDE.md`](CLAUDE.md): current-state architecture notes for contributors

## Roadmap

- **v1:** print-ready editor (in progress). MusicXML import/export is planned but not implemented yet.
- **Later:** audio playback, two-voices-per-row layout, transposition, PWA.
- **Out of scope for now:** accounts, cloud sync, collaboration, mobile/touch input, MIDI import.

## Naming note

The project was formerly "Not Angka Editor". Some internal names (repo folder, `package.json`, the `notangka` file-format name, localStorage keys) still use the old name.

## License

No license has been specified yet. All rights reserved until one is added.
