# Fonata — Claude Context

**Fonata** (formerly Not Angka Editor) is a keyboard-first web editor for **not angka** (Indonesian numeral music notation, 1–7). User-facing text says "Fonata". Internal names (repo/folder, `package.json`, the `notangka` format name and envelope `format` value, localStorage keys) still say not-angka — don't rename them without asking. v1 goal: print-ready WYSIWYG score editor. Audio playback is v2.

**Full history of why things are the way they are → [decision-history.md](decision-history.md).** This file is current-state only.

## Stack

| Layer | Tech |
|---|---|
| Framework | Vite 6 + React 19 + TypeScript (strict) |
| Styling | Tailwind v4 via `@tailwindcss/vite` (not PostCSS) |
| UI components | Radix UI / shadcn — `components/ui/` |
| Score rendering | Custom SVG renderer — `src/renderer/*` + `src/components/editor/ScoreCanvas.tsx` |
| State | Zustand (`useEditorStore`) + zundo (undo/redo) |
| XML | `fast-xml-parser` (runtime dependency, MusicXML import) |
| Dev | `pnpm dev` |

Next.js → Vite migration is done. Entry: `index.html` → `src/main.tsx` → `src/App.tsx`.

## File Map

M1 was additive: a new `src/` tree sits alongside the old `app/` + root `components/` tree. Some old files are still active, some are orphaned. **Don't delete anything without checking this section first.**

### `src/` (current, active)

