## Context

Lyrics are layout-only today (M1 known-limitation #1). The data model is complete — `Part.lyricLines: LyricLine[]`, `LyricLine { verseNumber, syllables: Record<noteId, Syllable> }`, `Syllable { text, connector: "hyphen" | "extend" | "none" }` (`src/model/types.ts:58,111-119`). Horizontal spacing also works: `computeLayout` already pre-measures syllable widths and folds them into each `TickSlot` width (`layout.ts:220-227, 306-334`). What is missing is everything visible and editable: no text render pass, no connectors, no input mode.

The current vertical reservation for lyrics is the key constraint to undo. `layout.ts:447` lumps **all** lyric lines into a single block at the bottom of the whole row (`maxLyricLines * LYRIC_LINE_H + LYRIC_BOTTOM_PAD`), using the max verse count across parts. For a single part this looks right; for the 2-part demo (Soprano carries lyrics, Alto does not), Soprano's lyrics would render *below Alto* — wrong by standard choral engraving.

Constraints carried from the architecture: the canvas is a pure SVG renderer (props in, SVG out, no internal score state); all mutations route through `setScore`; zundo partializes on `score` only; target language is Indonesian (ASCII, no IME).

Full exploration record: `openspec/explore/2026-06-20-m4-lyrics.md`.

## Goals / Non-Goals

**Goals:**
- Per-part lyric bands: each part's verse lines render directly under its notes, pushing the next part down.
- Keyboard-first lyrics input via a new `"lyrics"` editor mode (canvas keystream).
- On-canvas syllable text centered on noteheads; hyphen and extend (melisma) connectors.
- Multi-verse: add / remove / select active verse in the voice panel; verses stack vertically.

**Non-Goals:**
- MusicXML `<lyric>` export (export milestone).
- `sharedLyricsWith` rendering (S→A, T→B) — deferred to M6.
- Configurable "group lyrics under bottom-most part" mode — only the per-part mode ships; a `displaySettings` hook is reserved.
- Rich text editing (mid-syllable caret, selection, copy/paste), IME composition.

## Decisions

### D1 — Per-part lyric bands (replaces row-bottom block)
In the `partY` advance loop (`layout.ts:433-438`), each part reserves `part.lyricLines.length * LYRIC_LINE_H` (plus a gap) **below** its `maxBelow` content, before advancing to the next part. The global `maxLyricLines` block and `LYRIC_BOTTOM_PAD` at row bottom are removed. `RowLayout` gains per-part/per-verse lyric baselines (e.g. `partLyricTops: Record<partId, number>`, with verse *v* at `partLyricTops[partId] + v * LYRIC_LINE_H`) so the renderer and caret can position text without re-deriving geometry.
- *Alternative considered:* keep the row-bottom block for M4, defer per-part to M6. Rejected — it renders the existing 2-part demo incorrectly and would be thrown away in M6.
- *Future hook:* a `displaySettings` flag will later select per-part vs grouped-under-bottom-part; out of scope here.

### D2 — Canvas keystream input (not HTML overlay)
Lyrics mode captures keystrokes in the existing global `useKeyboardHandler`, building the active syllable in `editorState.lyricDraft`. The lyric renderer shows committed `Syllable.text`, except for the active `cursorPosition` note, where it shows `lyricDraft` + an SVG caret rect.
- *Why over an HTML `<input>` overlay:* the overlay's one big advantage (native caret / IME / selection) is moot for ASCII Indonesian, while its one big cost — mapping layout coords → screen pixels through the SVG `viewBox` scale × `zoom` × the `overflow-auto` container scroll offset, recomputed on every scroll/zoom/resize — is real and ongoing. Keystream reuses existing keyboard infra and preserves the pure-SVG WYSIWYG invariant. Full comparison in the exploration doc §7.
- *Editing scope:* append + `Backspace` + end-caret only. No mid-string caret or selection.

### D3 — Draft lives in `editorState`, not `score`
`lyricDraft` is transient editor state. Per-keystroke typing must not create zundo history entries; since zundo partializes on `score` only (`useEditorStore.ts:96`), keeping the draft in `editorState` gives free undo isolation. The draft is committed into `Syllable.text` via `setScore` exactly once per advance/exit — that single commit is the undo step.

### D4 — Advance over every slot (incl. rests)
`Space`/`-`/`_` advance to the next slot in the part's flat sequence, stopping on notes, dots, **and rests**. This needs an all-slots ordered sequence per part; extend M3's `resolveNoteSequence` (or add a parallel helper) to include rests. Rests left untyped simply carry no syllable.
- *Why include rests:* simplest mental model (a uniform grid), chosen by the user over note/dot-only.

### D5 — Connector geometry
Rendering needs the next *sung* syllable (next slot whose `Syllable.text` is non-empty) along the part sequence.
- **Hyphen** (`connector:"hyphen"`): glyph(s) on the syllable baseline in the gap to the next sung syllable. Narrow gap → one centered `-`. Wide gap → multiple `-` distributed evenly; count = `clamp(floor(gap / HYPHEN_GAP_SPACING), 1, …)`.
- **Extend** (`connector:"extend"`): a horizontal line on/just below the baseline from the sung syllable's right edge **to just before the next sung syllable's left edge** (filling the whole held duration), spanning intervening empty-text `extend` slots. Encoded as `{ text:"", connector:"extend" }` (demo `s6-1`).
- **Alignment:** syllable text centered on the notehead. Composes with existing slot math — the note is drawn at slot center (`layout.ts:475`) and the slot is widened to the widest syllable (`:333-334`), so centered-on-note = centered-in-slot, no neighbor overlap.

### D6 — Lazy verse creation + `activeLyricLine` clamp
`Ctrl+Shift+L` on a part with `lyricLines: []` (e.g. demo Alto, `demo-score.ts:447`) mints `LyricLine { verseNumber: 1, syllables: {} }` before editing. `activeLyricLine` indexes the active part's `lyricLines`; on `Tab`/`Shift+Tab` part switch it is clamped to that part's verse count (lazily creating verse 1 if empty).

### D7 — Render pass placement
A new `src/renderer/lyric-renderer.tsx` is composed in `ScoreCanvas` after the note pass. Lyric content sits below the baseline, so it does not contend with overlines/articulations/slurs (all above the baseline). Pipeline becomes: layout → notes → overlines → articulations → barlines → header → cursor → slurs → **lyrics**.

## Risks / Trade-offs

- **Layout refactor ripples into row height.** Per-part bands change `partTops`, `partBaselines`, `rowContentBottom`, and barline spans (barlines run `partTops[first] → rowContentBottom`). → Mitigation: keep the existing per-part loop shape; only insert lyric height into the `partY` advance and recompute derived fields from it. Verify against the 2-part demo + `assertTickAlignment`.
- **Caret/draft as editor state means the renderer depends on `editorState`.** The lyric pass must re-run when `lyricDraft`/`cursorPosition` change. → Mitigation: key its `useMemo` on the relevant `editorState` slices (mirrors the cursor pass).
- **`HYPHEN_GAP_SPACING` tuning is visual.** Wrong value → too few/many hyphens. → Mitigation: pick a sane default (~one per ≈24px), expose as a constant for later refinement; not data, so safe to tweak.
- **Keymap collisions** with note-entry keys (`-`=tie, `.`=dot, digits). → Mitigation: the handler branches on `mode === "lyrics"` first and returns, so note-entry handlers never run in lyrics mode.

## Migration Plan

Additive only — no persisted-data migration. `LyricLine`/`Syllable` fields already exist; existing saved scores load unchanged (parts with no `lyricLines` get a verse lazily on first edit). No rollback concerns; feature is gated behind the new `"lyrics"` mode and renders nothing new for scores without lyric data.

## Open Questions

None blocking. Visual constants (`LYRIC_LINE_H` exact value, `HYPHEN_GAP_SPACING`, extend-line thickness/offset, caret blink) are tunable during implementation against the demo score and the user's reference scores.
