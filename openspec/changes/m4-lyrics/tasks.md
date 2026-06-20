# M4 — Lyrics: Implementation Tasks

> Renderer passes referenced per §4.5. Data-model/state touches must keep the product spec in sync — the spec is bumped to **v16** in task 1.1 (per the spec-refinement rule in CLAUDE.md), and later tasks edit v16.

## 1. Spec & editor-state foundations

- [x] 1.1 Rename `not-angka-editor-spec-v15.md` → `v16` via `git mv`; bump `Version:` and `Last updated:` (2026-06-20); update the closing footer and references in `openspec/config.yaml` and `CLAUDE.md`.
- [x] 1.2 In v16, update §3.10 (advance = every slot incl. rests; full lyrics-mode keymap; repeated/distributed hyphens; melisma runs to next sung syllable; syllables centered on notehead), §2.6 (note shared-lyrics deferred to M6 + reserved configurable-grouping hook), §4.2 (per-part lyric bands), §4.6 (editor state: `mode:"lyrics"`, `activeLyricLine`, `lyricDraft`), §4.5 (add lyric render pass), §8 (M4 row).
- [x] 1.3 Add `mode: "lyrics"`, `activeLyricLine: number`, and `lyricDraft: string` to the `EditorState` interface in `src/store/useEditorStore.ts`; initialize `activeLyricLine: 0`, `lyricDraft: ""`. Confirm zundo still partializes on `score` only (no per-keystroke history).

## 2. Mutations (pure, in `src/model/mutations.ts`)

- [x] 2.1 `resolveSlotSequence(score, partId, voice) → string[]` — ordered IDs of every slot (note, rest, dot) across all measures.
- [x] 2.2 `ensureFirstVerse(score, partId) → { score, verseIndex }`; `addVerse(score, partId) → { score, verseIndex }`; `removeVerse(score, partId, verseIndex) → { score }` with contiguous `verseNumber` renumbering.
- [x] 2.3 `setSyllable(score, partId, verseIndex, noteId, text, connector) → { score }` — single commit path; empty+`none` clears; empty+`extend` stores `{text:"",connector:"extend"}`.
- [x] 2.4 `lyricCursorStep(score, cursorPosition, direction) → CursorPosition` — one slot fwd/back over `resolveSlotSequence`, clamped at boundaries (no wrap/auto-append).

## 3. Lyrics input — keyboard handler (`src/hooks/useKeyboardHandler.ts`)

- [x] 3.1 `Ctrl+Shift+L` enters lyrics mode at the current `cursorPosition` (or first slot if null); call `ensureFirstVerse`; set `activeLyricLine`. Branch on `mode === "lyrics"` BEFORE all note-entry handling.
- [x] 3.2 Printable keys → append to `lyricDraft`; `Backspace` → delete last char; initialize draft from the existing syllable when landing on a filled slot.
- [x] 3.3 Commit-and-advance: `Space` (none), `-` (hyphen), `_` (extend) → `setSyllable` then `lyricCursorStep("next")`, clear draft.
- [x] 3.4 Navigation: `←`/`→` (commit + step), `↑`/`↓` (commit + change `activeLyricLine` on same part), `Tab`/`Shift+Tab` (commit + move to next/prev part, clamp `activeLyricLine`, `ensureFirstVerse` on target).
- [x] 3.5 `Enter`/`Escape` commit draft and return to `select` mode. Verify `-`/`.`/digits never trigger tie/dot/pitch while in lyrics mode.

## 4. Layout engine — per-part lyric bands (`src/renderer/layout.ts`, Pass 1)

- [x] 4.1 Replace the row-bottom lyric block (current `maxLyricLines * LYRIC_LINE_H + LYRIC_BOTTOM_PAD` and the `maxLyricLines` global) with per-part reservation: in the `partY` advance loop, add `part.lyricLines.length * LYRIC_LINE_H + gap` below each part's `maxBelow`.
- [x] 4.2 Add `partLyricTops: Record<partId, number>` (or equivalent) to `RowLayout`; verse `v` baseline = `partLyricTops[partId] + v * LYRIC_LINE_H`.
- [x] 4.3 Recompute derived geometry from the bands: `partTops`, `partBaselines`, `rowContentBottom`, `barlineTop`/barline span; confirm `assertTickAlignment` still passes.

## 5. Lyric render pass (new `src/renderer/lyric-renderer.tsx`, Pass below baseline)

- [x] 5.1 `renderLyrics(plan, score, editorState) → ReactElement[]`: for each visible part + verse, render syllable `<text>` centered on `NoteLayout.x` at the part/verse lyric baseline.
- [x] 5.2 Hyphen connectors: single centered `-` for narrow gaps; multiple evenly distributed for wide gaps using `HYPHEN_GAP_SPACING`; partner = next sung (non-empty-text) slot via `resolveSlotSequence`.
- [x] 5.3 Extend/melisma line: from sung syllable's right edge to just before the next sung syllable's left edge; trailing melisma ends at the last `extend` slot.
- [x] 5.4 Multi-verse vertical stacking (verse 1 nearest notes, each next one `LYRIC_LINE_H` below).
- [x] 5.5 Active-slot draft + caret overlay: in lyrics mode, the slot under the lyric cursor shows `lyricDraft` + caret; others show committed text.

## 6. Canvas composition (`src/components/editor/ScoreCanvas.tsx`)

- [x] 6.1 Add the lyric pass via `useMemo` keyed on `plan`, `score`, and the relevant `editorState` slices (`mode`, `cursorPosition`, `activeLyricLine`, `lyricDraft`); render the lyric `<g>` group below the slur group so slurs remain topmost.

## 7. Multi-verse UI (`components/editor/voice-panel.tsx`)

- [x] 7.1 Per-part lyric section: list verses, add-verse and remove-verse controls (wired to `addVerse`/`removeVerse`), and a control to select the active verse (sets `activeLyricLine`).

## 8. Verification

- [x] 8.1 Visually verify against `DEMO_SCORE` (Soprano "In-do-ne-sia" + extend on `s6-1`): syllables centered, hyphens distributed, melisma line correct, lyrics under Soprano (not below Alto).
- [x] 8.2 Verify lyrics input end-to-end: `Ctrl+Shift+L`, type/commit/advance over rests, verse switch, part switch, exit; confirm undo collapses a syllable to one step (not per keystroke).
- [x] 8.3 `pnpm build` passes; DEV `assertTickAlignment` emits no warnings; no regressions in note/overline/slur rendering.