```
src/main.tsx / App.tsx / index.css      entry point, editor shell, Tailwind + score CSS vars
                                         (index.html also holds the landing page, spec §5.4. main.tsx mounts the editor after it)

src/model/                              data layer
  types.ts, constants.ts, key-mapping.ts, validation.ts   canonical types/constants
  demo-score.ts                         DEMO_SCORE — 41 bars × 4 parts, every feature once
                                         (same music as sample/Demo Score.fonata + sample/musicxml/Demo Score.musicxml;
                                         musicxml/import/round-trip.test.ts checks both files. Edit here, re-save the files by hand)
                                         Bars 29–32: Tenor + Bass stacked on one staff = the Extract divisi test fixture.
                                         sample/** is gitignored: tests that must run anywhere use DEMO_SCORE, not sample files
  index.ts                              re-export barrel — always import from here
  clipboard.ts                          stateful clipboard singleton (only stateful model file, at root on purpose)
  accessors/                            read-only helpers — import path @/src/model/accessors
    mid-bar-breaks.ts  resolveMidBarBreak (is a break at this position usable, and why not), activeMidBarBreaks, eighthOffsetAfterNote
    access.ts    partById, measureAtCursor, noteAtCursor, effectiveTonicMode, effectiveTimeSignatures, annotationsAtSlot
    ticks.ts     tick math: durationTicks, noteTicks (tuplet-aware), computeNoteTicks
    id.ts        makeId() — the only id generator
    factory.ts   createMeasure(timeSignature) — pre-fills rests per §3.1; createMeasureProperty(barlineEnd) — one Score.measureProperties entry
    note-factory.ts   makeRest, makeDot, remapNoteIds, greedyFill, shiftOctaveValue, splitRunAtBeats/ticksBeforeBoundary (beat split shared by typing and MusicXML import)
    ties.ts      buildTieTargets — tied note → next non-dot note (skips its sustain dots, crosses barlines); used by the tie renderer and the row-height budget
    divisi-split.ts   Extract divisi reads: FINE_TICKS_PER_QUARTER grid (exact across tuplets), flattenTimed, restLikeFlags,
                       suggestDivisiTarget, detectDivisiSplitCandidates (post-import hint thresholds), extractedPartName ("S (lower)")
  accessors/chords.ts                   chordSlotTicks (the one slot definition), soundingNoteAt, chord position helpers
  mutations/chords.ts                   setChord, clearChordsInRange, chord shifts for measure edits
  mutations/                            all score mutations — import path @/src/model/mutations
    entry.ts        placeSequence, insert note/rest/dot, replaceInPlaceAtCursor, replaceDurationAtCursor, shiftOctaveOnRange (Ctrl+↑/↓ on a 2+ note selection),
                     insertIntoTupletGroup, deleteAtCursor, per-note toggles
    navigation.ts    moveCursor, moveToNext/PrevMeasure, groupHeadAndSize, resolveNoteSequence
    selection.ts     extendSelection, collapseSelection, toggleSlurOnSelection, removeSlurById
    annotations.ts   annotation CRUD, findAnnotationAtSlot, setMeasureKeyChange, setMeasureTimeSignatureChange
    lyrics.ts        ensureFirstVerse, addVerse, removeVerse, setSyllable, clearSyllables (copy/paste is in clipboard-ops)
    parts.ts         addPart, insertPartAt (addPart = insert at the end), removePart, reorderParts
    divisi.ts        setDivisiPitch, updateDivisiPitch, removeDivisiLine — split pitches (Note.divisi) on voice lines 2–3
    divisi-extraction.ts  planDivisiExtraction — Extract divisi (§3.14): last line of each split note → another/new part.
                     One call = preview AND apply (returns the new score + counts)
    clipboard-ops.ts EVERY clipboard kind's copy/paste/cut, one section each — put new clipboard code here:
                     notes (normalizeSelectionForClipboard, buildClipboardPayload, pasteAtCursor, cutSelection),
                     lyrics (copySyllables, pasteSyllables), annotations (copyAnnotations, pasteAnnotations,
                     annotationIdsInRun), chords (copyChords, pasteChords)
    mid-bar-breaks.ts  add/remove a mid-bar break, set its barline
    measure-ops.ts   insert/delete/duplicate measure, toggleLineBreak, collapse/expandMeasures
    tuplets.ts       toggleTupletOnSelection (apply/un-tuplet), locateTupletGroupRange
    new-score.ts     createNewScore — pure New Score builder, extracted from App.tsx for testability
    repeats.ts       setRepeatStart/setRepeatEnd/setRepetitionCount — never touch barlineEnd
    voltas.ts        volta CRUD, resolveVoltaAction/applyVoltaAction (shared by toolbar + Ctrl+Shift+B)
    modes.ts         enterMode, commitLyricDraft — mode switching shared by keys and the toolbar mode buttons

src/io/                                 bytes ↔ Score pipeline, shared by file open and localStorage hydration
  notangka-file.ts   parseNotangka, serializeNotangka — envelope/bare-score/storage-dump shapes, two-tier failure model
  score-schema.ts    scoreSchema (zod) — validates untrusted input; length-invariant .superRefine (measureProperties.length === every part's measure count)
  recent-scores.ts   File → Recent: IndexedDB list of up to 10 scores, stored right before New/Open/restore replaces the current one; planRecentScoresWrite is the pure dedup/prune rule
  musicxml/          File → Export MusicXML. Pure modules, one job each (index.ts is the public surface):
    mxl.ts           compressed .mxl ↔ XML text, both directions (fflate): packMxl (fixed mtime, deterministic), unpackMxl (container.xml rootfile → fallback entry, 50 MB uncompressed cap checked before inflating). readMusicXml calls it on ZIP bytes
    xml-writer.ts    el()/renderXmlDocument — escaping, 2-space indent, deterministic bytes
    prefs.ts         readMusicXmlPrefs/withMusicXmlPrefs/sameMusicXmlPrefs — exportPrefs.musicxml, per-field fallback
    pitch.ts         degree + octave + accidental → step/alter/octave; AccidentalTracker (per-bar staff marks)
    rhythm.ts        divisions, dot/rest runs → note events, tuplets, tie flags, beams
    chord-text.ts    parseChordText — root/bass/kind for <harmony>
    timeline.ts      directions, chords, tempo placed on a measure (offset when inside a note)
    export.ts        serializeMusicXml(score, prefs, { includedPartIds }) — header, credits, parts, measures
  musicxml/import/   File → Import MusicXML. read → scan (feeds the dialog) → build (with the dialog's choices). Pure, no React:
    read.ts          fast-xml-parser (preserveOrder) → XmlElement tree; MusicXmlImportError kinds (broken, timewise, compressed, no-music)
    scan.ts          walks the file once: candidates (part, staff, voice), times in ticks, key/mode prefill, Fonata-made flag
    pitch.ts         written pitch → degree/octave/accidental (export formula backward), key regimes, dot-range hint (dotRangeOf)
    rhythm.ts        one candidate's events → Notes: §4.4.1 expansion, gap fill, tie merge, beat split (splitRunAtBeats), tuplets
    directions.ts    directions + harmonies → annotations, chords, score tempo; anchoring to notes
    build.ts         buildScoreFromMusicXml(scan, choices, previousScore, fileName) → { score, exportPrefs, report }
    report.ts        ReportCollector: closed kind union, one line per kind, first 5 bars
    types.ts         shapes shared by the above
  migrations.ts      resolveMigrationChain/applyMigrationChain (matched by MAJOR version) + the 1.4 → 2.0 migration (lifts Measure's five score-wide fields into Score.measureProperties) + the 2.0 → 3.0 migration (coerces retired repeatOpen/repeatClose barlineEnd values, defaults voltas)

src/io/pdf-prefs.ts                    exportPrefs.pdf: read/with/same, per-field fallback

src/renderer/                           12-pass pure SVG renderer, see CLAUDE.md §Rendering below
  print-layout.ts       applyPrintLayout — Custom layout, after Pass 1, printing only. shiftRowY must list every y field of RowLayout/NoteLayout
  cue-syntax.ts         parseCue(value) — modulationCue mark syntax (5/ 5\ 5. .5), pure; used by layout (low-dot band) and Pass 11
  layout.ts             Pass 1 — computeLayout, TickSlot/NoteLayout/LayoutPlan, computeInvalidMeasures
  note-renderer.tsx      Pass 2 — numerals, octave dots, accidentals, dots
  overline-renderer.tsx  Pass 3 — beam grouping, tuplet brackets
  articulation-renderer.tsx  Pass 4 — accent/staccato/fermata
  barline-renderer.tsx   Pass 5 — boundary-iterated barlines (repeat marks merge/split at shared boundaries), bar numbers, repetition-count labels, collapsed-block bars, line-break markers, barline click corridor
  barline-glyphs.ts       resolveBoundaryGlyph(left, right, position) — pure barline/repeat glyph resolution table, no DOM
  header-renderer.tsx    Pass 6 — title/footer/key+meter labels/part labels
  cursor-renderer.tsx    Pass 7 — cursor, selection highlight, active-part bar
  slur-renderer.tsx      Pass 8 — slur Bézier arcs, direction-aware (above/below), inward endpoint lean
  volta-renderer.tsx     Pass 9 — 1st/2nd-ending brackets from Score.voltas, split across row/page breaks
  lyric-renderer.tsx     Pass 10 — syllables, hyphens, melisma lines
  annotation-renderer.tsx Pass 11 — dynamics/text/modulationCue/tempoChange/hairpin (span lane, wedge)/navigation (right-aligned, except segno which left-aligns at the measure's left edge)
  chord-text.ts           formatChordText(text) — b/# → flat/sharp runs, pure; used by layout (slot width) and Pass 12
  chord-renderer.tsx      Pass 12 — chords on RowLayout.chordBandTop + Chord Mode cursor/draft/caret/range overlays (screen-only)
  hit-testing.ts          hitTest(), data-hit vocabulary, resolveAnnotationDropTarget

src/components/editor/ScoreCanvas.tsx   composes passes 2–12 (Pass 1's plan arrives as a prop); pure renderer, no score-mutating state
src/store/useEditorStore.ts             Zustand store: score/editorState/uiState; zundo; localStorage autosave
src/hooks/useKeyboardHandler.ts         global keydown — module-level per-mode handlers over KeyContext
src/hooks/useLayoutPlan.ts              runs Pass 1 (computeLayout) + print detection for App; plan/isPrinting go to ScoreCanvas as props, and buildPartShownLookup(plan) feeds navigation (isPartShownAt)
src/hooks/useRecentScores.ts          File → Recent's list, loaded when the File menu opens
src/hooks/useUnsavedChangesGuard.ts   beforeunload listener, attached only while uiState.isDirty
src/hooks/usePrintDocumentTitle.ts     swaps document.title to the score title during print (PDF filename)
src/hooks/useScrollCursorIntoView.ts   scrolls the canvas the minimum distance to show every [data-scroll-anchor] (note cursor, lyric caret, chord cursor)
src/hooks/useFirstVisitHelpHint.ts     one-time "press ? / click Help" toast (localStorage flag, try/catch)
src/lib/platform.ts                    IS_MAC, shortcutLabel/keyTokenLabel — Ctrl/Alt display as Cmd/Option on a Mac. Write labels PC-style and pass them through these
```

