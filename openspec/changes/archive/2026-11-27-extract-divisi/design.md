# Design: Extract Divisi

## Context

See proposal.md for why. Requirements are in `specs/divisi/spec.md` and `specs/musicxml-import/spec.md`.

What the code gives us today:

- `Note.divisi` is a host-owned pitch list. Rhythm, tie, slurs, articulations and lyrics are on the host.
- The existing divisi mutations in `src/model/mutations/divisi.ts` are cursor-based and edit one note.
- A sustain is its own `type: "dot"` note, so one musical event spans several `Note`s and can cross a barline.
- Each measure has its own layout division: `lcm(120, tuplet actuals)` from `computeDivision`. Source and target bars can differ when only one of them has a tuplet.
- `buildTieTargets(score)` already maps a tied note to its next non-dot note, across barlines.
- `greedyFill`, `splitRunAtBeats` and `makeRest`/`makeDot` already build beat-aware rest runs (shared by typing and import).
- Undo is zundo over the store. One `set()` makes one undo step.
- The import path in `App.tsx` already holds `importReport` state and shows `ConversionReportDialog` after a build.

## Goals / Non-Goals

**Goals:**

- One pure function computes the full plan. The dialog preview and the apply step both use it, so the preview can never disagree with the result.
- Tick-based free-slot check that works when source and target rests or divisions differ.
- No change to the file format or the renderer.

**Non-Goals:**

- No generic "move notes between parts" engine. This handles extraction to rests only.
- No merging of target rests outside the touched span. Rest runs the unit doesn't touch keep their exact notes and ids.

## Decisions

### D1 — One function: the preview is the apply (as built)

`planDivisiExtraction(score, { sourcePartId, target, measureRange?, copyUnisons })` runs the whole extraction and returns:

- `score`: the new score, or the input object when nothing moved (no new part created either)
- `splitCount`, `unisonCount`, `skippedCount`, `skippedBars` (first 5), `targetPartId`, `targetName`

The dialog renders the counts, and Extract hands that same `score` to `setScore`. The dialog is modal and the score can't change underneath it, so preview and result are always identical.

- **Changed from the draft:** the draft had two functions (plan + apply). Running the real extraction for the preview proved cheap (under 50 ms on 106 bars), and it removes any chance of the two drifting.
- **No store action:** App calls the mutation and `setScore`, like `addPart` does. One `set()` = one undo step.

### D2 — One tick grid for every part (as built)

All spans are absolute ticks on `FINE_TICKS_PER_QUARTER` = 8 × `CHORD_TICKS_PER_QUARTER`. A 32nd note at this grid is `CHORD_TICKS_PER_QUARTER` ticks, which every tuplet size divides. Spans compare exactly across parts and bars.

Bar starts come from expected bar lengths, so parts stay aligned even next to a wrong-length bar.

- **Changed from the draft:** the draft used `lcm(sourceDivision, targetDivision)` per bar. A global grid is simpler and handles units that cross barlines.
- After writing, each bar's layout division is whatever `computeDivision` gives for its new notes. Nothing stores ticks.

### D3 — Free-slot check

A target note is **rest-like** when it is a rest, or a dot whose run head (the nearest earlier non-dot in that part, crossing barlines) is a rest.

A unit fits when every target note overlapping any of its spans is rest-like. Two more conditions:

- No span edge may fall inside a target tuplet group. Re-dividing a tuplet rest is out of scope, so the unit is skipped.
- A span that starts inside a source tuplet must cover the whole tuplet group in the target. Units within one source tuplet group are therefore decided together.

Units are planned in source order on the original score. Two units never overlap in time within one part, so planning against the original target is equivalent to planning sequentially.

### D4 — Rewriting the target span

Per touched target measure:

1. Find the overlapped target notes. Their combined range is `[a, b)`, which contains the span `[s, e)`.
2. Replace them with:
   - rest fill for `[a, s)`
   - the copied source notes for `[s, e)`
   - rest fill for `[e, b)`
3. Build the rest fill with the same beat-aware helper typing uses (`splitRunAtBeats`/`greedyFill` over `makeRest`). That keeps the §4.4.1 rest form, so the result looks the same as if the user had typed it.
4. Copied notes get fresh ids from `makeId()`, with `divisi` absent, `voice: 1` and articulations copied.

Notes outside `[a, b)` keep their objects and ids, so lyrics and slurs anchored to other target notes are untouched.

### D5 — Source side

Remove only the last `divisi` entry of the host. Delete the field when it empties, the same as `removeDivisiLine`. Dots and every other host field stay untouched.

### D6 — Ties

After planning, set `tied: true` on a moved note only when all of these hold:

- the source host is tied
- `buildTieTargets` gives its target host
- that host's unit also fits
- its moved pitch is equal (degree, octave, accidental)

Otherwise set `tied: false`.

### D6b — Unison units (Copy unison notes)

**Why.** Shared-voice imports write a unison as one unsplit note. In the raw import, bar 32 has `2[5_] 1[5_] 0 5_ 1[5_]`, and the lone `5_` belongs to both parts.

**The rule.**

