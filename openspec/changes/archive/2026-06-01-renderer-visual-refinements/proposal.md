## Why

After the M1 visual spot-check, five rendering issues were identified that affect print quality and readability. Three are missing from the spec entirely; two contradict the current spec wording and require spec updates before implementation.

## What Changes

### 1. Dot slot width equals note slot width

**Spec touch:** §2.2 (Dot note), §4.5 Pass 1 (slot width formula)

Currently `slotMinWidth()` returns `fontSize × 0.35` for `type: "dot"` notes — noticeably narrower than the `BASE_NOTE_WIDTH` used for regular notes. This makes dot slots visually cramped and breaks the visual rhythm of dotted patterns.

New rule: `slotMinWidth` for `type: "dot"` uses `BASE_NOTE_WIDTH` (same as `type: "note"` or `type: "rest"` without an accidental). The dot circle will be centered in the wider slot as before.

### 2. Tuplet bracket endpoints aligned to overline span

**Spec touch:** §2.2 / §4.5 Pass 3 (overline renderer), §4.5 Pass 6.6 (tuplet bracket)

Currently `renderTupletBracket()` in `overline-renderer.tsx` sets `x1 = group[0].x` and `x2 = group[last].x` — the note center x values. The primary overline for the same group uses `x1 = group[0].slotX` and `x2 = group[last].slotX + group[last].slotWidth`, spanning the full slot extent.

The bracket horizontal bar and the overline should share the same x extents. Fix: use `slotX` / `slotX + slotWidth` for bracket endpoints, consistent with how overlines are drawn.

### 3. Measure left/right content padding increase

**Spec touch:** §4.5 Pass 1 (`MEASURE_LEFT_PAD` constant, not yet specified by value)

The current `MEASURE_LEFT_PAD` is too tight — note content sits flush against barlines. Real not angka scores show clear horizontal breathing room on both sides of each measure's content.

New values: increase `MEASURE_LEFT_PAD` (left padding from left barline to first note slot) and introduce a symmetric `MEASURE_RIGHT_PAD` (gap from last note slot right edge to right barline). Concrete values TBD during implementation based on visual review at 16px font size.

### 4. Repeat barline extra spacing

**Spec touch:** §2.4 (Repeat open / Repeat close barlines), §4.5 Pass 1 (slot width / measure width)

The dot clusters of `repeatOpen` (`|: . .`) and `repeatClose` (`. . :|`) extend inward into measure content. Without extra padding, the dots overlap the first or last note slot.

Add a `REPEAT_EXTRA_PAD` constant (extra horizontal space added when a measure's `barlineStart` is `repeatOpen` or `barlineEnd` is `repeatClose`). This widens the measure's content area and shifts note slots accordingly, preventing overlap.

### 5. Beat-grouped overlines appear as a continuous line (rendering bug)

**Spec touch:** §2.2.1 Beam Grouping Algorithm — **no spec change required; the spec is correct**

The spec correctly defines beat-boundary grouping (4/4 → 4 groups, 6/8 → 2 groups). The grouping logic in `formBeatGroups()` is also correct. The bug is purely visual: the primary overline for each group is drawn from `slotX` of the first note to `slotX + slotWidth` of the last note. Because note slots are laid out with no inter-slot gap, the right edge of beat-group N's last slot exactly meets the left edge of beat-group N+1's first slot — the two overline segments appear as one unbroken line at the same y.

**Fix:** Change all overline span endpoints from slot boundaries to **note centers** (`group[0].x` … `group[last].x`). This creates natural horizontal gaps between adjacent beat groups equal to `slotWidth / 2` on each side, making group boundaries visually clear. For single-note secondary sub-spans (a lone sixteenth in a dotted-eighth+sixteenth pattern), extend the line by `slotWidth / 2` in each direction from the note center so it does not collapse to a zero-width segment.

**Also fixes item 2:** Once primary overlines use note centers, the tuplet bracket — which already uses `group[0].x` and `group[last].x` — is automatically aligned. The bracket endpoint change in item 2 becomes: keep brackets on note centers, update overlines to match (rather than updating brackets to match overlines).

### 6. Natural accidental (`♮`) placed to the right of the numeral

**Spec touch:** §2.1 (accidental rendering) — **requires spec update**

The `♮` natural symbol has no precedent in traditional Indonesian not angka (it is a user-defined extension). Currently `renderAccidental()` places the `♮` text at `y = nl.y − numeralCapH(fs) − 2` — above the numeral cap — where it collides with octave dots and overlines on notes that carry all three elements simultaneously.

New rule: the `♮` glyph is rendered **to the right of the numeral**, baseline-aligned with the numeral. Position: `x = nl.x + numeralHalfW(fs) + 2`, `y = nl.y`, `textAnchor = "start"`. This places the symbol visually attached to the numeral on the right side and avoids all vertical collision with overlines and octave dots.

Because the `♮` glyph now occupies horizontal space beyond the numeral's right edge, the TickSlot for a note with `accidental: "natural"` must be wider. The `slotMinWidth()` formula for natural-accidental notes changes from `BASE_NOTE_WIDTH + fontSize × 0.4` to `BASE_NOTE_WIDTH + fontSize × 0.5` to guarantee the glyph fits without clipping.

## Capabilities

### Modified Capabilities

- `score-renderer`: Visual output of all five renderer passes. Slot widths, measure padding, and accidental placement are renderer-pass concerns with no data model impact.
- `overline-algorithm`: Overline span endpoints changed from slot boundaries to note centers, creating visible beat-group gaps. Grouping logic (`formBeatGroups()`) is unchanged and correct. Tuplet bracket endpoints are already on note centers and now match overline endpoints by definition.

## Impact

- `src/renderer/layout.ts`: `slotMinWidth()` — dot branch uses `BASE_NOTE_WIDTH`; natural branch uses `BASE_NOTE_WIDTH + fontSize × 0.5`.
- `src/renderer/layout.ts`: `MEASURE_LEFT_PAD` increase, new `MEASURE_RIGHT_PAD` and `REPEAT_EXTRA_PAD` constants.
- `src/renderer/note-renderer.tsx`: `renderAccidental()` — natural `♮` moved from above-numeral to right-of-numeral.
- `src/renderer/overline-renderer.tsx`: `renderGroup()` — primary overline `x1/x2` changed from `slotX`/`slotX+slotWidth` to `note.x`/`note.x`. Secondary single-note sub-span extended by `±slotWidth/2` to avoid zero-width lines.
- `src/model/constants.ts`: add/update padding constants.
- `not-angka-editor-spec-v*.md`: §2.1 (natural accidental position), §2.2.1 rewrite (overline grouping rule), §4.5 Pass 1 (slot width, padding constants), §4.5 Pass 3 (bracket endpoints), §2.4 (repeat padding note).

## Non-Goals

- Lyric collision avoidance (M4).
- Measure justification / stretching to fill row width (M2+).
- Voice 2+ overlines (M2+).
- Dynamic element stacking for overlapping articulations, octave dots, and overlines (separate concern — vertical collision avoidance is not addressed here beyond the stacking improvements already made to octave dots in the M1 spot-check fixes).
