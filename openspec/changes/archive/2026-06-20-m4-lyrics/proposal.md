## Why

Lyrics are the last core element of a printable choral score still missing. The data model (`LyricLine`, `Syllable`) and horizontal spacing (syllable widths already feed TickSlot widths) exist, but lyrics are **layout-only** — M1 known-limitation #1: no text renders, no connectors, and there is no way to type a syllable. M4 makes lyrics real: input mode, on-canvas rendering, hyphen/extend connectors, and multi-verse — completing the WYSIWYG v1 score editor (spec §3.10, §8).

## What Changes

- **Lyrics input mode** — `Ctrl+Shift+L` converts the current note cursor into a lyric cursor (in place). Keyboard-first **canvas keystream** entry: printable keys build the active syllable; `Space` commits and advances to the **next slot including rests**; `-` commits with a hyphen connector; `_` commits with an extend (melisma) connector; `Backspace` edits (end-caret only); `←/→` move between slots; `↑/↓` switch verse; `Tab/Shift+Tab` move between parts; `Enter`/`Esc` exit to select mode.
- **Per-part lyric bands** — lyric lines render directly **under each part's notes**, pushing the next part down (replacing the M1 row-bottom block). A `displaySettings` hook is reserved for a future "group all lyrics under the bottom-most part" mode (M6) but that mode is **not** implemented here.
- **Lyric render pass** — a new SVG pass draws syllable text **centered on each notehead**, plus connectors: repeated/distributed **hyphens** across wide gaps, and **extend lines** running from the sung syllable to just before the next sung syllable's left edge.
- **Multi-verse** — full add / remove / select-active-verse UI in the voice panel; verses stack vertically within a part's band. `Ctrl+Shift+L` on a part with no lyric lines lazily creates verse 1.
- **Out of scope (non-goals):** see below.

## Non-Goals

- **MusicXML `<lyric>` export** (spec §4.4) — belongs to the export/persistence milestone, not M4.
- **Shared lyrics** (`sharedLyricsWith`: S→A, T→B) — deferred to M6 (multi-voice). The field stays in the model, unhonored in M4.
- **Configurable lyric grouping** (under-each-part vs grouped-under-bottom-part) — only the per-part mode ships; the config hook is reserved for M6.
- **Rich text editing** — no mid-syllable caret, selection, or copy/paste of lyric text; no IME (target language Indonesian is ASCII).

## Capabilities

### New Capabilities

- `lyric-input`: Keyboard-first lyrics mode — `Ctrl+Shift+L` entry at the current cursor, canvas-keystream syllable typing, `Space`/`-`/`_` commit-and-advance over every slot (incl. rests), verse/part navigation, lazy verse-1 creation, `Enter`/`Esc` exit.
- `lyric-renderer`: New SVG pass — syllable text centered on noteheads, distributed hyphen connectors for word-internal breaks, melisma extend lines to the next sung syllable, multi-verse stacking, draft + caret overlay for the active slot.

### Modified Capabilities

- `keyboard-input`: Add `Ctrl+Shift+L` (enter lyrics mode) and the full lyrics-mode keymap; printable keys captured in lyrics mode without colliding with note-entry keys (`-`=tie, `.`=dot, digits=notes) since the handler branches on mode first.
- `editor-state-management`: Add `mode: "lyrics"`; add `activeLyricLine: number` (index into the active part's `lyricLines`, clamped on part switch); add `lyricDraft: string` (in-progress syllable, kept out of `score` so zundo records no per-keystroke undo entries).
- `score-mutations`: Add lyric mutations (set syllable text, set connector, advance/move lyric cursor, add/remove verse, lazy verse creation); add an all-slots ordered sequence helper (extend `resolveNoteSequence` to include rests).
- `score-renderer`: Replace the row-bottom lyric block with per-part lyric bands in the layout pass; expose per-part/per-verse lyric baselines on `RowLayout`; add the lyric render pass to the pipeline.

## Impact

- **Code:** `src/model/types.ts`, `src/store/useEditorStore.ts`, `src/model/mutations.ts`, `src/hooks/useKeyboardHandler.ts`, `src/renderer/layout.ts`, **new** `src/renderer/lyric-renderer.tsx`, `src/components/editor/ScoreCanvas.tsx`, `components/editor/voice-panel.tsx`.
- **Spec:** bump `not-angka-editor-spec-v15.md` → `v16` (§3.10 keymap/advance/connectors/alignment; §2.6 shared-lyrics deferral note; §4.2 per-part bands; §4.6 editor state; §4.5 lyric pass; §8 milestone M4).
- **No new dependencies.** No breaking changes to persisted score data (model fields already present).
