# Design

## Context

See `proposal.md` for motivation. Facts from the code that shape the approach:

- A modulation cue is drawn as one `<text>` in the point-annotation loop of `src/renderer/annotation-renderer.tsx`. Its width (one `measureText` call) feeds the selection box, the hit box and right-aligned placement.
- Notes already draw a sharp as a `/` line and a flat as a `\` line through the numeral (`renderAccidental` in `note-renderer.tsx`), and octave dots as circles (`renderOctaveDots`).
- Key and meter changes are `MeasureProperty.keyChange` / `timeSignatureChange`, not annotations. `renderKeyChangeLabels` in `header-renderer.tsx` hard-codes key = italic, meter = italic + bold. Its local `measureText` always measures italic, non-bold.
- `renderHeader` draws lyricist (left), composer (right, same line) and arranger (right, next line). `estimateHeaderHeight` in `layout.ts` counts **one** credits line, so the arranger line is already unbudgeted.
- `renderSplitSlur` draws the start piece as an asymmetric arc whose edge end is pushed 6px outward (`SLUR_RISE`), and never samples the notes it passes. The in-row path samples every spanned note (`notesInRowSpan`).
- `hitTest` returns `header` only above the first row of the whole score. `App.tsx` already maps `header` to `panelMode: "score"`.
- The format version in code is `"3.5"` (`src/model/constants.ts`).

## Goals / Non-Goals

**Goals:**

- Each of the six items is independent. Any one can be implemented, tested and reverted alone.
- No layout change for scores that don't use the new features, except headers that have an arranger (they get the line they always needed).

**Non-Goals:**

- A slur term in the row height budget (still a known limitation).
- Reworking annotation stacking beyond what low dots need.

## Decisions

### D1. Cue syntax: a pure parser, then segment rendering

- New file `src/renderer/cue-syntax.ts` exports `parseCue(value: string): CueSegment[]`.

  ```ts
  type CueSegment =
    | { kind: "text"; text: string }
    | { kind: "numeral"; digit: string; dotsBelow: 0|1|2; dotsAbove: 0|1|2; stroke: "sharp" | "flat" | null }
  ```

- Greedy, left to right, single pass:
  1. At a run of `n` dots followed by `1`–`7`: the last `min(n, 2)` dots become `dotsBelow`. Earlier dots are literal text.
  2. After the digit, loop while something attaches: one stroke (`/` or `\`) if none yet, or a run of dots as `dotsAbove` (max 2) if `dotsBelow === 0` and none yet. Either order.
  3. A numeral with no marks is emitted as plain text. Consecutive text is merged into one segment.
- The annotation pass calls `parseCue` only when `annotation.type === "modulationCue"`. If the result is a single text segment, the existing one-`<text>` path runs unchanged.
- Otherwise it lays segments out left to right. Each segment's advance is `measureText(segmentText, fontSize, bold, italic)`. A numeral segment draws its digit as text, then:
  - stroke: a line from the digit's bottom-left to its cap-top-right (sharp) or the mirror (flat), using `numeralHalfW` / `numeralCapH` at the annotation font size. Same proportions as `renderAccidental`.
  - dots: circles centred on the digit, stepped the same way as `renderOctaveDots`, scaled by `annotationFontSize / fontSize` (currently 1).
- The cue's total width is the sum of advances. Selection box, hit box and the `data-hit` target use that width. All segment elements carry the annotation's `data-hit`.
- Vertical room:
  - Dots above fit inside the existing line box (from cap top up to one font size above the baseline), which the selection box already covers.
  - Dots below hang under the baseline. The annotation band reservation in `layout.ts` gains a named extra (`CUE_LOW_DOT_EXTENT`) for a band in a row that holds at least one cue with `dotsBelow > 0`. Layout calls the same `parseCue`, so the two never disagree.
- **Alternative rejected:** a font with combining marks. No such glyphs in EB Garamond, and the note pass already owns the shapes.
- **Alternative rejected:** storing parsed structure in the model. The value stays raw text, so no format change and the panel's text field stays the editor.

### D2. Per-change label style: optional fields plus one resolver

- Types:

  ```ts
  interface KeyChange { key: string; tonicMode: TonicMode; italic?: boolean; bold?: boolean }
  // MeasureProperty.timeSignatureChange:
  { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null
  ```

- One resolver in `src/model/accessors/access.ts`, exported through the barrel:
  `resolveChangeLabelStyle(kind: "key" | "meter", change): { italic: boolean; bold: boolean }`. Defaults live there as named constants. The renderer and both dialogs use it.
- Schema (`score-schema.ts`): `italic: z.boolean().optional()`, `bold: z.boolean().optional()` on both objects. No `.default()`, so old files round-trip without gaining fields. Same pattern as `Annotation.bold`.
- Mutations: `setMeasureKeyChange` and `setMeasureTimeSignatureChange` accept the wider object and store it as given. The dialogs always send both booleans.
- Meter math must not see the style. `effectiveTimeSignatures` and any code that copies a `timeSignatureChange` into an effective meter SHALL build `{ numerator, denominator }` explicitly. Any equality check on meters compares the two numbers, not the object.
- `renderKeyChangeLabels`: its `measureText` gains `bold` / `italic` parameters and cache keys (mirror the helper in `annotation-renderer.tsx`).
- `CURRENT_VERSION` becomes `"3.6"`. No migration entry.
- **Alternative rejected:** score-wide style in `displaySettings`. The user wants the toggle in the dialog, per change.

### D3. Multi-line credits: `\n` in the existing strings, one shared line model

- No type change. `Score.lyricist`, `composer`, `arranger` may contain `\n`. `composerLabel` stays single-line.
- A shared pure helper in `layout.ts`, `creditColumns(score): { left: string[]; right: string[] }`:
  - split each credit on `\n`, drop trailing empty lines
  - prefix the first composer line with `<composerLabel>: ` and the first arranger line with `Arr. ` (same strings as today)
  - `left` = lyricist lines. `right` = composer lines, then arranger lines.
- `estimateHeaderHeight` uses `max(left.length, right.length)` lines. `renderHeader` draws both columns from the same helper, one `<text>` per line, with a named line step. So estimate and render can't drift.
- Single-line scores: lyricist and composer still share the first baseline, arranger on the second. Same picture as today, but the second line is now budgeted.
- Arranger lines keep `ARRANGER_FONT_SCALE`. The line step uses the larger of the two scales so mixed columns stay aligned.
- Panel: the three `Input`s in `properties-panel.tsx` become the existing `components/ui/textarea.tsx`, auto-growing by line count (`rows = lines`, min 1), no manual resize handle. `Enter` inserts a newline (default textarea behaviour). `isEditableTarget` in `useKeyboardHandler.ts` already skips editable targets. A task verifies it covers `textarea`.
- **Alternatives rejected:** separator syntax (collides with real text), auto-wrap (no control over break points), credit list (breaking format change). See the exploration.

### D4. Split slurs: half of the in-row dome

- The in-row arc is a quadratic `M x1 b Q mid c x2 b`, with control y `c = b ∓ arcHeight(span)`.
- A split piece is the first half of that curve for a virtual slur twice the piece's width. By de Casteljau at `t = 0.5`:

  ```
  start piece:  M xNote b   Q (xNote + xEdge)/2  (b + c)/2   xEdge  (b + c)/2
  end piece:    M xEdge (b + c)/2   Q (xEdge + xNote)/2  (b + c)/2   xNote b
  where c = b -/+ arcHeight(2 * |xEdge - xNote|)
  ```

  The open end is flat and sits at the dome's real apex. Same start tangent as the in-row arc.
- `b` (baseline) comes from the same sampling as in-row slurs: all notes of the part between the note and the row edge (`notesInRowSpan`), `min` of the above-anchors or `max` of the below-anchors.
- Minimum width: named constant `SPLIT_SEGMENT_MIN_WIDTH`. If `|xEdge - xNote|` is smaller, move the open end outward (past the content edge) until the piece is that wide.
- Interior rows keep the full dome but take their baseline from the same sampling over the whole row.
- `SLUR_RISE` and `buildAsymmetricArcPath` are deleted if nothing else uses them.
- `leanEndpoints` still applies on the note side only.
- The archived `slur-renderer` spec mentions `slurBandTop`. The code has no such band. Code wins, and the rewritten requirement drops it.
- **Alternative rejected:** a full symmetric dome ending on the baseline at the row edge. It reads as a complete slur to a phantom note at the barline.

### D5. Header region on every page

- In `hitTest`, find the page that contains `y` (`plan.pages`). Inside the left/right margins, a `y` above that page's first row or below that page's last row returns `{ kind: "header" }`. Outside the margins: `deadSpace`, as today.
- No new `HitRegion` kind. The panel is the same for header and footer, so a second kind would only add a branch in `App.tsx`.
- The existing page-1 rule becomes a special case of the new one.
- A page with no rows (should not happen) falls back to `deadSpace`.
- Pageless view has one page object, so the top block and the area under the last row both resolve to `header`.

### D6. Help dialog: data-driven Modes section

- In `keyboard-shortcuts-modal.tsx`:
  - `modeRows`: `{ mode, label, enterKeys: string[][], leaveKeys: string[][], purpose, sectionTitle }[]` for Select, Input, Lyrics, Annotation.
  - `ShortcutSection` gains `modes: EditorMode[]`.
  - Each section's wrapper gets a stable DOM id from its title. A Modes row is a button that calls `scrollIntoView` on its section, and opens the section if it is collapsed.
- Mode-only bindings leave their groups: `Enter` / `Ctrl+Alt+I` / `Ctrl+Alt+S` / `Escape` (Navigation), `Ctrl+Alt+K` (Annotations), `Ctrl+Alt+L` and exit-`Enter` (Lyrics). Essentials keeps its copies.
- Section → modes:

  | Section | Modes |
  |---|---|
  | Writing notes | Input, Select |
  | Moving & selecting | Select, Input |
  | Editing & measures | Select, Input |
  | Marks | Select, Input, Annotation |
  | Lyrics | Lyrics |
  | File & help | all four |

- Chips are small outlined labels using existing tokens (`border`, `text-muted-foreground`, 12px minimum per the editor-shell spec). No new colours.
- The Annotations group gains the annotation-mode keys from the keyboard-input spec's "Annotation-mode keymap" and a "Modulation cue text" sub-list for the cue syntax, visually marked as typed text.

## Risks / Trade-offs

- [A saved cue with `.` or `/` next to a `1`–`7` renders differently] → None in the samples or the demo score. Called out in `decision-history.md`.
- [Low-dot band extra shifts rows that use it] → Only rows with such a cue. Others are pixel-identical. A layout test pins that.
- [Headers with an arranger grow by one line, which can move a row to the next page] → This fixes an existing overlap. Noted in `decision-history.md`.
- [Style fields leak into meter comparisons] → D2 strips them at the accessor. A test compares two same-meter changes with different styles.
- [Minimum split-slur width pokes past the content edge into the label column] → Bounded by the constant (about 24px). Verified visually on the sample.
- [Two in-flight changes both modify the "Format version constant" requirement] → This change must be archived before `divisi-split-pitch`, which builds on `"3.6"`.

## Migration Plan

- No data migration. `3.5` files load as they are.
- Rollback: revert the change. Files already saved at `3.6` then go through the version gate's existing newer-version rule (file-io spec, "Version gating and migration on load"). Accepted, as for earlier MINOR bumps.
