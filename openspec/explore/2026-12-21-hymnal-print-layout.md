# Exploration: Custom print layout + mid-bar line breaks (from the Mazmur 90 PDF)

Status: done. Both changes are written: `openspec/changes/mid-bar-break/` and `openspec/changes/custom-print-layout/`. Those files win where they differ from this one.
Last updated: 2026-12-22

## What We're Exploring

Another agent wrote Mazmur 90 (public domain) in Fonata, saved it to `other_projects/Mazmur-90-Empat-Bait.fonata`, then **hand-edited the output before printing** to get `other_projects/Mazmur-90-Empat-Bait.pdf`. The user likes the result.

Two threads:

1. **Custom print layout.** Should Fonata produce this look itself? The user wants it as a **print-only last step** (toggle or a dialog before Export PDF). The editor keeps today's look. Old scores are not affected.
2. **Mid-bar line breaks.** The agent faked "row starts on the last beat" by cutting real bars into short bars (`partialLength`). It works visually but the bar count and numbering are wrong. Can Fonata break a row inside a bar, at a quarter or eighth boundary?

The agent's own summary of what it changed:

| Feature | Native Fonata | The PDF |
|---|---|---|
| Line width | Fits the musical content | Stretched to fill the page width |
| Bar separators | Variable positions | Vertically aligned |
| Stanza numbers | Part of the first syllable | Separate, aligned column |
| Voice label | Visible | Hidden |
| Key and tempo | Separate lines | Combined into one line |
| Vertical spacing | Fonata's default layout | Manually adjusted |

## Context Gathered

### What the `.fonata` file shows (native side)

- Format 3.10, one part named `V`, 4 verses, `hideEmptyVerses: true`.
- `voiceLabelWidth: 20`, `showBarNumbers: false`, `fontSize: 18`, `lyricFontSize: 16`, `lyricSyllableMargin: 6`.
- Verse numbers are **typed into the first syllable** of every Bait row: `"1. Kau"`, `"2. Kau"`, `"3. Kem"`, ... In the PDF they were moved out into the left column by hand.
- Tempo label is `"·  Intro 2 birama"`. The leading `·` shows the agent wanted it on the key line. Natively it prints on line 2.
- Section headings and the italic notes **are native text annotations** (`type: "text"`, bold or italic):
  - `"Refrein · Umat"` on bar 0, `"Bait 1–4 · Pemazmur"` on bar 8, `"Terakhir, tahan “lah” 3 ketuk"` on bar 7, `"Ke refrein setelah tiap bait"` on bar 19.
  - A text annotation draws left-aligned at its note. In the PDF the two italic notes end at the right margin. Probably because the note sits near the row end after stretching. Not confirmed.
- **The partial-bar workaround** (`measureProperties[].partialLength`):

```
  data bar:  0  1 | 2  3 | 4  5 | 6  7      | 8   9  10   | 11  12  13 | ...
  length:    4  4 | 4  4 | 4  4 | 4  3/4*   | 1/4* 4  3/4* | 1/4* 4  3/4*
  row:       ---1--  --2--  --3--  ---4---    -----5------   -----6-----

  * = partialLength
  Real music: bar 7 (3 beats) + bar 8 (1 beat) = ONE 4/4 bar, split by the row break.
              bar 10 (3 beats) + bar 11 (1 beat) = ONE 4/4 bar. Same for 13+14, 16+17.
```

  - 20 data bars, but the music has 16 real bars. Bar numbers (hidden here) and MusicXML export both count 20.
  - `partialLength` was built for the pickup bar (anacrusis, spec §2.4). Using it on middle bars is allowed ("only changes what that bar is validated against") but it is not what it is for.
  - The double barline between Refrain and Bait (`barlineEnd: "double"` on bar 7) sits **inside** real bar 7+8. So a mid-bar break must be able to carry a barline glyph.

### How the print path works today

- Export PDF = `window.print()` (`src/App.tsx:1296`). No dialog.
- `useLayoutPlan` (`src/hooks/useLayoutPlan.ts`) already listens for `beforeprint` / `afterprint`. On print it **re-runs `computeLayout`** with view mode forced to `"page"`.
- So a "print-only last step" has a ready seam: when `isPrinting` is true, pass print options into Pass 1. The editor never pays for it.
- Precedent for saving export settings without a format bump: `exportPrefs.musicxml` in the file envelope's untyped `exportPrefs`, read through `readMusicXmlPrefs` (bad field → default). `exportPrefs.pdf` can follow the same pattern.
- Note on principle #4 (WYSIWYG: "Canvas renders identically in print mode"): a print-only layout breaks this on purpose. The spec needs to say so and say how the user previews the result.

