# Proposal: Compressed MusicXML (.mxl) import and export

## Why

- MuseScore, Dorico and most score sites hand out compressed MusicXML (`.mxl`) by default.
- Today Fonata rejects it with "export it uncompressed", so the user has to go back to another app first.
- `.mxl` is a ZIP around ordinary MusicXML. The existing reader and writer already do all the musical work, so this is a thin layer on both ends.
- The foreign test fixture can also be stored compressed (22 KB instead of 70 KB). That exercises the new unzip path against a real MuseScore file.

Exploration: `openspec/explore/2026-11-21-mxl-import-export.md`.

## What Changes

- **Import** accepts `.mxl`:
  - The file picker accepts `.mxl` next to `.musicxml` and `.xml`.
  - A ZIP file is detected by its bytes, so a renamed `.mxl` still works.
  - `META-INF/container.xml` names the score. The first rootfile that is MusicXML (or has no media type) is read.
  - With no container, the first `.musicxml` / `.xml` entry outside `META-INF/` is read.
  - The score entry may be at most **50 MB uncompressed**. Larger entries are rejected before they are inflated (zip-bomb guard).
  - After unzipping, everything works exactly as for an uncompressed file: same dialog, same rules, same report.
  - The "compressed MusicXML isn't supported yet" error is removed. A broken or unusable archive gets its own error message.
- **Export** offers `.mxl`:
  - The Export MusicXML dialog gets a **Format** choice: Compressed (`.mxl`), the default, or Uncompressed (`.musicxml`).
  - The choice is remembered in `exportPrefs.musicxml.format`, like the other export settings.
  - A `.mxl` export holds the same XML bytes as the `.musicxml` export, plus a `mimetype` entry and `META-INF/container.xml`.
  - Repeated exports of the same score give identical bytes.
- **Test fixture:** `great-is-thy-faithfulness.xml` is replaced by `Meraja Dalam Hatiku.mxl` (MuseScore Studio 4.6.5). Tests that assert facts about the old file are rewritten for the new one.
- New runtime dependency: `fflate`.

No **BREAKING** changes: older files and saved prefs without `format` read as the default.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `musicxml-import`: the picker filter and the unreadable-file list change. A new requirement covers reading compressed files. Note: this capability is still in the unarchived `musicxml-import` change, so that change must be archived before this one.
- `musicxml-export`: the dialog gains a Format setting, the remembered settings include it, and the exported file shape covers `.mxl`.

## Spec sections touched

- `fonata-spec-v38.md` §3.19 MusicXML (Export and Import). It is bumped to v39.
- Resolves no listed open question. It removes the "Not imported: `.mxl`" limitation.

## Non-goals

- Reading or writing any other files in the archive, such as embedded PDFs, images or extra rootfiles.
- Multi-score archives: only the first MusicXML rootfile is read.
- Encrypted ZIPs. They fail with the broken-archive message. ZIP64 is not promised (fflate happens to read it).
- Accepting `.mxl` through `Ctrl+O` / File → Open. MusicXML stays import-only.
- Any change to how the music inside is converted.
- Non-UTF-8 XML inside the archive. This is unchanged from uncompressed import.

## Impact

- `src/io/musicxml/import/read.ts`: the ZIP branch now unpacks the archive instead of throwing. The error kinds change.
- New `src/io/musicxml/mxl.ts` (pure): `packMxl` and `unpackMxl`.
- `src/io/musicxml/prefs.ts`: a `format` field with a per-field fallback. `sameMusicXmlPrefs` compares it.
- `components/editor/musicxml-export-dialog.tsx`: the Format control.
- `src/App.tsx`: the picker `accept` list, a bytes download helper, and the `.mxl` file name and MIME type.
- Tests under `src/io/musicxml/`, plus the fixture swap in `src/io/musicxml/import/fixtures/`.
- `package.json` gets `fflate` (about 8 KB min+gz for zip and unzip).
- Docs: `fonata-spec-v39.md`, and the CLAUDE.md File Map gains `mxl.ts`.