### Root-level (old, still active — do NOT move)

`@` alias points at repo root, so these resolve as-is from `src/App.tsx`:

```
components/editor/musicxml-import-dialog.tsx (File → Import MusicXML: key, tonic mode, base octave, per-candidate include/name/shift + dot-range hint),
                   conversion-report-dialog.tsx (list shown after an import that dropped or guessed anything),
                   divisi-split-hint-dialog.tsx (after an import with stacked parts; shows after the report closes),
                   extract-divisi-dialog.tsx (voice panel ⋯ → Extract divisi…; target, bars, unisons, live preview),
components/editor/toolbar.tsx, top-bar.tsx, voice-panel.tsx, properties-panel.tsx,
                   keyboard-shortcuts-modal.tsx, new-score-dialog.tsx,
                   key-change-dialog.tsx, time-signature-dialog.tsx,
                   quick-guide-dialog.tsx (new, task-first help; reuses Kbd/KeyCombos from keyboard-shortcuts-modal),
                   print-dialog.tsx (Print / Export PDF: Custom layout switch + 6 toggles; prints after it unmounts),
                   musicxml-export-dialog.tsx (File → Export MusicXML: base octave, per-part include/shift/clef)
components/ui/                          ~50 shadcn files, used by the above
hooks/use-mobile.ts, use-toast.ts       used by components/ui/sidebar.tsx, toaster.tsx
```