### How each feature maps to code

**1. Stretch rows (justify).**
- `packMeasuresIntoRows` (`src/renderer/layout.ts:742`) fills a row up to `maxRowWidth`. Then `measureX += pm.width` (around `layout.ts:1553`) leaves the leftover space empty. No justify code exists.
- Seam: `PrelimMeasure.tickSlots[].x/width` are relative to the measure. Widen slots after packing and before Phase 4. Every later pass (notes, beams, lyrics, hyphens, slurs, annotations, hit testing) reads the plan, so they follow for free.
- Last row of the score stays ragged (decided). It still stretches if column alignment puts it in a group (see 2).

**2. Line up barlines (column alignment).**
- Bar *k* of every row in a group gets the same width (the widest bar *k* in that group). Then the row is stretched.
- Grouping options, shown on Mazmur (with mid-bar breaks, so row 4 ends on 3 beats of a bar and Bait rows start on 1 beat):

```
  G1  consecutive rows with the same number of columns
      Refrein rows 1-4 = 2 columns -> group A
      Bait rows 5-8    = 3 columns -> group B          (works for Mazmur)
      Risk: two unrelated passages that happen to have 4 bars/row get tied together.

  G2  G1, plus a group ends at a double/final barline, a repeat mark,
      or a key/meter change
      Same result here (Refrein ends with a double barline).  Safer on long scores.

  G3  user marks where a group starts (a "section start" flag on a row)
      Most control, one more thing to set.

  G4  whole score: all rows with the same column count share widths
      Simplest, but one wide bar widens that column on every page.
```

- Overflow: a group's aligned widths can exceed the row width (one very wide bar). Proposed: that group falls back to plain per-row stretching. No re-packing, so packing stays as is.
- A "column" is a row segment between barlines or a mid-bar break, not a data bar. So a 1-beat fragment at a row start is column 1.

**3. Stanza numbers.**
- `LyricLine.verseNumber` exists (`src/model/types.ts:180`) but nothing draws it.
- Rule (decided): draw `N.` in the left column, on the verse's baseline, on a row where the part shows 2+ verses. Toggle, default on.
- Typed-in numbers (`1. Kau`) print doubled. Accepted, not handled (decision 11).
- Column: numbers always use the label column, labels shown or not. No clash: the label sits at the numeral's height, the numbers sit lower, on the lyric lines.

**4. Hide part labels.** `renderPartLabels` already skips an empty name (`header-renderer.tsx:37`), but the name is used in the voice panel and MusicXML export. A print toggle is cleaner. Hidden labels and no verse numbers → the label column can shrink to 0. Rows are still packed with the editor's width, so the row breaks stay the same as on screen. The extra width goes to stretching.

**5. Key and tempo on one line.** `renderHeader` draws two fixed lines (`header-renderer.tsx:173–205`). A print toggle needs `estimateHeaderHeight` to read the same toggle.

**6. Vertical spacing.** The file has `rowSpacing: 0`, `lineSpacing: 0`, `titleCreditGap: 2`. The PDF has more air between rows and a gap before section headings. By eye, the PDF's row gaps are roughly even and the last row ends just above the footer, which fits "spread rows to fill the page". Decision 14.

### Mid-bar line breaks: two models

**L1: real mid-bar break (layout level).**
- Model (first sketch, see decision 16): `Score.midBarBreaks: { measureIndex, tickOffset, barline? }[]` (additive field, minor format bump). Bars stay whole.
- Pass 1 splits that bar into two fragments (head / tail) before packing. A fragment is a `PrelimMeasure` with a tick range.
- Correct for free: bar numbers, `measuresPerRow`, MusicXML export (one bar), validation (one full bar).
- Cost: Pass 1's core assumption "one bar = one `MeasureLayout` in one row" breaks.
  - Audit done, see "L1 audit" below.
  - `PartShownLookup(partId, measureIndex)` (hideWhenEmpty per row) becomes ambiguous when one bar sits in two rows.
  - Barline renderer walks bar boundaries. A fragment edge needs its own glyph (none / normal / double).
  - Bar-number box: which row shows it.
  - Beams and tuplets must not cross the break. Slurs, ties, hyphens, voltas already split at row breaks.
  - Collapse (multi-rest) ranges must reject a break inside.
- Rules:
  - Break tick is a multiple of an eighth note. Compute it as `durationTicks("eighth")`, never a typed 60.
  - Not inside a tuplet group.
  - No note in **any** part (all voices) may start before the tick and end after it.
  - If a later edit breaks a rule, the break is ignored and flagged, like invalid measures (`computeInvalidMeasures`).
- Works for x/4 and x/8, and 6/8 (dotted-quarter beats sit on eighth boundaries).