1. Walk the source part once and cut it into phrases at every rest. A phrase may cross barlines.
2. A phrase with at least one split note (in scope) marks its unsplit notes as **unison units**.
3. Unison units take the same path as split units: span with dots (D2), fit check (D3), target rewrite (D4), tie rule (D6). The moved pitch is the host's own pitch.
4. The source side (D5) does nothing for unison units.

The plan tags each unit `kind: "split" | "unison"`, so the preview counts them apart.

**How good is it?** Against the hand-split bars 1–74, the phrase rule gets about 75% of unsplit notes right:

| Part | Right: unison copied | Wrong: copied, but the user had a rest | Missed: solo phrase, but the user had a unison |
|---|---|---|---|
| Soprano | 20 | 11 | 5 |
| Bass | 23 | 4 | 7 |

The user fixes the rest by hand, which is fewer edits than adding about 55 unisons. That's why the box is checked by default.

- **Alternative:** copy every unsplit note. Rejected: solo passages (Bass bar 13) would fill the target with notes the user then deletes.

### D7 — Target is a part id or "new"

The extraction target is `{ kind: "part", partId } | { kind: "new" }`.

For `"new"`, `applyDivisiExtraction` first inserts the new part, then runs the same plan and apply against it, all inside the one pure call. The store still makes one `set()`, so undo removes the part and restores the source together.

- **Inserting.** Add `insertPartAt(score, index, template)` to `src/model/mutations/parts.ts`. It reuses `addPart`'s body: `makeId`, rests via `createMeasure(expectedMeasureLength(...))`, empty `lyricLines`. `addPart` becomes `insertPartAt` at the end, so the two can't drift.
- **Naming.** `${source.name} (lower)`, then `(lower 2)`, `(lower 3)`, … until free, compared trimmed and case-insensitive. The suffix word is a named constant.
  - The source name is never parsed. That avoids `Soprano voice 1` turning into `Soprano voice 12`.
  - The word says what the part holds: the lowest voice line.
- **Copied from the source:** color, `visible`, `hideEmptyVerses` and `hideWhenEmpty`.
- **Planning.** A plan against `"new"` needs no target: every unit fits by definition. The tuplet-edge rule can't fire because the new part has plain rests in the §3.1 form.
- **Alternative:** create the part in the dialog, then extract. Rejected: it gives two undo steps, and a cancelled dialog would leave an empty part.

### D8 — Detector and default target share one rule

`suggestDivisiTarget(score, sourcePartId)` sits in `src/model/accessors`. It returns the part below when that part is rest-like (D3) under at least `DIVISI_FREE_RATIO_FOR_EXISTING = 0.5` of the source's split notes. Otherwise it returns `{ kind: "new" }`. The dialog's default target and the hint both call it, so they always agree.

`detectDivisiSplitCandidates(score)` returns `{ sourcePartId, target }[]` for every part meeting both of these:

- `DIVISI_HINT_MIN_SPLIT_NOTES = 8`
- `DIVISI_HINT_MIN_SPLIT_RATIO = 0.2`

Thresholds are named constants (magic-number rule). It runs only on the import path, on the built score.

### D9 — Dialog sequencing in App

`App.tsx` holds `pendingDivisiHint: Candidate[] | null`, set on import, and `extractDivisiQueue: Candidate[]`.

- If `importReport` is non-null, the hint renders only once the report closes.
- Extract now moves the candidates into the queue. The dialog shows the queue head. Closing it, confirmed or not, pops the head.
- Candidates point at parts by id, so a part inserted by an earlier candidate doesn't shift later ones.
- The voice-panel menu pushes a single entry with `suggestDivisiTarget` as its target.

One dialog component, two openers.

- **Alternative:** a toast with an action button. Rejected: the user wants the menu path explained, and a toast is too short-lived for that.

## Risks / Trade-offs

- [The target span lands inside a target tuplet rest group] → The unit is skipped and the skipped count reports it. Accepted for v1, since import produces tuplet rests rarely.
- [A dot run head search crossing many bars is slow on huge scores] → It is linear per part. Compute run heads once per plan.
- [The relaxed detector flags scores with deliberate long divisi, e.g. a genuine S1/S2 passage] → The hint only suggests. Nothing changes until the user confirms in the dialog.
- [Stale preview if the score changes while the dialog is open] → The dialog is modal and the apply step replans (D1).
- [The existing-part suggestion only looks at the part directly below] → Covers S/A and T/B order. Otherwise it falls back to New part, and the user can still pick any part in the dialog.
- [The `(lower)` name is a placeholder] → Naming lives in one helper with the suffix as a constant, so it is a one-line change later.
- [The unison phrase rule is about 75% accurate (D6b)] → It is a checkbox, the preview shows its count, and one undo reverts it.
- [The raw import's parts are MusicXML voices (`Soprano voice 1` and `2`), not S/A/T/B] → No special case is needed. Voice 2 sits right under voice 1 and is rests where voice 1 splits, so the default target is right: 205 and 211 units fit, 0 skipped.

## Migration Plan

None. No format change. Old files work unchanged.