### Orphaned (safe to delete — confirm with user first)

```
app/page.tsx                       old Next.js editor shell — has prototype types, don't copy from it
app/globals.css                    replaced by src/index.css
components/editor/score-canvas.tsx replaced by src/components/editor/ScoreCanvas.tsx
components/theme-provider.tsx      was only used by deleted app/layout.tsx
```

Other docs: `fonata-spec-v44.md` (source of truth), `decision-history.md` (why), `openspec/` (change management).

## Working Principles

1. **Spec is source of truth.** No feature without a spec entry — add an open question first if it's missing, discuss, then build.
2. **Code beats archived specs on naming/shape gaps.** If implementation and an archived capability spec disagree on a field name/shape, code wins. Flag the gap here rather than propagating the stale name into new delta specs.
3. **ScoreCanvas is a pure SVG renderer.** Props in, SVG out — no internal score state.
4. **WYSIWYG.** Canvas renders identically in print mode. One exception, opt-in: **Custom layout** in the print dialog (spec §3.20) — same bars per row and page, drawn differently.
5. **Model import rule:** only import from `@/src/model`, `@/src/model/accessors`, `@/src/model/mutations`, `@/src/model/clipboard`. Never reach into individual files below those barrels (e.g. `@/src/model/types` directly). Exception: `useEditorStore.ts` imports `@/src/model/demo-score` directly (grandfathered).
6. **Full variable names.** `noteLayout` not `nl`, `fontSize` not `fs`. Exceptions: `r` (radius), `i`/`j`/`k` (loop indices).