**L2: joined bars (data level, formalises the workaround).**
- Model: keep the two data bars, add `measureProperties[i].continuesPrevious: true` on the tail. The pair counts as one bar.
- Layout unchanged (the agent proved it renders well). The glyph between them = the head's `barlineEnd` (already holds `"double"` for Refrain → Bait).
- Must teach the pair concept to: bar numbering, validation (head + tail = one bar, no `partialLength`), MusicXML export (merge into one `<measure>`), `measuresPerRow`, measure ops (insert/delete/duplicate/collapse treat the pair as one), properties panel ("bar 9" covers two data bars).
- Moving a break = moving notes between data bars (a "Split bar here" / "Join" mutation).
- `measureProperties.length` stays the data-bar count but is no longer the musical bar count. That weakens a core invariant.
- Upside: a repeat or key change on the tail (mid-bar repeat start, common in hymns) works with today's per-bar fields.

**Chosen: L1.** The break is a layout instruction, like `lineBreaks`. It should not reshape the music data.

### L1 audit: what assumes "one bar = one row"

"Piece" = the head or tail of a broken bar.

| Place | Problem when a bar sits in two rows | Fix |
|---|---|---|
| `layout.ts` `rowPartNotes`, `computePartHeightBudgets`, `verseHasContentInRow` | Read every note of the bar, so a row reserves height and verse lines for notes that are in the other row | Read only the piece's notes |
| `layout.ts` `isPartEmptyInRange`, `partsWithBelowArcs` | Row range is whole bars (`rowMinMeasure`..`rowMaxMeasure`) | Use (bar, tick) ranges. `noteOrderKey` already has the tick |
| `layout.ts` `buildPartShownLookup` | Keyed by bar, so the second row overwrites the first | Key by piece, or treat the part as shown if either row shows it |
| `note-renderer.tsx` `noteRowIndex` | Binary search by bar index can return the wrong row for a tie | Look the row up by note id |
| `annotation-renderer.tsx` `measureMap` | One entry per bar, the tail wins | Head for left-aligned marks, tail for right-aligned ones |
| `header-renderer.tsx:333` | Key / meter change label drawn twice | Head only |
| `chord-renderer.tsx` | Chords looked up by bar | Draw a chord only in the piece that has its slot |
| `barline-renderer.tsx` | The head's right edge would draw the bar's own barline | Draw the break's glyph there |
| `barline-renderer.tsx` `drawBarNumberBox` | Same number on two rows | Number in brackets on the tail's row (proposed) |
| `measure-ops.ts`, collapse, `anacrusis.ts` | Breaks must shift, drop or block with their bar | Same handling as `lineBreaks` |

