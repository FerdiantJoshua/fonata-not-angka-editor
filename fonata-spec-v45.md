# Fonata — Product Specification

**Version:** 0.45  
**Status:** Draft — under review  
**Last updated:** 2026-12-22

---

## Table of Contents

1. [Overview](#1-overview)
2. [Not Angka Notation — Visual Conventions](#2-not-angka-notation--visual-conventions)
3. [Feature Specification (v1)](#3-feature-specification-v1)
4. [Technical Architecture](#4-technical-architecture)
5. [UI Layout](#5-ui-layout)
6. [Out of Scope](#6-out-of-scope)
7. [Open Questions](#7-open-questions)
8. [Build Milestones](#8-build-milestones)

---

## 1. Overview

> **Product name (v33).** The app is called **Fonata**. Every user-facing string uses that name: the browser tab title, the top-bar wordmark, the footer watermark, and the saved-file extension.
>
> - "Not angka" in this spec still means the notation system itself, not the product.
> - Internal identifiers keep their old names for now: the repository/folder name, the `package.json` name, the `.notangka` format name and its envelope discriminator `format: "notangka"`, and the localStorage keys. Renaming those is a separate, deliberate step.

### 1.1 Problem Statement

Not angka (solmisasi) is the dominant music notation system used in Indonesian choral, school, and folk music contexts. Despite its widespread use, there is no adequate digital tool to write it:

- **Parnumation (Word macro):** functional but extremely tedious, slow, error-prone, and requires Microsoft Word.
- **LilyPond + solmisasi-lily:** produces high-quality output but requires coding knowledge and significant cognitive overhead.
- **Solmisasi Android app:** unmaintained, Android-only, ugly UI, no MusicXML support.
- **JianPu editors (Chinese market):** closest in spirit, but Mac/iOS-only, expensive, and not adapted to Indonesian conventions.
- **MuseScore Jianpu plugin:** overlays numbers on top of staff notation — not a native not angka experience.

No existing tool offers a keyboard-first, native not angka editing experience in a maintained, cross-platform web app with MusicXML interoperability.

### 1.2 Visual Reference

The target output quality is based on scores produced with Parnumation + Microsoft Word (reference images provided). The app must match or exceed this quality, with specific improvements:

- **Slur curves:** smoother and better proportioned (Parnumation's slurs are thick and angular).
- **Vertical spacing:** sufficient room above each voice row for dynamics and key-change annotations.
- **Duration overlines:** clean, consistent weight, properly grouped by beat.
- **Overall:** print-ready output without any manual adjustment.

### 1.3 Target Users

| User type | Primary workflow | Key needs |
|---|---|---|
| Choir director / music teacher | Transcribing or creating scores to distribute to singers | Fast input, clean printable output, SATB layout, lyrics |
| Arranger / composer | Creating multi-voice arrangements from scratch | Fluid editing, voice management, MusicXML export |
| Music student / hobbyist | Writing simple melodies or studying existing scores | Low barrier to entry, playback, single-voice simplicity |

### 1.4 Design Principles

1. **Not angka first.** The mental model is always numbers (1–7), never staff positions. Staff notation is never shown to the user.
2. **Keyboard-first.** Every note-entry action has a keyboard shortcut. Mouse is optional, never required for note entry.
3. **What you see is what you print.** The canvas is a live preview of the PDF output.
4. **Automatic layout.** The app handles line breaks, measure spacing, voice alignment, and overline grouping. The user never places anything manually except where they explicitly want to override.
5. **Interoperable.** MusicXML is the interchange format. All data round-trips cleanly to/from MusicXML — no proprietary extensions needed for core music data.
6. **No account required.** Works offline. Auto-saves to localStorage. Files saved to disk.

---

## 2. Not Angka Notation — Visual Conventions

This section defines every visual element the renderer must produce, derived from the reference scores. These are the ground truth for rendering decisions.

### 2.1 Pitch

| Element | Visual convention |
|---|---|
| Scale degrees | Numerals 1–7 in upright roman style. Consistent size. |
| Rest | `0` (zero), same size as note numerals. |
| Octave above | Small dot above the numeral. Stack dots for multiple octaves up. |
| Octave below | Small dot below the numeral. Stack dots for multiple octaves down. |
| Sharp | A `/` (forward slash) line drawn over the numeral — the note appears visually "crossed". |
| Flat | A `\` (backslash) line drawn over the numeral — the note appears visually "crossed" in the other direction. |
| Natural | `♮` symbol drawn to the right of the numeral, baseline-aligned. A reminder only: it never changes pitch. Accidentals do not carry through a bar, so each note's pitch comes from its own mark. |

### 2.2 Duration — Overlines

Duration is indicated by **overlines** (lines drawn above the numeral). This matches the reference scores and is the correct Indonesian not angka convention.

In not angka, **there is no half-note or whole-note glyph**. Those musical durations are written by extending a quarter note with one or more dot notes. A half note is rendered `1 .` (quarter followed by one quarter-duration dot), and a whole note is rendered `1 . . .` (quarter followed by three quarter-duration dots). At the **data model**, this means non-tuplet notes use only quarter-or-shorter durations (`quarter`, `eighth`, `sixteenth`, `thirtysecond`), and half/whole musical durations are stored as quarter-plus-dots runs.

The `Duration` type as a whole keeps all six values (`whole`, `half`, `quarter`, `eighth`, `sixteenth`, `thirtysecond`), but `whole` and `half` are **only valid on tuplet members** (notes with `Note.tuplet !== null`). This carve-out is required to preserve MusicXML round-trip for tuplets like a half-note triplet (3 half-notes in the time of 2). The renderer treats `whole` and `half` durations visually the same as a quarter — there is no separate glyph; only the tuplet bracket above the group conveys the duration relationship. See §3.4 for editor input handling, §3.5 for tuplets, §4.3 for the data-model invariant, and §4.4.1 for MusicXML round-trip.

| Duration | Visual convention | Where it can appear in the data model |
|---|---|---|
| Quarter note | Numeral with no line. The default and largest atomic duration. Occupies one beat in simple meters. | Anywhere |
| Eighth note | Numeral with **one overline**. | Anywhere |
| Sixteenth note | Numeral with **two overlines** stacked above. | Anywhere |
| 32nd note | Numeral with **three overlines** stacked above. | Anywhere |
| `half` | Renders identically to a quarter (numeral, no overline, no special glyph). The only signal that the underlying duration is half is the surrounding tuplet bracket. | **Only on tuplet members** (`Note.tuplet !== null`). Forbidden on non-tuplet notes — non-tuplet half durations are stored as `[note quarter, dot quarter]`. |
| `whole` | Renders identically to a quarter (numeral, no overline, no special glyph). The tuplet bracket conveys duration. | **Only on tuplet members**. Forbidden on non-tuplet notes — non-tuplet whole durations are stored as `[note quarter, 3× dot quarter]`. |
| Dot note | A small dot rendered in its own horizontal slot. Stored as a `type: "dot"` Note — an **independent note** with its own `duration` field. The dot extends the preceding note by exactly the dot's own duration; there is no formula tying the dot's duration to the preceding note. The data model has no "dotted note" concept — `[note quarter, dot eighth]` is just two notes. The MusicXML serializer is the only layer that recognizes the standard "dotted note" shape (see §4.4). The dot circle occupies its own TickSlot proportional to its musical duration. Multiple consecutive dots are valid (e.g., a double-dotted note is `[note, dot, dot]`). | Anywhere a dot is allowed by validation (after a non-rest preceding element). Dot's `duration` is restricted to quarter-or-shorter (same restriction as non-tuplet notes). |
| Half note (musical concept, non-tuplet) | Written as `1 .` — a quarter numeral followed by a single dot whose `duration` is `quarter`. There is no half-note glyph; it is stored as a `[note quarter, dot quarter]` run. | n/a — derived shape, not a primitive |
| Whole note (musical concept, non-tuplet) | Written as `1 . . .` — a quarter numeral followed by three dots, each with `duration: "quarter"`. Stored as a `[note quarter, dot quarter, dot quarter, dot quarter]` run. | n/a — derived shape, not a primitive |

#### 2.2.1 Beam Grouping Algorithm

Consecutive overlined notes are visually grouped by **beat boundary** into beam groups. Each beat gets its own continuous overline segment. A new beam group starts at each beat.

- In **4/4**, eight eighth notes form **four pairs** of beams (beats 1+2+3+4), not one continuous overline.
- In **3/4**, six eighth notes form **three pairs**.
- In **6/8**, six eighth notes form **two groups of three**.

Mixed durations within a beat (e.g. dotted eighth + sixteenth) use **partial secondary overlines**: the full-beat primary overline spans both notes; the secondary overline (for the sixteenth) is shorter, covering only the sixteenth note. This matches the reference score patterns exactly.

> **Dedicated algorithm spec needed.** The beam grouping logic is a core rendering challenge and must be specified in detail before implementation. See [Open Questions §7.6](#76-overline-rendering-for-mixed-durations).

#### 2.2.2 Tied Notes

A **tie** connects two notes of the same pitch, indicating the second is not re-attacked — the duration is simply extended. Rendered as a thin curved arc between the two noteheads, spanning across a barline or within a measure.

- Ties are stored in the data model as `tied: true` on the first note.
- **A tie skips the tied note's own dots (v35).** The arc runs from the tied note to the next note of the same voice that is not a `type:"dot"` — `5 . . ‿ 5` ties the first 5 to the second, across barlines if the dots run past one. A rest (or the end of the part) before any note means the tie draws nothing. One resolver, `buildTieTargets` (model accessors), serves the renderer and the row-height budget.
- **A tie sits where a below slur sits (v35).** Same anchor and same arc shape (`buildArcPath`, direction `below`).
- **The anchor hugs the numeral (v36):** `SLUR_ANCHOR_GAP` (2px) under the baseline, or under the below-octave dots when there are any (`belowArcAnchorOffset`). Numerals have no descenders, so this keeps the narrow gap ties always had. v35's anchor sat a whole descender + clearance lower, which read as detached. A tie and a below slur over the same notes therefore draw at the same height. A tie crossing a row break draws two half domes, like a slur.
- In MusicXML: `<tie type="start"/>` on the first note, `<tie type="stop"/>` on the second, with matching `<tied>` in `<notations>`.

### 2.3 Slur

A slur connects a sequence of two or more notes, indicating legato (smooth, connected) performance. Unlike a tie, both notes are fully attacked.

- Rendered as a thin, smooth Bézier arc spanning from the first to the last note of the slurred group.
- Arc drawn **above** the notes by default, or **below** when `Slur.direction` is `"below"` — flipped from the properties panel (click the arc, `panelMode: "slur"`) or the `x` key. Below mirrors all three geometries: same-row, row-split start/end, and interior rows.
- **Endpoints lean inward**: start attaches to the **right** edge of the first note's numeral, end to the **left** edge of the last, instead of the numeral centres — reads as attached beside the noteheads. Falls back to centres if that would collapse or invert the span.
- **Arc clearance is computed over every note in the span**, not just the two endpoints, so an interior note with more overlines (or, below, a deeper octave-dot stack) can't punch through the arc.
- **Row-crossing slurs are drawn as half slurs.** Each piece is the first half of a normal arc, so it is open and flat at the row edge. No hook, no curl.
  - The note end keeps the same start tangent as an in-row arc.
  - The open end sits at the arc's top (or bottom, for `below`) and ends horizontal.
  - A piece is never narrower than `SPLIT_SEGMENT_MIN_WIDTH` (24px). If the note is closer to the edge than that, the open end moves out past the content edge.
  - Each piece clears every note it passes over, like an in-row arc. Interior rows of a 3+ row span do the same over their whole row.
- Slur arcs must be **thinner and smoother** than Parnumation's output.
- **Below-note arcs reserve room (v35, sized per note v36).** A part with a tie or a `below` slur in (or through) a row is made deep enough under its notes for the deepest possible arc: anchor offset (per note, octave dots included) + deepest dip (`ARC_HEIGHT_MAX / 2` + stroke, `BELOW_ARC_DIP_H`) + 2px gap. The lyric band starts below that, so an arc never touches the lyrics.
- **Above-note arcs still reserve no row height.** An `above` slur can rise into the band above it. Accepted limitation (see §6).
- In MusicXML: `<slur type="start" number="1"/>` on the first note's `<notations>`, `<slur type="stop" number="1"/>` on the last note's `<notations>`. Multiple simultaneous slurs use different `number` attributes. `"below"` maps to `placement="below"`.
- Bézier control points are computed by the renderer — not stored in the data model. MusicXML export does not write them (no `bezier-x`/`bezier-y`).

### 2.4 Score Structure

| Element | Visual convention |
|---|---|
| Barline | Vertical bar `\|` separating measures. Spans all voice rows. `Score.measureProperties[i].barlineEnd` (v31): `"normal" \| "double" \| "final" \| "heavy" \| "double-heavy"`. |
| Double barline | `\|\|` at section boundaries (`barlineEnd: "double"`). |
| Final barline | Thin + thick bar at the very end (`barlineEnd: "final"`). |
| Heavy barline | A single thick bar (`barlineEnd: "heavy"`), and thick+thick (`barlineEnd: "double-heavy"`) — added v31 alongside the repeat rework below. |
| Repeat start | `\|:` opening a repeated section. **v31:** a boolean, `Score.measureProperties[i].repeatStart`, opening at that measure's **left** edge — not a `barlineEnd` value (see §4.3). Replaces the pre-v31 `repeatOpen` barline value, which rendered at the wrong edge and had no write path. |
| Repeat end | `:\|` closing a repeated section. **v31:** `Score.measureProperties[i].repeatEnd`, closing at that measure's **right** edge. Replaces `repeatClose`. May carry `repetitionCount: number \| null` — see next row. |
| Repetition count | `3x` (or any count) drawn above a `repeatEnd` mark, stating how many times the passage plays. `null` = the conventional two passes, no label. Independent of any volta — a plain repeat can be `3x` with no bracket at all. |
| Repeat start + end at a shared boundary | Renders as one combined back-to-back mark (`:‖:`), not two overlapping glyphs. Split by a row break into a closing mark ending one row and an opening mark starting the next. |
| Pickup bar (anacrusis) | A short first bar numbered **0**, balanced by a short closing bar. Each bar carries its own expected length: `Score.measureProperties[i].partialLength` (§4.3).<br>**Set it:** measure properties panel → "Partial bar" switch + beat count. Matching the first and last bar is the user's job.<br>**What happens:** that bar's rests are resized in every part, so the bar stays valid. Rests are added/dropped at the bar's **end**; bar 0 works from its **start** (pickup notes sit at its end). A note, dot or tuplet in the way rejects the change with a toast.<br>**Pickup = bar 0 has a non-null `partialLength`.** Two side effects: numbering starts at 0 (§3.12); bar 0 doesn't count toward `measuresPerRow` (4 per row → row 0 holds bars 0–4, next row starts at bar 5). A partial length on any other bar only changes what that bar is validated against.<br>**Beats** count from the bar's **end**, so beaming and beat-crossing line up with the bar it leads into. A note never runs past its own bar's end.<br>**Overline:** a lone note in a beam group (e.g. an eighth at a pickup's edge) still draws one.<br>**Bar still flagged?** `Ctrl+Alt+Shift+Delete` / `Insert` (§3.8) remove/insert a note or rest. |
| Mid-bar break | A line or page break **inside** a bar, so a phrase can start a new row mid-bar. The bar stays one bar. See §3.13. |
| Volta (1st/2nd ending) | A bracket over one or more measures, open at the top, hooked downward at both ends, with editable text (`1.`, `2.`, `1., 3.`, etc.) above it. `Score.voltas: Volta[]` — a score-level span, like slurs and annotations, not a per-measure flag (§4.3). Voltas never overlap. A range crossing a row/page break splits into one bracket segment per row, text on the first segment only. |
| Time signature | Fraction (e.g. `4/4`, `3/4`, `6/8`) at score start; repeated inline when a time change occurs (e.g. a single `5/4` measure within a `4/4` score, as in the Bagimu Negeri reference). Mid-score changes are set via a dialog (`Ctrl+Shift+K` at a measure — see §3.11) that writes `Score.measureProperties[i].timeSignatureChange` (v30 — was `Measure.timeSignatureChange`), mirroring the key-change dialog. The layout engine's beat-boundary and overline-grouping math honors the *effective* time signature at each measure (the meter in force after walking every `timeSignatureChange` up to that point), not just the score-level default — so a mid-score meter change regroups overlines correctly. Existing note content that no longer sums to the new meter is flagged (orange border, §3.14) but stays fully editable; the app never auto-reflows or re-bars it. |
| Key / tonal center | `<mode> = <tonic>` style in the score header, e.g. `Do = C` (major) or `La = A` (natural minor). The header's mode prefix reflects `Score.tonicMode`. Inline key changes written as `(Do=E)`, `(La=C#)`, etc. above the measure — each inline change carries **its own** tonic mode (`Score.measureProperties[i].keyChange: { key, tonicMode } | null`, v30 — was `Measure.keyChange`), independent of `Score.tonicMode` and of any other key change in the score (select-mode-editing-and-layout-fixes, spec v24): a "La = A" change at bar 20 labels that bar `(La=A)` without relabeling the header or any other key change's own label. `effectiveTonicMode(score, measureIndex)` (§4.3) resolves the mode in effect at a given measure by walking key changes forward from measure 0, falling back to `Score.tonicMode` before the first change — this is what seeds the key-change dialog's tonic-mode selector. See §4.3 `TonicMode`/`KeyChange`. |
| Modulation cue | `[1=7]` style annotation (seen in Rayuan Pulau Kelapa) indicating a transposition relationship for performers. Stored as a text annotation — no structural effect on pitch data. |
| Tempo marking | Text above the first measure, e.g. `Tenderly (♩= c. 88)` or `Driving (♩= ca.138)`. |
| Bar number | Displayed in a small **bordered box** at the left of each system row, showing the first measure number in that row. Matches reference style (boxed `1`, `5`, `9`, etc.). |
| Section labels | Text above a row, e.g. `Intro`, `SA` (soprano-alto unison), `Dsc.` (descant). Smaller font, rendered above the voice label. |

### 2.5 Articulation & Expression

| Element | Visual convention |
|---|---|
| Accent (`>`) | Accent mark `>` above the note. |
| Staccato | Small dot above the note (distinct from the octave dot — different position and size). |
| Fermata | Pause symbol (arc + dot) above the note. |
| Dynamics | Text above the voice row: `p`, `mp`, `mf`, `f`, `ff`, `pp`, `sfz`. Italicized. Horizontally positioned at the note where the dynamic begins. |
| Cresc. / decresc. | Text annotation `cresc.` or `decresc.` above the row, **or** a hairpin wedge (`<` opening, `>` closing) over a note range — both available in v1, independently. A hairpin is an `Annotation` with `type: "hairpin"` and a non-null `endNoteId` (§4.3), created annotation-mode-first (select a range, then the toolbar control next to `cresc.`, or `Ctrl+Shift+H`), defaulting to crescendo and switched afterward from the properties panel. Its mouth **leans outward** (start note's left edge to end note's right edge) — the inverse of the slur's inward lean (§2.3), since a hairpin covers its range rather than attaching between noteheads. Splits across a row break like a slur, mouth opening proportional to the span consumed. A single-note hairpin (`noteId === endNoteId`) is valid — a crescendo over one sustained note. **It runs to the right edge of its note's slot (v37)**, not just past the numeral, so it reads as covering the note. **Shares a line with dynamics (v36):** `p < mf` and `f > p` read on one line. Hairpins and point marks pack into the same stacked lines (`packAnnotationLanes`, shared by Pass 1 and Pass 11), lowest line first. A hairpin moves up a line only when that line has an overlapping hairpin, a mark strictly inside its range, or a non-dynamic mark on its first/last note. On a shared line its ends are trimmed to clear the neighbouring marks' text by 3px (drawn untrimmed if that leaves under 12px). |
| `unis.` | Text label above the row indicating unison between voices. |

### 2.6 Multi-voice Layout

**v1 ships with Mode A only.** Mode B (two voices per row) is deferred to v2.

#### Mode A — One row per voice (v1)

Each voice (S, A, T, B, Dsc., or custom) occupies its own horizontal row. Barlines are vertically aligned across all voices. Voice label appears at the left margin of each row.

**Divisi stacks (format 3.7).** A part that splits for a beat or two (S → S1 + S2) stays in its one row. The extra pitches (`Note.divisi`, §4.3) stack around the part's baseline, centred:
- 2 lines: line 1 half a step above, line 2 half a step below.
- 3 lines: line 1 one step above, line 2 on the baseline, line 3 one step below.
- Unsplit notes stay on the baseline, also in the same row.
- The step is `fontSize × DIVISI_LINE_PITCH_SCALE`, plus the largest inner octave-dot extent in that part and row. One step for every stack of that part in that row.
- The part band grows above and below only in rows that contain a split. Rows without one are pixel-identical to before.
- Too many splits (two parts sharing one staff)? Move the lowest line to its own part with **Extract divisi** (§3.14).

**Annotation bands (M5).** Each row reserves space for annotations above the staff in two kinds of band:

- A full-width **system annotation band** at the top of the row holds `partId: null` annotations (above all parts — e.g. `unis.`, `rit.`, modulation cues, score-wide tempo).
- A **per-part annotation band** sits directly above each part's note content for that part's own dynamics/text (mirroring the per-part lyric bands that sit below each part — see §4.2).

A band reserves vertical space only when it actually contains an annotation in that row; empty bands reserve nothing, so entering or exiting `annotation` mode never reflows the score or changes pagination. The annotation cursor itself is a transient overlay that reserves no space (see §4.5 annotation pass).

**Lyrics in multi-voice Mode A:**  
Each part's verses render in a **per-part lyric band** directly beneath that part's own notes, pushing the next part down (see §4.2). When two voices sing the same text (common in SATB choral — S with A, T with B), the user simply enters the lyrics under whichever part they prefer as the carrier (e.g. only under Alto for S+A, only under Bass for T+B) and leaves the other part's verses empty. This reproduces the reference score convention without any dedicated shared-lyrics mechanism.

> A dedicated `sharedLyricsWith` field was considered and removed — see `decision-history.md` (M6) for why.

**Hiding empty parts per row (v32).** A part with `hideWhenEmpty: true` disappears from every row where it is empty (emptiness rule: §4.3).

- Each row has its own part set.
- Bands, labels and barlines follow that row's shown parts.
- The first-part anchors follow them too: bar-number box, rehearsal band, system annotation band, chord band, volta band, key/meter labels (the bar-number box shares height with the band stack, §3.12).
- If every visible part would hide, the row keeps the first visible part.
- `displaySettings.showAllPartsOnFirstSystem` makes row 0 show every visible part.
- Hiding is vertical only: measure widths and row packing still use all visible parts.
- If an edit hides the cursor's part, the cursor stays but is not drawn.

#### Mode B — Two voices per row (v2)

Upper pair (S+A) shares one row; lower pair (T+B) shares the second. Deferred — not in v1 scope.

### 2.7 Rest Grouping

In intro, interlude, and ending sections, a **measure column** (the same measure index across every part) may consist entirely of rests. The user can manually select such a range and **collapse** it into a multi-measure rest block.

- Scope is the measure column, not a single voice: because Mode A aligns barlines across all parts (§2.6), collapsing one part's measures while another part is still playing is geometrically impossible. Collapse is only offered — and only takes effect — when every part is rest-only across the whole range.
- Visual: a horizontal thick bar spanning the measures in each visible part's band, with the measure count written above the top part's band.
- The user opts in manually — the app does not auto-collapse or suggest collapsing.
- The collapsed state is a display preference stored in `.notangka`. On MusicXML export, the individual rest measures are written out normally (MusicXML has its own multi-measure rest element: `<measure-rest/>`).

### 2.8 Navigation Marks

Segno, Coda, and the `D.S.`/`D.C.` family of jump directions, so a score can express its own performance order in print. Engraving-only — v1 has no playback; no jump semantics, measure-order change, or repeat expansion is derived from a mark.

- Stored as an `Annotation` with `type: "navigation"`, `partId: null` (system band), `noteId: null` (measure-anchored) — no new anchoring mechanism, just one new alignment rule.
- **Right-aligned at the anchor measure's right edge**, over the closing barline — the sole exception to every other type's left-edge anchoring. A property of the type, not user-editable. Folds into the co-located stacking key: a right-aligned mark and a left-aligned one at the same measure share a slot; two right-aligned marks still stack.
- **Rendered bold upright.** `italic` forced `false` regardless of stored value (mirrors `dynamic` forcing `true`); no italic control offered.
- **Template vocabulary**, plus free text: Segno (segno sign), Coda (coda sign), To Coda, `D.S. al Coda`, `D.S. al Fine`, `D.C. al Coda`, `D.C. al Fine`, Fine. Segno/Coda render as Unicode signs, per the fermata precedent (§2.5); drawn SVG path is the fallback if a font stack doesn't carry them.
- **Placed from the measure properties panel:** click a barline (selects the measure to its left) or right-click a measure → "Measure properties…" — opens a panel with the template list, a free-text field, a Clear action, and that measure's line/page-break toggles.

---

## 3. Feature Specification (v1)

### 3.1 Score Setup

When creating a new score, a setup panel collects:

| Field | Details |
|---|---|
| Title | Free text |
| Subtitle / note | Free text, optional (e.g. `versi 2025`) |
| Composer | Free text, optional |
| Composer label | Free text, optional — the attribution prefix displayed before the composer name. Not hardcoded. E.g. `Composed by`, `Words and music:`, `Traditional arr.`. Defaults to empty. |
| Lyricist | Free text, optional, multi-line — displayed on the left side of the score header, as a counterpart to the right-side arranger credit. |
| Arranger | Free text, optional, multi-line. Drawn exactly as typed, with no automatic prefix, at the composer's font size (e.g. `SATB by FERDIANT J. M.`). |
| Footer text | Free text, optional — displayed at the bottom of the score (e.g. choir name + date). |
| Watermark | Not editable. Every page's footer also carries a small grey `Created with Fonata` credit, left-aligned at the left margin. A link to the app will be appended as ` (<url>)` once the app has a public URL — until then the text has no link. The credit sits apart from the centered footer text and the right-aligned page number. |
| Key | Dropdown of 13 major tonic names: C, Db, D, Eb, E, F, F#, G, Ab, A, Bb, B. Stored internally as `KeySignature` (see §4.3). |
| Tonal mode | Dropdown: Do (major), La (natural minor). Stored as `TonicMode`. Controls the prefix shown in the score header and key change labels. v1 implements Do and La; others reserved. |
| Time signature | Dropdown: 2/4, 3/4, 4/4, 6/8, or custom |
| Tempo | BPM number + optional text label (Tenderly, Andante, Driving, etc.) |
| Number of voices | 1 or more — no upper limit. Voice names editable (defaults: S, A, T, B, Dsc., then V6, V7, … for additional voices) |
| Pickup bar | Optional. On/off plus a length in beats of the meter's beat unit (half-beat steps, between 0 and a full bar; 0.5–3.5 in 4/4). Sets bar 0 to that length and the last bar to the remainder (both `partialLength`, rests only). After that, edit each bar in the measure panel (§2.4). |
| Initial bar count | Number of measures to create. Freely adjustable after setup. |

**Import instead (v40).** The setup panel's footer also has an **Import MusicXML…** button, left of Cancel, for users who want to convert an existing staff-notation (not balok) score rather than start blank.
- It closes the setup panel and opens the same file picker as File → Import MusicXML… (§3.19).
- It does not ask about unsaved changes again: New Score already asked before the panel opened.

> **Changing the tonic mode later:** Score settings → Music has a **Tonic Mode** dropdown (Do (major), La (minor)) beside the Key dropdown. It writes `Score.tonicMode` as one undo step.
> - The key signature stays. Only the label changes: `Do = G` ↔ `La = E`.
> - The Key dropdown follows the mode: its label reads `Key (Do =)` or `Key (La =)`, and in La mode each option shows the relative minor tonic (the stored value is still the major key name).
> - What follows the new value: the header key label, the key-change dialog's seed for a bar before any key change (`effectiveTonicMode`), and MusicXML export's `<mode>` for those bars.
> - Inline key changes keep their own `tonicMode` (§4.3), so their labels do not change.
> - A file carrying a reserved mode (`sol`, `mi`, …) shows that mode as an extra option, so the dropdown never shows blank.

> **Title–credits gap (format 3.9):** `ScoreDisplaySettings.titleCreditGap` adds that many px between the title/subtitle and the credit lines. Default 0 (the old spacing). Score settings → Size & Spacing has a "Title–Credits Gap" slider, 0–60px in 2px steps. No credits → no effect.

> **Multi-line credits (v34):** lyricist, composer and arranger are multi-line text boxes in the panel. `Enter` starts a new line, and the header draws the lines as typed.
> - Stored as one string with `\n` between lines. No type change, no format bump.
> - Trailing empty lines are dropped. Inner empty lines are kept.
> - The composer label goes on the first line only.
> - The arranger has no automatic prefix (format 3.8). It is drawn as typed, at the same font size as the composer. Files saved earlier show the stored text as it is: no migration re-adds the old prefix.
> - Composer lines come first, then the arranger lines, in the right column.
> - The header grows by the taller column. A header with an arranger now budgets the second line it always drew.

> **Measure pre-population:** Every newly created measure — whether at score setup or via Ctrl+Enter — is automatically pre-populated with rests to fill the time signature. The rests use the denominator of the time signature as the unit: a 4/4 measure starts as `[0q, 0q, 0q, 0q]`, a 3/4 measure as `[0q, 0q, 0q]`, a 6/8 measure as `[0e, 0e, 0e, 0e, 0e, 0e]`. General rule: `numerator` rests each of duration `1/denominator`. This ensures the cursor always lands on a real element and the measure always has a defined structure from the moment it is created.

### 3.2 Note Input — Philosophy

Note input is keyboard-first. A **cursor** (highlighted cell) shows the active input position. **Duration mode is sticky** — once a duration is selected, all subsequent notes use that duration until changed. This matches the feel of handwriting: decide the rhythm mode, then write the pitches.

> The currently active duration is **always visible** in the toolbar as a highlighted button. The user should never be unsure what duration they are entering.

**Note entry is a replace operation.** Because measures are always pre-populated with rests (see §3.1), pressing a pitch key replaces the rest at the cursor with a note. If the typed duration is shorter than the existing rest, the remainder is automatically filled with rests (see §3.4.1). If the typed duration is longer than the existing rest, the editor consumes subsequent rests greedily (see §3.4.1). The cursor always advances to the next position after a successful entry.

### 3.3 Keyboard Shortcuts — Pitch

| Key | Action |
|---|---|
| `1` – `7` | Enter note at cursor (scale degree) |
| `0` | Enter rest |
| `← →` | Move cursor left / right by one note |
| `↑ ↓` | Move cursor to voice above / below (multi-voice mode) |
| `Ctrl+↑` | Raise octave (add dot above). With 2+ notes selected: raise the whole range one octave |
| `Ctrl+↓` | Lower octave (add dot below). With 2+ notes selected: lower the whole range one octave |
| `Shift+S` | Toggle sharp on selected note |
| `Shift+F` | Toggle flat on selected note |
| `/` | Toggle sharp on selected note (quick alias for `Shift+S`; no-op on rest/dot) |
| `\` | Toggle flat on selected note (quick alias for `Shift+F`; no-op on rest/dot) |
| `N` | Toggle natural (remove accidental) |
| `Delete` / `Backspace` | Replace the note at cursor with a rest of the same duration. If the element is a `type:"dot"` note, it is replaced with a `type:"rest"` of the same duration. The cursor does not advance — it stays on the newly placed rest. |

### 3.4 Keyboard Shortcuts — Duration

> **Mode split (select-mode-editing-and-layout-fixes, spec v24):** the table and Cases 1–4 below describe **input mode** — pressing `1`–`7`/`0` consumes ticks forward from the cursor (§3.4.1). In **select mode**, `1`–`7`/`0` and `Shift+1`–`6` instead **edit the note under the cursor in place** and never move the cursor — see §3.4.2. Both modes share the same duration-shortcut key layout; only the effect differs.

Duration shortcuts use a **sequential layout**: `Shift+1` through `Shift+6` map to increasing subdivision, from whole-equivalent down to 32nd. This is intentional — shorter notes get higher numbers, matching intuition. The old denominator-based scheme (Shift+4 = quarter, Shift+8 = eighth) is replaced because it didn't scale cleanly to 32nd notes.

**Important:** Per §2.2, non-tuplet notes in the data model use only quarter-or-shorter durations. `Shift+1` and `Shift+2` are still useful UI affordances — the user thinks in terms of half/whole notes — but the editor **expands them on insertion** into a quarter-plus-dots sequence (for `note`) or a sequence of quarter-rests (for `rest`). The duration mode displayed in the toolbar shows "Whole" or "Half" while active; pressing a pitch or rest key while that mode is active triggers the atomic expansion described below.

| Key | Active duration mode (UI label) | Insertion behavior when a pitch key (`1`–`7`) is pressed | Insertion behavior when `0` (rest) is pressed |
|---|---|---|---|
| `Shift+1` | Whole | Atomically inserts `[note quarter (pitch), dot quarter, dot quarter, dot quarter]` (1 + 3 = 4 quarters total). Cursor lands after the last dot. | Atomically inserts `[rest quarter, rest quarter, rest quarter, rest quarter]` (4 quarter rests, rendered as `0 0 0 0`). Dots are NOT used because dot-after-rest is forbidden. Cursor lands after the last rest. |
| `Shift+2` | Half | Atomically inserts `[note quarter (pitch), dot quarter]` (1 + 1 = 2 quarters total). Cursor lands after the dot. | Atomically inserts `[rest quarter, rest quarter]` (2 quarter rests, rendered as `0 0`). Cursor lands after the second rest. |
| `Shift+3` | Quarter (default) | Inserts a single `note` with `duration: "quarter"`. Cursor advances by one. | Inserts a single `rest` with `duration: "quarter"`. |
| `Shift+4` | Eighth | Inserts a single `note` with `duration: "eighth"`. | Inserts a single `rest` with `duration: "eighth"`. |
| `Shift+5` | Sixteenth | Inserts a single `note` with `duration: "sixteenth"`. | Inserts a single `rest` with `duration: "sixteenth"`. |
| `Shift+6` | 32nd | Inserts a single `note` with `duration: "thirtysecond"`. | Inserts a single `rest` with `duration: "thirtysecond"`. |
| `.` (period) | (acts on the current duration mode) | Inserts a single `type: "dot"` Note with the currently-active duration *normalized to the data-model's allowed values for non-tuplet notes* (i.e., if the active mode is Whole or Half, the dot's `duration` is `quarter`). The dot is placed immediately after the current note. Invalid positions: at position 0 of a measure (no preceding note), or immediately after a rest. **Dot-after-dot is allowed** — required to represent double-dotted notes (e.g., a double-dotted quarter is `[note quarter, dot eighth, dot sixteenth]`) and to represent half/whole musical durations as quarter-with-quarter-dots runs (see §2.2). | (n/a — `.` after a rest is rejected) |
| `-` (minus) | (acts on the selected note) | Toggle tie — creates curved arc to next note | (n/a) |

#### 3.4.1 Note Entry Model — Replace with Remainder Fill

Because every measure is pre-populated with rests (see §3.1), pressing a pitch or rest key always replaces an existing element at the cursor. The replacement rules depend on the relationship between the typed note's duration and the duration of the rest being replaced.

**Case 1 — Typed duration equals rest duration:** Simple 1:1 replace. The rest becomes a note of the same duration. Cursor advances by one position.

**Case 2 — Typed duration shorter than rest duration:** The rest is replaced by `[note_d, remainder_rests]`. The remainder is filled with rests using a greedy algorithm: at each step, insert the largest standard rest duration (whole→half→quarter→eighth→sixteenth→thirtysecond) that fits within the remaining ticks. Cursor advances to one past the newly inserted note (onto the first remainder rest).

Example (4/4 measure, active duration = eighth):
```
Before:  [0q,  0q,  0q,  0q]     (cursor at index 0)
Type 4:  [4e, 0e,  0q,  0q,  0q] (cursor at index 1)
          ↑    ↑
          new  remainder (1 eighth rest)
```

**Case 3 — Typed duration longer than rest at cursor:** The editor consumes subsequent consecutive rests greedily until it has accumulated enough ticks to fit the new note. Only rests may be consumed — the editor stops at the first non-rest note and does not overwrite it.
- If the measure has enough consecutive rests after the cursor: replace that span with `[note_d, remainder_rests]` (remainder fills any leftover ticks).
- If there are not enough rests in the current measure: continue consuming from subsequent measures. If the current measure is the last measure in the part, a new measure is automatically appended (pre-populated with rests as per §3.1) and consumption continues into it.
- If even after the new measure there are still not enough ticks (because the note is wider than a full measure), the entry is rejected with a validation warning — the user must clear space manually.

Example (4/4 measure, active duration = quarter, cursor at an eighth rest):
```
Before:  [4e, 0e,  0q, 0q]   (cursor at index 1, a 0e)
Type 3:  [4e, 3q,  0e, 0q]   (3q consumes 0e and half of 0q; remainder 0e fills the gap)
```

**Case 4 — Whole/Half expansion (§3.4 table) and remainder fill:** When `Shift+1` (Whole) or `Shift+2` (Half) is active, the editor first computes the expanded sequence (`[note_q, dot_q, dot_q, dot_q]` for whole; `[note_q, dot_q]` for half) and then applies the greedy consume rule to fit that sequence starting from the cursor position. The expanded elements consume as many rest-slots as needed, following the same rules as Case 3.

**Rejections explain what to do instead (v35).** A note that would run past the barline is rejected (its overflow dots can't move into the next bar). The toast says so, names the longest duration that still fits before the barline, and points to the tie: "A quarter here runs past the barline… Enter an eighth (the longest that fits), then press - to tie it to the first note of the next bar." Rests get the same message without the tie advice.
- Input mode shows these rejections as a toast too. Before v35 they only went to the console, so a rejected keypress looked like nothing happened.
- Paste rejections give paste-specific advice (paste at the beat the notes came from; keep a tuplet inside one bar).
- A full tuplet says to use a shorter duration or remove the tuplet first.

**Dot-note entry (`.`):** The `.` key inserts a `type:"dot"` Note immediately after the cursor note. The cursor must be on an existing non-rest note; pressing `.` when the cursor is on a rest is rejected. Dot entry does not use the replace/consume model — it is an insertion that pushes the remaining note sequence right, which may cause the measure to overflow (validation flag). See §3.4 for the dot key spec.

**Tuplet input flow.** Per §3.5, tuplet creation is selection-first, but — unlike the whole/half expansion in Cases 1–4 above — it does **not** require the user to have pre-typed any particular shape. The user selects **any number of existing notes and/or rests** (1 or more, contiguous, single part/voice, single measure) and applies a tuplet modifier (`Alt+2`–`Alt+7`; see §3.5). To enter a triplet from a single existing quarter note:

1. Select just the one quarter note (a single click, or leave the cursor on it with no range selection at all — a lone cursor position is a valid 1-note selection for this purpose).
2. Press `Alt+3` (triplet). The selected note becomes the **first** of 3 eighth-note tuplet members (`ratio: { actual: 3, normal: 2 }`); the other 2 members are freshly created eighth rests. The group's real-time footprint is exactly the original note's 1 beat.

Selecting more of the beat's original notes/rests first fills more of the tuplet's members with real content instead of auto-generated rests — e.g. selecting 2 quarter notes and pressing `Alt+3` produces 3 quarter-note tuplet members (`ratio: { actual: 3, normal: 2 }`): the first 2 are the original notes, the 3rd is an auto-generated rest. See §3.5 for the full validation rules (this is the *only* path by which `duration: "half"` or `"whole"` appears in the data model — outside a tuplet, those durations are always stored as the expanded quarter-plus-dots run described in Cases 1–4).

#### 3.4.2 Select-Mode Editing — In-Place Replace (select-mode-editing-and-layout-fixes, spec v24)

Select mode is the **edit mode**: pressing a pitch, rest, or duration key edits the note *under the cursor* directly, instead of consuming ticks forward the way input mode does. The cursor **never moves** as a result of these edits — editing, not entering. There is no separate "edit mode" distinct from select mode; select mode simply gained editing behavior on top of its existing navigation/selection role.

| Key | Select-mode behavior |
|---|---|
| `1`–`7` | Replaces the cursor note's **pitch** in place: `degree` becomes the pressed digit. `duration`, `tuplet`, and `voice` are preserved untouched from the existing slot — pitch replace is tuplet-safe for free, since it never resizes the slot. Accidental/articulations/tie on the existing note are also preserved (this is an edit of the existing note, not a fresh plain entry). If the cursor is on a rest, it becomes a note of the same duration at the pressed pitch. If the cursor is on a `type:"dot"` slot, the dot becomes a note of the dot's own duration (a dot has no pitch identity to override, so there is nothing to preserve). |
| `0` | Replaces the cursor note/rest with a **rest** of the same slot duration — the natural dual of `1`–`7`. Accidental/articulations/tie are cleared (meaningless on a rest). |
| `Shift+1`–`6` | Re-places the cursor note/rest at the **new duration**, using the same tick-consume/rest-fill resolution as note insert (§3.4.1 Cases 1–4), but seeded from the existing note's own identity (degree/octave/accidental/articulations/tied survive; a rest stays a rest) rather than fresh entry state. Lengthening consumes/rest-fills forward exactly like an insert (may consume a following note — one undo step). Shortening rest-fills the freed ticks. If the cursor is on a tuplet member, the re-place is scoped to that tuplet group as its own bounded "mini measure" (§3.4.1's tuplet-group insertion mechanics), never touching content outside the group. `Shift+1`–`6` also updates `activeDuration`, so switching back to input mode continues from the last duration chosen in select mode. |
| `Shift+1`–`6` on a `type:"dot"` slot | No-op with a toast ("select the note, not its sustain dot") — a dot has no independent duration to re-place. |
| `.` | Replaces the cursor note/rest/dot with a `type:"dot"` Note **in place** — treated identically to `1`–`7`/`0`, an 8th pseudo-degree for this action. `duration`, `tuplet`, and `voice` are preserved from the existing slot, exactly like pitch replace; `activeDuration` (the toolbar/input-mode entry state) is never consulted. Degree/accidental/articulations/tied are cleared (a dot carries no pitch identity, same convention as `0`→rest). This differs from `.` in **input mode** (§3.4), which inserts an *additional* dot note after the cursor note using `activeDuration`, pushing the remaining sequence right — select mode's `.` never pushes anything; it only rewrites the one slot under the cursor. |

**Scope:** duration re-place and pitch replace act on the **cursor note only** — a multi-note range selection is not batch-edited. Cascade semantics for a multi-note lengthen are gnarly (a lengthened note can consume a neighbor that is itself selected, invalidating later selected note IDs), so batch range edits are out of scope for v1.

**Toolbar and properties panel** apply the identical mutations as this table (§3.9, §4.5's toolbar section) — one shared dispatch vocabulary across keyboard, toolbar, and the properties panel's note form. Clicking a toolbar button in select mode is exactly equivalent to pressing its keyboard shortcut.

**No pre-armed entry state:** accidentals and articulations are never pre-armed for the next insert (in either mode) — they only ever apply to an existing note. See §7.1 for the removal of `EditorState.activeAccidental`/`activeArticulations` and its rationale.

**Note identity is preserved, not rebuilt:** pitch replace (`1`–`7`/`0`) and duration re-place (`Shift+1`–`6`) edit the existing `Note.id` in place rather than generating a fresh id for the replaced slot — this is an *edit* of the note under the cursor, not a delete-and-reinsert. Lyric syllables, annotations, and slur endpoints are anchored by `noteId` (§4.2, §4.4, §4.5), so keeping the id keeps them attached across the edit: retyping a note's pitch, or shrinking/lengthening its duration, does not silently drop its lyric syllable, its dynamics/text annotation, or its slur membership. For a duration re-place that shortens a note (leaving rest-fill behind) or expands it (whole/half → quarter-plus-dots), the *first* note of the resulting sequence keeps the original id; any additional dot/rest-fill notes are new, since they have no prior identity to preserve. A duration re-place that lengthens far enough to consume a *following* note still loses that following note's own identity — consuming, not editing, is what happens to it, matching ordinary insert semantics (§3.4.1 Case 3).

### 3.5 Keyboard Shortcuts — Tuplets

Tuplet input is **selection-first**, but the selection is deliberately unconstrained in shape: **any number of contiguous notes and/or rests** (1 or more) in one part/voice within a single measure. Applying a ratio converts the *whole beat-span the selection covers* into a tuplet of that ratio's member count; the selected entries become the first that-many members (pitch/rest preserved), and any remaining member slots are auto-filled with rests. Re-applying the same ratio to an already-tupled group (selecting the whole group, or just placing the cursor on one of its members) un-tuplets it back; tuplet-inside-tuplet nesting is not supported — a selection that partially overlaps existing tuplet content, or that tries to apply a *different* ratio over an existing group, is rejected.

| Key | `ratio.actual` | `ratio.normal` | Meaning |
|---|---|---|---|
| `Alt+2` | 2 | 3 | Duplet: 2 notes in the space of 3 |
| `Alt+3` | 3 | 2 | Triplet: 3 notes in the space of 2 |
| `Alt+4` | 4 | 3 | Quadruplet: 4 notes in the space of 3 |
| `Alt+5` | 5 | 4 | Quintuplet: 5 notes in the space of 4 |
| `Alt+6` | 6 | 4 | Sextuplet: 6 notes in the space of 4 |
| `Alt+7` | 7 | 4 | Septuplet: 7 notes in the space of 4 (`normal=6` for a 3-beat span is deferred — only `normal=4` is implemented in v1) |

> **Tuplet size limit (format 3.8):** a tuplet's `ratio.actual` is a whole number from 2 to 11.
> - The entry keys stay `Alt+2`–`Alt+7`. Nothing in the editor creates an 8- to 11-tuplet yet.
> - Files may hold 8- to 11-tuplets, and they load and render.
> - A file with a larger or fractional tuplet fails validation on load (§3.18 two-tier failure model).
> - The two bounds are shared constants (`MIN_TUPLET_ACTUAL`, `MAX_TUPLET_ACTUAL`). The chord tick unit is built from them (§4.3).

> **Binding note:** `Ctrl+2`–`Ctrl+7` was tried first and rejected — `Ctrl`+digit is a Chrome/Edge tab-switching accelerator that page JS can't intercept. `Alt+2`–`Alt+7` is used instead; full rationale and accepted risk (macOS Option+digit) in `decision-history.md`.

The `tuplet.type` enum (`"triplet"`, `"quintuplet"`, etc.) is removed from the data model. Tuplets are identified solely by `ratio: { actual, normal }` and `position`. The bracket numeral displayed above the group is `ratio.actual`.

The tuplet bracket and numeral are rendered above the overline group. **Tuplet overlines are always drawn as a single connected beam regardless of beat boundaries** — a septuplet spanning 3 beats has one unbroken overline.

**Validation on apply** (all rejections show a toast; the score is left unchanged):
- The selection's total (untupled) duration must be an **exact whole-number multiple of one beat** in the effective time signature at that measure — beat = the note value implied by the denominator (quarter for x/4, eighth for x/8, etc.). Anything else is rejected.
- That total, divided by the pressed ratio's `normal`, must land **exactly** on one of the six representable durations (`whole`/`half`/`quarter`/`eighth`/`sixteenth`/`thirtysecond`) — this becomes every member's duration. If it doesn't divide evenly onto one of those six, rejected.
- The number of selected entries must be **strictly less than** `ratio.actual` — selecting exactly `ratio.actual` (or more) is always rejected, so applying a tuplet always produces at least one freshly generated rest member and is never a same-shape no-op. (A selection with more original entries than the ratio has member slots literally cannot fit — also rejected.)
- The selection may not contain a `type:"dot"` entry (dots are not independently selectable for this purpose).
- **No tuplet-inside-tuplet nesting:** a selection that touches any existing tuplet content is only valid when it is the *entire* span of one uniform group, re-applying that *exact same* ratio (which un-tuplets it instead of applying). Any other overlap with existing tuplet content — partial, mixed ratios, or a different ratio over a whole group — is rejected.

Because `ratio.actual` members at the derived duration, compressed by `ratio.normal ⁄ ratio.actual`, occupy exactly the selection's original total ticks by construction, **applying a tuplet never needs to touch anything outside the selection** — no rest-fill or consume elsewhere in the measure.

**Un-tuplet** (same-ratio re-application over the whole group, or with the cursor/selection on any one member) finds the *last* `type:"note"` member in the group — everything from there backward is real content the user placed; everything after it is an auto-generated rest that padded the group out to `ratio.actual`. The auto-generated trailing members are **deleted outright, not re-expanded** — e.g. a septuplet built from a single beat with only 4 real notes selected (members 1–4) re-expands members 1–4 and simply removes members 5–7, rather than expanding all 7 and rest-filling/consuming elsewhere to compensate. Only the kept members are un-tupled (`half`/`whole` members re-expand to a `quarter`-plus-dots run per §3.4; the everyday durations just drop the `tuplet` field, keeping their tuplet-member duration). This means un-tuplet can leave the measure short of its expected total (the deleted members' ticks are simply gone) — the M6 validation flag (§3.14) surfaces that as usual; the measure stays fully editable. The one exception is a group with **no** real note member at all (e.g. a tuplet built entirely from rests) — there is nothing to anchor "real vs. excess" on, so every member is instead fully re-expanded with the surrounding measure rebalanced (rest-filled or consumed-from) to stay tick-complete, and this direction is rejected if there isn't room to expand into.

### 3.6 Keyboard Shortcuts — Articulation

| Key | Action |
|---|---|
| `Shift+A` | Toggle accent (`>`) on selected note |
| `Shift+D` | Toggle staccato on selected note |
| `Shift+T` | Toggle tenuto on selected note |
| `Shift+E` | Toggle fermata on selected note |

### 3.7 Slur Input

A slur connects two or more notes. Input is **selection-first**:

**Keyboard:**
1. Move cursor to the first note.
2. Hold `Shift` and press `→` to extend the selection across multiple notes.
3. Press `Ctrl+Shift+S` to apply the slur to the selection.

**Mouse:**
1. Click the first note.
2. `Shift+Click` the last note to create a range selection.
3. Click the Slur button in the toolbar or press `Ctrl+Shift+S`.

To **remove** a slur: select any note within it and press `Ctrl+Shift+S` again (toggle off), or click the slur arc — which sets `editorState.selectedSlurId` without moving the note cursor and renders the arc in the selection color (M7.5, §5.2) — and press `Delete`/`Backspace`. The selected-slur branch is checked **before** the ordinary delete-to-rest path, so it removes only the slur (`score.slurs` filtered by id) and leaves the underlying notes untouched. `selectedSlurId` is transient editor state (like `selectedAnnotationId`) — cleared by `Escape`, and by any cursor move, selection change, or mode change — so it never persists across unrelated actions.

> **Ties vs. slurs:** Ties connect two notes of the **same pitch** across a barline (stored on the Note as `tied: true`). Slurs connect 2+ notes of **any pitch** (stored as a separate `Slur` object). Both render as arcs but must be visually distinct — ties are shorter, same-pitch, and span barlines; slurs are graceful multi-note arcs.

**Direction (above/below):** a new slur defaults to `direction: "above"`. Clicking a slur's arc (§5.2) opens the properties panel in `panelMode: "slur"` with a flip control; `x` does the same for the selected slur. No toolbar button — panel and `x` only. See §2.3 for the geometry.
- **`x` without a selected slur (v35):** flips the slur whose start and end notes are exactly the first and last notes of the current range selection. So a slur just made with `Ctrl+Shift+S` flips without clicking its arc.
- No exact match (or no range selection) → `x` does nothing.

### 3.8 Keyboard Shortcuts — Navigation & Editing

| Key | Action |
|---|---|
| `Tab` | Move cursor to first note of next measure |
| `Shift+Tab` | Move cursor to first note of previous measure |
| `Alt+↓` / `Alt+↑` | Voice line down / up within the cursor's note (divisi, §2.6). Select and input mode. Down onto the next empty line is allowed (max 3 lines). Annotation mode keeps cycling stacked annotations |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+C` / `V` / `X` | Copy / paste / cut selected notes — **M7** |
| `Shift+←` / `→` | Extend selection left/right |
| `Delete` / `Backspace` | Replace the selected range (or the single note at the cursor) with rests — see "Delete" below |
| `Ctrl+A` | Select all notes in current voice — **M7** |
| `Ctrl+D` | Duplicate current measure — **M7** |
| `B` | Open the measure properties panel for the cursor's measure (select / input mode; plain `B`, Caps Lock included, not `Shift+B`) — the keyboard twin of a barline click. Cursor movement or `Escape` closes it; `B` again re-targets |
| `Ctrl+Alt+Shift+Delete` | Emergency only: remove the cursor's note outright (no rest left, bar gets shorter) |
| `Ctrl+Alt+Shift+Insert` | Emergency only: insert a rest of the current duration before the cursor (bar gets longer) |
| `Ctrl+Enter` | Insert new measure after cursor |
| `Ctrl+Backspace` | Delete current measure (confirmation if not empty) |
| `Ctrl+Shift+Enter` | Force line break before current measure — **M7** |
| `Ctrl+Shift+M` | Collapse the selected rest-only measure column(s) to a multi-rest block, or expand a block under the cursor — **M7** |
| `Ctrl+Alt+L` | Enter lyrics input mode for current note — **M4** (`Ctrl+L` is browser-reserved) |
| `Escape` | Steps back one level: a range selection → the single cursor slot; a single selection → no cursor (clears every selection and the right panel, committing any lyric draft); no cursor → select mode. Works the same in every mode |
| `Ctrl+Alt+S` | Enter select mode (`Ctrl+Alt+K` = annotation, `Ctrl+Alt+L` = lyrics, `Ctrl+Alt+I` = input) |
| `Enter` / `Ctrl+Alt+I` | Enter note input mode (`Ctrl+Alt+I` works from any mode; plain `I` no longer does anything) |
| `Space` | Play / pause — v2; in v1 the key is consumed (prevents page scroll) but does nothing |
| `?` | Show keyboard shortcut reference overlay |

#### Copy, cut, paste (M7)

The clipboard holds a self-contained payload — not bare pitches — so a copied phrase carries its full musical meaning when pasted elsewhere.

- **What gets copied:** the note run under the current selection (or the single note at the cursor when no range selection exists), together with every slur fully inside the run, every annotation anchored to a note inside the run, and every lyric syllable attached to a note inside the run (tagged by verse). Slurs that only partially overlap the run, or annotations/syllables outside it, are left out.
- **Auto-expansion:** before building the payload, `Ctrl+C`/`Ctrl+X` widen the effective range outward so it never splits a tuplet group and never separates a `type:"dot"` note from its head note. The on-screen selection updates to show the expanded range that was actually copied.
- **Paste (`Ctrl+V`) overwrites forward from the cursor**, using the same greedy tick-consuming rules as ordinary note entry (§3.4.1): existing notes/rests at the target are replaced or split, measure boundaries are crossed, and new measures are auto-appended at the end of the score if the payload runs past it. Pasted durations are written exactly as copied — no re-quantization. Every pasted note gets a fresh ID, and the copied slurs/annotations/syllables are re-attached to those fresh IDs. Before attaching them, any target-side slur, annotation, or syllable that referenced a note the paste is about to overwrite is removed first. A tuplet group in the payload is placed as one atomic unit; if it cannot legally fit at the target, the paste is rejected outright (toast + console log) rather than mangling the tuplet, and the score is left unchanged.
- **One clipboard, two kinds of content:** the internal clipboard holds either a note run (above) or a lyric run (§3.10); the latest copy of either kind replaces the earlier one. `Ctrl+V` dispatches on what is held: a note run pastes as described here; a lyric run pastes onto the active verse's syllables from the cursor and leaves notes untouched — from select/input mode as well as lyrics mode, so no mode switch is needed. Pasting a note run in lyrics mode does nothing.
- **Annotation mode copies marks only (v37; v35 copied notes there).** Like lyrics mode with syllables, `Ctrl+C` / `Ctrl+X` / `Ctrl+V` in Annotation mode act on marks, never notes:
  - **What gets copied:** the current band's marks (the cursor part's band, or the system band) over the selection — or the cursor's slot when there is no range. A hairpin comes along only when both its ends are in the run. Measure-anchored marks come along when their measure is in the run. Rehearsal marks never do.
  - **How it is stored:** an annotation-only clipboard (`kind: "annotations"`), one entry per mark, anchored by slot index within the run. It shares the note/lyric clipboard slot (a later copy of any of the three replaces it) and is not mirrored to the system clipboard.
  - **Paste:** slot by slot from the cursor, in any mode that pastes (Select, Input, Annotation) — the same walk as a lyric paste. Part marks land on the cursor's part; system marks stay system. A mark whose slot (or hairpin end) runs past the part is dropped. A pasted dynamic replaces a dynamic already on its target slot.
  - **Cut** copies, then removes those marks (notes untouched). One undo step.
  - Pasting notes or lyrics in Annotation mode does nothing and says where to paste them.
- **Copy confirms itself (v35):** a short toast (3s) says which clipboard the copy went to and what it holds (v36):
  - Notes (Select / Input / Annotation mode): "Copied notes — 3 notes, 1 rest with 1 slur, 2 marks, 4 lyric syllables", or "(no slurs, marks or lyrics on them)".
  - Lyrics mode: "Copied lyrics only — 4 syllables (notes not included)".
  - Chord Mode: "Copied chords only — 2 chords".
  - Cut says "Cut" instead of "Copied". Each toast ends with where `Ctrl+V` pastes.
- **Cut (`Ctrl+X`)** copies exactly as above, then replaces the (expanded) selection with rests, same as `Delete`. Copy and delete happen as one undo step.
- **Clipboard storage:** the internal clipboard is the source of truth and lives outside the undoable score state, so copy/cut/paste never create their own undo entries beyond the score mutation paste/cut itself performs. It is best-effort mirrored to the system clipboard as JSON so a paste can survive a page reload or reach another browser tab; mirror failures (permission denied, foreign clipboard content) never block the internal clipboard from working and are surfaced via a toast plus a console log.

#### Delete

- **Range delete:** in select or input mode, `Delete` / `Backspace` with a range selection turns every selected note into a same-duration rest in **one** undo step. The range is widened first exactly as for copy/cut: a partial tuplet expands to the whole group and a dot stays with its head note. The selection is then cleared and the cursor lands on the first new rest.
- **Single delete:** with no range selection, the note under the cursor becomes a rest, as before.
- **Attachment cleanup:** deleting also removes every lyric syllable (all verses), slur and annotation anchored to a deleted note. Previously a single delete left these orphaned. Delete shares one clear-to-rests step with cut, so the two never disagree.
- A selected slur still takes priority: `Delete` removes the slur and leaves the notes alone.

#### Select all, duplicate measure (M7)

- **`Ctrl+A`** selects every note in the cursor's part (all measures, the cursor's voice), keeping the single-part contiguous-selection model used elsewhere (§3.7) — it does not introduce cross-part selection.
- **`Ctrl+D`** duplicates the cursor's entire measure column (every part) and inserts it immediately after. The duplicate's `measureProperties` entry (v30) carries `barlineEnd` forward and resets `keyChange`/`timeSignatureChange`/`collapsed`/`collapseGroupSize`/`partialLength` to their defaults (a clone is a full bar, so duplicating a pickup yields a flagged bar until fixed) — the first two are point events and would corrupt the event stream if copied. Fresh note IDs, lyric syllables, slurs fully inside the measure, and annotations anchored in it are copied as before. Every later `Score.measureProperties` entry, `Score.lineBreaks` entry, and annotation measure anchor shifts by one to make room.

#### Chord Mode (format 3.8)

`Ctrl+Alt+C` (or the Chord button) enters Chord Mode from any mode. The chord cursor starts on the chord slot where the note under the cursor starts. The note cursor stays on the active part's note sounding at that tick, so leaving the mode needs no extra move.

A chord slot is any tick where a visible part starts a note, dot or rest, plus any tick that already holds a chord. A chord keeps its slot even after the notes under it change.

| Key | Action |
|---|---|
| printable key, including `-` and `_` | Append to the chord draft. Only `Space` advances |
| `Backspace` | Delete the draft's last character |
| `Space` | Save the draft (empty draft removes the chord), move to the next slot. On the last slot: save and stay |
| `←` / `→` | Save, move to the previous / next slot, across measures and rows. Collapsed blocks are skipped |
| `Shift+←` / `Shift+→` | Extend or shrink a slot range from a fixed anchor |
| `Delete` | Clear the chords in the range, or at the cursor, as one undo step |
| `Ctrl+C` / `X` / `V` | Chord clipboard, its own slot: copy / cut / paste slot for slot. Paste stops at the last slot, one undo step. The note and lyric clipboard is untouched |
| `↑` `↓` `Tab` | Consumed, no effect |
| `Enter` / `Escape` | Save the draft, return to select mode |

- The draft lives outside the score: typing makes no undo entries. Each save is one undo step.
- Clicking a drawn chord enters Chord Mode on its slot. Clicking never creates a chord.
- **Show Chords** (score settings, next to Show Bar Numbers, default on) hides every chord and the chord band, on screen and in print. Chords stay in the file. While it is off, entering Chord Mode is refused with a toast.
- Chords follow measure edits: insert shifts them, delete removes them, duplicate copies them, and a meter or partial-bar change drops chords at or past the new length.
- Chord text is free text. `#` is drawn as ♯. A lowercase `b` is drawn as ♭ right after a root letter `A`–`G` or right before a digit. The stored text is not changed.

#### Voice-line keys (divisi, format 3.7)

The cursor has a **voice line** (`editorState.cursorVoiceLine`, 1–3, outside undo; line 1 = the note's own pitch). While it is on line 2 or 3:
- `1`–`7` sets that line's pitch in place. On the empty next line it creates the split pitch (host's octave, no accidental). The cursor never advances, in input mode too.
- `Ctrl+↑/↓` shifts that line's octave. `Shift+S`, `Shift+F`, `N`, `/`, `\` toggle that line's accidental.
- `Delete` / `Backspace` removes the line (lines below move up); the cursor line is re-clamped.
- `0` is ignored.
- Every other key (durations, tie, articulations, tuplets) acts on the note as usual.

The line resets to 1 on part change, mode change, a range selection, `Escape`, new score and file open. Moving to another note keeps the line only if that note has it. On line 1 every key behaves as before.

### 3.9 Toolbar — Visual State

The toolbar is always visible below the top bar and provides mouse-accessible equivalents for all key actions. **The toolbar is a note inspector** (select-mode-editing-and-layout-fixes, spec v24): a single dispatch vocabulary — shared with the keyboard shortcuts and the properties panel's note form (§4.5) — backs every duration/octave/accidental/articulation/tie button, so a toolbar click and its keyboard-shortcut equivalent are always identical mutations.

**Mode-dependent behavior:**

- **Select mode:** every button reflects and edits the note/rest under the cursor, applied immediately (identical to the §3.4.2 shortcuts). All buttons are enabled iff a note or rest is under the cursor. Duration buttons are additionally disabled when the cursor is on a `type:"dot"` slot (a dot has no independent duration); accidental/octave/tie/articulation buttons are disabled on rests and dots (pitch-only — meaningless without a pitch).
- **Input mode:** duration buttons keep reflecting/setting `editorState.activeDuration` — deferred until the next insert, unchanged from pre-v24 behavior. Every other button (octave/accidental/articulation/tie) applies to the cursor note **immediately**, exactly like its keyboard shortcut already does in input mode (e.g. `Ctrl+↑`/`Ctrl+↓` has always shifted the cursor note's own octave directly, never a pre-armed entry value) — v24 just makes the toolbar match.

**Voice-line control (divisi, format 3.7).** A dropdown ("Voice line") sits between Natural and Accent. It shows the cursor's line and lists Line 1 (main), Line 2, Line 3. A line is enabled up to the first empty one (line 3 only when line 2 exists). The whole control is disabled on a rest, a dot, or with no cursor. While the cursor is on line 2 or 3 the octave and accidental buttons show and edit that line's pitch (the flat button lights up for a flat line 2); picking line 2 and typing `3` creates the split pitch. Handlers are shared with the keyboard (§3.8 voice-line keys).

**Note Properties "Split pitches" block.** Shown for notes only (hidden for rests and dots). Lists each line (numeral, accidental, octave), marks the cursor's line, selects a line on click, has a remove action on lines 2–3 (one undo step) and an "Add line" action while under 3 lines. It calls the same App handlers as the toolbar dropdown.

**No pre-armed accidental/articulation entry state** (v24, see §7.1): accidentals and articulations always apply to an existing note, never pre-arm a future insert. `editorState.activeOctaveShift` is unaffected — it stays as pitch-entry ergonomics for input mode (consecutive same-octave entries), distinct from the toolbar's octave buttons, which always act on the cursor note directly in both modes. Rationale for the removal: `decision-history.md`.

#### Duration mode strip (always visible)

A row of **clickable square buttons** for each duration. The active duration is highlighted (select mode: the cursor note's own duration; input mode: `activeDuration`). Clicking is equivalent to the keyboard shortcut for the current mode (§3.4 input-mode insert, or §3.4.2 select-mode re-place).

| Button | Label |
|---|---|
| Whole | `𝅝` or `1` |
| Half | `𝅗` or `2` |
| Quarter | `♩` or `4` |
| Eighth | `♪` or `8` |
| Sixteenth | `𝅘𝅥𝅯` or `16` |
| 32nd | `32` |
| Dot modifier | `•` — one-shot action: inserts a `type:"dot"` Note with the currently-active duration immediately after the cursor note. Equivalent to pressing `.`. Not a sticky toggle. |
| Tie modifier | `⌢` — toggles `tied` on the note at cursor. Equivalent to pressing `-`. The button's active/highlighted state reflects the *current note's* `tied` property, not an editor-wide mode. Pressing it again on the same note turns the tie off. Disabled on rests/dots (pitch-only, see mode-dependent behavior above). |

#### Pitch modifier buttons

`↑` (octave up), `↓` (octave down), `#` (sharp), `b` (flat), `♮` (natural). Each acts on the cursor note directly, in both modes (v24) — see mode-dependent behavior above.

#### Articulation buttons

`>` (accent), `·` (staccato), `–` (tenuto), `𝄐` (fermata). Available in the toolbar, collapsed into an overflow section if space is tight. Acts on the cursor note directly, in both modes.

#### Mode buttons

Five buttons at the right end of the toolbar — **Select**, **Input**, **Annotation**, **Lyrics**, **Chord** — replace the former read-only mode indicator. The active mode's button is pressed (`aria-pressed`) and each keeps its mode colour dot. Each button does exactly what its keyboard entry does, through the one shared `enterMode` helper: Select = `Ctrl+Alt+S`, Input = `Ctrl+Alt+I`, Annotation = `Ctrl+Alt+K`, Lyrics = `Ctrl+Alt+L` (lazily creating verse 1 on an empty part), Chord = `Ctrl+Alt+C` (refused with a toast while Show Chords is off). Leaving lyrics mode, by any route, commits the typed draft first, so a draft is never lost to a click. Clicks do not steal focus from the score, so the arrow keys keep acting on the score cursor afterwards. A pure mode switch makes no undo entry.

**Mode changes are explicit.** Mode changes only through these buttons or the keyboard entries (`Ctrl+Alt+S` / `Ctrl+Alt+I` / `Ctrl+Alt+K` / `Ctrl+Alt+L`). A click on the void always clears the selection and cursor but never changes mode; `Escape` changes mode only as its last step (no cursor left → select mode). Clicks otherwise follow the target: clicking an **annotation** enters annotation mode; **double-clicking** a lyric slot selects that syllable and enters lyrics mode (committing any draft first; a single click does nothing); clicking a **note** keeps the current mode — select stays select, input stays input, and annotation / lyrics mode are kept too, so the user can jump around without falling back to select mode. Double-click no longer enters input mode.

#### Slur button

Arc icon (`⌢`). Applies a slur to the current selection.

### 3.10 Lyrics Input

Lyrics input is a dedicated **lyrics mode** (`editorState.mode === "lyrics"`), entered with `Ctrl+Alt+L`, which converts the current note cursor into a lyric cursor **at the same note** (it does not jump to the start of the part). (`Ctrl+L` alone is a browser-reserved shortcut that web pages cannot intercept — it focuses the address bar — so lyrics entry uses `Ctrl+Alt+L`.) Typing is keyboard-first **canvas keystream**: printable keystrokes build the active syllable in `editorState.lyricDraft` (held in editor state, not in `score`, so it creates no per-keystroke undo entry), committed into `Syllable.text` only on a commit-and-advance or on exit.

| Key | Action |
|---|---|
| `Ctrl+Alt+L` | Enter lyrics mode at the current note (lazily creates verse 1 if the part has none) |
| printable | Append character to the active syllable draft |
| `Backspace` | Delete the last character of the draft (end-caret editing only); with a lyric range selected, clears the range instead |
| `Shift+←` / `→` | Commit draft, then extend a lyric range selection over slots (reuses the note `selection`/`selectionAnchor`) |
| `Delete` / `Backspace` (range selected) | Clear the active verse's syllables over the range, including connector-only markers; notes untouched; one undo step |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copy / cut / paste the active verse's syllables over the range (or the cursor slot) — see "Lyric clipboard" |
| `Space` | Commit draft (`connector: "none"`), advance to the next slot |
| `-` | Commit draft (`connector: "hyphen"`), advance |
| `_` | Commit draft (`connector: "extend"`, melisma), advance |
| `←` / `→` | Commit draft, move to previous / next slot |
| `↑` / `↓` | Commit draft, switch active verse on the same part |
| `Tab` / `Shift+Tab` | Commit draft, move to the next / previous part's lyrics |
| `Enter` | Commit draft, exit to select mode |
| `Escape` | Staged as in §3.8: range → single slot → no cursor (draft committed) → select mode |

**Lyric range selection:** `Shift+←/→` commits the draft and extends a range of slots, exactly as in select mode (same `selection` / `selectionAnchor` fields). Plain `←/→`, `↑/↓`, `Tab`, `Enter` and `Escape` collapse the selection. The range is highlighted under the active verse of those slots by a screen-only overlay (never printed, no layout space). `Delete` / `Backspace` with a range clears the active verse's syllables there — including empty hyphen/extend markers — in one undo step and leaves the notes alone. With no range, `Backspace` trims the draft as before.

**Lyric clipboard:** a lyric run shares the single internal clipboard with note runs (§3.8) — copying lyrics replaces a copied note run, and vice versa; lyric runs are not mirrored to the system clipboard. In lyrics mode `Ctrl+C` copies the active verse's syllables over the selected slots (or the cursor slot), `Ctrl+X` copies then clears them (one undo step), and `Ctrl+V` pastes starting at the cursor slot. Each key commits the draft first. Paste maps **1:1 per slot** (rests and dots included) over the same slot sequence the lyric cursor walks: empty hyphen/extend markers are copied, and a slot the source left empty **clears** its target. Paste may target another part or verse, writes only the slots that fit before the part end, leaves notes untouched, and is one undo step. `Ctrl+V` also pastes a lyric run from select/input mode (onto the active verse, creating verse 1 if the part has none). Text paste from the OS clipboard is not supported.

**Lyric size:** lyric text renders at `ScoreDisplaySettings.lyricFontSize` px when set; `null` (the default) follows the score font as `fontSize × 0.82`. Verse line height and the gap above the first verse scale with the lyric size but never drop below their fixed defaults (14px / 12px), and syllable slot widths are measured at the same size. Score settings has a "Follow score font" toggle plus a px slider.

**Syllable gap:** every syllable reserves `ScoreDisplaySettings.lyricSyllableMargin` px (default 1.5, 0–6 in 0.5 steps) on each side when slot widths are computed, so a long syllable between short notes never touches its neighbours and reads as one word. Score settings has a "Syllable Gap" slider.

**Advance over every slot:** `Space` (and the connector commits) advance to the **next slot including rests** — the lyric cursor stops on notes, dots, and rests alike. Rests left untyped simply carry no syllable. At the end of the part the cursor clamps (no wrap, no auto-append). Lyrics-mode keys are handled before note-entry keys, so `-`, `.`, and digits never trigger tie/dot/pitch while in lyrics mode.

**Syllable alignment:** each syllable is rendered horizontally **centered on its notehead**. Because the TickSlot is already widened to fit the widest syllable and the note is drawn at the slot center, centered-on-note equals centered-in-slot, so syllables never overlap their neighbors.

**Connectors:**
- **Hyphen** (`connector: "hyphen"`) draws hyphen glyph(s) on the lyric baseline in the gap to the next sung syllable. A narrow gap renders one centered `-`; a wide gap renders **multiple hyphens distributed evenly** across the gap (count scales with gap width via a tunable spacing constant).
- **Extend / melisma** (`connector: "extend"`, empty-text continuation slots): one **dotted** line (round dots, never dashed or solid) per run of extend slots, per row.
  - Starts at the sung syllable's right edge. Ends just before the part's next note.
  - A note's extent is "own x → next note's x", not its tick column. Other parts' finer notes never split the line.
  - Crossing a barline on one row stays unbroken. Crossing a row/page break splits it: row edge, then the next row's first extended note.
  - A trailing melisma with no next note ends at the last extend slot's right edge.

Multiple lyric lines (verse 1, verse 2) are supported — user adds, removes, and selects the active verse in Voice Settings (the voice panel). Verses stack vertically within the part's lyric band, verse 1 nearest the notes.

**Automatic spacing:** measure width expands when lyrics are long, preventing syllable overlap.

**Multi-voice lyrics:** each part renders its own `lyricLines` directly beneath its own notes (per-part lyric bands, §4.2). There is **no shared-lyrics mechanism** — when two voices sing the same text (S with A, T with B), the user enters the lyrics under the preferred carrier part only and leaves the other part's verses empty, which reproduces the SATB convention directly (see §2.6). The formerly planned `sharedLyricsWith` field was removed in M6.

**Lyrics on dot notes:** A `type: "dot"` Note can carry a syllable too. Common values are `-` (syllable dash) and `_` (melisma extender), but any text is accepted — the lyric data model (`Syllable.text`) is the same for notes and dots. Dot notes participate in melisma `_` extender behavior and in horizontal width calculations (the dot's TickSlot widens to fit its syllable).

**Transient draft overlay in an empty row (M7.5-fix):** the layout engine reserves a lyric band for a part in a given row only when that row already has at least one *committed* syllable for that part (§4.5). Typing the first syllable of a row is therefore a chicken-and-egg case: the draft has nothing committed yet, so no band exists to draw it in. To keep the draft visible while typing, the renderer draws the active draft + caret as a transient overlay positioned at the part's content bottom (plus the standard first-baseline gap) whenever lyrics mode is active and the row has no reserved band for that slot — the same "reserves no layout space" treatment already used for the note cursor and the annotation-mode cursor. The overlay may briefly sit close to (or slightly overlap) the next part's content while typing; this is expected and disappears as soon as the syllable is committed, at which point the row reflows to reserve the band normally.

### 3.11 Dynamics & Text Annotations

Annotations float above the voice row, anchored to a specific note slot. M5 ships a **keyboard-first** annotation workflow (consistent with the keyboard-first note and lyrics input of M2–M4). **M7.5** adds the mouse complement: click an existing annotation to select + edit it, and drag an existing annotation to re-anchor it. There is deliberately **no click-to-create** — an unpopulated annotation band reserves no space and is not a click target, so creating a new annotation stays keyboard-first (`Ctrl+Alt+K` + the toolbar palette) in both M5 and M7.5.

- **Annotation mode:** `Ctrl+Alt+K` enters a dedicated `annotation` editor mode at the slot under the current note cursor (mirrors lyrics-mode entry). `Enter` returns to `select` mode; `Escape` steps back (range → single → no cursor → select mode). This establishes a `Ctrl+Alt+<letter>` convention for mode entry (lyrics-mode entry migrates to `Ctrl+Alt+L` in a later milestone).
- **Bands:** annotations live in two reserved bands above the staff (see §2.6). The cursor navigates between bands and slots:
  - `←` / `→` move to the previous / next slot within the current band (over the same ordered slot sequence used for note/lyric navigation, rests included).
  - `↑` / `↓` move between bands: the full-width **system band** (which sets `partId: null`) and each visible part's **per-part band** (which sets that part's `partId`). The cursor's current band determines the `partId` written on creation — there is no separate "span all parts" toggle.
- **Dynamic palette:** `pp`, `p`, `mp`, `mf`, `f`, `ff`, `sfz` — clickable toolbar buttons. Selecting a value places (or replaces) a `dynamic` annotation at the cursor slot.
- **Text annotations:** `cresc.`, `decresc.`, `a tempo`, `rit.`, `unis.`, `div.`, free text — entered in the right panel's `annotation` editor (a text field plus preset buttons) with an italic toggle bound to `Annotation.italic` and a bold toggle bound to `Annotation.bold`. This covers `text`, `modulationCue`, and `tempoChange` types.
  - A newly created `text` annotation starts italic (`italic: true`) — `cresc.`, `rit.` and similar markings are conventionally italic. `modulationCue` and `tempoChange` start upright.
  - Every new annotation starts not bold. Neither toggle is offered for `dynamic` or `navigation`, which force their own styling (see §4.3 Annotation).
- **Tempo change:** a `tempoChange` annotation stores the bare tempo text in `value` (e.g. `"120"`); the renderer always prepends a `♩=` prefix (rendering `♩=120`). The prefix is presentation-only and is not stored.
- **Rehearsal mark (format 3.8):** a short boxed label (`A`, `B`, `12`) at the start of a measure.
  - Stored as an annotation of type `"rehearsal"`: `partId`, `noteId`, `endNoteId` all null, one per measure.
  - Added in annotation mode with the toolbar's Rehearsal mark button, at the measure under the annotation cursor, whatever band the cursor is in. It is selected so its text can be edited in the panel. Pressing it on a measure that already has a mark selects that mark.
  - Text is 1 to 4 characters. The panel refuses a fifth character. Emptying the field keeps the previous text. No presets, no italic or bold toggle.
  - A new mark's text follows the closest earlier mark: letters continue (`A` → `B`, `Z` → `AA`), numbers continue (`12` → `13`), anything else or no earlier mark gives `A`. Existing marks are never renumbered.
  - Drawn bold in a box, in the row's topmost band (above the key/meter label band), starting at the same x as a segno. It claims no horizontal space and does not touch the bar-number box.
  - Click selects it and enters annotation mode. `Delete` removes it. Dragging does not move it.
- **Modulation cue:** `[1=7]` style — entered as a free-text `modulationCue` annotation, no structural effect. The value stays raw text. A numeral `1`–`7` inside it can carry marks (v34, drawn like the note pass):
  - `5/` or `5\` — a sharp / flat stroke through the numeral.
  - `5.` or `5..` — one or two dots above.
  - `.5` or `..5` — one or two dots below.
  - Marks combine (`.5/`). After the digit, the stroke and the high dots can come in either order. Low and high dots never share one numeral.
  - Parsing is greedy, left to right, max two dots per side. A third dot stays literal text.
  - Anything that doesn't fit stays literal: `0/`, `8.`, `[1#=1]`, a lone `/` or `.`.
  - `text` annotations are never parsed. `5. rit` there is plain text.
- **Repositioning:** re-anchor to an adjacent slot via the arrow keys. **M7.5** adds mouse drag-to-reposition: dragging an existing annotation glyph (past a 4px movement threshold, otherwise the gesture is a click-select) shows a translucent ghost following the pointer; on drop it snaps horizontally to the slot under the drop x and vertically to the band under the drop y (system ↔ a part's band, changing `partId` accordingly), applied as one undo step. `Escape` or dropping on dead space cancels. Free-pixel `xOffset` positioning remains out of scope for v1 and is deferred to v2.
- **Selecting & deleting:** navigating onto a slot that has an annotation selects it (tracked in `editorState.selectedAnnotationId`); `Delete` / `Backspace` removes the selected annotation. **M7.5-fix:** after a delete, the editor re-selects whatever annotation remains at that same slot/band (the new top-of-stack member, if any) instead of clearing the selection — deleting a co-located stack repeatedly no longer requires a cursor round-trip between each delete.
- **Selecting a co-located (stacked) annotation (M7.5-fix):** when multiple annotations share the same slot/band, they render stacked vertically (closest-to-the-notes first). Mouse click selects whichever glyph was clicked directly (§5.2). Keyboard: `Alt+↑` / `Alt+↓` cycles the selection through the stack at the current slot, with wrap-around at either end; plain `↑` / `↓` (no `Alt`) keeps its existing meaning of band navigation and never changes which stack member is selected.
- **Annotation click hit target (M7.5-fix):** each annotation glyph's clickable area is a bounding rectangle sized to the rendered text (not just its painted ink) — matching the precedent already used for lyric syllables. This avoids near-miss clicks (e.g. landing between the thin strokes of an italic glyph) falling through to the note underneath.
- **Key change:** `Ctrl+K` at a measure opens a dialog to set an inline key change. The dialog offers a combined key + `tonicMode` selector, seeded from `effectiveTonicMode(score, measureIndex)` (v24, §4.3) rather than `Score.tonicMode` — so opening the dialog at a measure that already has an earlier key change in effect starts from that change's mode, not the header's. It also has **Italic** and **Bold** toggles (v34). New change: Italic on, Bold off. An existing change shows its stored style. Apply writes both. It writes `Score.measureProperties[measureIndex].keyChange: { key, tonicMode, italic?, bold? }` (v24 shape, moved off `Measure` in v30 — §4.3) — **not** an annotation, and never writes `Score.tonicMode` or any `Part`. The inline label is `<mode>=<tonic>` where `<mode>` reflects that key change's **own** `tonicMode` (e.g. `Do=E`, `La=C#`), rendered by the existing key-change label pass. `Ctrl+K` is captured via `preventDefault()` to override the browser default; the binding is provisional and may be rebound after testing.
- **Time signature change (M7.5-fix):** `Ctrl+Shift+K` at a measure opens a dialog to set a mid-score time signature change, mirroring the key-change dialog above — a numerator (2–12) and denominator (2/4/8) selector, plus the same **Italic** / **Bold** toggles (v34; a new change starts with both on), writing `Score.measureProperties[measureIndex].timeSignatureChange` (v30 — was mirrored across every part's `Measure.timeSignatureChange`) — **not** an annotation, and touches no `Part`. `Ctrl+Shift+K` is checked alongside `Ctrl+K` / `Ctrl+Alt+K` (distinguished by the `shiftKey`/`altKey` modifiers) and is likewise captured via `preventDefault()`; also provisional (the preferred `Ctrl+T` is unconditionally browser-reserved for opening a new tab). See §2.4 for the rendered label and the effective-time-signature layout behavior.

### 3.12 Bar Numbers

- Displayed in a small **bordered box** at the left of each system row.
- The first row is always labeled; later rows show their starting measure number.
- Numbering is 1-based, or **0-based with a pickup**: `displayBarNumber(score, i)` = `i` with a pickup, else `i + 1`. Row 0 then shows `0`.
- A row that starts with the second part of a bar (mid-bar break, §3.13) shows that bar's number in brackets, e.g. `(8)`.
- Same rule in the measure properties panel, the volta range inputs, and the key-change and time-signature dialogs.
- A pickup bar 0 doesn't count toward `measuresPerRow` (§2.4).
- Stored indices (line breaks, voltas, annotations) are unaffected.
- Auto-updates when measures are inserted or deleted.
- Toggleable in Print Settings (on by default).
- **Placement:** the box lives in the left gutter and **reserves no height of its own**. It shares height with the row's top bands (rehearsal, key/meter-change label, volta, system annotation, the first part's annotation band, and chord). The height reserved above the first part's notes is `max(box height, band stack height)`, not their sum. The bands sit at the bottom of that region directly above the notes (keeping their distance to the notes); the box sits at the top. So with bands at least box-tall, the box's top is level with the highest band; with shorter or no bands, the box's bottom rests on the notes' reserved top. The box never extends below it. Rows with tall bands are therefore up to one box height shorter than before.

### 3.13 Layout Control

#### Default: auto-layout

The layout engine arranges measures into rows automatically. User sets a **maximum measures per row** (default: 4, options: 2–8 or custom). The engine places at most that many measures per row. If total minimum note widths (plus lyric syllable widths) exceed the row's available width, the last measure in the current row overflows to the next row automatically — no manual adjustment needed.

#### Manual line break

`Ctrl+Shift+Enter` forces a line break **after the current bar** — bar *N* is the last bar of its row; bar *N+1* starts the next row. (**M7.5-fix UI mapping:** stored semantics are unchanged from M7 — `Score.lineBreaks` still holds the index of the measure that *starts* a new row, so this reads as "toggling on bar N stores N+1"; only the user-facing framing and the toggle sites changed, not the persisted data or its migration.) Re-triggering on the same bar removes the break (a toggle). Toggling on the score's last bar is a silent no-op (there is no next bar to push into a new row). Useful when phrase boundaries don't align with the default measure count.

- Stored as `<print new-system="yes"/>` in MusicXML — **fully supported, no extension needed**.
- Shown as a small `↵` marker beside the **right barline of the bar the break is set on** (i.e. at the end of the row, next to the last bar before the break) — a screen-only editing aid, excluded from print output and reserving no layout space. **M7.5:** a plain click on the marker removes the break immediately (`toggleLineBreak`, one undo step) without touching cursor position or editor mode — the mouse twin of re-pressing `Ctrl+Shift+Enter` on that same bar (§5.2).

#### Manual page break (print-pagination, v27)

The measure context menu offers "Force page break after this bar," mirroring the manual line-break affordance above — same head-of-collapsed-block redirection, same toggle behavior. Stored in `Score.pageBreaks: number[]` (§4.3), same storage convention as `Score.lineBreaks` (a sorted array of measure indices) but a **separate, independent array** — toggling a page break never writes to `Score.lineBreaks`. A page break forces a row break on its own, by definition (a page is a stronger break than a row): the layout engine's row-packing pass treats `Score.pageBreaks` as forcing a row boundary the same way it treats `Score.lineBreaks`, without the two arrays needing to be kept in sync. Because they're independent, a bar can carry a line break, a page break, or (redundantly, if the user sets both) either or both — the row-break effect is identical in every case. Shown as a small `⤓` marker one line below the `↵` marker when both happen to fall on the same bar, so neither is obscured; clicking it removes the break the same way. See §3.20 for the pagination behavior this drives.
- **Block-aware targeting (select-mode-editing-and-layout-fixes, spec v24):** a collapsed multi-rest block (§3.15) is atomic — it can only ever break **before** its own start, never mid-group. If the bar *N* being targeted (or the naive stored index *N+1*) falls inside a collapsed group, the toggle redirects to that group's **first** measure instead of storing an interior index — "this block starts a new row." The `↵` marker then renders at the bar immediately *before* the block's start (the block's own left/start edge), consistent with the "break before bar N+1" semantics everywhere else — not at the block's right edge, which was the pre-v24 behavior and disagreed with both the marker's own "after bar N" framing and reflow (a later expand of the block could break mid-former-block). There is no "break after block" gesture — only break-before is offered.

#### Mid-bar break (format 3.11)

A break **inside** a bar. The bar stays one bar in the data: bar numbers, validation, playback order and export do not change.

- **Where:** after a whole number of eighths from the bar's start, so quarter and eighth boundaries only.
- **Add:** right-click a note → **Force line break after this note** or **Force page break after this note**. No keyboard shortcut.
- **One per bar.** Asking for the other kind at the same position switches it and keeps the barline. A different position is rejected.
- **Rejected**, with a toast "Can't break here" and the reason:
  - the bar is in a collapsed multi-rest
  - the position is at the bar's start or end
  - the position is inside a tuplet in any part (hidden parts too)
  - the position is not on a quarter or eighth boundary
- **Something runs across the position** (any part, hidden parts too):
  - A **rest** is split into two rests, silently. It sounds the same.
  - A **held note** is not cut without asking. A toast names the part, says why, and offers **Split and break**. That turns the note into a shorter note plus a sustain dot (`5` → `5 .`), which sounds the same. Lyrics, slurs and ties stay on the note.
  - Splitting and adding the break are one undo step. Removing the break later leaves the split in place.
- **Barline at the break:** none (default), normal, double, final, heavy or double heavy. Chosen in the right-click submenu **Barline at this break**. It is drawn at the end of the first row.
- **Rows:** the second part always starts a row. It does not count toward the measures per row when it leads that row.
- **Marker:** `¦↵` (line) or `¦⤓` (page) at the break, screen only. Clicking it removes the break.
- **Ignored, not deleted:** if later edits make the position illegal, the bar draws whole and an orange marker sits at its right edge. Undoing the edit brings the break back.
- **Measure edits:** breaks move with their bar on insert and delete. A duplicated bar gets no break. Collapsing a range that holds a break is rejected.
- **New part:** its rests are cut at existing breaks, so it never blocks one.

#### Measures per row

Global setting in Score Settings panel. Can also be overridden per-row by using manual line breaks.

### 3.14 Multi-voice Editing

- **Hidden parts are skipped by navigation (v32).** Navigation never lands the cursor on a part hidden in its row. It jumps to the nearest shown position, or stays put.
  - Covers: `↑`/`↓`, `←`/`→`, `Tab`/`Shift+Tab`, `Shift+←`/`→`, annotation- and lyrics-mode stepping, auto-advance after entry.
  - If an edit hides the cursor's own part, the cursor stays (not drawn). Input there still works.
- The active voice row is highlighted with a colored left border in the voice's `color`. The border spans the voice's own content band — starting at the voice's annotation band (its dynamics) when present, else its note content — so for the top-most voice it does not cover the bar-number box row or the system annotation band.
- **The active voice always follows the cursor.** Any action that moves the cursor to another voice (arrow navigation, `Tab`, note clicks, lyrics/annotation part switches, voice-panel selection) updates the active voice and moves the highlight with it.
- `↑` / `↓` moves between voice rows in note input mode.
- Each voice is independently editable.
- **Voice color is user-editable:** each voice row in the voice panel shows a color swatch that opens a color picker; the chosen color is stored on `Part.color` and drives the panel's border indicators and the canvas highlight. All color indicators derive from `Part.color` (never from the voice's name).
- **Measure validation:** if a measure does not sum to the correct duration for the time signature, it is flagged with an orange border spanning that voice's band in the measure (same vertical extent as the active-voice highlight). Incomplete measures are valid during editing but flagged.
- Barlines are always vertically aligned across all voices.

#### Extract divisi

**To use it:** voice panel → **⋯** next to a part → **Extract divisi…** → pick a target → **Extract**.

**What it's for:** a MuseScore file that puts two parts on one staff (S+A, T+B) imports as one part full of split notes. This moves the lower part out in one step.

**What moves:**

1. Each split note gives up its **last** voice line: line 2 of a 2-line note, line 3 of a 3-line note. The earlier lines stay.
2. The moved pitch becomes the target note's own pitch (line 1).
3. A **unit** = the note + its sustain dots. It may cross a barline, and moves whole or not at all.
4. A unit inside a tuplet takes the whole tuplet group with it. The group's other members become rests in the target.

**When it's skipped:** the target must be all rests (or rest-dots) over every tick of the unit, in every bar it touches. Otherwise:
- the split stays on the source, untouched
- it counts as **skipped**, and the preview lists the first 5 bars with a skip

The target's rests are re-divided to fit. Leftover rest time is rewritten as plain rests split at beats, like typing does.

**Copied to the target:**
- pitch, duration, tuplet, sustain dots, articulations
- the tie, only when the tied-to note also moves with the same pitch

**Not copied:** slurs, lyrics, chords. The source keeps all of its own.

**Dialog:**
- **Move to.** "New part — S (lower)" first, then every other part.
  - Default: the part right below, if it's silent under at least half the split notes. Otherwise New part.
- **Bars.** Whole part (default), or Selected bars only (needs a range selection; covers every bar it touches).
- **Copy unison notes** (on by default). An unsplit note in a rest-to-rest phrase that has a split note is copied too, since both parts sing it. The source keeps it.
  - It's a guess: about 75% right on a real score. A unison that doesn't fit is dropped quietly, not counted as skipped.
- **Preview:** pitches moved, unisons copied, skips, first 5 skipped bars. Extract is disabled when nothing moves.
- **Result:** a toast with the counts. One undo reverts everything, including a new part.

**New part:**
- Inserted right after the source.
- Name: source name + ` (lower)`. If that's taken, ` (lower 2)`, ` (lower 3)`… The source name is never parsed.
- Copies the source's colour, visibility and both hide settings. Starts as rests, no lyrics.

### 3.15 Collapsed Multi-rest

- The user **manually** selects a range of empty measure columns (every part rest-only across the range, per §2.7) and collapses them to a multi-rest block.
- **M7:** reachable keyboard-first — a toolbar button and `Ctrl+Shift+M` collapse the current rest-only selection, or expand the block the cursor is currently on.
- **M7.5:** a single click on a collapsed block selects it (the existing block-spanning cursor rect over the group head, no note-level cursor inside); a double click expands it via `expandMeasures` (one undo step) without entering input mode afterward. The right-click context-menu path ("Collapse to multi-rest" / "Expand") is also M7.5, alongside the rest of the mouse-driven editing UX (§5.2). **M7.5-fix:** the context-menu "Collapse to multi-rest" item honors an active multi-measure range selection when the right-clicked measure falls inside it — collapsing the whole selected range in one action, the same as `Ctrl+Shift+M`/the toolbar button — falling back to just the single right-clicked measure when there is no such selection.
- A range containing a partial bar (a pickup or closing bar, `partialLength` non-null) cannot be collapsed; it is rejected like any other structural event in the range.
- **Rehearsal marks and chords (format 3.8):**
  - A rehearsal mark on any measure of the range except the first rejects the collapse. A mark on the first measure is allowed: it sits at the block's left edge.
  - Any chord in the range rejects the collapse, because a collapsed block has no chord slots.
  - The toast for a mark names it: `Can't collapse across rehearsal mark "B" (bar 12). Collapse each side separately.`
- **Key, tempo and time signature changes at the block's start:**
  - A key change (`keyChange`) or time signature change (`timeSignatureChange`) on the range's first measure is allowed. Its label is drawn at the block's left edge, in the usual key/meter label band.
  - A tempo change (`tempoChange` annotation) is allowed only at the start of the range: on its first measure, anchored to that measure's first note (or measure-anchored). It is drawn just inside the block's left barline.
  - A key or time signature change on any later measure, or a tempo change anywhere else in the range, rejects the collapse as a structural event. A collapsed block has no inner positions to draw them at.
- Visual: a thick horizontal bar spanning the collapsed measures in every visible part's band, with the measure count above the top part's band; normal barlines remain at both edges of the block.
- The cursor treats a collapsed block as a single navigation stop; any content-changing key pressed while on the block first expands it (its own undo step), then applies the edit normally.
- MusicXML export: individual rest measures are written normally (or using `<measure-rest/>`).
- A range holding a mid-bar break (§3.13) cannot be collapsed; it is rejected like any other structural event.
- **v30:** `collapsed` and `collapseGroupSize` moved from `Measure` (duplicated per part) to `Score.measureProperties` (§4.3) — one value per measure index, shared by every part. Collapsing writes a single `measureProperties` entry per measure and touches no `Part`; per-part collapse was never actually reachable (Mode A's aligned barlines make it geometrically impossible) and the data model no longer permits it to be expressed at all.

### 3.16 Audio Playback (v2)

> **Playback is deferred to v2.** v1 ships without audio. The data model fully supports it.

v2 features:
- Playback powered by Tone.js with a sampled piano soundfont.
- `Space` toggles Play/Pause.
- Playback cursor moves through the score.
- Voice mute/solo in the bottom bar.
- Tempo override for playback.
- Loop range selection.

### 3.17 Full Playback (v3)

> **Full playback is v3.** This means instrument assignment per voice, dynamics affecting playback volume, tempo changes, and possibly MIDI export.

### 3.18 Save & File Management

Following the draw.io model: **autosave to localStorage + explicit save to local file**.

| Mechanism | Behaviour |
|---|---|
| Auto-save (localStorage) | Score saved every 30s and on every significant edit. Survives browser refresh without user action. |
| Save to file (`Ctrl+S`) | Exports a `.notangka`-format file (JSON) to disk with the `.fonata` extension (v33). A file that was opened under another name keeps that name as the suggested save name. The JSON is written compact — no indentation or whitespace — to keep files small. |
| Open file (`Ctrl+O`) | Loads `.fonata`, legacy `.notangka` or `.json` from disk. MusicXML opens through File → Import MusicXML… (§3.19), never through `Ctrl+O`. The extension is only a file-picker filter — the contents decide whether the file loads. |
| New score (`Ctrl+N`) | Opens setup panel. Prompts to save if unsaved changes. |
| Recent scores (browser) | **File → Recent**: up to 10 scores kept in this browser (IndexedDB). The current score is stored there before New, Open or a restore replaces it. Details below. |

**Two kinds of saved (2026-11-20).** The words "saved" and "unsaved" alone were misleading: every edit is already kept in the browser, but not in a file.
- **Kept in this browser** — always true, through autosave. Survives reload and closing the tab, but not clearing site data, another browser or another device.
- **In a file** — true only right after Save (download) or Open, until the next edit.

**"Not in a file" tracking.** `uiState.isDirty` means "the score has changes that are not in a file". It is true after any score edit and false after Save or Open.
- **It survives a reload.** `isDirty` and `currentFilename` are stored under their own localStorage key (`not-angka-file-state-v1`) and restored on load. Before this, a reload started clean, so Open replaced unsaved work without asking.
- **Top bar status** next to the file name:
  - `isDirty` → "Not in a file" (tooltip: kept in this browser; Save downloads a `.fonata` file).
  - Clean after Save/Open → "Saved to file".
  - A score never saved or opened, with no edits (the start-up sample) → nothing.
- **New / Open / Recent ask first** while `isDirty`. The dialog says the changes are only in this browser, that they will be kept under File → Recent, and offers:
  - **Download first** (primary) — saves the `.fonata` file, then continues.
  - **Continue without downloading** — continues; the score is still kept in Recent.
  - **Cancel**.
- Closing the tab, reloading or navigating away shows the browser's own "Leave site?" prompt (`beforeunload`) while `isDirty`. The text can't be customised.
  - The listener exists only while dirty, so clean pages keep the back/forward cache.
  - Best effort: some mobile browsers ignore it.

**Recent scores.** A safety net, so replacing the current score never loses it.
- **What is stored** per entry: the score as a `.fonata` envelope string, its title, its file name (if any), when it was stored, and whether it was "not in a file".
- **When.** Right before New, Open or a Recent restore replaces the current score. Skipped for a score that was never saved or opened and has no edits (the start-up sample).
- **Limit.** The newest 10 entries. Storing an entry whose contents match an existing one refreshes that entry's time instead of adding a copy.
- **Restore.** Asks first while the current score is not in a file (above). Runs the same parse pipeline as Open. A failed parse shows the Open error and leaves the current score untouched.
- **Remove.** Each entry has a remove button. Removing is permanent.
- **Browser only.** Entries never leave the browser. If IndexedDB is unavailable (some private modes), the menu says so and New/Open work as before.

> **`.notangka` file** is UTF-8 JSON containing an envelope, not a bare `Score`:
>
> ```typescript
> interface NotangkaFile {
>   format: "notangka";        // identifies the file as belonging to this application
>   version: string;           // .notangka format version at time of save, "MAJOR.MINOR"
>   score: Score;              // the complete score
>   exportPrefs: Record<string, unknown>;  // reserved for output-target preferences not part of the score itself (`exportPrefs.musicxml`, the MusicXML export settings, §3.19); written on every save, defaulted to {} when absent on read
>   savedAt: string;           // ISO 8601 timestamp of when the file was written
> }
> ```
>
> The envelope carries no editor or view state — zoom, cursor position, active part, selection and panel state stay in `UserViewState` / localStorage, outside the file. MusicXML is always **derived** from `score`, never the reverse.
>
> Save always presents a destination choice (there is no silent overwrite of a previously opened file, absent the File System Access API) and suggests a filename from the current filename when one is known, or the score title otherwise.
>
> **Open accepts three input shapes**, checked by positive discriminator before validation so an unrecognised shape is reported as such rather than as a wall of missing-field errors:
>
> 1. **Envelope** — `format === "notangka"`. Score comes from `score`, preferences from `exportPrefs`.
> 2. **Bare score** — no envelope wrapper, `Score` fields at the top level. This is the shape held in browser storage today. `exportPrefs` defaults to `{}`.
> 3. **Storage dump** — `{"not-angka-score-v1": "<json string>"}`, produced by the manual DevTools workaround (`export-import-data-manually.md`). The inner string is parsed once (bounded, non-recursive beyond one level) and treated as a bare score.
>
> **Two-tier failure model on open:**
>
> | Tier | Cases | Outcome |
> |---|---|---|
> | Hard failure | Invalid JSON; matches none of the three shapes; `version` newer than `CURRENT_VERSION`; `version` has no resolvable migration path | Error reported, current score left untouched |
> | Soft failure | Parses and matches a shape, but fails score-schema validation | Offending fields listed; user offered load-anyway or cancel; declining leaves the current score untouched |
>
> New Score remains available and functional regardless of what was loaded, so a user who loads an invalid file always has a way out.
>
> **Hydration from localStorage** runs the identical parse → shape-recognition → version-gate → validate pipeline as file open, so the two paths cannot drift. A failure is **not** resolved silently:
>
> 1. The exact stored string is copied to `not-angka-score-v1-recovery` before anything renders. No dialog choice clears it; only the next failed hydration replaces it.
> 2. Autosave pauses (`uiState.storageRecovery !== null`) — for every store change, not only score edits.
> 3. A blocking dialog (not dismissible by Escape or outside click) gives the reason and offers **Download raw data** (dialog stays open), **Start a new score** (New Score defaults) and, for a soft failure only, **Keep editing**. Either of the last two resumes autosave.
>
> - Hard failure: starts on the default score.
> - Soft failure: loads the partly valid score behind the dialog.
> - Reverses the old "soft failure loads with a non-blocking warning" rule. That rule was unsafe because autosave overwrote the stored copy. With autosave paused and a backup written, a blocking dialog loses nothing.

#### `.notangka` versioning convention

- Version string format: `"MAJOR.MINOR"` — e.g. `"1.1"`.
- **MAJOR** bump: breaking schema change (a field is removed, renamed, or has an incompatible type change). Old files require a migration function.
- **MINOR** bump: additive change only (new optional field added). Old files load without a migration — the new fields take their documented defaults on read.
- Every score written by the app — to a file or to browser storage — carries `CURRENT_VERSION` as its `version`, so an edited score is never mistaken for an older one on the next load.
- Initial version: `"1.0"`. Current version: `"3.11"`: adds `Score.midBarBreaks` (line or page breaks inside a bar, §3.13) and six Print Finishing switches in `ScoreDisplaySettings` (§3.20); additive, no migration, older files read `[]` and `false`. Before that, `"3.10"`: removes `Score.composerLabel`; on load an older file's label is prepended to `composer` with a space (`foldLegacyComposerLabel`, no chain step since same MAJOR). Earlier: 3.9 added `ScoreDisplaySettings.titleCreditGap` (additive, older files read `0`).
- `"3.8"` added, all optional, with no migration:
  - `Score.chords` (the chord line). Older files read `[]`.
  - `ScoreDisplaySettings.showChords`. Older files read `true`.
  - the `"rehearsal"` annotation type.
  - It also limits `tuplet.ratio.actual` to whole numbers 2–11, and stops adding the `Arr. ` prefix to the arranger (§3.1). The stored arranger text is not rewritten.
- Earlier versions: `"3.7"` (adds optional `Note.divisi`, split pitches on one note; additive, no migration, absent means unsplit). `"3.6"` (v34 — adds optional `italic` / `bold` on `KeyChange` and `MeasureProperty.timeSignatureChange`; additive, no migration, absent means the per-kind default). `"3.5"` (adds `ScoreDisplaySettings.lyricSyllableMargin`; additive, no migration, older files read `1.5`). `"3.4"` (adds `MeasureProperty.partialLength`, a bar's own expected length — pickup and closing bars; additive, no migration, older files read `null`). `"3.3"` (adds `ScoreDisplaySettings.lyricFontSize`; additive, no migration, older files read `null`). `"3.2"` (v33 — adds the optional `Annotation.bold`; additive, no migration, and absent means `false`). `"3.1"` (v32) added `Part.hideWhenEmpty` and `ScoreDisplaySettings.showAllPartsOnFirstSystem`; additive, no migration). `"3.0"` (v31) was the second MAJOR bump; see below. `"2.0"` was the first (v30). `"1.4"` added `Annotation.endNoteId`; `"1.2"` added `Score.pageBreaks`; `"1.1"` added `ScoreDisplaySettings.pageSize` and `.showBarNumbers` — all additive, no migration registered for any of those steps).
- The app defines a single constant `CURRENT_VERSION = "3.8"` — the only place the current format version is stated. On load, if `score.version !== CURRENT_VERSION`, the migration module runs.
- **The 1.4 → 2.0 migration (v30)** is the first registered MAJOR-bump step, moving `Measure.barlineEnd` / `.timeSignatureChange` / `.keyChange` / `.collapsed` / `.collapseGroupSize` and `.index` off every part's measures and into `Score.measureProperties` (§4.3). It also folds in the legacy bare-string `keyChange` normalization (previously a separate unconditional pre-pass) since this is the last point the pre-2.0 shape is in hand. Two conflicts a defective build's file could contain are handled without refusing the file: parts disagreeing on one of the five values resolve to `parts[0]`'s value, reported to the user as a soft-failure issue; parts with differing measure counts are padded — never truncated — up to the longest part's count with rest-filled measures.
- **The 2.x → 3.0 migration (v31)** is matched by MAJOR version, so it applies uniformly to any pre-3.0 file. It coerces the retired `barlineEnd` values `"repeatOpen"`/`"repeatClose"` to `"normal"`, reporting one soft-failure issue per affected measure — neither the author's intent nor the rendered position is recoverable, since the value was never settable from the UI, so coercing rather than guessing a translation is the honest move (see decision-history.md). No repeat mark is ever inferred from the coerced value. Missing `Score.voltas` defaults to `[]`.

#### Migration module interface

```typescript
// Each migration handles one version step.
interface Migration {
  from: string;                          // source version, e.g. "1.0"
  to: string;                            // target version, e.g. "2.0"
  migrate: (raw: unknown) => { result: unknown; issues: string[] };
  // transforms old shape to the new Score type; `issues` (v30) carries soft-failure
  // messages the migration itself produced (e.g. parts disagreeing on a value), merged
  // into the same issues channel schema validation reports through
}

// On file load (pseudo-code):
// 1. Parse JSON → raw object, read raw.version
// 2. Find the chain: every registered step whose `from` shares raw.version's MAJOR number,
//    walked until CURRENT_VERSION is reached — one step's `from` covers every MINOR of that MAJOR
// 3. Apply each Migration.migrate() in sequence, collecting `issues`
// 4. Validate the result against the score schema; combine migration issues + validation issues
// 5. Return fully-typed Score (soft failure if either step produced issues)
```

> Migrations are registered in a single array. A step's `from` is matched by MAJOR version, not by exact string — a MAJOR bump's shape change applies uniformly to every MINOR revision of the prior MAJOR, since they share the pre-bump shape. If no path exists, the app shows an error ("file was created with a newer version of the editor").

### 3.19 MusicXML Import / Export

#### Export

Run: File → Export MusicXML → pick settings → Export. Downloads `<title>.mxl` or `<title>.musicxml`, by the Format setting (`Untitled Score` when the title is empty).

- **XML:** MusicXML 4.0 `score-partwise`, using only elements that also exist in 3.1. Compatible with MuseScore, Sibelius, Finale, Flat.io.
- **Compressed file (`.mxl`):** a ZIP with exactly three entries, in order:
  - `mimetype`, stored uncompressed: `application/vnd.recordare.musicxml`
  - `META-INF/container.xml`: one rootfile `score.musicxml`, media type `application/vnd.recordare.musicxml+xml`
  - `score.musicxml`: byte-identical to the uncompressed export
  - Entry times are fixed, so the same score and settings always give the same bytes.
- **Dialog settings** (saved in `exportPrefs.musicxml`, see §3.18):
  - **Base octave** (1–7, default 4): the octave of an undotted `1` for a part with shift 0.
  - **Format** (default Compressed): Compressed (`.mxl`) or Uncompressed (`.musicxml`). Missing or unknown saved value → Compressed.
  - Per part: **Include** (defaults from visibility, not saved), **Octave shift** (−2…+2, default 0), **Clef** (Treble, Treble 8vb, Bass).
  - A live hint under each row shows where an undotted `1` lands, e.g. "An undotted 1 sounds as Eb3".
  - A clef follows the shift only when first filled. Changing the shift later never moves a clef the user picked.
  - Export is disabled when no part is included.
- **Pitch:** the tonic letter of the key in force sits in the base octave plus the part's shift. Degrees count up from it, octave dots add or remove octaves. Tonic mode (Do / La) never changes pitch.
- **Accidentals:** each note's `<alter>` is computed alone (key signature ± its own mark). A separate pass prints `<accidental>` where a staff reader needs it, using Western bar rules.
- **Dots and ties:** single-dot-max collapse, tied chains, leading-dot continuation across the barline (§4.4.1). Tie targets come from the same function the editor draws ties with.
- **Mid-bar breaks (§3.13):**
  - No `<print>` is written for the break itself.
  - A break with a barline writes `<barline location="middle">` at that position. A sustain that would cross it is written as tied notes, and a whole-bar rest is not collapsed.
- **Beams** are computed from the exported notes (§4.4). **Slurs** → `<slur>` with numbers and `placement`, no Bézier values.
- **Everything else** (barlines, repeats, voltas, pickup bar, line/page breaks, dynamics, hairpins, tempo, navigation, text, modulation cues, rehearsal marks, chords, lyrics, credits): see the §4.4 table.
- **Not written:** part colours, `hideWhenEmpty`, display settings other than page size, the heavy opening barline, the "Created with Fonata" watermark, multi-rest collapse state, any custom namespace. Every note is `<voice>1</voice>`.
- If the serializer throws, an error toast shows and nothing downloads.

#### Import

Run: File → Import MusicXML… → pick a `.mxl` / `.musicxml` / `.xml` file → set the dialog → Import. Cancel at any step leaves everything as it was.

1. **Unsaved changes** are asked about first, same prompt as Open. The score you replace goes to File → Recent.
2. **Unreadable files** show a toast and change nothing: broken XML, a non-`score-partwise` root, no note or rest in any part, a compressed file that can't be unpacked or has no score in it, or a compressed score over 50 MB uncompressed ("too large"). `Ctrl+O` never accepts MusicXML, compressed or not.
   - **Compressed files** are recognised by their bytes (ZIP signature), whatever the name.
   - **Score entry:** the first `container.xml` rootfile with no media type or a MusicXML one, whose path exists. Fallback: the first `.musicxml` / `.xml` entry outside `META-INF/`. Every other entry is ignored.
   - **Size cap:** 50 MB, on the score entry's uncompressed size, checked before it is unpacked.
   - After unpacking, everything below applies exactly as for an uncompressed file.
3. **Dialog.** One row per **candidate** = one (part, staff, voice) found in the file. Each included candidate becomes one Fonata part.
   - Up to **10** included. Extra candidates start excluded. Import is disabled with none included.
   - **Key** and **Tonic mode** are prefilled from the first `<key>` (minor `<mode>`, or no `<mode>` and the lowest voice ending on the relative minor's tonic → La, else Do). No key → C / Do.
   - **Base octave** (1–7, default 4) and per-candidate **Octave shift** (−2…+2, default 0), same meaning as in the export dialog. The shift is **never guessed** from clef or range.
   - Each row shows a live dot range ("−2 … +1 dots"). It turns red and counts notes past ±4 dots.
4. **Replace.** The new score has no file name and is marked "not in a file". `exportPrefs.musicxml` holds the chosen base octave, shifts and clefs (F clef → Bass, G with octave −1 → Treble 8vb, else Treble), so exporting again reuses them.
5. **Report.** If anything was dropped, rounded, respelled or guessed, a modal lists each kind once with a count and up to 5 bar numbers (pickup = bar 0). Otherwise a toast says how many parts and bars came in.
6. **Stacked-parts hint.** Shows after the report closes (or right away with no report). Import only: never after Open, Recent or New Score.
   - **Trigger:** a part with ≥ 8 split notes that are also ≥ 20% of its notes. The part below plays no role.
   - **Each candidate's target:** the part right below if it's silent under ≥ 50% of the split notes, else a new part (§3.14 naming).
   - **Shows:** each "source → target", plus the path: voice panel ⋯ → Extract divisi….
   - **Extract now:** opens Extract divisi pre-filled for each candidate in turn. Closing one dialog, confirmed or not, opens the next.
   - **Not now:** closes, no change.
   - Thresholds are named constants in `src/model/accessors/divisi-split.ts`.

Rules (details: the §4.4 table and §4.4.1):

- **Pitch:** degree = letter steps from the key's tonic letter + 1. Octave dots = written octave − base octave − shift − 1 when the letter wraps past B. Tonic mode never changes the result. A note beyond ±4 dots is kept, and reported.
- **Accidentals:** from `<alter>` against the key signature, per note. Printed `<accidental>` marks are ignored. A double sharp/flat against the key is respelled to the neighbouring letter (reported).
- **Keys outside the list:** seven sharps → stored as Db, seven flats → B. The numerals are the same.
- **Lengths** come from `<type>`, dots and `<time-modification>`, never `<duration>`. `<duration>` only places notes in time and finds gaps.
- **Bars are filled to length** with rests. A bar that runs over stays as written and shows as invalid.
- **Closing bar:** only when bar 1 is a pickup. A short last bar keeps its own length (`partialLength`), no rests added. Without a pickup, a short last bar is filled like any other.
- **Notes split at beats** like typed notes (`splitRunAtBeats`, shared with entry). A pickup bar counts beats from its end.
- **Ties between equal pitches become sustain dots**, across barlines too. Tuplets and notes carrying a lyric, articulation or slur mark stay a `tied` note.
- **Chords → divisi.** Own files keep file order. Foreign chords sort high → low, top 3 kept.
- **Not imported:** layout (breaks, page size, margins, colours), other files inside a `.mxl` (PDFs, images, extra rootfiles), `score-timewise`, voices above 1 (each voice is its own part), grace notes, most ornaments (counted in the report).
- **Modulation cues** come back as plain text.

### 3.20 Pagination and PDF Export

- File → Export → PDF renders the score to a print-ready PDF.
- **PDF filename:** while printing, `document.title` is replaced by the trimmed score title (fallback `Fonata`) so the browser suggests `<title>.pdf`; it is restored on `afterprint` (`usePrintDocumentTitle`). Not verified in Safari.
- **v1:** Browser Print API with a print-specific CSS stylesheet. The score SVG renders identically in print mode — same layout engine, same visual output, differing only in what surrounding interface chrome is shown. Interface chrome (top bar, toolbar, side panels), editing affordances (cursor, selection highlight, active-part indicator) and any open dialog/popover/toast are suppressed in print; hidden parts stay hidden.
- **No print dialog of our own (v45).** **Print / Export PDF** (File menu), the top bar's Export PDF and the browser's `Ctrl+P` all go straight to the browser's print flow. What prints is what the canvas shows. *This removes the v44 dialog, whose settings changed only the printout, so the user could not see their effect while choosing.*
- **Architecture note:** The rendering layer is kept **decoupled from the print mechanism** from the start — the SVG renderer produces a self-contained SVG document that can be passed to any output pipeline. This makes it straightforward to add a PDF library (jsPDF, PDFKit) or a server-side Puppeteer pipeline in v2 without restructuring the renderer.
- Page settings (v1): page size (A4/Letter/A3), margins, font size, measures per row override, bar numbers on/off.
- **All page settings persist in the score** (`Score.displaySettings`, §4.3) — not in `UserViewState` — so a saved `.notangka` file reproduces the same printed output on any machine.
- **Where they are edited (v28).** All five controls live in the **score section of the properties panel** (§5), alongside the score's other document-wide settings. Adjusting any of them updates the canvas immediately. Because the editor renders the score in paginated page view, the editing canvas *is* the print preview — no separate preview surface exists or is needed.

  *This supersedes the v27 design, which placed the five controls in a dedicated print-settings dialog reached from the PDF export action. That dialog was never built. After pagination landed, page size determines where every page break falls **while editing**, so these settings govern what the document is on screen, not merely how it prints; housing them behind the print action would misrepresent them, and would create a second surface writing score fields that the properties panel already writes.*

  Because these settings no longer have a dedicated entry point of their own, Score Settings must be reachable deliberately and not only by clicking the score header (§5). The top bar's settings control opens the score settings panel.
- **Invoking print.** All entry points print immediately. No settings step: every setting is already applied to the visible score.
- **The editor's control ends at the print dialog (accepted v1 limitation).** Scale factor, paper selection, and browser-injected headers and footers belong to the user's print dialog, not to the application. At a scale other than 100%, or on a paper/`pageSize` mismatch, a page box exceeds its sheet and fragments — visibly and uniformly from the first page, not silently and progressively on later ones (see *Structural, not geometric* below). Removing this dependence would require generating the PDF directly instead of delegating to the print pipeline, which is out of scope for v1 and is the v2 upgrade path the architecture note above preserves.
- **The application shell must release its screen layout for print.** On screen the editor is a viewport-filling shell: the outer container is one viewport tall and the row holding the canvas clips its overflow so that only the canvas scrolls. In print this is fatal — a viewport-height document is one page tall, and every page after the first is discarded before the print pipeline sees it. Under print styles, therefore, no ancestor of the canvas may retain a fixed or viewport-relative height, clip overflow, or size the canvas by flex distribution; flex ancestors become block containers, since flex containers fragment unreliably across page boundaries. The printable document's height must equal the total height of all pages.
- `showBarNumbers` is a layout-engine input, not a CSS toggle: turning it off reclaims the bar-number gutter width for measure content rather than leaving an empty gap, identically on screen and in print (§4.5).

**Pagination (print-pagination, v27).** A system row is never split across a page boundary. When a row's bottom edge would fall below the current page's content area (the page bounded by the score's top and bottom margins), the row starts at the top of the next page's content area instead, leaving the remaining space on the previous page empty. A row taller than a full page's content area — for example many parts each carrying several lyric verses — is placed at a page's content top and allowed to overflow past the content bottom; the layout never retries placement for it.

**Structural, not geometric.** Page division is determined by the document's own page containers (`ScoreCanvas` emits one `<svg>` per page — §4.5), not by where the browser happens to crop a continuous image of the score. This is what lets a page's content survive the user's chosen print scale: printing at 80% still carries the same rows on each page, only smaller, and a six-page score's last page is unaffected — page assignment does not accumulate error down the document the way it would if pagination depended on a coordinate inside one tall SVG. Above 100% scale, or on a paper/`pageSize` mismatch, a page box exceeds its sheet and fragments — visibly and uniformly on the first page, not silently and progressively on later ones.

**Manual page breaks.** The user can force a page break before a chosen measure independently of automatic pagination, mirroring the existing manual line-break affordance (§3.13). Forced page breaks are stored in `Score.pageBreaks: number[]` (§4.3) and persist with the score. A forced page break also forces a row break — the measure it precedes always begins a new system row as well as a new page.

**Mid-bar page breaks.** A mid-bar break of kind "page" (§3.13) also starts a new page, with the second part of the bar.

**Page furniture.** Each page carries: the full title block (title, subtitle, composer, lyricist, arranger, key/meter/tempo line) on the first page only; a running head (a shorter heading identifying the score) on every page after the first; the footer text at the bottom of every page; and a page number on every page.

#### Print Finishing (v45, format 3.11)

Six switches that polish a finished score for paper. The canvas shows them as soon as they are switched on, and print matches the canvas. All are off by default, so an old score looks as before.

- **Where:** Score settings → **Print Finishing**, the last section, collapsed by default (§5.1).
- **Stored** in `ScoreDisplaySettings` (§4.3), one undo step each, saved with the score.
- **Same rows and pages.** They move and widen what is already placed. No bar changes row, no row changes page.

| Toggle | What it does |
|---|---|
| Stretch rows to the page width | Widens a row to the right margin, sharing the extra between note slots in proportion. The score's last row keeps its width, unless it is in a lined-up group. A row is never narrowed. |
| Line up barlines | Neighbouring rows with the same number of columns share column widths. A column is a bar, a piece of a bar (mid-bar break) or a collapsed block. A group too wide for the page is not lined up. |
| Verse numbers | (`showVerseNumbers`) A part showing text in two or more verses in a row gets `1.` `2.` … left of the row, bold, at lyric size. |
| Hide part labels | No part labels. With Verse numbers off and Stretch on, the rows take the label space. |
| Key and tempo on one line | `Do = D  4/4  ♩ = 72  <tempo text>`. The rows on page 1 move up by the freed line. |
| Fill page height | Shares each page's leftover height between its rows, up to 32px per gap, staying clear of the footer. The last page never gets a larger gap than the page before. A one-row page is unchanged. No effect in pageless view, which has no page bottom. |

- **A group of lined-up rows ends** after a row closed by anything but a normal barline or none (a mid-bar break's barline counts), after a repeat end, and before a repeat start, key change or meter change.
- **With Stretch rows on,** a text annotation that would pass the right margin ends at the margin instead.
- **Known cost:** with Stretch rows on, notes in a row shift sideways as you type in it, because the row always fills the width. That is why the section says to leave it until the notes are done.
- **Not handled:** verse numbers typed into a syllable print twice. Turn Verse numbers off for such a score.

**Page and pageless view modes.** The editor offers two on-screen presentations:

- **Page view** (default) — the score is divided into pages exactly as it will print, with page boundaries visibly drawn.
- **Pageless view** — the score is presented as one continuous run of rows with no page division, matching the pre-pagination presentation (the MuseScore Continuous-view equivalent).

The chosen mode is a per-user preference stored in `UserViewState` in localStorage (§4.3) — it is never part of `Score` and never travels with a shared `.notangka` file. Printing always produces paginated output regardless of the view mode being viewed on screen.

**Margins are true millimetres.** `Score.displaySettings.margins` (§4.3) is interpreted as millimetres and converted to rendering pixels at the layout boundary (96dpi) — not consumed directly as pixel values. This is a visual break from pre-v27 behavior: margins grow from what had been an unlabelled 15px to their documented 15mm (~56.7px).

### 3.21 Repeats and Voltas (v31)

- **Repeat marks are booleans, not barline values, and supersede the barline without discarding it.** `repeatStart`/`repeatEnd` on `Score.measureProperties[i]` (§4.3) open/close a repeat at that measure's left/right edge respectively. While `repeatEnd` is true, `barlineEnd` is preserved but not rendered — the properties panel shows it disabled, not blank — and turning `repeatEnd` off restores it. A measure with `repeatEnd` may also carry `repetitionCount: number | null` — rendered as `3x` above the close mark; `null` means the conventional two passes and renders nothing. The count is independent of any volta.
- **Repeat marks use the standard shape (v36):** heavy bar outside, thin bar, dots facing the repeated music. Start `‖:` (heavy, thin at +4px, dots at +7.5px); end `:‖` mirrored. Before v36 they were a heavy bar and dots only.
- **`repeatEnd` + `repeatStart` at a shared boundary merge into one combined back-to-back mark** (`:|‖|:` — one shared heavy bar, a thin bar and dots each side), rather than drawing two overlapping glyphs. Split by a row break, it renders as a closing mark ending the earlier row and an opening mark starting the next.
- **Voltas** (`Score.voltas`, §4.3) are 1st/2nd-ending brackets covering a measure range, editable from the properties panel (text + numeric start/end) once selected. The bracket hooks downward at the volta's **true ends only** (v35): the left hook on its first segment, the right hook on its last. The hook never varies by whether the bracket coincides with a repeat mark. A range crossing a row/page break renders as one segment per row, text on the first segment only. The edges at a row break stay **open** (no hook), so a continued volta never looks finished.
- **The volta band holds its whole bracket (v35).** Top down: margin, text, gap, bracket line, minimum hook, margin (`voltaBandHeight(fontSize)`). The text no longer pokes above the band, so a volta never crowds the row above.
- **Hooks stretch down to 4px above the row's barline top (v35; gap v36)**, never shorter than `VOLTA_HOOK_HEIGHT`. The gap keeps a hook from reading as one long line with the barline under it. Bands under the volta (marks, chords, tempo) sit inside the bracket instead of leaving a gap under a fixed-length hook.
- **On a volta row, the `3x` repetition-count label sits just left of its barline** (right-aligned), so it never collides with a volta's text starting at that barline. Overlapping or inverted ranges are rejected.
- **Editing surface:** selecting a measure exposes `repeatStart`/`repeatEnd`/`repetitionCount`/`barlineEnd` controls. Volta creation/removal is a toggle — available as a toolbar button beside the collapse-to-multi-rest button and as `Ctrl+Shift+B` — both resolving through one shared rule: if the cursor/selection lies inside an existing volta, remove it; otherwise create one over the range of the current note selection (falling back to the cursor's measure). Toolbar and shortcut can never disagree, since both call the same resolver.
- **State does not leak across scores or duplicated measures.** New Score always starts with no voltas and no repeat marks on any measure. Duplicating a measure never copies `repeatStart`/`repeatEnd`/`repetitionCount` onto the copy — only its note content. A volta range shifts on measure insert/delete purely as index bookkeeping, exactly like `Score.lineBreaks` and annotation anchors (§4.3) — never because a duplicated measure's volta membership was copied.
- **Non-goals:** nested repeats; validating an orphan `repeatEnd` with no preceding `repeatStart` (that's legal — it means repeat to score start); coordinating repeats with the `navigation` annotation family (D.S./D.C./Fine/Coda, §2.8), which stays an independent, unrelated jump system.

---

## 4. Technical Architecture

### 4.1 Tech Stack

| Layer | Choice & Rationale |
|---|---|
| Framework | React 19 + **Vite**. SPA — no SSR needed. Vite for fast dev loop and trivial static deployment (GitHub Pages, Cloudflare Pages, Netlify — free tier). Note: the current UI prototype scaffold used Next.js 16.2; this will be migrated to Vite before M1 implementation begins (see resolved §7.9). |
| Language | TypeScript throughout. Rich typed data model prevents runtime bugs in pitch conversion and MusicXML serialization. |
| State management | Zustand + zundo middleware. Lightweight, middleware-friendly. zundo handles undo/redo with configurable depth (100 steps). |
| Score rendering | **Custom SVG renderer.** Not OSMD — OSMD is a display library for staff notation. A custom renderer gives full control over overline grouping, slur curves, cursor positioning, hit-testing, and selection. |
| Audio playback | Tone.js + Soundfont-Player (sampled piano). — **v2.** |
| MusicXML handling | `musicxml-interfaces` (TypeScript types) + `fast-xml-parser` for reading. Hand-written serializer for writing (deterministic, compact, auditable). |
| PDF export | Browser Print API + print CSS (v1). Decoupled SVG renderer allows jsPDF / Puppeteer as a drop-in v2 upgrade. |
| Styling | Tailwind CSS for UI shell. Plain CSS / inline SVG styles for the score canvas. |
| Deployment | Static files on Cloudflare Pages or GitHub Pages. No backend required for v1 or v2. |

### 4.2 Typography / Font

The rendered not angka numerals must be clear, unambiguous, and consistent in weight. The font is applied to the SVG text elements in the score canvas.

#### Recommended fonts (in priority order)

| Font | Notes |
|---|---|
| **Cambria Math** | Available on Windows/macOS, has strong numeral rendering, works well at small sizes. Good starting point. |
| **Adobe Caslon Pro** | Classic, elegant, very readable numerals. Available via Adobe Fonts (license required). |
| **EB Garamond** | Open-source, available via Google Fonts, very close to classical engraving aesthetics. Strong candidate for the default web font. |
| **Libre Baskerville** | Open-source Google Font, clean and legible numerals, good at small sizes. |
| **Lora** | Open-source Google Font, serif with distinctive but readable numerals. |

> **Recommendation:** Start with **EB Garamond** loaded via Google Fonts (free, open-source, no license concerns, closest to the printed not angka aesthetic). Provide a CSS variable (`--score-font`) so it can be swapped easily during development. Test Cambria Math as a system font fallback for offline use.

> **Special characters:** Octave dots, sharp/flat symbols, and accents are rendered as SVG elements (circles, text glyphs, path shapes), not as font characters. Only the numerals 0–7 and lyric text use the score font.

### 4.3 Data Model

The `Score` object is the root. Everything derives from it. Serialized to `.notangka` (JSON) and converted to MusicXML 4.0 on export.

#### Score

```typescript
interface Score {
  id: string;                        // UUID
  version: string;                   // .notangka format version, e.g. "1.0"
  title: string;
  subtitle: string | null;
  composer: string | null;
  lyricist: string | null;           // displayed left of score header, counterpart to right-side arranger
  arranger: string | null;
  footerText: string | null;         // e.g. choir name + date, shown at bottom of printed score
  keySignature: KeySignature;        // circle-of-fifths position (see KeySignature below)
  tonicMode: TonicMode;              // which scale degree is "home" for display (see TonicMode below)
  timeSignature: { numerator: number; denominator: number };
  tempo: { bpm: number; label: string | null };
  parts: Part[];                     // ordered, 1–5 (formerly "voices" — renamed to align with MusicXML)
  measureProperties: MeasureProperty[]; // one entry per measure index, score-wide (v30) — see MeasureProperty below
  layoutMode: "onePerRow";           // v1 only; "twoPerRow" reserved for v2
  measuresPerRow: number;            // default auto-layout target (default: 4)
  lineBreaks: number[];              // sorted measure indices where a forced line break occurs before that measure
  pageBreaks: number[];              // sorted measure indices where a forced page break occurs before that measure (§3.20) — mirrors lineBreaks; implies a row break too
  midBarBreaks: MidBarBreak[];       // breaks inside a bar (§3.20), sorted by measureIndex, at most one per bar (v3.11)
  slurs: Slur[];                     // all slur spans across all parts
  annotations: Annotation[];         // dynamics, text labels, key changes, modulation cues
  voltas: Volta[];                   // 1st/2nd-ending brackets (v31) — see Volta below
  chords: ChordSymbol[];             // the score-wide chord line (format 3.8) — see ChordSymbol below
  displaySettings: ScoreDisplaySettings;  // persisted per-score; affects print output
  createdAt: string;                 // ISO timestamp
  updatedAt: string;
}

// Persisted in .notangka — affects print/PDF output. Not the same as view zoom (below).
interface ScoreDisplaySettings {
  fontSize: number;                  // base numeral size in px (default: 16)
  lineSpacing: number;               // extra vertical gap between voice rows in px (default: 6)
  voiceRowHeight: number;            // height of each voice row in px (default: 32)
  voiceLabelWidth: number;           // width of the voice label column in px (default: 28)
  margins: {                         // page margins in true millimetres (for print/PDF) — converted to px
                                      // at the layout boundary, 96dpi (§3.20, §4.5); stored values are mm
    top: number;                     // default: 15
    right: number;                   // default: 15
    bottom: number;                  // default: 15
    left: number;                    // default: 15
  };
  pageSize: "A4" | "Letter" | "A3";  // printed page geometry (default: "A4")
  showBarNumbers: boolean;           // whether bar number boxes render on screen and in print (default: true)
  showAllPartsOnFirstSystem: boolean; // true = row 0 shows every visible part, ignoring Part.hideWhenEmpty (default: false). Format 3.1.
  rowSpacing: number;                // extra px between system rows, default 0 (separate from lineSpacing, which separates parts). Format 3.3.
  lyricFontSize: number | null; // lyric text size in px; null = follow fontSize × 0.82 (default: null). Format 3.3. Resolved by resolveLyricFontSize().
  lyricSyllableMargin: number;  // min clearance in px on each side of a lyric syllable in slot widths (default: 1.5). Format 3.5.
  titleCreditGap: number;       // extra px between title/subtitle and the credit lines (default: 0). Format 3.9.
  // Print Finishing (§3.20), all default false. Format 3.11.
  stretchRows: boolean;
  alignBarlines: boolean;
  fillPageHeight: boolean;
  showVerseNumbers: boolean;
  hidePartLabels: boolean;
  keyTempoOneLine: boolean;
  showChords: boolean;          // false = chords not drawn and no chord band reserved; Score.chords is kept (default: true). Format 3.8.
}
// pageSize and showBarNumbers were introduced in format version 1.1 (§3.18) and are
// optional on read: a score saved at 1.0 omits them and takes the defaults above.

// Stored in localStorage only — per-user, not part of the .notangka file.
interface UserViewState {
  zoom: number;                      // canvas zoom level, default 1.0
  viewMode: "page" | "pageless";     // on-screen pagination presentation (§3.20), default "page"
}

// Key signature: circle-of-fifths position, following MusicXML's <fifths> concept.
// "fourths" = flat direction (each step adds a flat); "fifths" = sharp direction.
interface KeySignature {
  type: "fifths" | "fourths" | null; // null = C (no accidentals)
  value: number;                     // 0 for C, 1–6 for keys with accidentals
}

// Bidirectional mapping — display name ↔ KeySignature:
// type=null,    value=0 → "C"
// type=fifths,  value=1 → "G"   | type=fourths, value=1 → "F"
// type=fifths,  value=2 → "D"   | type=fourths, value=2 → "Bb"
// type=fifths,  value=3 → "A"   | type=fourths, value=3 → "Eb"
// type=fifths,  value=4 → "E"   | type=fourths, value=4 → "Ab"
// type=fifths,  value=5 → "B"   | type=fourths, value=5 → "Db"
// type=fifths,  value=6 → "F#"  | type=fourths, value=6 → "Gb"
// Both mappings (display → KeySignature and KeySignature → display) are provided as constants.

// Tonal mode: which scale degree serves as the "home" tonic for display purposes.
// Controls the prefix in score header and key change labels: "Do = C", "La = A", etc.
// v1 implements "do" (major) and "la" (natural minor). Others are reserved for future extension.
// The KeySignature describes which sharps/flats are active; TonicMode describes which degree is home.
// Example: keySignature={fourths,0}="C" + tonicMode="la" → header shows "La = A" (A natural minor).
type TonicMode = "do" | "la" | "sol" | "mi" | "re" | "fa" | "ti";
```

#### Part

> **Terminology:** What was previously called "Voice" (Soprano, Alto, etc.) is now called **Part**, to align with MusicXML's `<part>`. The term **Voice** now refers exclusively to the sub-voice within a Part — the `Note.voice` field (MusicXML voice concept). In simple scores every note has `voice: 1`. **Divisi is not `Note.voice`.** When a Part splits for a beat or two (Soprano → S1 + S2) with the same rhythm and words, the extra pitches live on the host note as `Note.divisi` (a *voice line* = one stacked pitch; line 1 is the note's own). `Note.voice` stays reserved for independent rhythms (not built).

```typescript
interface Part {
  id: string;
  name: string;                      // e.g. "S", "A", "T", "B", "Dsc."
  color: string;                     // CSS color (hex or var(--voice-*)) for the left-border indicator, canvas active-voice highlight, and UI panels; user-editable via the voice panel's color picker
  visible: boolean;                  // false = hidden from canvas and print output
  measures: Measure[];
  lyricLines: LyricLine[];           // one per verse, default one empty line
  hideEmptyVerses: boolean | null;   // per-row: hide a verse with no syllable on any note in that row. false (default for new parts) = always show every verse. Toggled from the voice panel's three-dot menu. A file saved before this field existed reads as null, which is normalized to true on load so existing scores keep the rendering they already had.
  hideWhenEmpty: boolean;            // true = omit this part from any row where it is empty. Default false; absent in a file = false. Toggle: voice panel three-dot menu. Empty = only rests/rest-dots in all voices, no annotation anchored in the row, no slur/span through it; a collapsed multi-rest block counts as empty. Format 3.1.
}
```

#### Measure

```typescript
// A key change's tonic mode is localized to that change, not the whole score (v24) — see
// setMeasureKeyChange / effectiveTonicMode below. The pair is atomic: a key change without
// a mode is meaningless, so this is one object field to set/clear, not two sibling fields.
interface KeyChange {
  key: string;         // new key at this measure, e.g. "E"
  tonicMode: TonicMode;
  italic?: boolean;    // v34: label style. Absent = default (key: italic, not bold). See resolveChangeLabelStyle.
  bold?: boolean;
}

// A bar's note content for one part. Position in Part.measures IS the measure index —
// there is no `index` field to fall out of sync with it (v30 — see below).
interface Measure {
  notes: Note[];
}

// Score-wide attributes of one measure index, shared by every part at that index (v30).
// Position in Score.measureProperties IS the measure index.
interface MeasureProperty {
  barlineEnd: "normal" | "double" | "final" | "heavy" | "double-heavy";  // v31: repeatOpen/repeatClose removed — see repeatStart/repeatEnd below
  timeSignatureChange: { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null;  // v34: style absent = default (meter: italic + bold); never part of the effective meter
  keyChange: KeyChange | null;       // v24: was `string | null` — see KeyChange above
  collapsed: boolean;                // part of a collapsed multi-rest block
  collapseGroupSize: number | null;  // if first of a collapsed group: how many measures
  repeatStart: boolean;              // v31: opens a repeat at this measure's LEFT edge
  repeatEnd: boolean;                // v31: closes a repeat at this measure's RIGHT edge
  repetitionCount: number | null;    // v31: play count for a repeatEnd (e.g. 3 → "3x"); null = two passes, no label; inert unless repeatEnd is true
  partialLength: { numerator: number; denominator: 2 | 4 | 8 | 16 | 32 } | null;  // v3.4: this bar's expected length when it isn't a full bar (e.g. {2,4} = two quarter beats); null = fill the time signature. Bar 0 non-null = the score has a pickup (anacrusis)
}

// A 1st/2nd-ending bracket (v31). Score-level span, like Slur/Annotation — not a
// per-measure flag, since adjacent voltas (|1.--|2.--|) can't be distinguished by
// contiguity alone. Ranges are inclusive and never overlap.
// A line or page break inside a bar (v3.11). The bar stays whole; only its drawing is split.
interface MidBarBreak {
  measureIndex: number;
  eighthOffset: number;              // whole eighth notes from the bar's start, >= 1
  kind: "line" | "page";
  barline: BarlineType | "none";     // drawn at the break; "none" is not a BarlineType
}

interface Volta {
  id: string;
  startIndex: number;                // inclusive measure index
  endIndex: number;                  // inclusive measure index, >= startIndex
  text: string;                      // freely editable; defaults to "1.", "2.", ... on creation
}
```

**Score-wide, not per-part (v30).** `barlineEnd`, `timeSignatureChange`, `keyChange`, `collapsed`, and `collapseGroupSize` used to live on `Measure`, duplicated identically across every part — a bar's meter or barline can never legitimately differ between Soprano and Bass, so the duplication was pure consistency-maintenance tax with no expressive purpose. They now live once per measure index in `Score.measureProperties`, whose `.length` is the authoritative measure count for the score. `Measure.index` is also gone: a measure's index is its position in `Part.measures`, so there is nothing left to fall out of sync and repair. Full rationale: `openspec/explore/2026-09-05-measure-properties-extraction.md`.

**Setting/reading a key change (v24, updated v30):** `setMeasureKeyChange(score, measureIndex, change: KeyChange | null)` writes or clears `Score.measureProperties[measureIndex].keyChange` and touches no `Part` and never `Score.tonicMode`. `effectiveTonicMode(score, measureIndex): TonicMode` resolves the mode in effect at a measure — a single forward walk of `keyChange` marks in `Score.measureProperties` from measure 0, falling back to `Score.tonicMode` before the first change — used to seed the key-change dialog's tonic-mode selector and by the key-change label renderer (§4.5) to format each label with its own change's mode rather than the score header's mode.

**Legacy persisted data:** scores saved before v24 stored the key change as a bare key-name string. Scores saved before v30 (format version ≤ 1.4) stored these five attributes per-part on `Measure`. Both cases are normalized during the 1.4 → 2.0 format migration (§3.18) — the legacy string is turned into `{ key, tonicMode: Score.tonicMode }` at the same step that lifts the five attributes into `Score.measureProperties`, since that migration is the last point the pre-2.0 shape is in hand.

**Repeats are booleans, not barline values (v31).** `repeatStart`/`repeatEnd` replace the old `repeatOpen`/`repeatClose` `barlineEnd` values, which rendered at the wrong edge (`barlineEnd` always paints at a measure's right edge, but an open repeat belongs at the left) and had no UI write path. A boolean pair makes the mark's edge structural — it can't be attached to the wrong side. While `repeatEnd` is true, the measure's `barlineEnd` value is preserved but not rendered (the repeat glyph takes that position); turning `repeatEnd` off restores the barline. `repetitionCount` lives on the measure, not on a volta, because a plain repeat with no bracket can still be played `3x`.

**Voltas are score-level spans (v31), same pattern as slurs/annotations.** A per-measure flag can't separate two adjacent brackets (`|1.--|2.--|` — the measures are contiguous), so `Score.voltas` stores explicit `{ startIndex, endIndex }` ranges instead. `addVolta`/`removeVolta`/`setVoltaText`/`setVoltaRange` reject an overlapping or inverted range. Volta ranges shift on measure insert/delete exactly like `Score.lineBreaks` and annotation anchors do (§4.3 index-shift helpers) — deleting a measure narrows a range that contained it, and drops a range that would become empty. `createNewScore` and `duplicateMeasure` never carry repeat/volta state onto their output (see the `{ ...score }` inheritance trap discussion in decision-history.md).

#### Note

```typescript
interface DivisiPitch {
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  octave: number;
  accidental: "sharp" | "flat" | "natural" | null;
}   // no rest, no duration: a split line shares the host's rhythm. MAX_VOICE_LINES = 3.

interface Note {
  id: string;                        // UUID, stable across edits
  type: "note" | "rest" | "dot";    // "dot" = independent dot note (no "dotted note" concept in the data model)
                                     // A dotted quarter is stored as two notes: [{type:"note",duration:"quarter"}, {type:"dot",duration:"eighth"}]
                                     // — but the data layer treats them as two independent notes; the "dotted" pattern
                                     // is only recognized by the MusicXML serializer (§4.4).
                                     // "dot" notes: degree=null; overline count is determined by the duration field,
                                     //   following the same mapping as all other notes
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null;   // null for rest and dot
  octave: number;                    // 0 = reference, +1 = one dot above, -1 = one dot below
                                     // irrelevant for dot and rest
  accidental: "sharp" | "flat" | "natural" | null;  // irrelevant for dot and rest
  duration: "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond";
                                     // Invariant: "whole" and "half" are valid ONLY when tuplet !== null.
                                     // For non-tuplet notes (and ALL dots, regardless of tuplet), duration
                                     // is restricted to "quarter" | "eighth" | "sixteenth" | "thirtysecond".
                                     // Half/whole musical durations outside a tuplet are stored as
                                     // quarter-plus-dots runs at the data layer (see §2.2 and §3.4).
                                     // For "dot": the dot's own duration; independent of the preceding note
                                     // (no formula).
  // NOTE: no `dotted` boolean field. The data model has no "dotted note" concept —
  //       a `type: "dot"` Note is fully independent and can sit anywhere a position guard allows.
  tied: boolean;                     // this note is tied to the next (curved arc rendered between them)
  voice: number;                     // 1-based voice within the part (default: 1)
                                     // reserved for independent voices; NOT used for divisi (see `divisi`)
  divisi?: DivisiPitch[];            // split pitches, format 3.7. [0] = voice line 2, [1] = voice line 3.
                                     // Absent when unsplit. 1–2 entries, never empty. Only on type "note".
                                     // Rhythm, tie, slurs, articulations, lyrics come from this note.
  tuplet: {
    position: "start" | "middle" | "end";
    ratio: { actual: number; normal: number }; // e.g. triplet = { actual: 3, normal: 2 }
                                               // septuplet over 3 beats = { actual: 7, normal: 6 }
                                               // tick duration: note_ticks = baseDuration_ticks × normal / actual
    // NOTE: no `type` enum field — ratio is self-sufficient; bracket numeral = ratio.actual
  } | null;
  articulations: ("accent" | "staccato" | "tenuto" | "fermata")[];   // extensible array; empty = no articulation
}
```

**Dot note duration:** A dot's `duration` is independent of the preceding note. There is no mapping table — when the user presses `.`, the dot is created with the currently-active duration mode (just like pressing `1`–`7` for a regular note). The "standard dotted note" pattern (where `dot.duration = preceding_note.duration / 2`) is recognized only by the MusicXML serializer; the data layer never assumes it.

> **Tuplet size limit (format 3.8):** `tuplet.ratio.actual` is a whole number from `MIN_TUPLET_ACTUAL` (2) to `MAX_TUPLET_ACTUAL` (11). Both live once in `src/model/constants.ts`. The file schema and the chord tick unit read them, so there is no second copy of either number.

#### ChordSymbol (format 3.8)

```typescript
interface ChordSymbol {
  id: string;
  measureIndex: number;              // which measure the chord is in
  tickOffset: number;                // whole ticks from the measure's start, in the chord tick unit (below)
  text: string;                      // as typed, never empty, e.g. "Bbm7b5"
}
```

A chord belongs to the score, not to a part, a measure or a note. `Score.chords` is one list, like `slurs`, `annotations` and `voltas`.

- **One chord per position.** No two chords share a `measureIndex` and `tickOffset`.
- **Chord tick unit.** `tickOffset` counts in `CHORD_TICKS_PER_QUARTER` ticks per quarter note.
  - Its value is the least common multiple of `DEFAULT_DIVISION` (120) and every allowed tuplet size (2 to 11). That is 27720 today.
  - It is computed from those constants in `src/model/accessors/ticks.ts`. The number 27720 is never typed as a constant.
  - Example: beat 3 of a 4/4 bar is `tickOffset: 55440` (two quarter notes × 27720).
- **Why a fixed unit.** A measure's layout division changes when a tuplet is added (120, or 840 with a septuplet). A chord stored in layout ticks would move. A chord stored in the fixed unit never moves.
- **Why it converts exactly.** Every measure's layout division divides the chord unit. So `chordTick = layoutTick × (CHORD_TICKS_PER_QUARTER / division)` is always a whole number.
- **If the bounds change.** Changing `DEFAULT_DIVISION` or the tuplet bounds changes the unit. That change must ship with a migration that rescales every stored `tickOffset`. A unit test pins the value at 27720 so it cannot change unnoticed.
- **Text.** Free text. No chord grammar is parsed. `b` / `#` become flat / sharp signs only when drawn (§4.5 Pass 12).

#### Slur

```typescript
interface Slur {
  id: string;
  partId: string;
  startNoteId: string;
  endNoteId: string;
  direction: "above" | "below";      // default "above"
}
```

#### Annotation

```typescript
interface Annotation {
  id: string;
  partId: string | null;             // which part row it appears above; null = above all parts (system band)
  measureIndex: number;              // horizontal anchor
  noteId: string | null;             // precise horizontal anchor within the measure
  endNoteId: string | null;          // non-null = SPAN annotation, covering noteId..endNoteId inclusive
  type: "dynamic" | "text" | "modulationCue" | "tempoChange" | "hairpin" | "navigation" | "rehearsal";
  value: string;                     // e.g. "mf", "cresc.", "[1=7]", "a tempo", "120" (tempoChange, rendered "♩=120");
                                      // "cresc"/"dim" for hairpin (discriminator, not display text); template id or free text for navigation
  italic: boolean;                   // forced true for "dynamic", forced false for "navigation", regardless of stored value
  bold?: boolean;                    // v3.2 — optional, absent = false; "dynamic" and "navigation" always render bold regardless of stored value
}
```

> **Key changes are not annotations.** `"keyChange"` is intentionally **not** an `AnnotationType` value. A key change is a measure-boundary event (mid-measure pitch shifts are written as accidentals, not key changes), so it is stored on `Score.measureProperties[i].keyChange` (v30) and rendered by the dedicated key-change label pass. The annotation renderer never handles key changes.
>
> **Rehearsal marks (format 3.8).** A `"rehearsal"` annotation is anchored to a measure, like a navigation mark:
> - `partId`, `noteId` and `endNoteId` are all `null`.
> - `value` is 1 to 4 characters (`A`, `B`, `12`).
> - A measure holds at most one.
> - The file schema rejects anything else on load. Behaviour is in §3.11.
>
> **`endNoteId` is general to every annotation type**, not hairpin-specific — keeps a future span-shaped direction (a dashed `rit.`/`accel.` line) expressible without another model change. `null` is the point-annotation default. Both endpoints of a span must reference notes in the same part and `endNoteId` must not precede `noteId` — except for a hairpin, where the two may be equal (single-note hairpin).

#### LyricLine & Syllable

```typescript
interface LyricLine {
  verseNumber: number;               // 1-based
  syllables: Map<string, Syllable>;  // noteId → Syllable
}

interface Syllable {
  text: string;
  connector: "hyphen" | "extend" | "none";
}
```

### 4.4 MusicXML Round-trip Fidelity

All music data maps to standard MusicXML 4.0 with **no custom extensions**. Export writes none (v0.38).

| Data | MusicXML mapping | Notes |
|---|---|---|
| Notes (pitch as scale degree + octave) | `<pitch><step><alter><octave>` | Converted from scale degree + key on export; back on import |
| Rests | `<rest/>` | Standard |
| Durations | `<type>` + `<duration>` | Standard |
| Dot notes (`type: "dot"`) | `<dot/>` on the preceding `<note>` (standard pattern), or two tied `<note>` elements (non-standard pattern) | See dot-conversion rules below |
| Ties | `<tie type="start/stop"/>` + `<tied>` in `<notations>` | Standard |
| Slurs | `<slur type="start/stop" number="N" placement="above/below"/>` in `<notations>` | Standard. Overlapping slurs get different numbers. No Bézier values. |
| Beam grouping | `<beam number="1..3">begin/continue/end/forward hook/backward hook</beam>` | Computed on the exported notes (after dot collapse): beat = quarter (simple time) or dotted quarter (compound), tuplet = one group, pickup beats counted from the bar end. Not stored. |
| Lyrics | `<lyric>` with `<syllabic>`, `<text>`, `<extend>` | Standard |
| Dynamics | `<dynamics>` in `<direction>` | Standard |
| Text annotations | `<words>` in `<direction>` | Standard |
| Key changes | `<key>` in `<attributes>` | Standard |
| Time sig changes | `<time>` in `<attributes>` | Standard |
| Tempo (score and `tempoChange`) | `<metronome>` + `<sound tempo>` + label `<words>` in `<direction>` | Standard |
| Accents, staccato, tenuto, fermata | `<accent>`, `<staccato>`, `<tenuto>`, `<fermata>` in `<notations>` | Standard |
| Tuplets | `<time-modification>` + `<tuplet>` in `<notations>` | Standard |
| Divisi (`Note.divisi`) | A chord: the host `<note>`, then one `<note>` with `<chord/>` per split pitch, copying the host's duration, type, time-modification and voice | Ties, slurs, articulations, lyrics on the host only. Import: a `<chord/>` note becomes a split pitch on the preceding note (own files keep file order; foreign chords sort high → low; more than 3 pitches keeps the top 3 and warns). A chord can't hold a rest, hence no rest in `DivisiPitch`. |
| Chords (`Score.chords`) | `<harmony>` in the first included part, at its beat (`<offset>` when inside a note). Root and `/bass` are parsed; the rest of the text goes to `<kind text="…">` with the closest standard kind, else `other`; no leading note name → kind `none`. | Exported even when `showChords` is off. Import: text = root + `kind@text` (else the standard suffix for the kind) + `/bass`; a `none` kind uses its text, else "N.C."; the first chord per beat wins. |
| Rehearsal marks (`"rehearsal"` annotation) | `<rehearsal>` in `<direction>` at the start of the measure | First included part. Import: read from the first included part only, cut to 4 characters, one per bar. |
| Hairpins | `<wedge type="crescendo/diminuendo/stop">` | Stop goes after the end note. |
| Navigation | `<segno/>` / `<coda/>` at the measure start, `<words>` at the measure end, each with the matching `<sound>` attribute | `dacapo`, `dalsegno`, `tocoda`, `fine`. |
| Modulation cue | `<words>` holding the raw value | Plain text. |
| Barlines | `double` → `light-light`, `final` → `light-heavy`, `heavy` → `heavy`, `double-heavy` → `heavy-heavy` | The heavy opening bar is a drawing style and is not written. |
| Repeats | `<repeat direction="forward/backward" times="N"/>` | `repeatEnd` overrides `barlineEnd`. |
| Voltas | `<ending number type="start/stop">` | Always `stop`, never `discontinue`. Number = digits in the text, else position in its run. |
| Pickup bar | `<measure number="0" implicit="yes">` | Later bars count from 1. |
| Credits | `<credit>` per field (one `<credit-words>` per line), plus `<creator>` and `<work-title>` | Empty fields skipped. |
| Forced line / page breaks | `<print new-system="yes"/>` / `<print new-page="yes"/>` | Standard, written in every included part |
| Bar numbers | Derived from measure ordering | Standard (not stored separately) |
| Collapsed multi-rest | Individual rest-filled measures; a rest-only bar is one `<rest measure="yes"/>` | Standard |
| Part names | `<part-name>` | Standard. Part colours are not written. |
| Layout mode (A/B) | Not written | No MusicXML equivalent; only one layout mode exists today. |

> Export uses no custom extension namespace. All music data is 100% standard MusicXML.

#### 4.4.1 Note ↔ MusicXML conversion (dots, half/whole expansion, tuplets)

This subsection specifies how the data model's notes/rests/dots and tuplet-only half/whole notes round-trip with MusicXML. There are three distinct cases:

1. **Non-tuplet runs** (the head note has `tuplet === null`). These may begin with a `note` or `rest` and be followed by zero or more `dot` notes. Round-trip uses the **single-dot-max collapse** rule below.
2. **Tuplet members** (the head note has `tuplet !== null`). These are imported and exported **as-is** — `duration: "half"` and `duration: "whole"` are preserved on the wire because MusicXML supports them natively. No collapse or expansion.
3. **Sequences of consecutive rests** (e.g., a half rest stored as `[rest quarter, rest quarter]`). The exporter MAY coalesce these into a single `<rest>` with the matching MusicXML `<type>` (subject to single-dot-max). The importer MUST expand any `<rest type="whole"/half"/...>` into the data model's quarter-or-shorter form (using a sequence of quarter rests, never `[rest, dot, ...]`, because dot-after-rest is forbidden).

##### Export (data model → MusicXML) — single-dot-max collapse

For each maximal run of consecutive notes `[head, dot1, dot2, ...]` where `head.type === "note"` and `head.tuplet === null` and each `dotN.type === "dot"`:

1. Compute the run's total tick duration: `total = head.ticks + dot1.ticks + dot2.ticks + ...`.
2. Find the **simplest** MusicXML representation by matching `total` against this table (in order):
   - `total == base_ticks` for some `base ∈ {whole, half, quarter, eighth, 16th, 32nd}` → emit `<note type=base>` (no `<dot/>`).
   - `total == base_ticks × 1.5` (i.e., `base + base/2`) for some `base ∈ {whole, half, quarter, eighth, 16th}` → emit `<note type=base>` with **exactly one** `<dot/>`. (32nd is excluded because `32nd × 1.5` would require a 64th, which is out of scope.)
3. **Anything else** — including any pattern that would require **two or more** `<dot/>` elements (e.g., a double-dotted note, total = `base × 1.75`) — the exporter emits the run as a **tied chain**:
   - The head becomes the first `<note>` with `<tie type="start"/>`.
   - Each dot becomes a `<note>` with the head's pitch, a `<type>` matching the dot's `duration`, and `<tie>` start/stop linking it to its neighbours.
   - The final note in the run gets `<tie type="stop"/>`.
   - This preserves the user's intended duration without emitting double-dotted MusicXML.

The single-dot-max rule is intentional: double-dotted notation is harder to read and inconsistently rendered by some downstream tools. Tied notes are universally portable.

For maximal runs of consecutive `[rest, rest, ...]` (no dots, all `type: "rest"`, all `tuplet === null`, all sharing the same `duration`), the exporter MAY coalesce *equal-duration adjacent rests* into a single `<rest>` of the next-larger MusicXML `<type>` if the result is one of the values in step 2 above (and never with two `<dot/>`). For example, two adjacent quarter rests → `<rest type="half"/>`; four adjacent quarter rests → `<rest type="whole"/>`. Three adjacent quarter rests would require `<rest type="half"><dot/>` which is allowed (single dot). Coalescing is optional — the exporter MAY also emit each rest individually.

##### Export (data model → MusicXML) — tuplet members

For each maximal run of `Note` objects sharing the same tuplet group (same `ratio`, contiguous `position` start→middle→end), emit them as MusicXML notes inside a `<tuplet>` element. The `Note.duration` is preserved verbatim — `duration: "half"` exports as `<type>half</type>`, `duration: "whole"` exports as `<type>whole</type>`. `<time-modification>` carries the ratio. No collapse, no expansion.

##### Import (MusicXML → data model)

The importer treats each `<note>` (or `<rest>`) according to its tuplet membership:

- **Inside a tuplet** (the note carries `<time-modification>` and is part of a `<tuplet>`): the duration is preserved verbatim. `<type>half</type>` becomes `Note.duration: "half"`, `<type>whole</type>` becomes `Note.duration: "whole"`. `Note.tuplet` is populated from the `<time-modification>` and tuplet bracket data. No expansion.
- **Outside a tuplet, head is a note**:
  - `<type>` ∈ { `whole`, `half` } with zero `<dot/>` → expand to a run `[note quarter (with pitch), dot quarter, ...]` whose total ticks equal the source note. `<type>half</type>` → 2 entries (1 head + 1 dot); `<type>whole</type>` → 4 entries.
  - `<type>` ∈ { `whole`, `half` } with N `<dot/>` → expand using the standard halving extension. `<note type="half"><dot/>` (3 quarters) → `[head quarter, dot quarter, dot quarter]`; `<note type="whole"><dot/>` (6 quarters) → `[head quarter] + 5× dot quarter`.
  - `<type>` ∈ { `quarter`, `eighth`, `16th`, `32nd` } with zero `<dot/>` → emit a single `[head]` with the matching `Duration`.
  - `<type>` ∈ { `quarter`, `eighth`, `16th`, `32nd` } with one `<dot/>` → emit `[head, dot d/2]`. With two or more `<dot/>` → emit `[head, dot d/2, dot d/4, ...]`. Pitch attributes go on the head only.
- **Outside a tuplet, head is a rest**: same as note, but `[rest quarter, rest quarter, ...]` is used instead of `[head quarter, dot quarter, ...]` (no dots, ever — dot-after-rest is forbidden):
  - `<rest type="whole"/>` → `[rest quarter, rest quarter, rest quarter, rest quarter]`.
  - `<rest type="half"/>` → `[rest quarter, rest quarter]`.
  - `<rest type="half"><dot/>` (3 quarters) → `[rest quarter, rest quarter, rest quarter]`.
  - Sub-quarter rests with `<dot/>` are not splittable into rest+dot at the data layer; the importer expands them into a sequence of equal-duration tied rests at the dot's halving size where possible, falling back to the original duration if no clean expansion exists. (Practical impact: dotted rests below the quarter level are rare; for M1 we accept that round-trip may not be lossless for these.)
- **Ties import as sustain dots (2026-11-20).** A tie between equal pitches turns the second note into dots, also across a barline. It stays a `tied` note when either note is in a tuplet or the second note has a lyric, articulation or slur mark. A tie into a different pitch is dropped (reported).
- **Beat split.** After the merge, each non-tuplet note-plus-dots run is cut at beat boundaries, the same result as typing it (a syncopated quarter in 2/4 → eighth + eighth dot). Rests are cut too. Fonata data that was never beat-split comes back split.

##### Examples

**Non-tuplet, single-dot-max collapse:**

| Data model run (non-tuplet) | MusicXML output |
|---|---|
| `[note quarter]` (total = 1 quarter) | `<note type="quarter">` |
| `[note quarter, dot eighth]` (Western dotted quarter, total = 1.5 quarters) | `<note type="quarter">` + 1 `<dot/>` (single dot — allowed) |
| `[note quarter, dot quarter]` (musical half, total = 2 quarters) | `<note type="half">` (no `<dot/>`) |
| `[note quarter, dot quarter, dot quarter]` (musical dotted-half, total = 3 quarters) | `<note type="half">` + 1 `<dot/>` (single dot — allowed) |
| `[note quarter, dot quarter, dot quarter, dot quarter]` (musical whole, total = 4 quarters) | `<note type="whole">` |
| `[note quarter, dot quarter, dot quarter, dot quarter, dot quarter, dot quarter]` (musical dotted-whole, total = 6 quarters) | `<note type="whole">` + 1 `<dot/>` |
| `[note quarter, dot eighth, dot sixteenth]` (would be Western double-dotted quarter, total = 1.75 quarters) | **Tied chain** (would require two `<dot/>` — forbidden by single-dot-max). Emit `<note type="quarter">` (tie start) + `<note type="eighth">` (tie middle) + `<note type="16th">` (tie stop). |
| `[note quarter, dot sixteenth]` (non-standard, total = 1.25 quarters) | **Tied chain**: `<note type="quarter">` (tie start) + `<note type="16th">` (tie stop). |

**Tuplet members (preserved as-is):**

| Data model entry (tuplet member) | MusicXML output |
|---|---|
| `Note { duration: "half", tuplet: { ratio: { actual: 3, normal: 2 }, position: ... } }` | `<note><type>half</type>` inside a `<tuplet>` group with matching `<time-modification>`. Verbatim. |
| `Note { duration: "whole", tuplet: { ratio: { actual: 5, normal: 4 }, position: ... } }` | `<note><type>whole</type>` inside the tuplet, verbatim. |

**Import expansion (non-tuplet):**

| MusicXML input | Data model expansion |
|---|---|
| `<note type="whole">` (4 quarters) | `[note quarter, dot quarter, dot quarter, dot quarter]` |
| `<note type="whole"><dot/>` (6 quarters) | `[note quarter] + 5× dot quarter` |
| `<note type="half">` (2 quarters) | `[note quarter, dot quarter]` |
| `<note type="half"><dot/>` (3 quarters) | `[note quarter, dot quarter, dot quarter]` |
| `<note type="quarter">` (1 quarter) | `[note quarter]` |
| `<note type="quarter"><dot/>` (1.5 quarters) | `[note quarter, dot eighth]` |
| `<note type="quarter"><dot/><dot/>` (1.75 quarters — already-double-dotted on the wire) | `[note quarter, dot eighth, dot sixteenth]` (preserved on import; will round-trip out as a tied chain because of single-dot-max) |
| `<note type="eighth"><dot/>` (0.75 quarters) | `[note eighth, dot sixteenth]` |
| `<rest type="whole"/>` | `[rest quarter, rest quarter, rest quarter, rest quarter]` |
| `<rest type="half"/>` | `[rest quarter, rest quarter]` |
| `<rest type="half"><dot/>` (3 quarters) | `[rest quarter, rest quarter, rest quarter]` |

### 4.5 Rendering Architecture

**Layout location (v32).**

- Pass 1 (`computeLayout`) runs in the `useLayoutPlan` hook, called by `App`. `ScoreCanvas` no longer runs it.
- The plan and `isPrinting` reach the canvas as props.
- The same plan feeds keyboard navigation (`isPartShownAt`).
- Each `RowLayout` has its own `partOrder`. Passes 2, 5, 6, 7, 10 and hit-testing read `row.partOrder`.

The renderer is a **pure function component** (`ScoreCanvas`): `(Score, canvasWidth, viewMode) → SVG[]` — one `<svg>` per page (print-pagination, v27; see below). Passes stay whole-score functions invoked once per render; a pass is never invoked once per page or per row, because passes that resolve an element to its row by searching the layout (slur endpoint resolution, annotation anchoring) scan every row per lookup and would become quadratic in score size if called per container. What changed is that each pass now *groups* its `ReactElement` output by the page each element belongs to, rather than returning one flat collection — element coordinates are unaffected by this grouping; every element keeps the absolute coordinates it would have in a single unpaginated rendering. It executes ten passes in order with explicit data contracts (the diagram below predates lyric/annotation passes and per-page bucketing; kept for the shape of the pipeline, not an exhaustive pass count):

```
Score + canvasWidth
  │
  ▼ Pass 1: computeLayout()
LayoutPlan
  │                     Score
  ▼ Pass 2: renderNotes() ◄──────
ReactElement[] (SVG)  +  MeasureOverlineData[]
                           │
                           ▼ Pass 3: renderOverlines()
                       ReactElement[] (SVG)  +  articulationAnchors: Map<string, number>
                                                          │
                           LayoutPlan + Score             │
                                   └────────────────────►▼ Pass 4: renderArticulations()
                                                      ReactElement[] (SVG)

LayoutPlan + Score
  │
  ▼ Pass 5: renderBarlines()
ReactElement[] (SVG)

Score + LayoutPlan
  │
  ▼ Pass 6: renderHeader()
ReactElement[] (SVG)

LayoutPlan + editorState
  │
  ▼ Pass 7: renderCursor()
ReactElement[] (SVG)

LayoutPlan + Score
  │
  ▼ Pass 8: renderSlurs()
ReactElement[] (SVG)
```

**Pass 1 — Layout engine**

Computes per-measure **dynamic division**, assigns each note a `tickOffset`, checks each bar's voice-1 total against its **expected length** (`expectedMeasureLength` = the bar's `partialLength`, else the effective time signature; pickup and closing bars aren't flagged), builds `TickSlot[]` per measure, packs measures into rows, computes y-positions for all parts. Output: one shared `LayoutPlan` for all parts.

**Page-structured plan (print-pagination, v27).** `LayoutPlan` presents the score as an ordered `pages: PageLayout[]`, each owning the ordered `rows: RowLayout[]` placed on it — rows are never exposed as a single flat list independent of pages. Each `PageLayout` carries its `pageIndex`, its `y`/`height` extent in the score's absolute coordinate space, and its rows. **Pageless presentation is exactly one page** whose extent is the full height of the score's content, rather than a separate mode or a branch in any render pass — every consumer of the plan reads the same structure in both view modes.

**Mid-bar pieces (format 3.11).** A bar with a usable mid-bar break becomes two measure layouts, a head and a tail, each with a tick range (`MeasureLayout.piece`). The split happens after slot widths are known and before rows are packed. Anything that reads "the notes in this row" uses the row's tick range, not just its bar range.

Page placement is one insertion point in the row-packing loop: `pageContentTop(p) = p × pageHeight + marginTop + (p === 0 ? headerHeight : runningHeadHeight)`, `pageContentBottom(p) = (p + 1) × pageHeight − marginBottom`. A row whose bottom would exceed the current page's `pageContentBottom` starts at the next page's `pageContentTop` instead — unless the row is already sitting at a page's content top, in which case it is left alone and allowed to overflow (the oversize-row guard: a row taller than one page's content area is placed once and never re-tested, so a jumbo row can't bounce between pages forever). `Score.pageBreaks` (§4.3) is folded into the same forced-row-break set as `Score.lineBreaks` before packing, so a forced page break is also a forced row break. `canvasHeight = pageCount × pageHeight` in page view; in pageless view it is the row content height plus the bottom margin, since there is exactly one page.

`displaySettings.margins` (§4.3) is millimetres; the layout engine is the single conversion point (96dpi) — `plan.marginsPx` is the converted value every render pass and hit-test reads, rather than each consumer re-deriving it from the stored mm value.

**Dynamic row height:** Each row's height is computed from the actual note content within it, not from a fixed `voiceRowHeight` constant. For each part in a row, the layout engine scans all notes in every measure of that row and computes:
- `maxAbove[partId]` — the tallest above-baseline space required by any note in this part for this row (numeral cap + clearance gap + octave dots + overlines + tuplet bracket + articulation symbols).
- `maxBelow[partId]` — the deepest below-baseline space required (descender clearance + below-octave dots).
- A split note (`Note.divisi`, §2.6) adds half its stack height to each side: `((lineCount − 1) / 2) × linePitch`. The below side uses the bottom line's octave. A row with no split adds nothing.

`NoteLayout` carries the stack: `lineYs` (numeral baseline per voice line, top to bottom), `bottomY` (last line's baseline), `linePitch` (the row/part step). `y` and `topY` stay tied to **line 1**, so overlines, articulations, tuplet brackets and `above` slurs need no change. For an unsplit note `lineYs = [y]` and `bottomY = y`.

The part's note baseline is then `partTops[partId] + maxAbove[partId]`, and the part's allocated height is `maxAbove[partId] + maxBelow[partId]`. Parts are stacked with `displaySettings.lineSpacing` between them. `RowLayout.rowContentBottom` is the bottom of the last part's content area (before the inter-part spacing of the final part). The `voiceRowHeight` display setting is no longer used as a fixed row height — it remains in `ScoreDisplaySettings` for possible future use (e.g., a minimum-height clamp) but the actual row height is always content-driven.

**Per-part lyric bands (M4):** Below each part's note content (its `maxBelow` extent), the layout reserves a lyric band of `part.lyricLines.length` verse lines and advances the next part's top by that height, so each part's verses render directly beneath its own notes and push subsequent parts down. `RowLayout.partLyricTops[partId]` gives the absolute SVG y baseline of that part's verse 0; verse *v* renders at `partLyricTops[partId] + v × lineHeight`, where `lineHeight = max(LYRIC_LINE_H, round(lyricSize × LYRIC_LINE_H_RATIO))` and the gap above verse 0 scales the same way from `LYRIC_FIRST_BASELINE_GAP` — both keep today's values at the default size and never shrink (`lyricSize` = `resolveLyricFontSize`, §3.10). Syllable widths for slot sizing are measured at `lyricSize`. A part with no `lyricLines` reserves no lyric height. Derived geometry (`rowContentBottom`, barline spans) includes the per-part lyric bands. This replaces the M1 simplification of a single row-bottom lyric block. (Horizontal handling is unchanged: TickSlot widths already incorporate syllable widths, see the Lyric Width section.)

**Conditional key/meter-change label band (select-mode-editing-and-layout-fixes, spec v24):** rows containing a `keyChange` or `timeSignatureChange` on any of their measures' `Score.measureProperties` entries (v30 — was `Measure.keyChange`/`.timeSignatureChange`) reserve a `labelBandH` as the **top band of the first part's band stack** (rehearsal → label → volta → system annotation → chord → first part's annotation band, then notes; the rehearsal and chord bands are reserved only in rows that have a mark or a shown chord, format 3.8) — the same conditional-reservation pattern already used for the system annotation band. `labelBandH` is folded into the first part's `minAboveForBox` floor computation, whose reserved height is `max(bar-number box height, band stack height)` (§3.12), pushing that guaranteed floor down further so a key-change/meter-change label always has room to render without colliding with tall overline stacks or tuplet brackets in that row. Rows without either kind of change get `labelBandH = 0` — pixel-identical to a build without this band. One shared band serves both label kinds, since they already render side-by-side on one baseline (`renderKeyChangeLabels`, §4.5 Pass 6) — a row carrying both a key change and a meter change on the same measure still only reserves one band's worth of height. `renderKeyChangeLabels` anchors the label to `RowLayout.bandStackTop` (the top of the band stack; the text hangs from it) — the band guarantees clearance by pushing note content further down, rather than the label being repositioned to chase available space. `RowLayout` exposes `bandStackTop` (= first part's notes top − band stack height) and `barNumberBoxTop`; the former box-bottom anchor field was removed. The volta band, system annotation band and repetition-count label also anchor on `bandStackTop`.

**Dynamic measure division (MusicXML `<divisions>` concept):**
- The division value = number of ticks per quarter note for a given measure.
- Default: **120** (= 2³×3×5 — natively covers 32nd notes (÷8), triplets (÷3), quintuplets (÷5) without LCM adjustment).
- Per measure: `division = lcm(120, all_tuplet_ratio.actual_in_measure)`. For septuplets (actual=7): `lcm(120, 7) = 840`.
- Tick formulas:
  - Non-tuplet note of duration `d`: `ticks = 4 × division / denominator(d)` where denominator(quarter)=4, (eighth)=8, (32nd)=32, etc.
  - Tuplet note: `ticks = baseDuration_ticks × ratio.normal / ratio.actual`
  - Dot note (`type: "dot"`): `ticks = 4 × division / denominator(dot.duration)` — same formula, using the dot note's own `duration` field.
- Each note's `tickOffset` = sum of tick durations of all preceding notes in the same voice.

**TickSlot alignment:**
A `TickSlot` is created for each unique `tickOffset` across all parts in the measure (including `type: "dot"` notes). All notes with the same `tickOffset` share the same x position. Slot width = `max(slotMinWidth, lyric_syllable_width)` across all notes at that tick from all parts, where:
- `slotMinWidth(note)` for `type: "note"` or `"rest"` = `BASE_NOTE_WIDTH + accidental_extra` (sharp/flat add 0; natural adds `fontSize × 0.5` to accommodate the right-side glyph).
- `slotMinWidth(note)` for `type: "dot"` = `BASE_NOTE_WIDTH` (same as a regular note, giving dot notes equal visual rhythm).
- `lyric_syllable_width` is the widest syllable anchored to any note at this tickOffset across all lyric lines and all parts, plus a minimum side margin of 1px on each side (`LYRIC_SYLLABLE_SIDE_MARGIN`, v33). The margin keeps adjacent syllables from touching when the syllable, not the note, decides the slot width. Dot notes can carry syllables (`-`, `_`, or any text — see §3.10), so the dot's slot widens accordingly.

Lyric syllable widths are pre-computed (cached by string) before the slot loop.

**LayoutPlan structure (single shared plan for all parts):**
```typescript
interface LayoutPlan {
  canvasWidth: number
  canvasHeight: number
  rows: RowLayout[]
  partOrder: string[]              // visible partIds in render order
  headerHeight: number             // height reserved for score header
}
interface RowLayout {
  rowIndex: number
  y: number                        // absolute SVG y of system row top
  height: number                   // total height including all parts + lyric lines + spacing
  partTops: Record<string, number> // partId → absolute SVG y of that part's allocated space
  measures: MeasureLayout[]
  contentX: number                 // absolute SVG x where measures begin (after label + bar-number box)
  rowContentBottom: number         // absolute SVG y of the bottom of the last part's content (used by barline renderer)
}
```

> **Below-note arcs (ties, `below` slurs) reserve room under their part's notes (v35; `belowArcH`, v36)**, folded into the part's below-baseline height in Pass 1 — no separate `RowLayout` field. **Above-facing slurs reserve nothing** and can overflow upward — accepted limitation (§6).

```typescript
interface MeasureLayout {
  measureIndex: number
  x: number
  width: number
  division: number                 // per-measure LCM-computed division
  tickSlots: TickSlot[]
  noteLayouts: Record<string, NoteLayout>  // noteId → NoteLayout
}
interface NoteLayout {
  noteId: string
  tickOffset: number
  x: number         // absolute SVG x (center of numeral/dot)
  y: number         // absolute SVG y (numeral baseline)
  topY: number      // absolute SVG y (top of visual content: numeral cap + octave dots)
  slotX: number     // absolute SVG x (left edge of slot)
  slotWidth: number
  partId: string
  measureIndex: number
  voice: number
  overlineCount: number
}
interface TickSlot {
  tickOffset: number
  x: number
  width: number
}
```

**Row packing with overflow:**
`score.measuresPerRow` is a **maximum**. The layout engine may place fewer measures per row when they don't fit.
- `maxRowWidth = canvasWidth − margins.left − margins.right − voiceLabelWidth − BAR_NUMBER_BOX_WIDTH`
- Default canvas width: 794px (A4 at 96dpi).
- Lyric syllable widths are already factored into TickSlot widths, so row overflow detection accounts for them automatically.

**Algorithm.** Two distinct triggers close a row, with different mechanics:

1. **Hard cap (count == measuresPerRow).** Before appending a measure, if the current row already holds `measuresPerRow` measures, emit it and start a new row. The incoming measure is then appended to the fresh empty row. **No pop-and-retry is needed for this case** — the cap is known before the append.
2. **Width overflow (count < measuresPerRow but sum of widths > maxRowWidth).** This can only be detected after appending. If appending caused the row to exceed `maxRowWidth`:
   - If the row holds more than one measure: pop the last measure, emit the shorter row, and start a new row containing the popped measure.
   - If the row holds exactly one measure (a single measure too wide for any row): emit it anyway and reset. No retry — there is nothing smaller to fall back to.
3. **Forced break.** `score.lineBreaks` is consulted before each measure: if the upcoming measure's index appears in the array, emit the current row first (regardless of fullness), then resume.

Pseudocode:

```
currentRow = []
for each measure m (in order):
  if m.index in score.lineBreaks and currentRow non-empty:
    emit currentRow; currentRow = []
  if length(currentRow) == measuresPerRow:        // hard cap — no pop needed
    emit currentRow; currentRow = []
  currentRow.append(m)
  if sum(minWidth(currentRow)) > maxRowWidth:     // width overflow
    if length(currentRow) == 1:
      emit currentRow; currentRow = []            // single measure too wide — emit anyway
    else:
      emit currentRow[:-1]                        // pop last and retry
      currentRow = [m]
if currentRow non-empty: emit currentRow
```

**Pass 2 — Note draw**

For each note in each visible part (voice 1 only in M1), renders: numeral `<text>`, octave dots `<circle>`, accidental slash `<line>` or `♮` text. A split note draws these once per voice line, at `NoteLayout.lineYs`. For `type: "dot"`: renders `<circle>` in the dot TickSlot. Also produces `MeasureOverlineData[]` (per-note: noteId, tickOffset, x, topY, slotWidth, overlineCount) for Pass 3. Articulations are **not** rendered here — they are deferred to Pass 4.

**Pass 3 — Overline renderer**

Groups notes into beam groups and draws overline `<line>` elements. Pickup beats count from the bar's **end**: Pass 2 sets `beatOffsetTicks` (full bar − pickup) on `MeasureOverlineData`, added to each note's `tickOffset` before beat bucketing. This pass stays score-agnostic. Uses only pre-computed `NoteLayout` fields — does NOT recompute tick offsets. Dot notes (`type: "dot"`) participate in beam groups and receive overlines based on their `duration` field, following the same mapping as all other notes. A split note draws one overline above its top line (it follows `topY`); a group with split and unsplit notes shares one straight line at the tallest note's height.

**Stacking direction — top-down:** Level 1 (primary) is the **topmost** overline (furthest from numeral). Formula: `level_k_y = note_top_y − bottom_gap − (maxLevel − k) × (strokeWidth + interGap)`.

**Tuplet overlines always connected:** Tuplet notes form one unbroken beam group regardless of beat boundaries. A septuplet spanning 3 beats has a single primary overline spanning all 7 notes.

In addition to `ReactElement[]`, Pass 3 returns `articulationAnchors: Map<string, number>` — a map from `noteId` to the y-coordinate of the top of that note's overline stack (or tuplet bracket top). This is the anchor point above which Pass 4 places articulation symbols. Notes with no overlines or tuplet bracket fall back to `noteLayout.topY` as their anchor.

See full algorithm spec: `openspec/changes/m1-data-model-renderer/specs/overline-algorithm/spec.md`.

**Pass 4 — Articulation renderer**

Consumes `LayoutPlan`, `Score`, and the `articulationAnchors` map from Pass 3. For each note with `articulations.length > 0`, looks up the note's `NoteLayout` from `LayoutPlan` and the overline anchor from `articulationAnchors`. Renders articulation symbols above the anchor point:
- `accent` → `>` text glyph at `fontSize × 0.9`.
- `staccato` → small filled circle (r = 2px).
- `tenuto` → short horizontal dash (8px wide, 1.5px stroke, round caps).
- `fermata` → `𝄐` text glyph at `fontSize × 1.1`.

Multiple articulations on the same note stack upward, 14px apart. Rendering articulations in this separate pass (after overlines in SVG DOM order) ensures they always appear visually above overlines — the bug where articulations rendered beneath overlines is fixed by this pass separation.

**Pass 5 — Barline renderer**

Draws barline `<line>` elements spanning from `row.partTops[firstVisiblePartId]` to `row.rowContentBottom`. Includes bar number boxes, drawn at `RowLayout.barNumberBoxTop` (§3.12).

**Boundary iteration, not measure iteration (v31).** The pass walks each row's *N+1* boundaries (one before the first measure, one after each measure) rather than its *N* measures, so a boundary can see the measure on both sides — required for `repeatEnd` + `repeatStart` to merge into one combined back-to-back mark, and for that merge to split correctly across a row break. Each boundary is resolved through a pure `resolveBoundaryGlyph(left, right, position)` in `src/renderer/barline-glyphs.ts` (`position` is `rowStart` / `mid` / `rowEnd`), so the glyph table is unit-testable with no DOM. `rowStart` also absorbs what used to be a hardcoded row-opening line, so a `repeatStart` on a row's first measure renders correctly. A collapsed block's boundary uses its *last* underlying measure on the left and the next block's *first* measure on the right. The `3x` repetition-count label draws at a `repeatEnd` boundary with a non-null count, positioned from the layout plan's volta band (below) so the label and any volta bracket never collide.

**Pass 9 — Volta renderer (v31).** Draws 1st/2nd-ending brackets from `Score.voltas` — a horizontal line hooked downward at both ends, with text on the first segment only. A range crossing a row or page break splits into one segment per row it touches. Reserves a conditional volta band in the layout plan (Pass 1), above the annotation band and level with the bar-number box, only on rows a volta actually touches — since voltas never overlap, the band is always exactly one bracket deep.

**Pass 6 — Header renderer**

**Print finishing step (v45).** When any switch that moves things is on, `applyPrintFinishing` (`src/renderer/print-finishing.ts`) rewrites the finished `LayoutPlan` before any pass runs, on screen and in print alike. Passes then differ only in three places: the header pass (no part labels, one-line key and tempo), the lyric pass (verse numbers) and the annotation pass (text kept inside the right margin).

Renders title, subtitle, the credit columns, the key block (two lines, left: line 1 `Do = G    4/4`, line 2 `♩ = 120  Moderato`, no `|` separators; `estimateHeaderHeight` reserves both), part labels, inline key change and meter change labels. Credits (v34): `creditColumns(score)` in `layout.ts` splits lyricist (left) and composer-then-arranger (right) into lines. `renderHeader` draws one `<text>` per line, composer and arranger lines at one font size, the arranger with no automatic prefix (format 3.8). The key block sits below the taller column. `estimateHeaderHeight` uses the same helper, so estimate and drawing can't drift. Inline change labels (v34) draw with each change's resolved style, and the key → meter gap is measured with that style. `formatKeyLabel(keySignature, tonicMode)` produces modality-aware strings (`Do = C`, `La = A`, etc.) — the score header always formats with `Score.tonicMode`, while `renderKeyChangeLabels` formats each inline key-change label with **that change's own** `tonicMode` (v24, `Score.measureProperties[i].keyChange.tonicMode` — moved off `Measure` in v30, see §4.3), so one key change's tonic mode never leaks into the header or into any other key change's own label.

**Page furniture (print-pagination, v27).** The full title block (`renderHeader`) draws on page 0 only. Pages after the first instead draw a **running head** — a short one-line heading distinct from the full title block. `renderFooter` takes a page index rather than `canvasHeight` and draws the footer text plus a page number at the bottom of every page's own band, not only the last page's. `renderKeyChangeLabels` and `renderPartLabels` bucket their output by the page each row belongs to.

**Pass 7 — Cursor + Selection Highlight**

Renders the cursor rect over the active note and a selection highlight over each note in `editorState.selection`. In input mode the cursor rect is a filled highlight; in select mode it is an outline. Selection highlight is a lighter tint, with the cursor note rendered on top with its distinct appearance. When `selection` is `null`, only the cursor rect is rendered (single-note cursor behavior). The pass also renders the active-voice highlight bar (§3.14): a ~3px vertical bar in `editorState.activePart`'s color at the left margin of every row, spanning that voice's content band (from `RowLayout.partContentTops` to the next voice's top) — a transient overlay that reserves no layout space.

**Divisi cursor.** The cursor mark sits on `editorState.cursorVoiceLine`. On an unsplit note at line 1 it is the usual `topY`..`y` rect. On a split note it marks only that line's numeral. On the empty line (the next line that could be added) it is drawn at `bottomY + linePitch` — overlay only, nothing reflows. A range highlight covers `topY` to below `bottomY` of each selected note.

**Pass 8 — Slur renderer**

For each `Slur` in `score.slurs`, resolves start/end note layouts and row membership by scanning the plan's rows. Same-row slurs render as a single quadratic Bézier arc; baseline computed over **every note in the span**, not just the two endpoints, so a taller interior note (or, below-facing, a deeper octave-dot stack) can't punch through. Endpoints lean inward toward each boundary note's facing edge rather than its centre. Row-split slurs render as two half-dome pieces (v34): open and flat at the row's content edge, minimum width `SPLIT_SEGMENT_MIN_WIDTH`, baseline sampled over the notes the piece passes; 3+ row spans add a full dome on each interior row, sampled over the whole row. `direction: "below"` mirrors all three geometries. A `below` slur anchors under a split note's bottom line (`bottomY`, that line's octave dots); an `above` slur is unchanged. Below-facing arcs are budgeted by Pass 1; above-facing arcs are not (see the `RowLayout` note above). Rendered last, above all other layers. **Page bucketing (print-pagination, v27):** a page break is a row break, so each segment lands in its own row's page bucket — no new geometry, just routing to `row.pageIndex`.

**Pass 9 — Lyric renderer (M4)**

`renderLyrics(plan, score, editorState)` renders, for each visible part and each of its `lyricLines`, the syllable text centered on each notehead on that part's per-verse lyric baseline (supplied by the layout as `RowLayout.partLyricTops`). It draws hyphen connectors (single centered glyph for narrow gaps; multiple evenly distributed glyphs for wide gaps) and extend/melisma lines (from a sung syllable to just before the next sung syllable). While in lyrics mode, the slot under the lyric cursor in the active verse shows `editorState.lyricDraft` plus an editing caret instead of its committed text. The lyric `<g>` group is composed below the slur group so slurs remain the topmost layer (lyrics occupy a disjoint band below the baseline, so order is visually immaterial).

Lyric text, hyphens, extend lines, the draft, the caret and the syllable hit rects render at `resolveLyricFontSize(displaySettings)`. When a lyric range selection exists in lyrics mode, this pass also draws a highlight (one `<rect class="screen-only">` per selected slot on the active verse) — it reserves no layout space and is hidden in print.

The layout engine reserves lyric space **per part** — each part's verse lines sit directly below its own notes and push subsequent parts down (replacing the M1 row-bottom block). See §4.2 layout (per-part lyric bands).

**Pass 10 — Annotation renderer (M5)**

`renderAnnotations(plan, score, editorState)` draws every `Annotation` whose `type` is `dynamic`, `text`, `modulationCue`, or `tempoChange`. Each annotation is anchored horizontally at the x of its anchor note (resolved via `measureIndex` + `noteId`; `noteId: null` anchors at the measure's first slot) and vertically within its band — `partId: null` annotations render in the full-width system band at the row top, `partId`-bearing annotations in that part's per-part band. Band y-coordinates are read from `RowLayout` (`systemAnnotationTop`, `partAnnotationTops`), not re-derived. A `modulationCue` is parsed by `parseCue` (`src/renderer/cue-syntax.ts`, §3.11): a plain cue stays one `<text>`. A cue with marked numerals is drawn segment by segment, with strokes and dots in the note pass's proportions. The selection box, the hit box and every element's `data-hit` use the summed width. Layout adds `CUE_LOW_DOT_EXTENT` (4px) to the band of a row holding a cue with low dots. Dynamics render bold-italic serif; `text`/`modulationCue`/`tempoChange` render italic per `Annotation.italic` and bold per `Annotation.bold`; `tempoChange` is prefixed with `♩=`. While in `annotation` mode, the pass also draws the selection highlight for `selectedAnnotationId` and the transient annotation cursor (a full-width guide labeled `ALL` for the system band; a localized caret labeled with the part name for a part band). The cursor reserves no layout space.

Key-change labels remain a **separate** pass driven by `Score.measureProperties[i].keyChange` (v30); the annotation renderer never handles key changes.

**Pass 12 — Chord renderer (format 3.8)**

`renderChords(plan, score, editorState)` draws `Score.chords` once per row, on `RowLayout.chordBandTop`, above the row's first shown part.
- Order of the top bands, top down: rehearsal, key/meter label, volta, system annotation, first part's annotation, chord, notes. The chord band sits directly above the notes, below every annotation band (v37 revision, 2026-11-20; it used to sit between the system and part bands).
- A row reserves the chord band only when it holds a shown chord. Rows without chords keep their old height.
- Text is upright, regular weight. Its left edge is the left edge of the slot's numeral. Pass 1 merges chord slots into the measure's ticks and widens each slot to fit its chord plus a small gap, in every part.
- In Chord Mode it also draws the cursor box, the draft (in place of the stored chord), a caret and the range highlight. These are screen-only and reserve no height, so entering the mode never reflows the page. In a row with no chord band they use `RowLayout.chordCursorBaseline`.
- Each chord carries a `data-hit="chord:<measure>:<tick>"` for click-to-edit.
- Rehearsal marks are drawn by Pass 11 (the annotation renderer), in their own top band.

These future passes (M6+) will be inserted after Pass 12 as needed.

**Hit testing (M7.5):** a hybrid of pure geometric lookup and declarative overlay attributes — **not** DOM bounding-box tracking (no refs, no `getBoundingClientRect` measurement of individual note elements).

- Regions with rectangular extents fully described by `LayoutPlan` — note/rest slots, empty measure space (clamped to the measure's last slot), collapsed multi-rest blocks, part bands, the score header block, dead space — resolve via a pure function `hitTest(x, y, plan, score): HitRegion` (v34: inside the page margins, anything above a page's first row or below its last row is `header` on every page; row gaps and out-of-margin clicks stay dead space) that walks every row across `LayoutPlan.pages` (row by y-range — a click's absolute y already determines both page and row, since each page's `<svg>` exposes that page's own band of absolute coordinate space), then `RowLayout.partContentTops` (part band), then a measure's x-extent, then `TickSlot`/`NoteLayout.slotX`/`slotWidth` (slot). A `note` hit also carries `voiceLine` (1–3): the line whose numeral centre is nearest the click's y (an unsplit note is always 1). A plain click sets `cursorVoiceLine` from it; `Shift+Click`, double-click and the context menu use line 1.
- Thin or text-shaped overlay elements that the geometric plan does not describe precisely enough — slur arc paths, annotation glyphs, lyric syllables, `↵` line-break markers — instead carry a `data-hit="<kind>:<id>"` attribute on the SVG element the existing render passes already emit (slur-renderer, annotation-renderer, lyric-renderer, barline-renderer). The pointer handler checks `event.target.closest("[data-hit]")` first; only when that misses does it fall back to the geometric `hitTest()`. Slur arcs additionally render an invisible widened stroke (~6px) alongside the visible path to give the click a forgiving corridor; ties do not get a `data-hit` (they are a note property toggled via `-`, not a mouse target).
- Coordinate conversion from `clientX/clientY` to SVG user-space units happens once, at the pointer-handler boundary, via `svg.getScreenCTM().inverse()` — robust to the canvas's zoom/scroll without manual arithmetic. **Multiple page SVGs (print-pagination, v27):** each page's `<svg>` uses `viewBox="0 pageY W H"`, so its user space *is* absolute score space directly — no per-page coordinate translation. For a discrete gesture (click, double-click, context menu), conversion uses `event.currentTarget` (the `<svg>` the event was dispatched on), never a single stored ref, which would resolve to whichever page mounted last. For a pointer interaction under pointer capture (the annotation drag), conversion instead goes through a `clientToScore(clientX, clientY)` helper that picks the page whose bounding rect contains the pointer's `clientY` — pointer capture retargets subsequent events to the capturing element, so `currentTarget` during a drag is the *capturing* page, not the page under the pointer, once the pointer crosses a page boundary. When the pointer is outside every page, the helper falls back to the nearest page. Pageless view has exactly one page SVG, so this reduces to the pre-pagination behavior.
- Priority order when multiple regions could match the same point (first hit wins): `data-hit` overlay target → line-break marker zone → note/rest slot → collapsed block → empty measure space → header block → dead space.

### 4.6 State Management & Undo/Redo

- **Zustand store** holds:
  - `score: Score` — the source of truth
  - `editorState` — cursor position, active voice, input mode, selection range, active duration mode
  - `uiState` — panel visibility, playback state (v2), settings
- All score mutations go through **typed action creators** — no direct state mutation.
- **zundo** snapshots `score` before each action. Undo limit: 100 steps.
- Score state persisted to localStorage on every change, debounced 2s.

**`EditorState` fields (M3–M5):**
- `mode: "select" | "input" | "lyrics" | "annotation"` — keystroke entry mode. `"lyrics"` (M4) builds syllable text; `"annotation"` (M5) places/edits dynamics and text annotations.
- `cursorPosition: CursorPosition | null` — active cursor by `{ partId, measureIndex, noteIndex }`. In lyrics mode it locates the slot under the lyric cursor.
- `selectionAnchor: CursorPosition | null` — fixed anchor for range selection; set on first `Shift+arrow`, cleared to `null` when selection collapses.
- `selection: string[] | null` — all note IDs in `[anchor..cursor]`, inclusive; `null` when no range selection.
- `activeDuration`, `activeAccidental`, `activeOctaveShift`, `activeArticulations`, `activePart` — sticky input state.
- `activeLyricLine: number` (M4) — index into the active part's `lyricLines` for lyrics-mode editing; clamped to the part's verse count when the cursor moves to another part.
- `lyricDraft: string` (M4) — in-progress syllable text in lyrics mode. Lives in `editorState`, not `score`, so per-keystroke edits create no undo history; committed into `Syllable.text` on commit-and-advance or exit.
- `selectedAnnotationId: string | null` (M5) — id of the annotation currently selected for editing/deletion in annotation mode. Lives in `editorState`, not `score`, so selecting creates no undo entry; only the underlying create/update/delete of `score.annotations` is undoable.

**`UiState` fields (relevant to dialogs, M5 + M7.5-fix):**
- `keyChangeDialogOpen: boolean`, `keyChangeMeasureIndex: number | null` — the key-change dialog's open state and target measure (§3.11).
- `timeSignatureDialogOpen: boolean`, `timeSignatureMeasureIndex: number | null` (M7.5-fix) — same shape, for the time-signature-change dialog (§3.11, §2.4).

---

## 5. UI Layout

### 5.1 Application Shell — 6 Zones

```
┌─────────────────────────────────────────────────────────────────┐
│ Top bar: logo | filename | File Edit View menus | Export | ⚙     │
├─────────────────────────────────────────────────────────────────┤
│ Toolbar: [1][2][4][8][16][•][⌢] | ↑↓ #b♮ | >·𝄐 | slur | modes│
├──────────────────┬──────────────────────────┬───────────────────┤
│ Left panel       │                          │ Right panel       │
│ Voice list:      │   Score canvas (SVG)     │ Context:          │
│ [S] [A] [T] [B]  │   Scrollable vertically  │ Note properties   │
│ + Add voice      │                          │ or Score settings │
│ (collapsible)    │                          │ (collapsible)     │
├──────────────────┴──────────────────────────┴───────────────────┤
│ Bottom bar: ▶ ■ | tempo | [S][A][T][B] mute/solo  (v2)         │
└─────────────────────────────────────────────────────────────────┘
```

**Score settings panel (v45).** Zoom sits on top: it changes only the view. Below it, five sections, ordered from first needed to last:

| Section | Holds | Starts |
|---|---|---|
| Score Info | title, subtitle, credits, footer | open |
| Music | tonic mode, key, time signature, tempo | open |
| Size & Spacing | font and lyric size, syllable gap, row / line / voice spacing, title–credits gap | closed |
| Page & Rows | measures per row, page size, margins, voice label width, what to show (bar numbers, chords, all parts on the first system) | closed |
| Print Finishing | the six switches of §3.20, with a line saying they are final touches, and Turn all on / off | closed |

- A closed Print Finishing section shows how many switches are on (`3 on`), so a changed look can be traced.
- Sections stay open or closed when the user selects a note and comes back.

### 5.2 Score Canvas — Interaction (M7.5)

All gestures below resolve through the hit-testing pipeline (§4.5) and dispatch through `App`-level handlers; `ScoreCanvas` itself stays a pure renderer that only reports hits.

**M7.5-fix:** the canvas disables native browser text selection (`user-select: none` on the scroll container) so a `Shift+Click` range selection (below) paints only the app's own selection highlight — not an additional native text-selection overlay on top of it.

- **The cursor stays on screen (v35).** After any cursor move — keys, clicks, mode switch, voice line, lyric/chord typing — the canvas scrolls by the **smallest distance** that shows the whole cursor mark plus a 16px margin, on each axis. Already fully visible → no scroll. A mark bigger than the view aligns its start. The marks are the note cursor, the lyric caret and the chord cursor (`data-scroll-anchor`).
- **Single click** on a note or a rest: moves the cursor there, sets `mode: "select"`, updates `activePart` to the clicked note's part, and sets `panelMode: "note"`. Collapses any existing range selection.
- **Double click** on a note or a rest: same as single click, then additionally enters `mode: "input"` at that position (rests behave identically to notes — there is no special double-click meaning for rests).
- **Click on empty measure space** (a measure with room left in its tick budget, past the last real note): resolves to the slot under the click's x-coordinate, clamped to the measure's last note if the click lands past it, then enters `mode: "input"` there — the same effective outcome as double-clicking that slot.
- **`Shift+Click` on a note or rest:** extends the range selection from the existing cursor (or `selectionAnchor`) to the clicked note, **only when the clicked note is in the same part as the anchor**. A `Shift+Click` on a note in a different part leaves the current selection unchanged and shows a toast ("Selection must stay within one voice") — selection never crosses parts (§3.8).
- **Click on a slur arc:** selects the slur (`editorState.selectedSlurId`) without moving the note cursor; the arc renders in the selection color. `Delete`/`Backspace` while a slur is selected removes just the slur (§3.7).
- **Click on an existing annotation glyph** (dynamic, text, modulation cue, tempo change): selects it (`selectedAnnotationId`) and enters `mode: "annotation"` at its slot/band. There is **no click-to-create** — clicking empty, unpopulated annotation space (a band that reserves no height when empty, §2.6) does nothing; annotation creation stays keyboard-first (`Ctrl+Alt+K` + the toolbar palette, §3.11). **M7.5-fix:** the annotation-drag pointerdown handler (below) calls `setPointerCapture` on *every* annotation pointerdown, not just ones that become drags; this can retarget the browser's native `click` event away from the glyph, so a plain (non-drag) pointerup now dispatches the click-select itself rather than relying on the native `click` reaching the right element.
- **Drag an existing annotation glyph:** after a >4px pointer move from pointerdown (below that threshold the gesture is a plain click-select), a translucent ghost of the glyph follows the pointer; on drop, the annotation re-anchors horizontally to the slot under the drop x and vertically to the band under the drop y (system band ↔ a part's band, changing `partId` accordingly). One undo step. `Escape` or dropping on dead space cancels with no mutation.
- **Click on a lyric syllable** (including an empty slot within a part's lyric band): on **double click**, enters lyrics mode at that slot/verse/part (a single click does nothing; commits the typed draft first when already in lyrics mode).
- **Click on the score header** (title/subtitle/composer/key-time-tempo line, v34: on every page — the running head on pages 2+, the footer, and the empty area under a page's last row, all inside the page margins): sets `panelMode: "score"` (score settings) and clears any active selection — the mouse equivalent of opening Score Settings, and the only way to reach it once note/lyrics/annotation focus has moved elsewhere.
- **Click on a collapsed multi-rest block** (§3.15): selects it — the cursor renders as the existing block-spanning rect over the group head, with no note-level cursor inside the block.
- **Double click on a collapsed multi-rest block:** expands it via `expandMeasures` (one undo step); the cursor does **not** enter input mode afterward — the user re-clicks/navigates into the now-visible measures to edit.
- **Click on a `↵` line-break marker:** removes the break immediately (`toggleLineBreak`, one undo step) without touching cursor position or mode — the mouse twin of re-pressing `Ctrl+Shift+Enter` on that measure.
- **Click on a barline** (a ~6px invisible corridor around the line): selects **the measure to its left** (`editorState.selectedMeasureIndex`) and opens `panelMode: "measure"` — bar number, navigation mark, line/page-break toggles — without moving the cursor, entering input mode, or changing selection. A collapsed block's closing barline resolves to its last underlying measure. Also reachable via **Measure properties…** in the context menu (below).
- **Click on dead space** (page margins, the gap between rows, anywhere not covered by the above): **M7.5-fix:** deselects — clears `cursorPosition`, `selection`/`selectionAnchor`, `selectedAnnotationId`, `selectedSlurId`, and `selectedMeasureIndex`, leaves the mode unchanged (committing any lyric draft), and sets the right panel to an explicit empty ("Nothing Selected") state (`panelMode: "none"`). Previously a no-op.
- **Right-click:** opens a context menu (Radix `ContextMenu`) with items resolved against the hit region under the cursor: **Insert measure after**, **Delete measure**, **Duplicate measure**, **Collapse to multi-rest** / **Expand multi-rest**, **Force line break after this bar** / **Remove line break**, **Force page break after this bar** / **Remove page break**, and (last) **Measure properties…**, opening the same panel a barline click opens — each disabled when not applicable to the region (e.g. collapse only offered over a rest-only measure column or an existing block), reusing the same M7 mutations and toast-reject paths as their keyboard equivalents (§3.8, §3.13, §3.15). **M7.5-fix:** **Collapse to multi-rest** honors an active multi-measure range selection that contains the right-clicked measure, collapsing the whole range in one action (§3.15) rather than only the single clicked measure.
- **Right-click on a note (mid-bar break):** adds **Force line break after this note** and **Force page break after this note** (**Remove …** when that break exists), plus the **Barline at this break** submenu. Hidden after the bar's last note and in a collapsed block.
- **Click on a `¦↵` / `¦⤓` marker:** removes the mid-bar break (one undo step), without moving the cursor.

### 5.3 Keyboard Shortcut Reference

Pressing `?` opens a modal overlay ("Keyboard Shortcuts") with all shortcuts organized by category. Task-first help lives in a separate **Quick Guide** dialog (below), not in this one.

- **Two help entry points (v37).** The top bar's right section has two visible buttons beside Export PDF:
  - **Guide** opens the Quick Guide.
  - **Shortcuts** opens this modal (same as `?`).
  - The Help menu lists both, plus About. Each dialog links to the other in its subtitle.
  - On a browser's first visit a one-time toast points to Guide (per-viewer flag in localStorage; storage blocked = the hint shows again). Since v40 it leads with conversion: "Have sheet music in not balok? File → Import MusicXML converts it to not angka. Or click Guide for a quick tour."
- **Quick Guide (v37).** Built to be skimmed, never paragraphs. It replaces the v35 "How do I…?" cards, which read as a wall of text.
  - **Not balok → not angka strip (v40)** comes first, above Start in 3 steps, because converting an existing staff-notation score is what most new users come for. It is one slim row, so it doesn't pull focus from the typing guide:
    - chips: `.mxl / .musicxml` → File → Import MusicXML → Key + octave → Import
    - an **Import…** button that closes the Guide and starts the import (unsaved-changes prompt first, as from the menu)
    - one muted line: "Only a PDF? Open it in MuseScore first" and "Back to not balok: File → Export MusicXML"
  - **Start in 3 steps:** a visual stepper (click a bar → `Enter` for Input mode → type 1–7, with a sample bar), then one line of `Esc` / `Ctrl+Z` / `?`.
  - **Modes strip:** five mode-coloured tiles, each with a 2-word purpose and its enter key.
  - **Task tables:** Notes, Bars, Lyrics/chords/marks, File. File also lists "From not balok" (File → Import MusicXML…) and "To not balok" (File → Export MusicXML). One row = task + key sequence (`→` means "then"; an italic *select* step means "select first"), plus at most one mouse route and one short tip.
- **Mac key names (v35).** On a Mac (detected from the browser's platform), every shortcut label reads `Cmd` for `Ctrl` and `Option` for `Alt` — in this modal, toolbar tooltips, menus, the properties panel and toasts. `Cmd` works wherever `Ctrl` does (the key handler treats Cmd as Ctrl); the Control key keeps working too. `Option+digit` tuplets are matched by physical key, since Option types a symbol. Browser-reserved Mac combos (e.g. `Cmd+Option+I` opens DevTools) can't be captured; their Control-key form still works.

- **Modes** comes first (v34): one row per mode — Select, Input, Lyrics, Annotation, Chord. The Chord row shows `Ctrl+Alt+C` to enter and `Enter` / `Escape` to leave. Each row shows the enter keys, the leave keys, a short purpose, and a link that scrolls to (and opens) the section to read next. Mode-only bindings live here and in Essentials only, not in the other groups.
- **Essentials** follows: the ~10 most-used bindings in a blue (info-tinted) box. It is a quick reference that repeats entries from the sections below, and it is always open (no collapse control).
- Everything else is grouped into collapsible **sections** (Writing notes, Moving & selecting, Editing & measures, Marks, Lyrics, File & help), each open by default. Each section heading carries small mode labels (12px minimum) for the modes its keys work in: Writing notes = Input, Select; Moving & selecting = Select, Input; Editing & measures = Select, Input; Marks = Select, Input, Annotation; Lyrics = Lyrics; File & help = all four. A section's groups sit in columns: three on wide screens, then two, then one, with no horizontal scroll.
- **Chords** (format 3.8) is its own section, labelled Chord. It lists `Space`, `←` / `→`, `Shift+←/→`, `Backspace`, `Delete` and `Ctrl+C` / `X` / `V`, and notes that `-` and `_` are typed as text and that `b` / `#` after a root are drawn as flat / sharp signs.
- Marks also lists the annotation-mode keys (slot and band arrows, `Delete`) and a **Modulation cue text** sub-list (`5/`, `5\`, `5.`, `.5`), drawn as typed text and not as key bindings.
- **Writing notes** also lists the voice-line rows: `Alt+↓` / `Alt+↑` and the on-line pitch behaviour (v35 divisi).
- The two bar-length-changing bindings (`Ctrl+Alt+Shift+Delete` / `Insert`, §3.8) live in their own **Emergency** section, not under Editing. It is always last, warning-tinted, and **collapsed by default**.

### 5.4 Landing Page on First Visit (v42)

First visit to `/` shows a landing page. Once the editor has been open, `/` goes straight to the editor. Same URL (Photopea's pattern).

**Why:** Google renders `/` as a first-time visitor. It used to see only the editor and the sample hymn, and dropped `/` from its index.

**Shown when all hold:**
1. Path is `/`.
2. No `not-angka-landing-seen-v1` in localStorage.
3. No autosaved score (`not-angka-score-v1`), so pre-v42 users skip it.
4. URL isn't `/#editor` (the about pages' editor link).

**Behaviour:**
- **Gate:** inline `<head>` script, before first paint. No flash.
- **Static HTML** in `index.html`, readable without JavaScript. Replaces the old `<noscript>` text.
- **Open buttons** (hero, after the sections, **Buka editor**): hide the landing, mount the editor, no reload. The editor's code is already downloading.
- **Flag:** set when the editor mounts, whatever the route in. The editor also drops `#editor` from the URL.
- **Hero image:** `loading="lazy"`, so returning visitors never download it. First visits get a high-priority preload from the gate script.
- **Fallbacks:** storage blocked = landing on every visit. JavaScript off = landing plus a "needs JavaScript" line. Theme follows the system.

**Content, in order** (features that exist today, wording from the about pages):
1. Hero: wordmark, "Not angka scores to a professional standard. Free.", who it's for, tagline, printed score image.
2. Editor screenshot.
3. Four short sections: import from not balok (§3.19), free and the basics stay free, built by a choir accompanist (with feature list), your scores are yours (§3.18).
4. Indonesian section in the author's wording, linking to Tentang.
5. Footer: About / Tentang.

**Left out:**
- WYSIWYG and keyboard-first as selling points. The screenshot shows them.
- A way to reopen the landing page once dismissed.

---

## 6. Out of Scope

| Feature | Rationale |
|---|---|
| Mode B (two voices per row) | v2. Deferred to simplify v1 renderer. |
| Audio playback | v2. |
| Full playback (instruments, dynamics affecting audio, MIDI export) | v3. |
| User accounts / cloud sync | Significant backend complexity. Post-PMF. |
| Real-time collaboration | Requires backend. |
| Full mobile / touch editing | Keyboard-first model is desktop-centric. Post v1. v1 keeps only the basic touch support below. |
| MIDI import | MusicXML import is richer (includes key, lyrics). |
| Transposition tool | Useful but not blocking for v1. |
| PWA / installable app | v2. Low effort, high perceived value — worth revisiting after v1 ships. |

**Basic touch support in v1 (2026-11-20).** Touch screens = `(pointer: coarse)`.
- **Menus open on a tap, not when a swipe starts.** Scrolling the top bar or toolbar never opens a menu. Mouse keeps Radix's open-on-press.
- **Hover-only buttons always show** (toast close ×, the voices panel's ⋯ menu, drag grip and verse buttons). The toast × is also larger.
- **Phone keyboard in the typing modes.** A round keyboard button (bottom right) opens the phone's keyboard:
  - Input mode → number keyboard.
  - Lyrics and Chord modes → text keyboard.
  - Typed keys go to the normal key handler, as if typed on a keyboard. A word the keyboard rewrites (autocorrect) is sent as Backspaces plus the new letters.
  - Tapping the score keeps the keyboard open. Tapping the button again, or changing mode, closes it.
  - Closing the keyboard with the phone's own Back / hide key turns the button off too, so one tap reopens it.
- **The file name keeps ~16 characters** in the top bar on a narrow screen (plus side margins). The bar scrolls instead of squeezing the name away; longer names still truncate.
| Plugin / extension system | Over-engineering for v1. |
| Guitar tabs / other notation | Out of scope. |
| Row height for above-facing slur arcs | An `above` slur can rise into the band above its row. Below-facing arcs (ties, `below` slurs) are budgeted since v35. |
| `.` while one or more notes are selected auto-creates a new note adjacent to each selection with **half the selected note's duration** (a "shortcut to dot a note") | v2 keyboard convenience. In v1, `.` always inserts a `type: "dot"` Note with the currently-active duration at the cursor — see §3.4. The selection-aware behavior is reserved and must not conflict with the v1 keystroke. |

---

## 7. Open Questions

All resolved. This section is now a decision log — the outcome of each question, one line each. Full rationale (why, alternatives considered, risks accepted) is in `decision-history.md` § Spec-level resolved decisions.

| # | Question | Resolution |
|---|---|---|
| 7.1 | Sharp/accidental + tuplet shortcut conflicts | `Shift+S`/`Shift+F` for sharp/flat; `Alt+2`–`Alt+7` for tuplets (rebound from `Ctrl+2`–`Ctrl+7`, §3.5). No conflicts. |
| 7.2 | PDF rendering approach | Browser Print API + print CSS for v1; SVG renderer kept decoupled for a v2 PDF-library upgrade. |
| 7.3 | Font choice | EB Garamond (Google Fonts) default; Cambria Math system fallback; exposed as a CSS variable. |
| 7.4 | MusicXML round-trip scope | Standard MusicXML 4.0 for all music data. No custom extension: export writes none (v0.38). |
| 7.5 | `.notangka` format versioning | `"MAJOR.MINOR"` string, initial `"1.0"`, current `"1.2"`. Migration module interface in §3.18. |
| 7.6 | Overline rendering for mixed durations | Dedicated beam-grouping algorithm spec written as an M1 subtask before the renderer was implemented. |
| 7.7 | Collapsed multi-rest MusicXML | Export individual rest-filled measures (safer import compatibility than `<measure-rest/>` alone). |
| 7.8 | Staccato key conflict | `Shift+D` is safe — no OS/browser conflict. |
| 7.9 | Framework: Vite vs Next.js | Migrated to Vite — smaller bundle, no SSR leakage into editor code, low migration cost at that stage. |
| 7.10 | Articulation representation | `articulations: ("accent"\|"staccato"\|"tenuto"\|"fermata")[]`, extensible array — not three booleans. |
| 7.11 | Slur storage location | `Score.slurs: Slur[]` — not per-note slur flags (prototype's `slurStart`/`slurEnd` were demo-only). |
| 7.12 | Dynamics/text annotation storage | `Score.annotations: Annotation[]` — not stored on `Note`, so mid-measure/span placement works. |
| 7.13 | Line break storage location | `Score.lineBreaks: number[]` — not a per-measure `lineBreakAfter` flag. |
| 7.14 | DisplaySettings: where to store | Per-score (`Score.displaySettings`, persisted, affects print) vs. per-user (`UserViewState.zoom`, localStorage only). |
| 7.15 | Duration shortcut scheme | Sequential `Shift+1`–`Shift+6` (whole→32nd), replacing the old denominator-based mapping. |
| 7.16 | Half/whole rest expansion | Expands to quarter-rest sequences (`0 0`, `0 0 0 0`) — rests never carry dots. |
| 7.17 | MusicXML round-trip: dots/tuplets | Single-dot-max collapse on export (2+ dots → tied chain instead); tuplet members preserve `half`/`whole` verbatim. Full rule tables in §4.4.1. |
| 7.18 | Pre-armed accidental/articulation entry state (v24) | Removed. Accidentals/articulations always apply to an existing note, never pre-arm a future insert (§3.4.2, §3.9). |

---

## 8. Build Milestones

### v1 — Core editor (no playback)

| Milestone | Deliverable |
|---|---|
| **M1 — Data model + renderer** ✅ | TypeScript data model defined. Custom SVG renderer displaying a hardcoded score: numerals, octave dots, overlines with beam grouping, barlines, bar number boxes. Overline algorithm spec written and implemented. No interaction. |
| **M2 — Keyboard input (single voice)** ✅ | Cursor, note input mode, pitch shortcuts (`1`–`7`, `0`), duration shortcuts (`Shift+1`–`Shift+6`, `.`, `-`), cursor navigation (`←→`, `Tab`/`Shift+Tab`, `↑↓`), octave/accidental/articulation modifiers, measure insert/delete (`Ctrl+Enter`, `Ctrl+Backspace`), undo/redo (`Ctrl+Z`/`Ctrl+Shift+Z`), localStorage auto-save. Can write a single-voice melody. |
| **M3 — Slur, ties, articulation** ✅ | Tie arcs across barlines, slur input (selection + shortcut), slur arc renderer (Bézier). Range selection (`Shift+←`/`→`). Accent, staccato, fermata. |
| **M4 — Lyrics** | Lyrics input mode (`Ctrl+Alt+L`, canvas keystream, commit-and-advance over every slot incl. rests), per-part lyric bands, syllables centered on noteheads, distributed hyphen connectors + melisma extend lines, multi-verse with add/remove/select in the voice panel. Automatic measure width expansion for long lyrics. |
| **M5 — Dynamics & annotations** | Keyboard-first `annotation` mode (`Ctrl+Alt+K`): dynamic marks (toolbar palette), text annotations + modulation cues + text-only tempo change (`♩=`) via the right-panel editor, two reserved annotation bands (full-width system + per-part), annotation render pass, select + `Delete`. Key change inline labels via `Ctrl+K` dialog writing `Measure.keyChange` (not an annotation). Mouse drag-to-reposition deferred to v2. |
| **M6 — Multi-voice (SATB)** | Voice management (add/remove/rename/hide, no count cap, S/A/T/B/Dsc. naming defaults; added parts clone the measure skeleton — key changes, barlines, time signature changes — from existing parts; removal cleans up that part's slurs and annotations), Mode A layout, voice-aware cursor navigation, active voice row highlight on the canvas, measure duration validation (orange border flag). Shared lyrics dropped — manual carrier placement covers the SATB convention (§2.6). Part drag-and-drop reorder deferred to M7.5. |
| **M7 — Layout control + editing conveniences** | Bar numbers, `Shift+←/→` selection range, and the measures-per-row setting shipped in earlier milestones (M1/M3/M1 respectively) — this milestone is the remaining scope. Manual line-break toggle (`Ctrl+Shift+Enter`) + on-screen `↵` marker (layout-side consumption of `Score.lineBreaks` already existed). Full-fidelity clipboard (`Ctrl+C`/`V`/`X`): auto-expand to whole tuplet groups and note+dot runs, overwrite-paste via the entry engine, slur/annotation/lyric attachments carried and remapped, internal clipboard with best-effort system-clipboard mirror. Select-all (`Ctrl+A`). Duplicate measure (`Ctrl+D`), copying everything in the column except `keyChange`/`timeSignatureChange`. Multi-rest collapse/expand rendering + keyboard/toolbar command (`Ctrl+Shift+M`) for the measure-column model fields that existed unrendered since M1. |
| **M7.5 — Mouse editing conveniences** | All mouse-driven editing UX, complementing the keyboard-first flows (§5.2): hybrid hit testing over `LayoutPlan` plus declarative `data-hit` overlay attributes (no DOM bounding-box tracking). Click/double-click to select/enter-input on notes and rests; empty-measure-space click to enter input at the clamped slot; `Shift+Click` range selection within one part (cross-part rejected with a toast). Slur-arc click-to-select (`selectedSlurId`) with `Delete` removing just the slur. Annotation click-to-select/edit and drag-to-reanchor (slot + band) — no click-to-create. Lyric-syllable click to enter lyrics mode at that slot. Score-header click to reach Score Settings. Collapsed multi-rest block click-to-select / double-click-to-expand. `↵` line-break marker click-to-remove. Right-click context menu (insert/delete/duplicate measure, collapse/expand multi-rest, force/remove line break). Part drag-and-drop reorder in the voice panel. |
| **M7.5-fix — Post-M7.5 fixes & adjustments** | Nine issues surfaced by manual use of the M7.5 build, in one change: annotation glyphs get bounding-rect hit targets (§3.11); deleting an annotation auto-reselects the remaining top-of-stack member (§3.11); `Alt+↑/↓` cycles a co-located annotation stack (§3.11); native browser text selection disabled on the canvas (§5.2); right-click "Collapse to multi-rest" honors an active multi-measure selection (§3.15, §5.2); manual line break reframed as "after bar N" (UI mapping only — stored semantics and persisted data unchanged, §3.13); lyrics-mode draft syllable renders as a transient overlay even with no committed lyrics in the row yet (§3.10); mid-score time signature change UI — dialog (`Ctrl+Shift+K`), `Measure.timeSignatureChange` mutation, meter-change label rendering, and the layout engine's beat-boundary/overline-grouping math now honoring the *effective* (not just score-level) time signature, closing the M1 known limitation (§2.4, §3.11); selection-first tuplet toggle (`Alt+2`–`Alt+7`, apply + un-tuplet) implementing the previously-unbuilt §3.5. |
| **select-mode-editing-and-layout-fixes** | Select mode becomes the edit mode (§3.4.2): `1`–`7`/`0` replace the cursor note's pitch/rest in place, `Shift+1`–`6` re-place its duration, cursor never moves, cursor-note-only (no batch range edit). Toolbar is a two-way note inspector shared with the properties panel via one dispatch vocabulary (§3.9); pre-armed `activeAccidental`/`activeArticulations` entry state removed (§7.18) — every accidental/articulation gesture applies to an existing note in both modes. Three independent defects fixed: line-break toggle targeting a collapsed multi-rest block now maps to the block's head measure, not an interior index (§3.13); a key change's tonic mode is localized to that change (`Measure.keyChange: { key, tonicMode }`, §4.3) instead of rewriting `Score.tonicMode`; rows carrying a key-change or meter-change label reserve a conditional label band so labels never overlap tall overline stacks or tuplet brackets (§4.5). |
| **editing-ergonomics-batch** | Seven editing-ergonomics fixes, no measure-model change; format 3.2 → 3.3 (additive): `ScoreDisplaySettings.lyricFontSize` (§3.10, §4.3, §4.5) with verse spacing and syllable widths scaling to it; lyrics-mode range selection (`Shift+←/→`), range clear and a separate lyric clipboard (`Ctrl+C/X/V`, §3.10, §3.8); range `Delete` over notes with attachment cleanup (§3.8); bar-number box shares height with the top bands (§3.12, §4.5 — `RowLayout.barNumberBoxBottom` replaced by `bandStackTop` / `barNumberBoxTop`); toolbar mode buttons via the shared `enterMode` (§3.9, §5.1); `B` opens measure properties (§3.8). |
| **M8 — Import / Export** | MusicXML export (full, standard 4.0), MusicXML import (§3.19: dialog, pitch → scale degree, ties → dots, beat split, report; shipped 2026-11-20), `.notangka` file format with versioning, PDF export via browser print. |
| **Anacrusis** | Pickup bar via per-bar `MeasureProperty.partialLength` (format 3.4). Measure-panel "Partial bar" control (`setMeasurePartialLength`), New Score pickup field, 0-based bar numbers, bar 0 outside `measuresPerRow`, validation/beaming/entry/annotation offsets/new-part/collapse following each bar's own length, emergency `Ctrl+Alt+Shift+Delete`/`Insert` (§2.4, §3.1, §3.8, §3.12, §3.15, §4.3, §4.5). |
| **M9 — Polish & release** | Keyboard shortcut overlay (`?`), error states, user feedback toasts, score setup dialog, print settings dialog. Deploy to Cloudflare Pages. |

### v2 — Playback + refinements

- Audio playback (Tone.js + piano soundfont)
- Voice mute/solo
- Mode B layout (two voices per row)
- PWA manifest (installable)
- PDF via jsPDF or Puppeteer (higher fidelity)
- Transposition tool

### v3 — Full playback

- Instrument assignment per voice
- Dynamics affecting playback volume
- Tempo changes affecting playback
- MIDI export
- Possibly: real-time collaboration (requires backend decision)

---

*— End of Specification v0.45 —*
