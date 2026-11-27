# Exploration: Extract Divisi
Status: Concluded — moving to proposal (`extract-divisi`)
Last updated: 2026-11-27

## What We're Exploring

A one-shot command that moves the **last voice line** (lowest split pitch) of every split note in one part into another part.

- Real use case: a MuseScore MusicXML file where women share one staff/voice (S+A) and men share one (T+B).
- On import, `<chord/>` notes become `Note.divisi` (foreign chords sort high → low), so Alto lives on Soprano's line 2 and Bass on Tenor's line 2.
- The user split bars 1–74 by hand. Bars 75–106 still need it.

## Context Gathered

### Data model

- `Note.divisi?: DivisiPitch[]` — `[0]` = voice line 2, `[1]` = voice line 3. Only on `type: "note"`. `DivisiPitch = { degree, octave, accidental }`. No rhythm of its own: duration, tuplet, tie, slurs, articulations, lyrics all come from the host note.
- Sustain is a separate `type: "dot"` note. A dot after a split host sustains every line. So one "pitch event" = host note + its following dots (can cross a barline).
- Existing edits: `src/model/mutations/divisi.ts` (`setDivisiPitch`, `updateDivisiPitch`, `removeDivisiLine`) — all cursor-based, one note at a time. `removeDivisiLine` already does "lower lines move up, field deleted when empty".
- Import: `src/io/musicxml/import/rhythm.ts` builds divisi from `<chord/>`. Line order for foreign files is high → low, so **last line = lowest pitch** = the lower part (Alto / Bass).

### Sample: `sample/I Give You Praise - Cindy Berry.fonata` (106 bars)

| Part | Notes with 2 lines | Notes with 3 lines | Bars with divisi |
|---|---|---|---|
| S | 61 | 13 | 75–106 (27 bars) |
| A | 1 | 0 | 98 |
| T | 83 | 0 | 32, 75–106 (31 bars) |
| B | 1 | 0 | 94 |

Shapes seen in the file:

- **Bar 75–77:** S and T fully split, A and B are all quarter rests. Split rhythm uses dots (`6_[4_]/q ./8 6_[4_]/8`) while the target rests are plain `0/q 0/q 0/q 0/q` — the target's rest *division* differs from the source rhythm.
- **Bar 90:** A already has notes on beats 1–3 and a rest on beat 4. S splits only on beat 4 (two eighths). The split fits inside A's quarter rest.
- **Bar 94:** B already has its own notes (the user moved T → B differently there). S → A: A is empty.
- **Bar 98:** S starts with `./q ./q` — sustain dots continuing a note from bar 97, so an event can cross a barline. A already has `5[3]` there (user edits mid-way).
- **Bar 32:** T has one leftover split (`3[5_]`) inside the hand-done range; B already has a note there. The "target not empty → skip" rule would protect it automatically.

### UI surface

- Voice panel ⋯ menu (`components/editor/voice-panel.tsx` ~L274–308): Rename, two hide toggles, Remove. Easy place for one more item that opens a dialog.
- Import dialog (`components/editor/musicxml-import-dialog.tsx`): one row per candidate (part/staff/voice) with include, name, octave shift.
- Spec: divisi is spec §2.6 / §4.3 in `fonata-spec-v40.md`; MusicXML mapping row at ~L1337.

## Open Questions