Safe already: hit testing (reads `noteLayouts`, which only holds the piece's notes). The right-click region already carries `noteId`. `App.tsx:727` just drops it.

### Mid-bar break: proposed interaction

Right-click a note, rest or dot (the menu exists, `App.tsx:1363`):

```
  Force line break after this note          <-- new
  Force line break after this bar
  Force page break after this bar

  On a note that already has the break:
  Remove line break after this note
  Barline at this break  >  None | Normal | Double | Final | Heavy | Double heavy
```

- "After", because the two existing items already say "after this bar".
- On the bar's last note the new item is hidden. That is the ordinary line break.
- Not allowed there → toast with the reason, same pattern as "Can't collapse".
- Marker `¦↵` (broken bar + return arrow) at the row end, screen-only, same place and size as today's `↵`. Clicking it removes the break, like `↵`.
- Why a different marker: with a Normal barline chosen, the row end looks the same as a full bar's end.
- No shortcut for now. One undo step per add, remove or glyph change.
- Page breaks work the same way: "Force page break after this note", marker `¦⤓` (decision 15).

### User-chosen barline at the break: what to watch

- **A Normal barline reads as "the bar ends here".** A singer sees a 3-beat bar, then a 1-beat bar. It is the PDF's look, so allow it, but default to None.
- **The next row still opens with a thin line** (every row does), also with None.
- **The glyph belongs to the break.** Removing the break removes the barline. A double barline inside a bar without a row break is not possible.
- **Group rule G2 must read this glyph.** The Refrein / Bait boundary in Mazmur is exactly such a break.
- **No repeat marks in the list.** A repeat starting mid-bar affects the music's structure. Later feature.
- **Type:** `BarlineType | "none"` on the break only. Do not add `"none"` to `BarlineType`.
- **MusicXML:** the barline can be exported as `<barline location="middle">`. The row break itself is dropped at first: a system break inside a `<measure>` is not something to rely on.

### Fill page height: proposed rule

- After rows are assigned to pages, split the page's leftover height evenly between its rows. Which rows land on which page never changes.
- Gap per row is capped (named constant, value to tune by eye), so a page with 3 rows does not spread them to the corners.
- Last page of a multi-page score: gap no larger than the page before it.
- Not "skip the last page": Mazmur has one page, so that rule would switch the feature off for it.

### Print dialog: two findings

- **Ctrl+P skips the dialog.** It is the browser's own shortcut and Fonata does not catch it. Proposed: Ctrl+P prints with the settings saved in the score.
- **"Verse numbers default on" and "old scores unchanged" conflict** if each toggle stands alone. An old score with 2+ verses would gain numbers. Proposed: one master switch, "Custom layout", off by default. The other toggles sit under it, all on by default.
- Spec text that must change: "The score SVG renders identically in print mode" (`fonata-spec-v42.md:1004`), "with no intermediate settings step" (line 1013), CLAUDE.md principle #4.

## Open Questions

None. The user accepted the four proposed defaults on 2026-12-22:

1. Master switch "Custom layout", off by default, all sub-toggles on.
2. Ctrl+P prints with the score's saved settings.
3. Default barline at a mid-bar break = None.
4. Bar number in brackets, e.g. `(8)`, on a row that starts mid-bar.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Which features are in scope? | All six (stretch, align, verse numbers, hide label, key+tempo line, vertical spacing) | User wants the full look |
| 2 | Always on, or opt-in? | Print-only, computed as the last step. Editor and old scores unchanged | No layout cost while editing |
| 3 | Last row of the score | Ragged. Still stretched when column alignment puts it in a group (told to the user, no objection) | User preference |
| 4 | Verse numbers: when shown | `N.` in the left column on rows where the part shows 2+ verses. Own toggle, default on | User took the recommendation |
| 5 | Section headings / italic notes | Native text annotations | Confirmed in the `.fonata` |
| 6 | Source file | `other_projects/Mazmur-90-Empat-Bait.fonata` | Provided |
| 7 | Mid-bar break boundaries | Quarter or eighth boundaries only | Covers x/4 and x/8 |
| 8 | Print architecture | A: dialog before printing, settings in `exportPrefs.pdf` | Explicit last step |
| 9 | Column grouping | G2. Any barline other than Normal / None ends a group | Safer on long scores |
| 10 | Mid-bar model | L1: real break, bars stay whole | Bar count and numbering stay right |
| 11 | Typed-in verse numbers | Ignore | Space moves to the next syllable, so they can't be typed. Exception: MusicXML import keeps spaces in lyric text, so an imported file can contain them |
| 12 | Mid-bar UI | Right-click menu on a note, no shortcut. Own marker, removed the same way as `↵` | User |
| 13 | Barline at the break | User-chosen per break | User |
| 14 | Vertical spacing | "Fill page height" toggle | User |
| 15 | Page break inside a bar | Included. Same split, with a line / page kind on the break | User. No blocker found |
| 16 | How the break position is stored | Whole eighths from the bar's start, not ticks | The "quarter or eighth only" rule can't be broken |
| 17 | Where the print layout runs | A separate step after `computeLayout` | Rows and pages can't differ from the canvas |
| 18 | Name | "Custom layout" (`customLayout`), not "Hymnal layout" | User. The toggles are generic print settings. The hymnal look is only what the defaults produce |
| 19 | Print architecture, revised | C: settings on the canvas. Replaces decisions 8 and 18 | User. The dialog hid each setting's effect and broke "canvas = print" |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Print differs from the canvas (principle #4) | High | Accepted. Spec wording must change. Browser print preview shows the result |
| L1 touches row heights, ties, annotations, chords, barlines, hidden parts | High | Audited above. Needs tests per row of the table |
| A later edit makes a break invalid (a note now crosses it) | Medium | Break ignored and flagged, not deleted |
| Column alignment overflow (one wide bar) | Medium | That group falls back to per-row stretch, no re-pack |
| Stretched left-aligned text near a row end can pass the right margin | Medium | Check with Mazmur's two italic notes |
| Imported MusicXML with typed-in numbers prints doubled numbers | Low | Accepted. User can turn the toggle off |
| Existing scores built with the partial-bar workaround | Low | Keep working. No converter |

## Next Steps

- Review the two changes, then `/opsx:apply mid-bar-break`. Order:
  1. `mid-bar-break`: model field, layout pieces, rules, right-click menu, marker, glyph.
  2. `custom-print-layout`: dialog, stretch, alignment, verse numbers, label / header toggles, fill height. Second, because its columns and groups are defined by pieces and break glyphs.
- Test case for both: Mazmur 90, rebuilt with real mid-bar breaks.
