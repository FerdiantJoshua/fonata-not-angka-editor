# Fonata

**A keyboard-first web editor for *not angka*, the Indonesian numeral music notation (1–7).**
Type a score, see exactly what will print, and export it. No account, no install, works offline.

Live at **[fonata.justquarter.com](https://fonata.justquarter.com)**.

- **Free forever:** 100% free, and it will always be free.
- **MuseScore-style:** modeled after MuseScore's workflow and conventions.
- **Runs entirely in your browser:** no account, no online sync. your scores stay on your device.
- **Open source:** licensed under AGPL-3.0.

> Status: early development (v0.1). The v1 goal is a print-ready WYSIWYG score editor.

## Why

Not angka (solmisasi) is the dominant notation in Indonesian choirs, schools and folk music, yet writing it digitally is still painful: Word macros are slow, LilyPond needs code, and the existing apps are unmaintained or platform-locked. Fonata aims to be a fast, maintained, cross-platform editor where you think in numbers, never in staff positions.

## Features

- **Keyboard-first entry:** every note-entry action has a shortcut; the mouse is optional.
- **WYSIWYG canvas:** a custom SVG renderer; what you see is what prints (Export PDF uses the browser's print).
- **Multi-part scores:** SATB-style parts, polyphony voices within a part, optional hiding of empty parts per row.
- **Notation coverage:** durations with overlines, dots, rests, octave dots, accidentals, tuplets, ties and slurs, articulations (accent, staccato, tenuto, fermata).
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

- [`fonata-spec-v45.md`](fonata-spec-v45.md): the product spec (source of truth)
- [`decision-history.md`](decision-history.md): why things are the way they are
- [`CLAUDE.md`](CLAUDE.md): current-state architecture notes for contributors

## Roadmap

- **v1:** print-ready editor (in progress). MusicXML import/export (`.mxl` and `.musicxml`) works today, including converting a not balok score to not angka.
- **Later:** audio playback, two-voices-per-row layout, transposition, PWA.
- **Out of scope for now:** accounts, cloud sync, collaboration, mobile/touch input, MIDI import.

## Naming note

The project was formerly "Not Angka Editor". Some internal names (repo folder, `package.json`, the `notangka` file-format name, localStorage keys) still use the old name.

## License

Fonata's source code is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). If you modify Fonata and run it as a network service, you must make your modified source available to its users under the same license.

The repository is private for now. Publicly (site and About page), Fonata describes itself as "maybe open source": the license stays AGPL-3.0, and the code may be shared on request or opened later.

Copyright (c) Fonata contributors.

## Trademark

"Fonata" and the Fonata logo are trademarks of the project owner. The AGPL-3.0 license covers the source code only and does not grant any right to use the Fonata name or logo. Forks and derivative works must use a different name and branding, and must not suggest they are the official Fonata.
