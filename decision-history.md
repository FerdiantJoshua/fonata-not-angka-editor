# Decision History

Why things are the way they are. Not needed for day-to-day work — `CLAUDE.md` and the spec cover current state. Read this when you need the backstory behind a design choice, or when a limitation looks like a bug but isn't.

Organized newest-first by change/milestone.

---

## musicxml-mxl (2026-11-21)

Change: `openspec/changes/musicxml-mxl`. Spec v0.39. File format unchanged. The new `exportPrefs.musicxml.format` is untyped and read with a per-field fallback.

- **fflate, not `DecompressionStream`.**
  - fflate is synchronous, so `readMusicXml` keeps its signature. It runs in the browser and in vitest, and adds about 8 KB.
  - `DecompressionStream("deflate-raw")` needs no dependency, but it is async. We would also have to write a ZIP directory reader, a zip writer and CRC-32 ourselves.
- **The 50 MB cap is on the uncompressed score entry, not on the `.mxl` file.**
  - A first draft capped at 10 MB. It was raised once it was clear the cap measures content: MusicXML inflates about 20x (the 22 KB fixture becomes 450 KB of XML).
  - The cap is checked against the entry's declared size inside fflate's `filter`, before anything is inflated.
  - fflate inflates into a buffer of the declared size, so an archive that lies about its size can't grow past the cap. `mxl.test.ts` checks this.
- **Default format is `.mxl`.** It is what other notation apps hand out, and it is smaller. Imported scores also get `format: "mxl"` in their export prefs.
- **The MuseScore 4 container has no `media-type` and no `mimetype` entry.** So "no media type" counts as MusicXML when choosing the score entry. `Meraja Dalam Hatiku.mxl` (the foreign test fixture, which replaced the 70 KB Great Is Thy Faithfulness `.xml`) is a real example of this.
- **Lost coverage from the old fixture**: tuplet parsing from XML (13:16) is now an inline-XML test in `build.test.ts`.

---

## musicxml-import (2026-11-20)

Change: `openspec/changes/musicxml-import`. Spec v0.38. Format stays 3.9. Shipped in one pass.

Next action if something looks wrong: read the spec's §3.19 Import first, then the numbered decisions below.