None blocking. Proposed defaults for minor points are in Decisions 7–10; revisit during design review if wanted.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Which line is extracted? | Always the **last** line of each note (line 2 on 2-line notes, line 3 on 3-line notes). Earlier lines stay on the source. | User's rule. Import sorts high → low, so last = lowest = lower part. |
| 2 | Where does it land? | Target part's main pitch (line 1), not as a divisi on the target. | User: "paste as 1st divisi". |
| 3 | What if the target isn't free? | Skip that event (host + sustain dots, all-or-nothing, may cross a barline), leave it on the source untouched. | User's rule. Also protects the hand-split bars 1–74 (e.g. T bar 32). |
| 4 | Primary entry point | Voice panel ⋯ menu → "Extract divisi…" dialog. | Confirmed by user. Real case is post-import with partial manual work. |
| 5 | Copy rules | Copy pitch, duration, tuplet, sustain dots, articulations. Tie only when the next event is also moved with the same pitch. Never slurs or lyrics. | Confirmed by user ("don't copy lyrics"). |
| 6 | Import-time discoverability | No import-dialog option. Instead, after an import, detect the pattern and show a hint dialog that names the menu path **and** has a button that opens the Extract divisi dialog pre-filled (S → A, T → B). | User's idea (tell users the feature exists). A button saves the hunt; the path text teaches the menu for next time. |
| 7 | Detection heuristic | **Relaxed (user):** a part is a candidate on split count alone: ≥ 8 split notes **and** ≥ 20% of its notes. The part below no longer decides *whether* to hint, only *where to*. Thresholds are named constants. | User: "too many divisi is already a candidate." Cindy Berry: S 74/268 = 28%, T 83/267 = 31%. |
| 7b | Target for a candidate | **Mix (user choice):** the part directly below if it is all rests under ≥ 50% of the split notes, else a **new part** inserted right after the source (i+1). The same rule picks the dialog's default target. | Uses an empty Alto/Bass when there is one, otherwise makes a home. |
| 7c | New part naming | Source name + ` (lower)` (`S` → `S (lower)`, then `(lower 2)`… if taken). Source name never parsed or changed. Copies color, visibility and hide settings. All rests, no lyrics. One undo step with the extraction. | Was `S2`. The user rejected it after the raw import showed `Soprano voice 1` → `Soprano voice 12`, and parsing is too costly. `(lower)` is short and says what the part holds. |
| 7e | Unsplit notes in split passages | "Copy unison notes" checkbox, on by default. An unsplit note in a rest-to-rest phrase with any split note is copied to the target. The source keeps it. | Raw import bar 32 `2[5_] 1[5_] 0 5_ 1[5_]`: the lone `5_` is a unison. Checked against hand-split bars 1–74, it is about 75% right (S 20 right / 11 wrong / 5 missed, B 23 / 4 / 7). |
| 7f | Test files | Freshly imported: `sample/I Give You Praise (raw import result).fonata` (parts `Soprano voice 1/2`, `Bass voice 1/2`, splits from bar 14). The voice-2 parts are the right default targets: 205 and 211 units fit, 0 skipped. | User-provided. |
| 7d | Dialog target picker | "New part (S2)" first, then every existing part. | User: an option without picking an existing target. |
| 8 | Hint timing (proposed default) | Only after File → Import MusicXML, never on Open. If the conversion report also shows, the hint shows after the report closes (no stacked dialogs). | Avoid nagging on every open. |
| 9 | Scope (proposed default) | Whole part by default. "Selected bars only" when a range selection exists. | Lets the user redo a stretch without touching hand-split bars. |
| 10 | Feedback (proposed default) | Live preview counts in the dialog (moved / skipped + first skipped bars), then a toast after apply. One undo step. | Matches the conversion-report "first 5 bars" style without another dialog. |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| "Free slot" must be a **tick span** (host + sustain dots), not one note index — target rests are divided differently from the source rhythm (bar 75). Needs span-based rewrite of the target measure. | High | Understood, design pending |
| Events crossing a barline (bar 98 leading dots) — must check and write both measures, all-or-nothing. | Medium | Open |
| Ties: host tie means all lines tie. Copying the tie to the target is only right if the next event is also extracted with the same pitch. | Medium | Open |
| Lyrics live on host note ids. Target gets new ids, so lyrics don't follow unless copied explicitly. | Medium | Open (copy rule question) |
| Tuplets: target span must accept a tuplet group as a whole; a split inside a tuplet that only partly fits must be skipped as a group. | Medium | Open |
| Source and target with different octave shift / range — Fonata octaves are key-relative and score-wide, so no conversion needed. | Low | Believed fine |
| Single undo step — must be one store `set` so zundo sees one change. | Low | Standard pattern |

## Next Steps

- Proposal written and validated: change `extract-divisi` (revised for relaxed detection + New part target). Next: review, then `/opsx:apply`. Contents: (pure plan + apply mutation in `src/model/mutations/divisi.ts`, `ExtractDivisiDialog`, voice-panel menu item, post-import detector + hint dialog in `App.tsx` after `ConversionReportDialog`, spec entry).
