# Tasks

## 1. Archive layer

- [x] 1.1 Add `fflate` as a runtime dependency (`pnpm add fflate`). Verify with `pnpm build`, which succeeds with a named `import { unzipSync, zipSync } from "fflate"`.
- [x] 1.2 Create `src/io/musicxml/mxl.ts` with `isZip`, `packMxl`, `unpackMxl`, `MXL_MAX_SCORE_BYTES` (50 MB) and `MXL_FIXED_MTIME`, following design §2: container rule, then the fallback entry, the filter-time size cap, a 1 MB container cap, and fflate errors mapped to `archive`. Verify with `src/io/musicxml/mxl.test.ts`, which covers all of these:
  - `unpackMxl(packMxl(x)) === x`
  - two `packMxl` calls give equal bytes
  - entry order and the stored (`level 0`) `mimetype`
  - a rootfile with no media-type is read
  - a PDF first rootfile is skipped
  - a missing container falls back to the first `.musicxml`
  - no score entry → `archive`
  - garbage after `PK\x03\x04` → `archive`
  - an entry declared over 50 MB → `too-large`, without inflating it
  - an archive whose declared size lies → fails or comes out bounded (design Risks)
- [x] 1.3 Wire it into `readMusicXml` (`src/io/musicxml/import/read.ts`): ZIP → `unpackMxl`, else UTF-8. Replace the `compressed` error kind with `archive` and `too-large` (messages per design §3). Export the new pieces from `src/io/musicxml/index.ts`. Verify by updating `read.test.ts`: the "rejects ZIP bytes" case becomes "reads ZIP bytes", plus a timewise-inside-zip case. Then run `pnpm vitest run src/io/musicxml`.

## 2. Import UI

- [x] 2.1 In `src/App.tsx`, change the import picker `accept` to `.mxl,.musicxml,.xml`, and check that the error toast shows the `archive` / `too-large` messages. Verify in the browser preview: importing `Meraja Dalam Hatiku.mxl` opens the import dialog with its candidates, and importing a renamed `.zip` of random bytes shows the "compressed file couldn't be read" toast.

## 3. Export format

- [x] 3.1 Add `format` to `src/io/musicxml/prefs.ts`: `MUSICXML_FORMATS`, `DEFAULT_MUSICXML_FORMAT = "mxl"`, a per-field fallback read, and a `sameMusicXmlPrefs` comparison. Verify with prefs tests: missing format → `mxl`, unknown format → `mxl`, `musicxml` kept, a format-only difference → not same.
- [x] 3.2 Add the score-wide Format Select to `components/editor/musicxml-export-dialog.tsx`, initialised from the saved prefs and passed to `onExport`. Verify with `pnpm tsc --noEmit` and in the browser preview: the dialog opens on "Compressed (.mxl)", and after exporting Uncompressed and reopening it shows Uncompressed.
- [x] 3.3 In `src/App.tsx`, add a `downloadBlob` helper (`downloadTextFile` wraps it), and in `handleExportMusicXml` branch on `prefs.format`: `.mxl` through `packMxl`, with MIME `application/vnd.recordare.musicxml`. Verify in the browser preview: a Compressed export downloads `<title>.mxl` and an Uncompressed one downloads `<title>.musicxml`. Re-importing the `.mxl` opens the dialog.
- [x] 3.4 Add a round-trip test: the demo score through `serializeMusicXml` → `packMxl` → `readMusicXml` → scan → build matches the existing `.musicxml` round trip (same notes apart from ids), and the archive's `score.musicxml` is byte-identical to the uncompressed export. Verify with `pnpm vitest run src/io/musicxml`.

## 4. Fixture swap

- [x] 4.1 In `src/io/musicxml/import/test-fixtures.ts`, replace `FOREIGN_XML` with `FOREIGN_MXL`, which reads `fixtures/Meraja Dalam Hatiku.mxl` as bytes, using the exact name with a capital D. Update the importers in `read.test.ts`, `scan.test.ts` and `build.test.ts`. Verify that `pnpm tsc --noEmit` is clean.
- [x] 4.2 Rewrite the four fixture-specific assertions (`build.test.ts` "builds a MuseScore hymn", `scan.test.ts` "lists a MuseScore piano reduction", `scan.test.ts` isFonataFile, `read.test.ts` backup sibling order) with facts about the new score. Pin the candidate list, the bar count (64), the title, the key (Bb), and that the report lines it actually produces were checked by hand. Verify with `pnpm vitest run src/io/musicxml`.
- [x] 4.3 Keep tuplet-report coverage: check that an inline-XML test already asserts an unsupported tuplet is reported with its bar number. If none does, add one to `build.test.ts`. Verify that the test fails if the tuplet report line is removed.
- [x] 4.4 Delete `src/io/musicxml/import/fixtures/great-is-thy-faithfulness.xml`, and check that nothing references it: `grep -r great-is-thy src` finds nothing, and `pnpm vitest run` passes in full.

## 5. Docs

- [x] 5.1 Spec: `git mv fonata-spec-v38.md fonata-spec-v39.md`, bump `Version` to 0.39 and `Last updated`, and refresh the footer. In §3.19, the Import run line, item 2 (archive / too-large errors replace the compressed rejection) and the "Not imported" bullet (drop `.mxl`) change. Export gains the Format setting, the `.mxl` file name and the archive shape. Fix the `v38` references in `openspec/config.yaml` and `CLAUDE.md`. Verify that `grep -rn "spec-v38" CLAUDE.md openspec/config.yaml` finds nothing.
- [x] 5.2 In the `CLAUDE.md` File Map, add `musicxml/mxl.ts` under `src/io/`, note the `exportPrefs.musicxml.format` field in Data Model Invariants, and note the new fixture in the `test-fixtures` / round-trip mention if there is one. Verify by reading the diff.
- [x] 5.3 Add a short entry to `decision-history.md`: why fflate over `DecompressionStream`, and why the 50 MB cap is on the uncompressed size. Verify by reading the diff.

## 6. Integration check

- [x] 6.1 Run `pnpm vitest run`, `pnpm tsc --noEmit` and `pnpm build`, all green. In the browser preview: export the demo as `.mxl`, import that file, and import `Meraja Dalam Hatiku.mxl`. Each gives the expected dialog and score, with no console errors.
- [x] 6.2 Before `/opsx:archive` of this change, archive `musicxml-import` first, because this change modifies its unsynced capability. Verify that `openspec list --specs` shows `musicxml-import`.