1. **Two phases.** `scan` describes the file once (candidates, key, ranges). `build` runs with the dialog's choices. No React, no store.
2. **`fast-xml-parser` with `preserveOrder`.** Meaning depends on sibling order (`<backup>`, `<forward>`, `<chord/>`). DOCTYPE is ignored, no external DTD is loaded. `.mxl` is caught by the ZIP signature on the bytes, so a renamed file is still caught.
3. **Candidate = (part, staff, voice).** Every voice is its own Fonata part. `Note.voice` stays 1. Cap 10 included.
4. **Times in ticks (120 per quarter).** Lengths come from `<type>`; `<duration>` only places notes and finds gaps. A disagreement keeps the type and is reported once.
5. **Pitch = the export formula backward.** Octave shift is never guessed. Double alterations are respelled to the neighbouring letter. Seven sharps / flats are stored as Db / B with the true tonic kept for the degree math (revises exploration item A22: `key-mapping.ts` is not extended).
6. **Rhythm order: runs → tie merge → beat split.** The merge goes first because a merged tie can cross a beat; the split then puts the dots on beat boundaries, like typed notes.
7. **Tie merge (user choice, 2026-11-20).** Equal-pitch ties become sustain dots, across barlines. Tuplets and notes with a lyric, articulation or slur mark keep `tied`. Ties into a different pitch are dropped and reported.
8. **Beat split shares code with typing.** `splitRunAtBeats` + `ticksBeforeBoundary` were extracted from `handleBeatCrossing`. A characterization test (`beat-crossing.test.ts`) pinned the old outputs first.
9. **Tuplets with `actual` outside 2–11 or nested** import as plain notes and are reported (the fixture's 13:16 bar does this).
10. **Chords → divisi.** Own files (`<software>Fonata`) keep file order. Foreign chords sort high → low, top 3 kept.
11. **Range octave shift** (`shiftOctaveOnRange`, `Ctrl+↑/↓` and toolbar on 2+ selected notes). Blocked when an in-range pitch would pass ±4. A note already beyond ±4 moves freely; `shiftOctaveValue` stops the single-note toggle from pulling it back to 4. Needed because an import can leave notes beyond ±4.
12. **Report** = closed kind union, one line per kind, count + first 5 bars (pickup = bar 0).
13. **Score-wide marks read from the lead part only** (tempo, navigation, rehearsal). Other parts usually repeat them. Chords are read from every part, first per beat wins.
14. **Pickup detection** = the longest included candidate in bar 1 is shorter than the meter. A pickup bar's missing time is filled at its start.

Known limitations from the round-trip test (`import/round-trip.test.ts` compares what sounds, not how runs are cut):

- Import re-splits notes at beats. Fonata data that was never beat-split (e.g. a dotted eighth that crosses a beat) comes back split. Same sound.
- A tie between equal pitches comes back as sustain dots.
- A natural sign comes back as no accidental (same pitch).
- A tie into a different pitch is dropped.
- A bar whose length differs from its meter (invalid bars) comes back filled to length. The test skips those bars.
- `repeatEnd` hides `barlineEnd`, so a bar that had both comes back with a normal barline.
- A whole-bar rest comes back as the standard rest bar for the meter.
- A tempo's words sitting in a separate `<direction>` from its metronome stay text, not the tempo label.
- A key that appears differently in another included part is reported, not applied.

Manual check against MuseScore 4 (task 8.4) is **not done**: no MuseScore here. The MuseScore 3.6.2 fixture imports clean in the browser (4 parts, 11 bars; only the 13:16 bar is reported).

---

## musicxml-export (2026-11-20)

Change: `openspec/changes/musicxml-export`. Spec v0.38. App 0.3.0. Format stays 3.9.

- **Hand-written serializer, no XML library at runtime.** `fast-xml-parser` is used by import (see musicxml-import above).
- **`src/io/musicxml/` is a folder of pure modules.** One job each (see CLAUDE.md File Map). Import reuses `pitch`, `chord-text`, divisions.
- **Pitch is computed per note.** Not angka accidentals don't carry through a bar, so `<alter>` never looks at earlier notes. `<accidental>` marks are a second, display-only pass using Western bar rules.
- **Base octave + per-part octave shift + clef**, chosen in the export dialog, saved in `exportPrefs.musicxml`. No auto-guessing of register.
- **Divisions per part** = lcm(120, tuplet sizes). The first included part (the carrier) also takes factors so chords and score-wide marks land on whole divisions. Never rounded; a non-whole value throws.
- **Ties use `buildTieTargets`**, the function the tie renderer uses. Export can't disagree with the drawn arc. A sustain across the barline becomes a tie-stop note.
- **Beams are computed after dot collapse**, same beat rule as Pass 3.
- **Chords**: root and bass parsed, the rest verbatim in `kind@text`, closest standard `kind` else `other`, no root → `none` with a placeholder root.
- **Voltas always end with `type="stop"`** (Fonata draws the hook on every volta end). The heavy opening barline is a drawing style, not exported.
- **`exportPrefs` autosaved under its own key** (`not-angka-export-prefs-v1`). The score key holds a bare Score, so it has no room.
- **No custom namespace, no Bézier values.** Reverses the old §3.19 / §7.4 plan. Why: nobody needs them, and plain 4.0 opens everywhere.
- **Natural sign is a reminder only** (§2). It never changes pitch.
- **Checked against the official MusicXML 4.0 XSD** (every sample score + the demo score validate).
- **Open: MuseScore 4 checks not done** (tasks 1.1 and 9.1). MuseScore wasn't installed on the dev machine. Until someone opens an export in MuseScore 4:
  - `kind@text` is written on every kind (design decision 9, no fallback applied).
  - Rendering in real apps is unverified.

---

## Feedback round 4 (2026-11-20)

- **Chord band now sits directly above the notes**, below every annotation band.
  - Reverses 3.8, which put it between the system and part bands.
  - Why: the user wants chords to read as part of the music line, with marks above them.
  - Layout only, no format change.
- **Volta hooks no longer merge with barlines.**
  - Cause: with no first-part annotation band, the notes only cleared the band stack by the numeral cap. Beams and brackets rose into the band, and the barline top rose with them, past the hook's 4px gap.
  - Fix: under a band stack, the first part reserves its full natural height when something rises above the numeral.
  - Rows of plain numerals keep their old height.
- **"Saved" is now two states: "kept in this browser" and "in a file".**
  - Loss case: edit → close → reopen → Open. Autosave had restored the score, but `isDirty` restarted false, so Open replaced the edits with no warning.
  - Fix, three layers:
    1. `isDirty` + `currentFilename` persist under `not-angka-file-state-v1`. A reload remembers the score isn't in a file.
    2. Top bar says "Not in a file" / "Saved to file". The replace dialog offers **Download first**.
    3. **File → Recent** (IndexedDB, 10 entries) stores the current score before anything replaces it.
  - Layer 3 is the real safety net: a dialog can be clicked through, the list can't be skipped.
  - Reverses the old "recent files: deferred" call. That was about re-opening files from disk. This keeps the scores themselves.

---

## Feedback round 3 (2026-11-20)

Spec v37, format 3.8 → 3.9 (additive).

- **Single-note hairpins run to the slot's right edge.** The outward lean alone made a one-note swell barely wider than the numeral.
- **Annotation mode copies marks only, like lyrics mode.** Reverses v35's "copy notes in annotation mode": the user wants each mode to copy what it edits.
  - Stored by slot index in the run, so a paste re-anchors by position. System marks are matched to the run by position (measure + tick), since they may anchor to another part's note.
  - Shares the note/lyric clipboard slot rather than getting its own: one "last copy wins" rule for everything except chords.
  - **All clipboard code now lives in `clipboard-ops.ts`**, one section per kind (notes, lyrics, annotations, chords). The annotation clipboard first went into its own file, and lyric copy/paste sat in `lyrics.ts` while chords sat in `clipboard-ops.ts`: three homes for one concern. Rule now: clipboard code goes by *operation*, not by the data it copies.
- **`titleCreditGap`.** A new display setting, not a constant change: spacing taste varies per score. Applies only when there are credit lines.

---

## Feedback round 2 (2026-11-20)

Follow-ups to batch 25–35. Spec v36, no format change.

- **Below arcs moved back up to the numeral.** v35 anchored them under a whole descender + clearance; the user preferred the old narrow tie gap. Numerals have no descenders, so 2px under the baseline (or under the octave dots) is enough. Height reserve is now per note (`belowArcH`), not a flat add.
- **Volta hooks stop 4px above the barline.** Reaching the barline exactly made hook + barline one unbroken line.
- **Copy toast names the clipboard.** Notes, lyrics and chords live in different clipboard slots; the toast now says which one and what came along.
- **Hairpins share lines with dynamics.** One packer (`packAnnotationLanes`) replaces "points on the bottom lines, spans above them". Only dynamics may sit on a hairpin's end slot on the same line — a longer text mark there would leave no room for the wedge. Trimming happens in the renderer (it knows text widths); Pass 1 only needs line counts.
- **Repeat marks: standard heavy + thin + dots.** User supplied the reference shape. Back-to-back shares one heavy bar.

---

## Feedback batch 25–35 (2026-11-19)

User-feedback fixes. Spec v35, no format change.

- **Ties skip the tied note's dots.** `5 . . ‿ 5` is how not angka holds a note then ties it; the old "next note in voice" rule landed the arc on the first dot.
  - One resolver (`buildTieTargets`) for the renderer and the height budget, so they can't disagree.
- **Ties moved to the below-slur anchor and arc shape.** User saw ties sitting higher than below slurs. Sharing `noteBelowAnchorY` + `buildArcPath` makes them identical by construction.
- **Below arcs are now budgeted; above arcs still aren't.** User asked for bottom room (arcs touched lyrics). Reserve is a worst case (`ARC_HEIGHT_MAX / 2` dip), not per-arc: the real dip depends on x-span, which Pass 1's height phase doesn't have yet.
  - Arc constants moved into `layout.ts`: `slur-renderer` imports `layout`, so the reverse import would be circular.
- **Volta hooks only at true ends; hook reaches the barline top.** A hook at a row break read as "volta ends here". A fixed 6px hook left a gap once marks pushed the bracket up.
  - Volta text moved inside its band (it used to sit above the band's top edge, into the row above).
  - Side effect: the `3x` repeat count used to sit under the old bracket line; on volta rows it is now right-aligned left of its barline.
- **`x` flips a slur matching the range selection exactly.** Right after `Ctrl+Shift+S` the user still has the range, not a selected arc. Exact match only, so `x` never guesses between overlapping slurs.
- **Clipboard keys extracted to `handleNoteClipboardKey`, shared with annotation mode.** Copying in annotation mode silently did nothing. Added a short "Copied N notes" toast so a copy is visibly confirmed.
- **Barline-crossing entry rejection now explains itself.** The rejection reused paste's "sustain dot cannot be split" text even for typed notes, and input mode only logged it. The message is now rewritten per caller (entry: longest fitting duration + tie; paste: paste-specific advice).
  - Not done: auto-tying across the barline (the `TODO (cross-bar tie improvement)` in `entry.ts`). That would remove the rejection entirely — a spec decision, not a message fix.
- **Mac: labels say Cmd/Option, and Cmd works as Ctrl.** Labels alone would have lied, since handlers read `ctrlKey` only. A Proxy in the window listener presents Cmd as Ctrl (and upper-cases Shift+letter, which Mac browsers report lower-case with Cmd held). Option+digit tuplets match on `e.code`.
- **Help is visible.** Users missed the guide inside the Help menu. Added a Help button, a task-first "How do I…?" section, and a one-time first-visit toast.
- **Cursor auto-scroll is manual math, not `scrollIntoView`.** `scrollIntoView` also scrolls `overflow: hidden` ancestors (the editor body), which can shift the whole layout.
- **Item 27 (lyrics sometimes don't show, seen in T & B): not reproduced, not fixed.** Leads, for whoever picks it up:
  - Typing over a note in **input mode** replaces it with a new note id; lyrics are keyed by note id, so that syllable is orphaned (select-mode replace keeps the id).
  - The lyric renderer walks voice 1 only (`resolveNoteSequence(…, 1)`); a syllable on a voice-2 note is stored but never drawn. No UI creates voice 2 today.

---

## chords-rehearsal-credits (2026-11-16)

Chord line, rehearsal marks, arranger cleanup. Spec v34, format 3.7 → 3.8 (additive). Full reasoning: `openspec/changes/chords-rehearsal-credits/design.md`.

- **Chords are score-wide, anchored by measure + fixed tick. Never by note or part.**
  - Why: a note edit or a new tuplet must not move a chord.
  - Unit: `CHORD_TICKS_PER_QUARTER` = lcm(`DEFAULT_DIVISION`, tuplet sizes 2–11) = 27720. Derived, never typed as a literal.
  - Cost: changing `DEFAULT_DIVISION` or a tuplet bound changes the unit. That needs a migration that rescales `tickOffset`. A unit test pins 27720.
- **Tuplet size is now limited to 2–11 in the file schema.** Without the limit the unit has no finite value. The editor only creates 2–7, so only a hand-edited file can fail.
- **One slot definition: `chordSlotTicks` in the model.** Layout, Chord Mode navigation and the clipboard all read it. Layout cannot own it: navigation would then import the renderer.
- **A chord keeps its slot after its notes change.** Rewriting notes under a chord must not hide it. The slot goes away once the chord is cleared.
- **Chord Mode reuses the one note cursor.** `chordTickOffset` sits beside it. A second cursor would split position state across modes. The note cursor follows the active part's sounding note, so leaving the mode needs no move.
- **Only `Space` advances in Chord Mode.** `-` and `_` are chord text (`Cm7-5`), not tie or melisma.
- **Chord clipboard has its own slot.** Copying chords must not replace a copied note run.
- **Chord widths, extra rule (not in the design).** A chord starts at its numeral's left edge, so it can reach past its slot. Pass 1 widens a slot until neighbouring chords clear by `CHORD_SLOT_GAP`.
- **Rehearsal mark = annotation with its own top band.** Not packed into the system band. Never dragged. One per measure. Collapse refuses a mark inside the range (first measure is fine) and any chord in the range.
- **Meter change drops chords per measure.** Every measure whose expected length changed loses chords at or past the new end, not only the edited one.
- **Arranger: no `Arr. ` prefix, composer's font size.** Old files lose the prefix with no migration. This is accepted.
- **Show Chords off hides chords and the band, keeps the data.** Chord Mode is refused with a toast while it is off.
- **Known limit:** keys that arrive before React re-renders can drop a character in the draft. Lyrics mode has the same limit.

---

## notation-polish-batch (2026-11-15)

Six small fixes, spec v34, format 3.5 → 3.6 (additive). Full reasoning: `openspec/changes/notation-polish-batch/design.md`.

- **Cue marks are cue-only, and the value stays raw text.**
  - Why cue-only: `text` annotations hold free prose, and `5. rit` must stay literal.
  - Why raw text: no format change, and the panel's text field stays the editor.
  - Cost: a saved cue with `.` or `/` next to a `1`–`7` now draws marks. None in the samples or demo score.
- **Change-label style is per change, optional, never defaulted in the schema.** Old files round-trip with no added fields. The resolver holds the defaults. Meter math strips the style at the accessor.
- **Headers with an arranger grow by one line.** The arranger line was always drawn but never budgeted, so it could overlap the first row. Credits are now multi-line, and one helper gives both the estimate and the drawing.
- **Split slurs are half of the in-row dome.** The old piece pushed its open end 6px out and never sampled the notes it passed. A full dome ending on the baseline was rejected: it reads as a slur to a phantom note at the barline.
- **Header region is every page's top and bottom.** No new hit kind. The panel is the same, so a second kind would only add a branch.
- **Help dialog: Modes section.** Mode keys moved there (Essentials keeps its copies), and each section shows which modes it works in.
- **Version note:** this change must be archived before `divisi-split-pitch`, which builds on `"3.6"`.

---

## polish-mobile-deploy-batch (2026-11-14)

Ten small fixes. Full reasoning: `openspec/changes/polish-mobile-deploy-batch/design.md`.

### Hydration failure now blocks (reverses "non-blocking")

- **Before:** a soft failure loaded anyway with a toast; a hard failure silently loaded the demo score. Autosave then overwrote the stored copy 2s later.
- **Why it was wrong:** the toast was the only warning, and autosave destroyed the data it warned about.
- **Now:** backup key first, autosave paused, blocking dialog (Download / Start new / Keep editing, soft only). Nothing can be lost while it is open.
- **Guard placement:** inside the debounce timer callback too, so a timer already in flight can't write.

---

## anacrusis (2026-11-13)

Pickup bar support. Format 3.3→3.4, additive. Full reasoning: `openspec/explore/2026-11-11-anacrusis.md`, `openspec/changes/anacrusis/design.md`.

- **The pickup is bar 0's `partialLength`, not a score flag.** `hasPickup` reads it, so the setting can't disagree with the data. `expectedMeasureLength` / `displayBarNumber` are the only places that do bar-length or bar-number math.
- **`setAnacrusis` resizes bars in place** (rests only, all-or-nothing across parts, one undo step). The closing bar's fraction is stored in the meter's own denominator when it fits (`{2,4}` in 4/4), while the UI path stores the reduced form (`{1,2}`) for bar 0. Both mean the same thing.
- **No auto re-sync after insert/delete.** Each bar is judged by its own stored length, so deleting an end bar needs no repair.
- **Volta range inputs also use `displayBarNumber`.** Not in the task list, but the spec's rule is "every place that shows a bar number" and the volta panel is labelled "bar numbers".
- **Reject toasts say "the first bar" / "the last bar"** when `setAnacrusis` turns the pickup on (New Score only): the bar still shows as "1" at that moment, so "bar 0" would confuse. The per-bar path names the bar by its display number.

### Revision after first use (2026-11-13): per-bar setting, no global toggle

- **Problem:** the global on/off resized only bar 0 and the last bar. After "insert measure after", the old closing bar was stranded at 2 beats with no way back.
- **Now:** `partialLength` is set per bar in the measure panel (`setMeasurePartialLength`). It resizes that bar's rests so the bar stays valid: end first, start first for bar 0. A note in the way rejects. Matching the first and last bar is the user's job.
- **Kept rule:** bar 0 non-null = pickup. Numbering starts at 0, and bar 0 doesn't count toward `measuresPerRow` (first row holds N+1 bars).
- **`setAnacrusis`** survives only as the New Score dialog's convenience.

### Why a non-integer pickup broke the display

1. **Overline:** the pass dropped single-note groups, so a lone eighth at the pickup edge lost its overline and read as a quarter. Groups of one now keep it.
2. **Note entry:** the beat-crossing split measured beats from the bar's start and ignored the bar's own length. A longer note replaced into a pickup or closing bar spilled past the barline and rewrote the next bar. It now offsets by `pickupBeatOffsetTicks` and caps at the bar's remaining ticks, so the edit is rejected like any other barline crossing.

### Emergency shortcuts

- **`Ctrl+Alt+Shift+Delete` / `Insert`** (`force-edit.ts`) remove/insert a note or rest in one bar without rewriting the rest. They are the only edits that change a bar's length. Delete keeps a bar's last note.
- **Unverified:** nothing else bound those chords, but whether the OS or browser swallows them wasn't checked beyond a synthetic key event.

### Browser QA (localhost:5173)

- **Verified:**
  - loaded `sample/pickup-sample.json`: box 0, no flagged bars, lyric under the pickup
  - toggled the partial bar on and off in the panel
  - reject toast on the demo score
  - 10-bar score, 4 per row: row 0 holds bars 0–4, then rows start at 5 and 9
- **Not verified in a browser:** New Score dialog pickup control (`new-score.test.ts` covers it), deleting end bars through the UI (`anacrusis.test.ts`), print preview, one-undo-per-change.

---

## editing-ergonomics-batch (2026-11-12)

Seven small editing fixes shipped together, ahead of anacrusis (which renumbers the bar-number box this batch rewires). Format 3.2→3.3, additive. Full reasoning: `openspec/changes/editing-ergonomics-batch/design.md`.

- **Lyric size is `number | null`, not a plain number.** `null` keeps following `fontSize × 0.82`, so old files and the global font slider behave as before. Verse line height and first-baseline gap scale with the lyric size but never go below today's 14px / 12px.
- **Syllable widths were measured too small** (scaled by 0.85 twice). Now measured once at the resolved lyric size, so lyric slots in existing scores widen slightly. Intentional.
- **Bar-number box reserves `max(box, bands)`, not `box + bands`.** Bands bottom-align on the notes, the box top-aligns. The box is `fontSize + 4` tall now (the old 2px top margin is gone), so rows without bands are 2px shorter; rows with bands save up to a box height. `barNumberBoxBottom` was deleted outright so the compiler found its five consumers. The key/meter label now hangs from the top of the band stack instead of sitting at the old box bottom.
- **`deleteAtCursor` moved to `clipboard-ops.ts`** (next to `cutSelection`) because it now delegates to `deleteSelection` → `clearRangeToRests`, shared with cut; `entry.ts` can't import `clipboard-ops` without a cycle. Delete now also detaches lyrics/slurs/annotations (single delete used to orphan them).
- **Lyrics mode reuses the note `selection`/`selectionAnchor`.** The highlight is drawn by the lyric pass (it owns the per-verse baselines) as `screen-only` rects.
- **One clipboard, polymorphic** (`ClipboardContent = ClipboardPayload | LyricClipboard`, the latter tagged `kind: "lyrics"`, in-memory only, no system mirror). First shipped as two independent slots; reversed because copying lyrics then pasting from select mode silently did nothing. Paste dispatches on kind, so a lyric run pastes onto lyrics in any mode.
- **`enterMode` / `commitLyricDraft` in `src/model/mutations/modes.ts`** serve both keys and toolbar buttons. Re-pressing the current mode is a no-op except annotation (re-resolves the annotation at the cursor) and select (clears a selected slur/measure, as Escape did).
- **Follow-ups in the same change:** `ScoreDisplaySettings.rowSpacing` (default 0, slider max `ROW_SPACING_MAX` = 80) adds a gap between system rows only, separate from `lineSpacing` (between parts); also in format 3.3. Coda glyph multiplier 2.2 → 1.5 so it sits level with other annotations instead of rising above the bar-number box. Display-setting sliders in the properties panel are debounced (200ms, flushed on release) via `DebouncedSlider`.
- **Mode changes are explicit.** Escape steps back (`escapeStep`: range → single → no cursor → select mode); a void click always clears selection + cursor (`deselectAll`) but never changes mode. Clicking an annotation enters annotation mode, double-clicking a lyric enters lyrics mode (single click does nothing), clicking a note keeps the current mode. Lyric syllable `<text>` is `pointer-events: none` so clicks reach the hit rect beneath (before, they fell through to the note hit-test, which is why clicking lyrics did not enter lyrics mode). Select mode is entered with `Ctrl+Alt+S` or its button. Clicking a note/lyric in lyrics mode commits the draft first. Double-click no longer enters input mode.
- **`B`** matches `e.code === "KeyB"` so Caps Lock works; Shift+B stays free.

**QA note:** browser-checked on `localhost:5173` — lyric size slider (toggle + px), range delete + one-step undo, lyric range highlight + clear, lyric copy Soprano→Alto, mode buttons (draft survives Select, Input then `→` moves the cursor), `B` panel open/close/re-target, bar-number box placement on demo rows with volta + `rit.`, key change, and no annotations. **Not verified in the browser:** print preview (highlight and layout rely on the existing `.screen-only` print rule and the shared layout path), and the toolbar buttons at narrow widths. The slider undo granularity matches the existing font-size slider (one step per tick). The 2px-shorter rows move page breaks in existing scores; the existing pagination tests still pass.

---

## Fonata rename + small polish (2026-11-08)

Product renamed to **Fonata**, plus five small adjustments. Spec v32→v33, file format 3.1→3.2.

- **Rename covers user-facing text only.** Tab title, top-bar wordmark, watermark, demo footer text, save extension.
  - Kept on purpose: the repo/folder name, `package.json` name, the `notangka` format name and envelope `format` value, and the localStorage keys. The user renames the repo/folder themselves later.
  - The envelope discriminator stays `"notangka"`, so every existing file still opens with no migration.
- **Save extension is `.fonata`; Open still accepts `.notangka`.** Old files keep working, and a file opened as `.notangka` keeps that name when re-saved.
- **`Annotation.bold` is optional** (`bold?: boolean`), not required like `italic`.
  - Absent = `false`. The schema leaves it absent rather than defaulting, so older files round-trip byte-for-byte equal (the round-trip tests compare deep equality).
  - A required field would have forced `bold: false` into every annotation literal and fixture for no behavioural gain.
- **Text annotations default italic** — only the `text` type. `modulationCue` and `tempoChange` stay upright by default.
- **Saved files are compact JSON.** Smaller files; the user never hand-edits them.
- **Lyric syllables get a 1px side margin** in slot width, so long adjacent syllables never touch.
- **Tie toolbar icon is an inline SVG arc.** The old `⌢` (U+2322) glyph rendered as nothing in Firefox (no fallback font had it).

---

## hide-empty-part-per-row (2026-10-04)

A part with `hideWhenEmpty` disappears from any row where it is empty. Sibling of "Hide empty verses per row". Spec v31→v32, file format 3.0→3.1. Exploration: `openspec/explore/2026-10-04-hide-empty-part-per-row.md`.

- **`hideWhenEmpty` is a plain boolean**, not `boolean | null` like `hideEmptyVerses`.
  - No earlier rendering to preserve, so missing = `false`.
  - No normalize or migration step. MINOR bump only.
- **Layout moved to `App`** (`useLayoutPlan`).
  - Navigation must know which row a measure lands in. Only the layout plan knows (width-based packing).
  - One plan per score change feeds canvas and keyboard. No store state, no per-keypress layout.
  - `ScoreCanvas` now takes `plan` + `isPrinting` as props.
- **Hiding is vertical only.** Widths and row packing use every visible part. Otherwise packing → membership → widths is circular.
- **Cursor is kept, not cleared**, when an edit hides its part.
  - Layout depends only on the score (screen = print). Typing, paste or undo brings the part back.
  - The cursor just isn't drawn.
  - Auto-advance after entry uses the pre-edit lookup. It is skipped when the cursor started on a hidden spot, so typing there doesn't jump away.
- **Zero-part rows** fall back to the first visible part (multi-rest-only rows are empty for every part).
- **Guardrail** for forgotten call sites: the `PartShownLookup` type + an invariant test that drives every navigation key in every mode.

---

## repeat-system (2026-09-06) — shipped

Spec bumped v30→v31. Format version bumped 2.0→3.0. Full working notes and the 23 binding
decisions: `openspec/explore/2026-09-06-repeat-system.md` (+ its sequence-diagram companion).

**The feature already existed and was broken.** `BarlineType` carried `repeatOpen`/`repeatClose`
as values of `barlineEnd` — but `barlineEnd` renders at a measure's **right** edge, and an open
repeat belongs at its **left**. `demo-score.ts` set `repeatOpen` on M0 meaning "repeat opens at
M0" while it painted before M1. Never settable from the UI, so no user intent exists to preserve:
the two values are deleted, and a 2.0 → 3.0 step coerces any legacy occurrence to `"normal"` with
an entry in the existing soft-failure issues channel. Repeats become two booleans on
`MeasureProperty` — `repeatStart`, `repeatEnd` — which cannot encode the off-by-one at all.

**Voltas go in `Score.voltas`, not `measureProperties`.** The first design put a volta on each
measure and derived bracket grouping by walking backward over contiguous volta measures. That
cannot express `|1.--- |2.---|`: bars 5-8 are all contiguous, so the walk merges two brackets into
one. A volta is a span, and the house pattern already separates the two — point facts live in
`measureProperties`, spans live in `Score` (`slurs`, `annotations`, `lineBreaks`). Span objects
also delete a workaround: the per-measure design accepted that inserting a bar mid-volta leaves
stale hand-edited numbering to the right. Spans just grow, text untouched. The index-shift cost
that argued against a Score-level array turned out to be already paid — `lineBreaks` is a bare
measure-index array and rides through `shiftMeasureIndicesForInsert`/`ForDelete` (`measure-ops.ts:16,70`).

**`barlineStart` was proposed, then dropped.** The only start-of-measure glyph with semantic
weight is the open repeat, and that is the `repeatStart` boolean. A section-opening double bar is
the previous measure's `barlineEnd: "double"` — identical pixels. Dropping it also dropped
`reversed-final`, which existed solely because thin-thick is backwards at a start position. Final
end vocabulary: `normal | double | final | heavy | double-heavy`.

**No horizontal budget for the merged `:||:` glyph — measured, not assumed.** An early estimate of
20-24px would have forced `computeLayout` to learn barline widths for the first time. Actual extent
is `x-7.5 … x+7.5` = 15px against 18px of `MEASURE_RIGHT_PAD`(8) + `MEASURE_LEFT_PAD`(10) slack.
Today's repeat glyphs already overhang 6.5px into those pads unreserved, so this is the established
behaviour. Layout stays ignorant of barlines.

**`renderBarlines` flips from measure-iteration to boundary-iteration.** A row of N measures has
N+1 boundaries; each resolves through a pure `resolveBoundaryGlyph(left, right, position)` in a new
`barline-glyphs.ts`. The table is small because `repeatStart` almost always just appends dots to
the right of whatever the left glyph is — only `repeatEnd + repeatStart` needs a real merge. The
`position` param (`rowStart` / `mid` / `rowEnd`) is what lets a composite split across a line break,
and it absorbs the hardcoded row-start line at `barline-renderer.tsx:295-306` as boundary 0 rather
than a special case bolted on after the loop.

**Repetition count is a bar property, not a volta property** — a plain repeat with no volta can
still be `3x`. So it lives on `MeasureProperty` and `barline-renderer` draws it, positioned from
`row.voltaBandTop` so it and `volta-renderer` agree on the band without importing each other.

**Volta creation reuses collapse's shape, because measure selection does not exist.**
`EditorState.selection` is a `string[]` of note ids. Rather than add a measure-range primitive,
`resolveVoltaAction` mirrors `resolveCollapseAction` (`measure-ops.ts:362`): derive min/max measure
index from the note selection. Shared by a toolbar button beside collapse and by `Ctrl+Shift+B`, so
the two can never diverge — the same contract the comment at `useKeyboardHandler.ts:585` records
for collapse. Range adjustment afterwards is numeric in a `VoltaForm`, so no new selection concept
is needed anywhere.

**`Ctrl+Shift+B`, not `Ctrl+Shift+V`.** `Ctrl+Shift` is this editor's "act on the current
selection, and toggle" namespace (M collapse, S slur, H hairpin, K time signature). `V` for volta
was the better mnemonic but sits next to `Ctrl+V` paste, which the editor already owns. `E` for
"ending" collides with Firefox devtools. Chrome's bookmarks-bar binding on `Ctrl+Shift+B` is
preventable.

**`keyboard-shortcuts-modal.tsx` audit, folded into this change.** Not a tangent — the change adds
a shortcut, so the modal is being edited anyway. Four entries are wrong and ~19 are missing. The
duration errors trace directly to a decision already in this file: the scheme switched from
denominator-based (`Shift+4`=quarter, `Shift+8`=eighth) to sequential (`Shift+1`=whole…`Shift+6`=32nd),
and the modal was never updated — it still shows the pre-switch keys. `Ctrl+N` is documented but
handled nowhere, and `.` is described as "Toggle dotted", contradicting the invariant that a dot is
its own independent `Note`.

**New Score must reset `voltas`.** The same trap the 2.0 refactor hit: `handleCreateScore`'s
`{ ...score, <overrides> }` silently inherits any field not named in the override list.
`createNewScore` was extracted into `mutations/new-score.ts` precisely so this is unit-testable, so
the reset ships with a test.

**Deferred, deliberately:** nested repeats; validating orphan/dangling repeats (note that a
`repeatEnd` with no preceding `repeatStart` is legal music — repeat to score start — and must never
be flagged); coordinating repeats with the existing `navigation` annotations (D.S./D.C./Fine/Coda),
which remain an independent jump system; line-break hinting around repeats and voltas.

**What the implementation forced to change, vs. the plan above:**

- **The 2.0 → 3.0 migration needed a second job the plan didn't call out.** Coercing
  `repeatOpen`/`repeatClose` was the documented part; regenerating the real `sample/` fixtures
  through it surfaced that every *pre-3.0* `MeasureProperty` is also missing `repeatStart`,
  `repeatEnd`, and `repetitionCount` outright (they didn't exist yet) — not just measures that
  happened to carry a retired `barlineEnd` value. The migration now defaults all three on every
  entry, unconditionally, before the coercion check runs. Caught by re-parsing a regenerated sample
  and getting a wall of "expected boolean, received undefined" schema errors.
- **`resolveBoundaryGlyph` did not end up as literally `leftGlyph(left)` plus a dot suffix.**
  That framing works for the merge case, but for a solo `repeatStart` on the right it would produce
  the wrong glyph whenever the left measure's own `barlineEnd` isn't `"normal"` (e.g. dots appended
  to a `final` bar's thin+thick pair reads nothing like a repeat-open mark). Implemented instead as:
  a repeat mark (`repeatEnd` alone, `repeatStart` alone, or both merged) always **replaces** the
  boundary's glyph outright rather than decorating whatever `barlineEnd` would have drawn — the same
  "supersedes, does not combine" rule the spec already states for `repeatEnd` vs. `barlineEnd` on a
  single measure, generalized to the boundary. Verified by a 99-case table-driven test over every
  `barlineEnd` × `repeatEnd` × `repeatStart` × `position` combination.
- **The repetition-count label needed a documented fallback for "no volta on this row."** The plan
  said the count positions from `row.voltaBandTop`, but a plain `3x` repeat with no bracket present
  reserves no volta band at all (by design — the band is conditional on a volta actually touching
  the row). The label falls back to `row.barNumberBoxBottom` in that case, since a short text label
  doesn't need a dedicated reservation the way a full-width bracket does.
- **`EditorState.selectedVoltaId` and `UiState.panelMode: "volta"`** were needed to wire volta
  selection through to the properties panel and weren't named in the design doc's field list —
  straightforward additions mirroring the existing `selectedSlurId`/`"slur"` pair, not a design
  change.

---

## extract-measure-properties (2026-09-06)

Spec bumped v29→v30. Format version bumped 1.4→2.0 — the first MAJOR bump.

**What changed and why:** `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, `collapseGroupSize` moved off `Measure` (duplicated per part) onto `Score.measureProperties: MeasureProperty[]` — one entry per measure index, score-wide. `Measure.index` was dropped too: a measure's index is its position in `Part.measures`, so there was never anything to keep in sync. The code already treated `parts[0]` as this data's real source — `access.ts` called it "the SSOT copy" in its own comments — so this makes that explicit instead of enforced by ten writers fanning out across every part by convention. Full exploration: `openspec/explore/2026-09-05-measure-properties-extraction.md`.

**Array, not a Record keyed by measure index.** A measure index is positional and shifts on every insert/delete — a Record keyed by it needs a full rekey pass on every structural edit and permits orphaned entries past the real measure count. The array makes `.length` the authoritative measure count and turns every rekey into a `splice`.

**Zod 4 landed first, as its own phase.** Zod 3's `.superRefine()` returns `ZodEffects<this>`, breaking `.extend()`/`.shape` on the result; Zod 4's returns `this`. The new length-invariant check (`measureProperties.length === every part's measure count`) needed that, so the upgrade came first, separately verified (full suite green, zero data-shape change) before touching the model.

**Two behavior corrections, not regressions, found during the audit:** `layout.ts` read `visibleParts[0]` for collapse state while every other reader read `parts[0]` — inconsistent with itself, now moot since there's one source; `entry.ts`'s auto-append loop wrote the previous-last-measure barline fix onto `firstPart` only, not every part — now moot for the same reason. Both got regression tests (hide `parts[0]`, still renders; multi-part auto-append, uniform barline).

**Highest risk, and how it was closed:** `entry.ts` mutates arrays in place behind a `partForWrite` copy-on-write helper for note-entry performance. An in-place write to `measureProperties` there would write through to the previous score object and corrupt zundo's undo history, with no compile-time catch. Gave `measureProperties` the same copy-on-write treatment, plus a test asserting the input score's array is untouched after an operation that appends measures.

**New Score silently inheriting `measureProperties` was a live trap.** `handleCreateScore`'s `{ ...score, <overrides> }` construction meant a new field not named in the override list survives from the score being replaced. Reset it explicitly; extracted the whole builder into `mutations/new-score.ts` (`createNewScore`) so this is unit-testable without a React harness (none exists in this project's vitest config — `environment: "node"`, `.test.ts` only).

**Migration conflict policies (files a defective build could have written, never files this editor writes today):** parts disagreeing on a value → `parts[0]` wins, reported through the existing soft-failure issues channel; ragged part measure counts → shorter parts padded with rest-filled measures, never truncated. The migration's `from` is matched by MAJOR version, not exact string — one registered `1.4 → 2.0` step covers every 1.x file, since they all share the pre-2.0 shape.

**Fixtures:** eight of nine `sample/` files regenerated to 2.0; `Score_001.notangka` re-tagged to `1.4` (shape untouched) and kept permanently as the migration regression case in `samples.test.ts`.

---

## slur-placement-hairpins-navigation-marks (2026-09-05)

Spec bumped v28→v29. All 38 tasks done; `pnpm build`/`tsc --noEmit`/`pnpm test` clean (172 tests). Live browser check (chrome-devtools MCP, against `DEMO_SCORE`) confirmed: below-facing slur apex descends; tall-interior slur baseline unaffected by which notes are endpoints; both hairpin directions render closed→open / open→closed; disjoint hairpins in one bar share a level, row-split hairpin segments meet at the same mouth fraction at the row boundary; both nav-mark fixtures render bold, upright, right-aligned; barline click opens the measure panel with correct state. Segno/Coda glyphs looked correct at that point, not re-checked after later doc edits; SVG-path fallback wasn't built (not needed).

**What changed and why:**
- `Annotation` gained `endNoteId: string | null` — general to every type, not hairpin-only — over a parallel `Score.hairpins[]` collection. A parallel collection would duplicate six lifecycle hooks `Annotation` already has (clipboard remap, measure shifting, delete clamping, duplication, part-removal cleanup, panel editing); this inherits all six free, and leaves a future span type (dashed `rit./accel.` line) buildable without another model change.
- Spans render in a **separate lane**, stacked by interval overlap (`packSpanLevels` in `layout.ts`), instead of generalizing the point lane's slot-equality stacking. Point lane untouched. Cost: a `cresc.` text and a hairpin at the same slot never share a level even when they'd fit.
- Interval packing needs an ordering that exists before pixel geometry (layout Phase 3a runs before Phase 4's `NoteLayout`), so it's keyed on `measureIndex * 1_000_000 + tickOffset` (`noteOrderKey`), not x-coordinates. Fine for ordering; wrong unit for the row-split hairpin's proportional mouth opening — see the fix below.
- Slur and hairpin endpoints lean **opposite** directions by design (slur inward, hairpin outward). Two separate functions, two files, each with a comment against merging — same shape, opposite direction, a later refactor would break both.
- Same-row slur arc clearance now samples **every** note in the span, not just the two endpoints — the old code already flattened both endpoints via `Math.min`, just under-sampled. A per-note solved-apex curve was considered and skipped as unneeded polish.
- Barline **type** editing dropped from scope, killing the highest-severity risk found during exploration: `renderBarlines` reads `parts[0]` only, so a writable `barlineEnd` on one part would let part reorder silently change rendered barlines. Nothing writes the field here. Next person adding barline-type editing must mirror the write across every part, like `setMeasureKeyChange` does.
- Removed the stale `RowLayout.slurBandTop` spec entry (§4.5) — never existed in `layout.ts`. Its three backing constants were already dead-code-deleted in `print-pagination`. The below-slur/lyric-band overflow this implies is accepted, same trade-off as above-facing arcs.

**Caught during live verification, fixed same session:** row-split hairpin mouth fraction was computed from `noteOrderKey` deltas — monotonic but numerically wrong as a proportion, since the `1_000_000`-per-measure spacing dwarfs real ticks remaining in a bar. A span crossing a row break read as ~100% open at the boundary regardless of how little was left. Fixed with a real quarter-note position (`quarterPos`, cumulative via `effectiveTimeSignatures`) — confirmed continuous at the row boundary via live DOM geometry. `noteOrderKey` itself is fine for ordering/overlap; just wrong for interpolation.

**Known limitations, kept on purpose:** barline type editing stays modelled-but-unreachable (de-risked, next change's problem); `Measure.barlineStart`/repeat-open at a row or score start deferred to a dedicated redesign; MusicXML export of `<wedge>`/`<segno>`/`<coda>`/`<words>`/slur `placement` not implemented — model and renderer support all three, serializer-only gap.

---

## print-pagination (2026-08-25)

Spec bumped v26→v27. All 35 tasks done (`pnpm build`/`tsc --noEmit`/`pnpm test` clean. Live browser verification (chrome-devtools MCP, mid-session) confirmed: 3-page pagination of `DEMO_SCORE` with no split rows; pageless view producing exactly one page with rows repacked continuously (no dead space); view-mode persistence across reload; `beforeprint`/`afterprint` forcing page geometry even when the on-screen mode is pageless, and reverting after; manual page-break toggle via the context menu creating a new page with the `↵`/`⤓` markers stacked (not overlapping) and the marker removable by click; annotation drag across a page boundary with the ghost's parent `<svg>` switching to the destination page mid-drag; Escape-cancel, below-threshold select, and shift+click range selection all still correct; and `@page`/dimensions verified correct for A4, Letter and A3. The 80%-print-scale scenario (9.3) was verified by structure (the `break-after`/`@page` CSS is correctly emitted) rather than by a rendered print-scale pixel diff, since no print-preview capture was available.

**What changed and why:**
- `LayoutPlan.rows: RowLayout[]` became `LayoutPlan.pages: PageLayout[]`, each page owning its `rows`. `RowLayout` also gained a `pageIndex` field (an implementation convenience beyond the design doc's `PageLayout` shape) so every render pass can bucket its output by page with a single field lookup instead of re-deriving page membership.
- All 10 render passes now return output grouped by page (`ReactElement[][]`) instead of a flat array, while staying whole-score functions invoked once per render — never once per page, since slur/annotation resolution scans every row per lookup and would go quadratic otherwise.
- `ScoreCanvas` renders one `<svg>` per page, each `viewBox`'d to its own absolute-coordinate band, wrapped in a `<div>` carrying `break-after`/`break-inside`. Mouse coordinate conversion moved from a single stored `svgRef` to `e.currentTarget` for discrete gestures and a new `clientToScore()` helper (picks the page by the pointer's `clientY`, with a nearest-page fallback) for drag-time conversion, since pointer capture retargets events to the capturing page.
- `Score.displaySettings.margins` is now actually interpreted as millimetres (it was always documented that way but consumed as raw pixels) — converted to px at the layout boundary via `PX_PER_MM`. This is a visible ~4x margin increase on every existing score; expected and called out in the proposal, not a regression.
- `Score.pageBreaks: number[]` added (format v1.1→v1.2, additive), same storage convention as `Score.lineBreaks` but a fully independent array — a page break forces a row break on its own (the row-packing pass unions both arrays into its forced-break set), so `togglePageBreak` never writes to `Score.lineBreaks`. An earlier version of this change had it write both arrays "to be safe," which just meant removing a page break left an orphaned line break behind and required two undo-worthy toggles to fully clear one break — corrected same-day after review. Wired into the measure context menu and a `⤓` on-canvas marker (offset one line below the `↵` line-break marker only to avoid overlap on the rare bar where a user has set both independently).
- Page/pageless view mode added to `UserViewState`, persisted to its own localStorage key (`not-angka-view-state-v1`) — `uiState.zoom` was found to *not* actually persist across reloads today despite `UserViewState` being documented as localStorage-backed; view mode gets its own real persistence rather than inheriting that pre-existing gap.
- Print always forces page-view geometry via a `beforeprint`/`afterprint` + `matchMedia("print")` listener in `ScoreCanvas`, regardless of the on-screen view mode.
- Deleted three long-dead constants (`SLUR_BAND_HEIGHT`, `SLUR_CLEARANCE_GAP`, `ARC_STROKE_THICKNESS`) that documented a slur-arc height budget that was never implemented.

**Known limitation kept on purpose (per proposal non-goals):** slur arcs still have no term in the row height budget and can overflow their row band by ~28-31px — safe under page-sized viewports, would not have been safe under row-level viewports. PDF generation is still the browser Print API, not a library.

---

## select-mode-editing-and-layout-fixes (2026-07-19)

Spec bumped v23→v24. All 28 tasks + same-day follow-ups done, `pnpm build`/`pnpm test` clean (103 tests). Not archived.

**What changed and why:**
- Select mode became the edit mode (`1`–`7`/`0` replace pitch in place, `Shift+1`–`6` re-place duration, cursor never moves). Before this, select mode was read-only and `replaceInPlaceAtCursor` existed but was dead code.
- Removed pre-armed `activeAccidental`/`activeArticulations` entry state. Reason: two sources of truth existed on the same toolbar buttons — toolbar armed state for the *next* insert, keyboard shortcuts always mutated the cursor note directly. Now everything follows "enter plain, then modify."
- Toolbar became a note inspector (shared dispatch vocabulary with keyboard shortcuts and the properties panel).
- Block-aware line break: toggling "after bar N" when N (or N+1) falls inside a collapsed block now redirects to the block's head measure, not an interior index. Previously the marker rendered at the block's right edge while the stored index implied "before" — marker and reflow disagreed, and expanding a block could break mid-former-block.
- `Measure.keyChange` became `{ key, tonicMode }` instead of a bare string — a key change's tonic mode is now localized to that change instead of overwriting `Score.tonicMode`. `effectiveTonicMode()` resolves the mode in effect at a measure by walking changes forward.
- Conditional label band reserved for rows with a key/meter change, so labels never collide with tall overline stacks.

**Same-day follow-up fixes:**
- Select-mode replace now preserves `Note.id` instead of regenerating it — regenerating orphaned lyric syllables/annotations/slur endpoints keyed by `noteId`.
- Removed the vestigial "Dynamic"/"Text Above Note" properties-panel fields — never wired to any real field, and a note-scoped dynamic would conflict with the existing per-slot `Annotation` system.
- `.` (dot) in select mode became an in-place replace like `1`–`7`/`0`, instead of using `activeDuration` and pushing the sequence right (which was inconsistent with every other select-mode action).

**Known limitation kept on purpose:** batch range edits (duration/pitch replace across a multi-note selection) are out of scope — a lengthening re-place can consume a neighbor that's itself selected, invalidating later selected note IDs mid-batch. Not worth the complexity for v1.

---

## post-m7-5-fixes-and-adjustments (same repo era, before the above)

Spec bumped v21→v22→v23 across this change. All 29 tasks done, 63 tests.

**Nine issues from manual M7.5 use, fixed in one pass:**
- Annotation glyphs gained bounding-rect hit targets (near-miss clicks on thin italic glyphs used to fall through to the note underneath).
- Annotation-mode Delete now re-selects whatever remains at that slot (previously left selection empty, forcing a cursor round-trip between deletes).
- `Alt+↑/↓` cycles a co-located annotation stack; canvas got `user-select: none` so `Shift+Click` range selection doesn't also paint native text selection.
- Context-menu "Collapse to multi-rest" now honors an active range selection.
- Line-break UI reframed as "toggle after bar N" (storage unchanged — still stores N+1).
- Lyrics-mode draft renders as a transient overlay even before any syllable is committed in that row (chicken-and-egg: no band exists until something's committed).
- Time-signature-change dialog (`Ctrl+Shift+K`) added, and the layout engine's beat-boundary math now honors the *effective* (not just score-level) time signature — closes a known M1 limitation.
- Tuplet keyboard flow (`Alt+2`–`Alt+7`) finally wired in — was fully specified since earlier but never built.

**Binding decision:** `Ctrl+2`–`Ctrl+7` (original plan) was rejected — Chrome/Edge treat `Ctrl+1`–`Ctrl+9` as browser-chrome tab-switching accelerators that page JS cannot `preventDefault()`. Used `Alt+2`–`Alt+7` instead. Not empirically spiked against a real multi-tab session — a documented judgment call, not a verified one. `Alt`+digit has a known minor risk on macOS (Option+digit can produce alternate characters on some layouts) — accepted, same risk class as `Ctrl+Alt+<letter>` mode entry.

**Same-day follow-up fixes (four more issues from hands-on testing):**
- Note click didn't show Note Properties — `selectedNoteId` only derived from range selection, not a plain cursor position. Fixed with a fallback to `noteAtCursor`.
- Dead-space click was a no-op — now deselects everything and shows an explicit "Nothing Selected" panel state.
- Clicking an annotation glyph did nothing despite the pointer cursor — root cause: `setPointerCapture` on every annotation pointerdown (not just drags) can retarget the browser's native `click` event away from the glyph. Fixed by having `pointerup` dispatch the click itself when the gesture didn't cross the drag threshold.
- **Tuplet input model reworked** (superseding the original coalescing design): selection is now any number of notes/rests, validated by beat-multiple + exact-division rules instead of requiring the selection to already match the tuplet's member count. No same-shape no-op is possible — `K < actual` always required at apply time (later relaxed, see below).
- **Un-tuplet redesigned twice in the same day.** First pass: delete the auto-generated rest padding, keep real notes verbatim. Turned out to silently drop or gain ticks whenever every member was real (compressed durations aren't representable at their own written value). Final fix: divide the group's total real ticks evenly across the real members and decompose each share via `decomposeToPlain` — always tick-exact, self-contained, no rebalancing of neighboring content needed. Trade-off: un-tupling no longer always restores the original note shapes exactly (may produce e.g. an eighth+sixteenth-dot pair instead of the original note) — but the total duration is always right, which is what mattered.
- Septuplets with `{actual:7, normal:6}` (the 3-beat-span variant) could never be un-tupled via `Alt+7` because the un-tuplet check compared the *pressed* ratio to the *existing* group's ratio exactly. Fixed to only require `actual` to match, then un-tuple using the group's own ratio.
- Overline rendering bug: a tuplet's primary (level-1) overline was drawn as one line across the *whole* group regardless of which members were actually subdivided. Fixed to use the same per-level contiguous-span logic as levels 2+.
- User removed the apply-time "too many notes" hard reject — over-selecting now succeeds but silently truncates extra note identities (ticks stay correct via the compressed-total math) and surfaces a non-blocking warning toast instead.
- Added a `warning` toast variant — the CSS var backing it (`--warning`/`--warning-foreground`) didn't exist in the Tailwind v4 `@theme` block, so it rendered invisible until added.

**Testing-methodology note:** live-editing source files while a dev-server tab is open can leave a stale HMR module instance behind that the mounted React tree still uses, while a *fresh* dynamic `import()` in devtools gets the new instance — so a direct store write can silently target a module nothing renders from. Always reload the page before live-store verification after a source edit.

---

## M7.5 — Mouse editing conveniences

Spec bumped v20→v21. All tasks done and manually verified.

Added the mouse-driven twin of every keyboard flow: hybrid hit-testing (`hitTest()` over `LayoutPlan` geometry, plus `data-hit` overlay attributes for thin/text-shaped elements like slur arcs and annotation glyphs — deliberately not DOM bounding-box tracking). Click/double-click/drag semantics for notes, slurs, annotations, lyrics, collapsed blocks, line-break markers, and voice-panel reordering.

**Testing gotchas worth remembering:**
- `document.querySelector('svg')` matches the *first* SVG in DOM order — a toolbar icon, not the score canvas. Cost real time chasing a phantom bug.
- Synthetic `DragEvent`/pointer sequences dispatched back-to-back in one script tick can read stale React state (e.g. `dragover` seeing `draggingPartId` still `null` before `dragstart`'s `setState` committed). Insert ~50ms gaps between dispatches when testing multi-step gestures.

**Deferred:** voice-panel drag handle is the whole row (HTML5 DnD requires `draggable` on the gesture-starting element — narrowing to just the grip icon needs a different DnD approach). Context-menu collapse only targets the single right-clicked measure (fixed in the post-m7-5-fixes-and-adjustments change above).

---

## M7 — Layout control + editing conveniences

Spec bumped v19→v20. Tasks 1–7 complete.

Added full-fidelity clipboard (copy/cut/paste with slur/annotation/lyric remapping, auto-expand to whole tuplet groups so a paste never splits one), select-all, duplicate measure, and multi-rest collapse/expand rendering for model fields that had existed unrendered since M1.

**Found during fixture testing:** copying an arbitrary sub-range of tuplet content can produce a payload whose tick length isn't evenly representable by the rest-duration ladder (e.g. 40 ticks = one sixteenth + an unrepresentable 10-tick remainder) — a data-model granularity limit shared by the whole tick engine, not paste-specific. `DEFAULT_DIVISION=120` covers eighths/sixteenths/32nds/triplets/quintuplets natively, but arbitrary ratios + sub-range copies can still land on non-representable remainders. Not fixed — measure stays editable and flagged, which is the designed behavior for incomplete measures anyway.

**Deferred:** no coalesce-to-tuplet mutation existed yet at this point (built in post-m7-5-fixes-and-adjustments) — the tuplet-reject fixture test had to hand-construct `Note` objects with `tuplet` fields directly.

---

## M6 — Multi-voice hardening

Spec bumped v17→v18 (later renamed v19). Archived 2026-07-04.

Removed the `sharedLyricsWith` model field and its `displaySettings` hook entirely — an earlier draft grouped S+A / T+B lyrics under a designated carrier part automatically. Replaced with manual carrier placement (user types lyrics under whichever part they prefer, leaves the other part's verses empty) — same printed result, none of the model/renderer complexity.

Added `addPart`/`removePart` with unbounded voice count, S/A/T/B/Dsc./V6/V7… naming, and measure-duration validation (orange border flag on incomplete measures).

**Found:** a pre-existing tick-sum bug in the demo score — Soprano/Alto measure 9 summed to 510 ticks instead of 480 because the last note was an eighth where a sixteenth was intended. Existed since M1, invisible until M6's validation flag caught it. Fixed in the post-M6 demo-score regeneration; deliberate invalid measures (Soprano M15 under-full, Alto M16 over-full) were added on purpose afterward to keep the flag exercised.

**Deferred:** part drag-and-drop reorder (built in M7.5). Voice count cap removed entirely — tall multi-part rows on one page are a pre-existing pagination concern, independent of this change.

---

## M5 — Dynamics & annotations

Spec bumped v16→v17.

`AnnotationType` dropped `"keyChange"` — key changes are a measure-boundary event (mid-measure pitch shifts are accidentals, not key changes), so they live on `Measure.keyChange`, never as an annotation. Corrected a stale CLAUDE.md claim that a `uuid()` helper existed in `lib/utils.ts` — the real id helper was always `makeId()`.

**Deferred to v2:** mouse click-to-place / drag-to-reposition (would need an `xOffset` model field — M5 repositions via arrow keys only; drag-to-reposition was later added in M7.5, still without free-pixel `xOffset`).

---

## M3 — Slur input + renderer

Reassigned octave shift from `Shift+↑/↓` to `Ctrl+↑/↓` specifically to free up `Shift+arrow` for range selection.

---

## Code-quality consolidation refactor (2026-07-05)

Behavior-preserving except one deliberate fix: `deleteMeasureAtCursor` now shifts `Score.lineBreaks` and `Annotation.measureIndex` past the deleted measure, and detaches slurs/annotations/lyric syllables referencing its notes. Previously the model went silently inconsistent — it *looked* fine because annotation-renderer resolves by `noteId` (masking the dangling reference), but annotation-mode selection, cross-row band reservation, and `lineBreaks` all read the stale index.

Also fixed a long-standing "Dsc" vs "Dsc." naming inconsistency by making `PART_NAME_DEFAULTS`/`PART_COLOR_MAP` the single source of truth.

Vitest was introduced in this change (previously no test runner existed).

---

## Post-M6 refinements (2026-07-04)

Spec bumped v18→v19. Active part now follows the cursor on every navigation key (previously only voice-panel selection and lyrics/annotation mode switches updated it). Voice color became user-editable via `Part.color` (the old name-keyed `voiceColorMap` silently broke on renamed parts).

---

## divisi-split-pitch (format 3.7)

**What:** a part can split for a beat or two (S → S1 + S2) with up to 2 extra pitches on one note, stacked in the row.

**Why `Note.divisi`, not extra `Note`s with `Note.voice`:**
- Every tick sum, slot, cursor index, delete, fill and clipboard path treats `Measure.notes` as one line. Voice-2 notes would count as extra rhythm everywhere.
- Same rhythm twice can drift apart. One note = one rhythm.
- Cost: independent rhythms later need a migration (each split pitch → its own note with the host's duration). Mechanical.

**Rejected:** "sticky" cursor line across unsplit notes. A forgotten line 2 would turn a pitch replace into a split.

**MusicXML:** a divisi note is a chord (`<chord/>`). Mapping is in spec §4.4. No export/import code yet.

---

## tenuto-articulation (2026-11-22)

Added `tenuto` to `ArticulationMark` (`Shift+T`, toolbar button between staccato and fermata, properties panel, shortcuts modal). Drawn as a short horizontal dash in Pass 4.

- **No format bump / no migration:** `articulations` was already an extensible array, so the schema enum just gained a value. Older files load unchanged. A file with `"tenuto"` opened in an older build would fail validation — accepted.
- **MusicXML:** export already wrote each mark as its own element, so `<tenuto/>` came for free. Import maps `<tenuto/>` to the mark; it was previously counted as "dropped".
- **Test impact:** `build.test.ts` used `<tenuto/>` as its example of an unsupported mark. It now uses `<strong-accent/>`.
- **Demo score:** bar 5's second note (`s3-1`) carries tenuto. Re-saved `sample/Demo Score.fonata` and `sample/musicxml/Demo Score.musicxml` by hand to match.
- **Spec:** `fonata-spec-v40.md` updated in place (shortcut table, button list, data model, MusicXML table, Pass 4, decision 7.10). Version not bumped, since this was implementation, not a spec-refinement turn.

---

## extract-divisi (2026-11-27)

**What:** voice panel ⋯ → **Extract divisi…** moves the lowest line of each split note to another part, or to a new part right under it. After a MusicXML import, a hint offers it when a part looks like two parts on one staff. Spec §3.14 and §3.19, change `openspec/changes/extract-divisi/`.

**Spec:** bumped to `fonata-spec-v41.md` (v0.41, 2026-11-27) at the user's request.

**Why it exists:** MuseScore often writes S+A (or T+B) as chords on one staff and voice. Import turns each chord into a split note, so Alto ends up stacked under Soprano. Retyping it took the user bars 1–74 by hand (`sample/I Give You Praise - Cindy Berry.fonata`).

**Decisions:**
- **Last line only, never a choice of line.** Import sorts foreign chords high → low, so the last line is the lower part. On a 3-line note, lines 1–2 stay.
- **Skip, never overwrite.** A unit (the note + its sustain dots) moves only when the target is all rests under it. This also protects bars the user already split by hand: Tenor bar 32 stays.
- **Unisons by phrase rule, checkbox on.** A shared voice writes a unison as one unsplit note. Rule: an unsplit note in a rest-to-rest phrase that has a split note is copied.
  - Measured against the hand-split bars 1–74: about 75% right (Soprano 20 right / 11 wrong / 5 missed, Bass 23 / 4 / 7). That's fewer fixes than adding about 55 unisons by hand.
  - A unison that doesn't fit isn't counted as skipped: the source keeps it, so nothing is lost. Raw import bar 90 has 16 of these, where voice 2 already sings.
- **New part named `<source> (lower)`.** The first idea was `S2`, but `Soprano voice 1` would become `Soprano voice 12`, and parsing the name isn't worth it.
- **A hint, not an import-dialog option.** The user wanted people to discover the feature. The hint names the menu path and has an Extract now button.
  - Trigger: split count only (≥ 8 and ≥ 20%). The part below only decides the target (≥ 50% silent → that part, else a new part).
- **One function for preview and apply.** `planDivisiExtraction` runs the whole extraction and returns the new score with its counts. The dialog's preview and the Extract button use the same result, so they can't disagree.
- **One tick grid for all parts.** `FINE_TICKS_PER_QUARTER` = 8 × the chord tick unit. A 32nd at this grid divides by every tuplet size, so spans compare exactly across parts with different tuplets. This replaced the per-bar `lcm` from the design draft.

**Edge handling:**
- A unit inside a tuplet takes the whole group.
- A target rest-dot right after a copied pitch becomes a rest, so it can't sustain the new note.
- Annotations and slurs on replaced target rests move to the first new note. Syllables on them are dropped.

**Tests use the demo score, not the user's files.** `sample/**` is gitignored, and the choir files are private. `DEMO_SCORE` bars 29–32 got a short Tenor + Bass stacked passage with only the important shapes:
- a dot-sustained split
- a 3-line note
- a unison
- a split held over a barline
- a solo phrase
- one split blocked by Bass

`divisi-extraction.test.ts` runs on that passage, and the full-size files were only checked by hand.

**Verified:** live at `localhost:5173` by importing `sample/musicxml/I Give You Praise - Cindy Berry.mxl` (piano voices unticked).
1. The report shows first, then the hint.
2. Extract now: 205 + 23 unisons for Soprano, then 211 + 24 for Bass, 0 skipped. No wrong-length bars.
3. One undo per extraction.
4. New part: `Bass voice 1 (lower)` lands under its source. One undo removes it.

---

## custom-print-layout → Print Finishing (2026-12-22)

Change: `openspec/changes/custom-print-layout`. Spec v0.45. File format 3.11.

- **First version: a dialog before printing, print only (v0.44).** Removed the same day. The user could not see a setting's effect while choosing it, and it broke "the canvas looks like the print".
- **Now: score settings, shown on the canvas.** Measured before deciding: the extra layout step takes at most 3.4 ms. A whole edit went from 13 to 19 ms on the demo score, and from 59 to 66 ms on a 22-page, 7-part score.
- **The real cost is movement, not speed.** Stretch rows makes notes in the edited row shift (3–14 px on average). So the section is last, closed by default, and says to leave it until the notes are done.
- **No main switch.** It existed only because the toggles defaulted to on. Each one now defaults to off.

How it is built:

- **A separate step after layout.** Options inside `computeLayout` would change row packing, so a switch could move bars to another row. A post-pass cannot.
- **Fill page height stays above the footer.** The first printout ran the last row into the watermark, which reaches about 10px into the content area.
- **Max gap 32px**, tuned on Mazmur 90 and the demo score.

---

## mid-bar-break (2026-12-22)

Change: `openspec/changes/mid-bar-break`. Spec v0.43. File format 3.11.

- **The bar stays whole.** The workaround (two short bars with `partialLength`) broke bar numbers, validation and MusicXML. So the break is stored as a position, and only the layout splits the bar.
- **Position = whole eighths.** The user asked for quarter and eighth boundaries only. An integer also survives any change of tick unit.
- **Ignored, not deleted.** A later edit can make a break illegal. Deleting it would lose intent silently, and undo would not be the only way back.
- **Measure widths are split, not recomputed.** Both pieces reuse the slot positions of the whole bar.
- **One per bar.** No real score needed two.

Added after the first review:

- **Rests are split, held notes only on request.** The first version refused both with "A note in S runs across that point". The user could not tell what to do, and an empty part's quarter rest blocked every eighth break. Cutting a rest changes nothing musically. Cutting a note changes how it is written, so the toast asks first.

---

## Framework note: Next.js → Vite (M1, 2026)

The UI prototype scaffold used Next.js 16.2 to generate the baseline UI, but a pure client-side app doesn't need SSR — Vite was chosen for smaller bundle size and to avoid SSR concepts leaking into editor code. Migration was done early (M1) while the cost was still low.

---

## Spec-level resolved decisions (from spec §7 Open Questions)

Condensed from the product spec's "Open Questions" section — kept here so the spec itself can stay terse. All resolved, all still in effect:

- **Tuplet binding:** `Alt+2`–`Alt+7`, not `Ctrl+2`–`Ctrl+7` — see the post-m7-5-fixes-and-adjustments entry above for the browser-chrome reason.
- **PDF rendering:** Browser Print API + print CSS for v1; SVG renderer kept decoupled from the print mechanism so a real PDF library (jsPDF/Puppeteer) can be dropped in for v2 without restructuring.
- **Font:** EB Garamond (Google Fonts, open-source) as default; Cambria Math as a system fallback for offline use. Chosen for being free, open, and closest to the printed not-angka aesthetic.
- **MusicXML round-trip:** all core music data maps to standard MusicXML 4.0. Only two things need a custom extension: voice label names, and layout mode (A/B) — neither has a MusicXML equivalent.
- **Duration shortcut scheme:** switched from denominator-based (`Shift+4`=quarter, `Shift+8`=eighth) to sequential (`Shift+1`=whole…`Shift+6`=32nd) because the denominator scheme didn't scale to 32nds cleanly.
- **Half/whole rests:** expand to a sequence of quarter rests (e.g. half rest = `0 0`) rather than any dot-based representation — rests never carry dots in this data model.
- **MusicXML dot collapse:** single-dot-max on export; anything needing 2+ dots (e.g. double-dotted) exports as a tied chain instead, because double-dotted notation is inconsistently rendered by downstream tools while tied notes are universally portable. Tuplet members are the one exception — they preserve `duration: "half"/"whole"` verbatim, since MusicXML supports them natively on tuplets.
- **Pre-armed accidental/articulation entry state:** removed entirely (see select-mode-editing-and-layout-fixes above) — this used to be spec'd as `EditorState.activeAccidental`/`activeArticulations` before it was found to create the toolbar/keyboard divergence bug.
- **Slur storage:** canonical model is `Score.slurs: Slur[]`, not per-note slur flags (the UI prototype's `slurStart`/`slurEnd`/`slurPosition` fields were demo-only, never carried into M3).
- **Line-break storage:** canonical model is `Score.lineBreaks: number[]`, not a per-measure `lineBreakAfter` flag (also prototype-only).
- **DisplaySettings split:** font/spacing/margins live in `Score.displaySettings` (per-score, persisted, affects print); zoom lives in `UserViewState` in localStorage only (per-user view state, not part of the file).

---

## Past mistakes — see CLAUDE.md

The day-to-day "don't re-trip on this" list lives in `CLAUDE.md` under **Past Mistakes to Avoid**, since it's useful every session, not just when digging into history. Two extra ones only relevant here (archived-spec drift, not an active gotcha):

- **Archived spec/code interface drift** (`overline-algorithm/spec.md` vs `note-renderer.tsx`) — several field names diverged over time (`width`→`slotWidth`, `y`→`topY`, etc.) and were never reconciled. When writing new delta specs touching these interfaces, match the **code's** field names, not the archived spec's.
- **Stale abbreviations in one archived spec** (`openspec/specs/score-renderer/spec.md` still says `nl.x`, `nl.y`). Known, not cleaned up — don't copy the abbreviated names into new work.