## Data Model Invariants

- `Duration` has 6 values (`whole` → `thirtysecond`), but `whole`/`half` are **only valid when `Note.tuplet !== null`** — enforced by `assertNonTupletDurationValid()`.
- `Note.type = "note" | "rest" | "dot"` — a dot is its own independent `Note`. There is no `Note.dotted` boolean.
- `Note.divisi?: DivisiPitch[]` — split pitches stacked on one note (format v3.7). `[0]` = voice line 2, `[1]` = line 3 (`MAX_VOICE_LINES = 3`). 1–2 entries, never empty, only on `type: "note"`. Rhythm/tie/slurs/lyrics come from the host. Not `Note.voice`. Read via `voiceLineCount` / `voiceLinePitch`. Anything that turns a note into a rest/dot must strip it (`withoutDivisi`).
- `Note.tuplet` = `{ position, ratio: { actual, normal } }` only — no `type` enum.
- `Score.parts: Part[]`, not `voices`. "Voice" = `Note.voice` (1-based, polyphony within a part), not a `Part`.
- `DEFAULT_DIVISION = 120` (2³×3×5). Tick duration = `4 × division / denominator(duration)`.
- `Measure = { notes: Note[] }` — nothing else. `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, `collapseGroupSize`, `repeatStart`, `repeatEnd`, `repetitionCount` live once per measure index in `Score.measureProperties: MeasureProperty[]`, not per part — `measureProperties.length` is the authoritative measure count. There is no `Measure.index`; a measure's index is its position in `Part.measures`.
- `BarlineType = "normal" | "double" | "final" | "heavy" | "double-heavy"` — no `repeatOpen`/`repeatClose` (v31). A repeat mark is `repeatStart`/`repeatEnd` (booleans, not a barline value): `repeatStart` opens at that measure's **left** edge, `repeatEnd` closes at its **right** edge. `repeatEnd` supersedes `barlineEnd` at render time without discarding the stored value.
- `Score.midBarBreaks: { measureIndex, eighthOffset, kind: "line" | "page", barline: BarlineType | "none" }[]` (format v3.11) — a break inside a bar; the bar stays whole. Max one per bar, `eighthOffset` in whole eighths. A break that stops being legal is ignored, not deleted: always read through `activeMidBarBreaks()`. Anything that shifts measure indices must shift these too.
- A `MeasureLayout` may be half a bar (`piece: { role: "head" | "tail", startTick, endTick }`). In renderer and layout code, don't assume one layout per measure index.
- `Part.hideWhenEmpty: boolean` — plain boolean (absent = false). A flagged part is omitted from any row where it is empty (rests/rest-dots only, no annotation/slur/span in or through the row). Layout is per row: `RowLayout.partOrder` is that row's part set; `LayoutPlan.partOrder` is all visible parts. Hiding is vertical only (widths/row packing use every visible part). `ScoreDisplaySettings.showAllPartsOnFirstSystem` exempts row 0.
- `KeyChange.italic?` / `.bold?` and `MeasureProperty.timeSignatureChange.italic?` / `.bold?` — optional label style, absent = default (key: italic; meter: italic + bold). Read through `resolveChangeLabelStyle()`. Never part of the effective meter: `effectiveTimeSignatures` builds `{ numerator, denominator }` only (format v3.6).
- `Score.lyricist` / `composer` / `arranger` may hold `\n` (multi-line credits). `creditColumns(score)` in `layout.ts` is the one line model; header height and drawing both read it.
- `Annotation.bold?: boolean` — optional, absent = false (format v3.2). The schema keeps it absent rather than defaulting, so older files round-trip unchanged. `dynamic`/`navigation` always render bold regardless.
- Saved files use the `.fonata` extension; Open also accepts legacy `.notangka` and `.json`. The file contents are still the `notangka` envelope.
- `ScoreDisplaySettings.lyricFontSize: number | null` — `null` = follow `fontSize × LYRIC_FONT_SCALE`. Always read it through `resolveLyricFontSize()` (format v3.3).
- `ScoreDisplaySettings.lyricSyllableMargin: number` — min clearance in px on each side of a lyric syllable in slot-width layout (default 1.5, Syllable Gap slider in Score settings, format v3.5).
- `Score.chords: ChordSymbol[]` — one score-wide chord line (`{ id, measureIndex, tickOffset, text }`, format v3.8). Never on a part, measure or note. `tickOffset` is in `CHORD_TICKS_PER_QUARTER` units (27720 today), derived in `accessors/ticks.ts` from `DEFAULT_DIVISION` and the tuplet bounds. Never type 27720 as a constant. One chord per `(measureIndex, tickOffset)`, text non-empty.
- `ScoreDisplaySettings.titleCreditGap: number` — extra px between title/subtitle and credit lines, default 0 (format v3.9). Read by both `estimateHeaderHeight` and `renderHeader`.
- `ScoreDisplaySettings.showChords: boolean` — default true. Off = no chord drawn, no chord band reserved, `Score.chords` kept (format v3.8).
- `Note.tuplet.ratio.actual` is a whole number from `MIN_TUPLET_ACTUAL` (2) to `MAX_TUPLET_ACTUAL` (11), enforced by the file schema. Changing a bound changes the chord tick unit: ship a migration that rescales `Score.chords[].tickOffset`.
- `AnnotationType` includes `"rehearsal"` (format v3.8): `partId` / `noteId` / `endNoteId` all null, value 1–4 characters, at most one per measure.
- `Score.arranger` is drawn as typed: no automatic `Arr. ` prefix, same font size as the composer (v3.8, no migration).
- `Score.composerLabel` is gone (v3.10): composer is drawn as typed too. Older files get the label prepended to `composer` with a space on load (`foldLegacyComposerLabel` in `io/migrations.ts`).
- `exportPrefs.musicxml` = `{ baseOctave: 1–7, format: "mxl" | "musicxml" (default "mxl"), parts: { [partId]: { octaveShift: −2…2, clef: "treble" | "treble-8vb" | "bass" } } }`. Lives in the envelope's untyped `exportPrefs`, so no format bump. Read only through `readMusicXmlPrefs` (bad field → default). Autosaved under `not-angka-export-prefs-v1`, cleared by New Score, replaced by Open / File → Recent restore. Include is per export, never saved.
- `exportPrefs.pdf` = `{ customLayout (default false), stretchRows, alignBarlines, verseNumbers, hidePartLabels, keyTempoOneLine, fillPageHeight (all default true) }`. No format bump. Read only through `readPdfPrefs`. The layout it turns on exists only while printing.
- `Score.voltas: Volta[]` — 1st/2nd-ending brackets as score-level spans (`{ id, startIndex, endIndex, text }`), same pattern as `slurs`/`annotations`, never per-measure flags. Ranges never overlap.

## Out of Scope for v1

Audio playback, Mode B (2 voices/row), cloud sync, mobile/touch, MIDI import. See spec §6.

## Current Known Limitations

- **Above**-facing slur arcs are not in the row height budget.
  - They overflow their row band upward by up to ~28px (~31px with the invisible hit corridor).
  - Safe today only because a page viewport is far larger than 28px. Unsafe under row-level viewports.
  - Below-facing arcs (ties, `below` slurs) ARE budgeted since v35: `belowArcH` + `belowArcAnchorOffset` in `layout.ts`, which also owns `ARC_HEIGHT_MAX` / `SLUR_ANCHOR_GAP`.
- Segno/Coda/fermata render as Unicode glyphs (`𝄋`/`𝄌`/`𝄐`) from a Noto Music subset (Google Fonts `text=` link in `index.html`) — macOS fonts lack the Musical Symbols block. A new score glyph from that block must be added to that link. Not yet checked on a real Mac. UI buttons use SVG icons instead (`components/editor/music-icons.tsx`).
- The back-to-back repeat glyph (`repeatEnd` + `repeatStart` at a shared boundary, `:|‖|:`, v36) has no spare pad.
  - It spans ±9px (18px) against `MEASURE_LEFT_PAD`/`MEASURE_RIGHT_PAD`'s 18px of slack.
  - It relies on the half-slot space beside each numeral (~4px per side at default size).
  - If the glyph is restyled, re-measure first. See `openspec/changes/repeat-system/design.md`.

- No coalesce arbitrary-content-to-tuplet outside the `Alt+2`–`Alt+7` selection flow.
- Septuplet's alternate `normal:6` (3-beat span) ratio not wired in — only `normal:4`.
- Batch range edits (multi-note select-mode replace) out of scope by design.
- Voice-panel drag handle is the whole row, not just the grip icon.
- Context-menu "Collapse to multi-rest" only respects an active range selection if it contains the right-clicked measure.
- On a Mac, Cmd is treated as Ctrl via `normalizeMacModifiers` (a Proxy over the KeyboardEvent, applied in the window listener only). Browser-reserved combos like `Cmd+Option+I` (DevTools) can't be captured — the Control-key form still works.
- Item 27 of the 2026-11-19 batch (lyrics sometimes not showing, seen in T & B) is not reproduced or fixed yet — see decision-history.md.
- Live in-browser QA wasn't possible in every session (no browser tool available) — flagged per-milestone in decision-history.md where it applies.

## Spec Writing Guidelines

- Never remove existing scenarios unless clearly obsolete (with reasoning). Update in place instead.
- Preserve the spec's existing verbosity level — don't compress multi-sentence explanations, don't pad terse bullets.
- Bullet multi-part conditions; don't chain them with semicolons on one line.
- Write for a reader who hasn't seen the code — define terms before using them.
- Read the whole existing spec before editing it. Partial rewrites that silently contradict prior decisions are worse than no edit.

## Spec Refinement Phase Workflow

Triggered when the user is iterating on specs (usually under `openspec/` or the active `fonata-spec-v*.md`). Applies to every change in that turn:

1. **Edit existing spec files by default.** Only create new OpenSpec change folders for a genuinely distinct new capability, or when a modification is too large to fit the original change (say so explicitly). Skills like `openspec-propose` are allowed to scaffold new structure — they already encode this decision.
2. **Bump the product spec version every refinement turn**, even for small changes — it's the audit trail. `git mv` the file to `vN+1`, bump the `Version:` header, update `Last updated:`, refresh the closing footer, and fix references in `openspec/config.yaml` and this file.

Outside spec refinement phase (implementation, debugging, exploration): create files freely, don't bump the spec version.

## Past Mistakes to Avoid

1. **Write tool needs a prior Read in-session** — even if the file was preloaded via system-reminder. Use Bash+heredoc or Read first.
2. **Tailwind v4 uses `@tailwindcss/vite`, not PostCSS.** A stray `postcss.config.mjs` referencing `@tailwindcss/postcss` breaks the build — delete it.
3. **`import.meta.env` needs `"types": ["vite/client"]`** in tsconfig.
4. **`React.ReactElement.props` is `unknown`** in strict mode — don't reach into it; pass data alongside the element instead.
5. **No `await import(...)` inside a sync function.**
6. **For big pre-planned files, write early** — don't spend the whole session designing then lose it to a context cutoff.
7. **Editing source files while a dev-server tab stays open + verifying via a fresh `import()`** can read a stale HMR module instance while your dynamic import gets the new one — store writes look right but the DOM doesn't update. Reload the page before any live-store verification after a source edit.
8. **`document.querySelector('svg')` matches the first SVG in DOM order** (a toolbar icon), not the score canvas. Scope via `document.querySelector('#notes').closest('svg')`.
9. **Synthetic multi-step DnD/pointer event sequences dispatched back-to-back can read stale React state** — insert a ~50ms gap between dispatches in test scripts.
