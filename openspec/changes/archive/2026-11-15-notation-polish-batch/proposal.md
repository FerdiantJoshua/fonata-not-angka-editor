# Proposal

## Why

Six small gaps slow down real score work, from cues that can't show not-angka marks to slurs that break badly across rows. They ship as one batch. Exploration: `openspec/explore/2026-11-14-notation-polish-and-divisi.md`.

## What Changes

1. **Modulation cue marks.** Inside a `modulationCue` value, a numeral `1`–`7` can carry marks (§3.11, §4.5 Pass 11):
   - `5/` or `5\`: a sharp / flat stroke drawn through the numeral.
   - `5.` or `5..`: one or two dots above.
   - `.5` or `..5`: one or two dots below.
   - Marks can combine (`.5/`). Anything that doesn't fit stays literal text.
   - `text` annotations are not affected.
2. **Italic / bold on key and meter change labels.** Both dialogs gain Italic and Bold toggles, stored per change. Absent values keep today's look (key: italic; meter: italic + bold). Format **3.5 → 3.6**, additive. (§3.11, §4.3, §4.5 Pass 6)
3. **Multi-line credits.** Lyricist, composer and arranger fields become multi-line text boxes. `Enter` starts a new line and the header draws the lines as typed. The header height counts every line. (§3.1, §4.5 Pass 6, Pass 1)
4. **Row-crossing slurs look like slurs.** Each piece is half of a normal arc, open and flat at the row edge, and clears the notes it passes over. No hook, no tiny curl. (§2.3, §4.5 Pass 8)
5. **Header / footer click opens Score Settings on every page.** The running head and the footer area now count as the header region. (§3.9, §4.5 hit testing)
6. **Help dialog: Modes section.** One section lists all four modes with how to enter and leave each, and points to the section to read next. Other sections show which modes they apply to. Annotation-mode keys and the cue syntax are added. (§5.3)

No **BREAKING** changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `annotation-renderer`: modulation cues draw numeral marks from the cue syntax.
- `annotation-input`: the key change dialog gains Italic / Bold toggles.
- `time-signature-input`: the time signature dialog gains Italic / Bold toggles.
- `score-renderer`: key/meter change labels follow their per-change style; credits render on multiple lines and the header height counts them.
- `slur-renderer`: new row-split arc geometry.
- `canvas-hit-testing`: running head and footer areas resolve to the `header` region.
- `keyboard-input`: the shortcuts reference gains a Modes section, mode chips, the annotation-mode keys and the cue syntax.
- `score-data-model`: optional `italic` / `bold` on key and meter changes; format version `3.6`.
- `file-io`: files before 3.6 load unchanged; the new fields are validated.

## Non-goals

- Cue syntax in `text` annotations, or for `0` and other characters.
- An escape character for the cue syntax.
- A score-wide style setting for change labels.
- Auto-wrapping long credits, or a structured credit list.
- Changing in-row slur geometry, hairpin splits, or reserving slur height in the row budget.
- A separate "footer" panel or footer-specific settings.
- Rebinding any shortcut.

## Spec impact

- Updates `fonata-spec-v34.md` §2.3, §3.1, §3.9, §3.11, §4.3, §4.5 (Passes 1, 6, 8, 11), §5.3.
- Spec drift found: the `score-data-model` capability spec states format version `"3.4"`, but the code is at `"3.5"` (syllable gap). This change moves the spec text straight to `"3.6"`.
- No open questions introduced.

## Impact

- **Renderer:** `annotation-renderer.tsx` (+ a new pure cue parser), `header-renderer.tsx`, `slur-renderer.tsx`, `hit-testing.ts`, header height in `layout.ts`.
- **Model / IO:** `types.ts`, `constants.ts` (version), `mutations/annotations.ts`, `io/score-schema.ts`.
- **UI:** `key-change-dialog.tsx`, `time-signature-dialog.tsx`, `properties-panel.tsx`, `keyboard-shortcuts-modal.tsx`, `src/App.tsx`.
- **Docs:** `fonata-spec-v34.md`, `CLAUDE.md`, `decision-history.md`.
- No new dependencies.
