# Design: Compressed MusicXML (.mxl)

## Context

- See proposal.md (Why) and the delta specs for the behavior.
- Import already reads the picked file as bytes (`readAsArrayBuffer`) and hands a `Uint8Array` to `readMusicXml` (`src/io/musicxml/import/read.ts`).
  - `readMusicXml` sniffs the ZIP signature `PK\x03\x04` and throws `MusicXmlImportError("compressed")`.
  - Scan, the dialog and build only see `XmlElement`, so they don't care where the text came from.
- Export: `serializeMusicXml` returns a deterministic string. `App.tsx` downloads it through `downloadTextFile`.
- Settings: `src/io/musicxml/prefs.ts` reads `exportPrefs.musicxml` field by field, falling back per field, and compares with `sameMusicXmlPrefs`.
- Tests: `src/io/musicxml/import/test-fixtures.ts` loads the foreign fixture as UTF-8 text (`FOREIGN_XML`). Four tests assert facts about Great Is Thy Faithfulness.

## Goals / Non-Goals

**Goals:**

- One pure module owns the archive layer, in both directions. Nothing else knows about ZIP.
- `readMusicXml` stays synchronous, with the same signature.
- Export bytes stay deterministic.

**Non-Goals:**

- A streaming or worker-based unzip. Score files are small.
- Changing `XmlElement`, scan or build.

## Decisions

### 1. fflate for zip and unzip

- `unzipSync` / `zipSync` are synchronous, run in the browser and in Node (vitest), have no dependencies, and add about 8 KB min+gz.
- `unzipSync`'s `filter(file)` callback sees `name` and `originalSize` before anything is inflated. That gives the size cap for free.
- Alternative: the browser's `DecompressionStream("deflate-raw")`.
  - It needs no dependency, but it is async, so `readMusicXml` would turn async along with every caller and test.
  - We would also have to write a ZIP central-directory reader, a zip writer and CRC-32 ourselves.
  - Rejected: more code to own, for about 8 KB saved.

### 2. New module `src/io/musicxml/mxl.ts`

```
unpackMxl(bytes: Uint8Array): { ok: true, text } | { ok: false, reason: "archive" | "too-large" }   // read.ts maps reason → MusicXmlImportError (no import cycle)
packMxl(xml: string): Uint8Array
isZip(bytes: Uint8Array): boolean          // moved from read.ts (looksLikeZip)
MXL_MAX_SCORE_BYTES = 50 * 1024 * 1024     // uncompressed score entry
```

- `readMusicXml(bytes)`: `isZip(bytes) ? unpackMxl(bytes) : UTF-8 decode`, then the existing BOM strip, validation and parse.
- `unpackMxl` runs in two passes over one `unzipSync` call:
  1. In `filter`, keep only `META-INF/container.xml` and entries ending in `.musicxml` / `.xml`. Remember every entry's `originalSize`.
  2. Choose the score entry, using the container rule from the spec and then the fallback. If its `originalSize` is over the cap, throw `too-large`.
  - The filter cannot know the score entry before it has read the container, so it also refuses any candidate entry over the cap. An oversized entry is never inflated. If the chosen entry was the one refused, the error is `too-large`.
  - `container.xml` itself is tiny. Cap it as well (1 MB) and treat an oversized one as `archive`.
- `container.xml` is parsed with the same fast-xml-parser setup (no DTD loading). Only `rootfile` elements are read, in document order.
- MusicXML media types accepted: `application/vnd.recordare.musicxml+xml` and `application/vnd.recordare.musicxml`. The attribute may also be absent (MuseScore 4 writes none).
- Any fflate throw (bad CRC, unsupported compression method, truncated data) becomes `MusicXmlImportError("archive")`.
- `packMxl`: `zipSync` with entries in insertion order:
  - `mimetype` with `level: 0`
  - `META-INF/container.xml`
  - `score.musicxml`
  - A fixed `mtime` (`MXL_FIXED_MTIME`, 1980-01-01, the earliest DOS date) gives deterministic bytes.

### 3. Error kinds

- `ImportErrorKind`: `"compressed"` is removed. `"archive"` ("That compressed MusicXML file couldn't be read.") and `"too-large"` ("That file is too large to import.") are added.
- `ImportErrorKind` is exported from the barrel, and `"compressed"` has no other users besides `read.ts` and its test.

### 4. Format setting

- Added to `MusicXmlPrefs`: `format: "mxl" | "musicxml"`, read with its own zod enum. Anything else reads as `"mxl"`.
- `MUSICXML_FORMATS` and `DEFAULT_MUSICXML_FORMAT` are exported constants.
- `sameMusicXmlPrefs` compares `format`. Changing only the format marks the score unsaved, the same as any other remembered setting.
- Import (`build.ts`) writes `format: DEFAULT_MUSICXML_FORMAT` (`mxl`), since `MusicXmlPrefs.format` is a required field.
- The dialog shows one score-wide control next to Base octave, a Select with "Compressed (.mxl)" and "Uncompressed (.musicxml)".

### 5. Download path

- `App.tsx` gets a `downloadBlob(filename, blob)` helper. `downloadTextFile` becomes a thin wrapper over it.
- Compressed exports download `<title>.mxl` as MIME `application/vnd.recordare.musicxml`. Uncompressed exports are unchanged.
- The picker `accept` becomes `.mxl,.musicxml,.xml`.

### 6. Fixture swap

- `test-fixtures.ts`: `FOREIGN_XML` (string) is replaced by `FOREIGN_MXL = new Uint8Array(readFileSync(".../fixtures/Meraja Dalam Hatiku.mxl"))`. Use the exact on-disk name, capital D: Linux CI is case-sensitive.
- The four GITF assertions are rewritten from what scan and build actually produce for the new file. Run them once, check the values by hand against the score, then pin them.
- The old file only covered tuplet reporting (13:16 in bar 5). It moves to a small inline-XML case in `build.test.ts`, unless an existing inline tuplet test already covers it.
- `great-is-thy-faithfulness.xml` is deleted.

## Risks / Trade-offs

- [A ZIP's declared `originalSize` can lie] → fflate inflates into a buffer of the declared size, so a liar fails or comes out truncated rather than growing without bound. Verify this in a test with a hand-built archive. If fflate doesn't bound it, inflate the chosen entry alone through `inflateSync` with a fixed `out` buffer.
- [An archive with thousands of tiny `.xml` entries] → the filter refuses non-candidates without inflating them. Candidates are inflated only up to the cap each. Acceptable for a local, user-picked file.
- [A UTF-16 XML file inside the archive (old Finale)] → decoded as UTF-8 and fails as `broken`, the same as uncompressed today.
- [Bundle size] → fflate is tree-shaken to `zipSync` / `unzipSync` (named imports only).
- [The `musicxml-import` capability isn't in the main specs yet] → archive the `musicxml-import` change before archiving this one.

## Migration Plan

- No format bump. `exportPrefs.musicxml.format` is optional, and its absence reads as the default.
- Rollback: revert the change. Old builds ignore an unknown `format` key, because `readMusicXmlPrefs` only reads the fields it knows.
