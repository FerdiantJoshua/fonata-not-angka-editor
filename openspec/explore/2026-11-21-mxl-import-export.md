# Exploration: Compressed MusicXML (.mxl) import + export

Status: proposed as change `openspec/changes/musicxml-mxl` (all 4 artifacts, validates --strict). Next: `/opsx:apply`. No code written.
Last updated: 2026-11-21

## What We're Exploring

- Import `.mxl` (compressed MusicXML) in File → Import MusicXML. Today it's rejected with a toast.
- Export `.mxl` from File → Export MusicXML.
- Whether the round trip (`.mxl` out → `.mxl` in) is as easy as "just zip/unzip".
- Replacing the foreign test fixture `great-is-thy-faithfulness.xml` with another score, committed as `.mxl` to save space.

## Context Gathered

### What a `.mxl` actually is

- A ZIP file. Entries are usually DEFLATE-compressed.
- `META-INF/container.xml` names the score:
  `<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`
- The **first** `<rootfile>` is the score. More rootfiles may follow (PDF, image) — ignore them.
- `full-path` can be in a subfolder and can be any name (`.xml` or `.musicxml`).
- Optional `mimetype` entry, first in the archive, stored uncompressed, text `application/vnd.recordare.musicxml`. Writers should add it, readers must not require it.
- Inside is plain MusicXML. Partwise or timewise, same as uncompressed.

So: **yes, it's basically unzipping** — plus one small XML read (container.xml) to find which entry is the score.

### Import today

- `App.tsx` `handleImportFileChange` already reads the file as **bytes** (`readAsArrayBuffer`) and passes a `Uint8Array` to `readMusicXml`.
- `src/io/musicxml/import/read.ts` `readMusicXml(bytes)` checks the ZIP signature `PK\x03\x04` → throws `MusicXmlImportError("compressed")`.
- Everything after `readMusicXml` (scan, dialog, build) only sees `XmlElement`. **Nothing downstream changes.**
- Picker: `accept=".musicxml,.xml"` (`App.tsx:1456`).
- `read.test.ts:25` asserts ZIP bytes → `"compressed"`. That test flips.
- Spec `fonata-spec-v38.md` §3.19 Import, item 2 and the "Not imported" bullet both say `.mxl` is rejected. Must change (Working Principle 1: spec first).

### Export today

- `serializeMusicXml(score, prefs, { includedPartIds })` → string. Deterministic bytes.
- `App.tsx handleExportMusicXml` → `downloadTextFile("<title>.musicxml", xml, "application/vnd.recordare.musicxml+xml")`.
- `.mxl` export = wrap that string in a zip: `mimetype` (stored) + `META-INF/container.xml` + `score.musicxml` (deflated). Needs a bytes download helper (Blob from `Uint8Array`).

### Zip library

- No zip/deflate dependency in `package.json` today.
- Node in this repo: v24 (tests run in vitest/Node).
- Option A: **fflate** — `unzipSync` / `zipSync`, sync, works in browser + Node, ~8 KB min+gz for both. Keeps `readMusicXml` sync. Its `filter` callback sees each entry's `originalSize` before inflating → cheap zip-bomb guard.
- Option B: browser `DecompressionStream("deflate-raw")` — no dependency, but async (would make `readMusicXml` async) and needs a hand-written ZIP central-directory parser + a hand-written zip writer with CRC-32. More code to own.

### Test fixture

- `src/io/musicxml/import/test-fixtures.ts` loads `fixtures/great-is-thy-faithfulness.xml` as UTF-8 text → `FOREIGN_XML`.
- 4 tests assert facts **specific to that file**:
  - `build.test.ts:61` — 4 parts, 11 bars, title "Great Is Thy Faithfulness", Eb, only bar 5 reported (13:16 tuplet).
  - `scan.test.ts:34` — candidates `[1,1] [1,2] [2,5] [2,6]` (piano, 2 staves, voices 1/2/5/6), "Piano staff 1 voice 1", bass clef on candidate 3, 11 bars, Eb.
  - `scan.test.ts:104` — not a Fonata file.
  - `read.test.ts:39` — a `<backup>` sits between notes in bar 1.
- Its job: "a file we didn't write" (MuseScore 3.6.2). The replacement must also be **non-Fonata** — every file in `sample/musicxml/` except GITF is Fonata-made, so the new score isn't in the repo yet.
- `src/io/musicxml/import/fixtures/` is untracked; `.gitignore` ignores `*.zip` and `sample/**` but not `.mxl` under `src/`. Committing a `.mxl` there works as-is.
- Bonus: a real MuseScore `.mxl` as the fixture tests the unzip path against a real-world container, not just one we zipped ourselves.

### New fixture: `Meraja Dalam Hatiku.mxl` (re-read 2026-11-21 10:09 version)

- 21.9 KB on disk. Entries: `META-INF/container.xml` (152 B) + `score.xml` (450 KB). **No `mimetype` entry, no `media-type` on the rootfile.**
- MuseScore Studio 4.6.5, MusicXML 4.0 partwise. Title "Meraja Dalam Hatiku", composer + lyricist "Isidor L.D.".
- 4 parts: Descant., Women, Men, Piano (2 staves). **64 bars each** (256 `<measure>` total). Earlier version had 68.
- Voices 1, 2, 5. 128 `<backup>`, 335 `<lyric>`, 74 `<tie>`, 4 `<slur>`, 9 `<chord/>`, 121 `<harmony>` (chord symbols).
- None: tuplets, grace notes, `<direction>`, repeats, voltas.
- Key: Bb (fifths −2) with a change to A (fifths 3). Meter: 2/4 and 4/4 changes.
- Exact candidate list, report lines etc. get pinned when the tests are rewritten (run the scan, then assert).
- Coverage gaps vs GITF: **tuplets** (GITF bar 5 had 13:16) and **directions** (dynamics/tempo/text). Both already have inline-XML tests or need one small inline test during the swap.

### Round trip

```
Score --serializeMusicXml--> xml string --zip--> .mxl bytes
                                                    |
.mxl bytes --unzip + container.xml--> xml string --(existing readMusicXml path)--> XmlElement
```

The zip layer is transparent: the XML inside is byte-identical to the `.musicxml` export. So `.mxl` round trip = existing `.musicxml` round trip + "unzip(zip(x)) === x". **Yes, it's that easy.**
One gotcha: zip entries carry a modified time. Pin it (fixed date) so exported `.mxl` bytes stay deterministic like the `.musicxml` export.

## Open Questions

None.

## Decisions Made

| # | Question | Decision | Rationale |
|---|---|---|---|
| 1 | Is `.mxl` import just unzipping? | Yes: unzip → read `META-INF/container.xml` → first `rootfile` → existing XML path | Downstream only sees `XmlElement`; scan/build/dialog untouched |
| 2 | Is the round trip easy? | Yes | XML inside is identical to the `.musicxml` export; pin zip mtime for deterministic bytes |
| 3 | Detect by extension or bytes? | Bytes (ZIP signature), as today | A renamed `.mxl` still works; already how `read.ts` decides |
| 4 | Fixture replacing GITF | `fixtures/Meraja Dalam Hatiku.mxl` (MuseScore Studio 4.6.5), committed compressed. Delete `great-is-thy-faithfulness.xml` | 22 KB vs 70 KB. Real-world container also exercises the unzip path |
| 5 | Export format UI | One format choice in the Export MusicXML dialog, **`.mxl` default**, remembered in `exportPrefs.musicxml.format` | One entry point. Envelope field is untyped, per-field fallback, no format bump |
| 6 | Zip library | fflate (`unzipSync` / `zipSync`) | Sync, browser + Node, small, `filter` sees sizes before inflating |
| 7 | Zip-bomb cap | **50 MB** max **uncompressed** size of the score entry (the inflated XML, not the `.mxl` on disk), checked in fflate's `filter` before inflating | Raised from 10 MB: the cap is on content, and MusicXML inflates ~20x (22 KB file -> 450 KB XML). 50 MB leaves ~100x headroom over the largest sample |

## Risks & Unknowns

| Risk | Severity | Status |
|---|---|---|
| Zip bomb (tiny file inflates to GBs) | Medium | Decided: 50 MB cap (uncompressed content) on the score entry via fflate `filter`, rejected as `broken-archive` (or its own `too-large` message) |
| Container missing / rootfile path wrong / not a zip we understand (encrypted, zip64) | Low | New error kind e.g. `"broken-archive"` with its own message. Fallback: no container.xml → first `.musicxml`/`.xml` outside `META-INF/` |
| First rootfile isn't MusicXML (odd writers) | Low | Prefer first rootfile whose media-type is MusicXML **or absent** — MuseScore 4.6.5 writes no `media-type` and no `mimetype` entry (seen in the new fixture) |
| Text encoding inside zip (UTF-16 files from old Finale) | Low | Same as uncompressed today: UTF-8 decode only. Unchanged behaviour |
| New fixture lacks multi-staff/voice coverage the GITF tests had | Low | Covered: piano part has 2 staves, voices 1/2/5, 128 `<backup>`. Not covered: tuplets, directions — keep/add inline-XML tests |
| Fixture file name has a capital D (`Meraja Dalam Hatiku.mxl`); Windows is case-insensitive, CI on Linux is not | Low | Reference the exact on-disk name in `test-fixtures.ts` |
| Spec still says `.mxl` rejected | Low | Spec edit + version bump in the change |

## Next Steps

- Run `/opsx:propose` (change name `musicxml-mxl`) → `/opsx:apply`. One change, one run.
- Task list for that change:
  1. Spec §3.19: import accepts `.mxl`; export offers `.mxl` (default); 50 MB uncompressed-content cap; bump to v39.
  2. Add fflate. `read.ts`: ZIP → `unpackMxl` → text; replace `"compressed"` kind with `"broken-archive"` (+ too-large message).
  3. New pure `src/io/musicxml/mxl.ts`: `packMxl(xml)` / `unpackMxl(bytes)`. Container → first MusicXML-or-untyped rootfile; fallback first `.musicxml`/`.xml` outside `META-INF/`; fixed mtime.
  4. `prefs.ts`: `format: "mxl" | "musicxml"`, default `"mxl"`. Export dialog format choice. `App.tsx`: bytes download helper, picker `accept` adds `.mxl`.
  5. Tests: unpack(pack(x)) === x; deterministic bytes; container fallback; untyped rootfile; bad archive; over-cap entry; DEMO round trip through `.mxl`.
  6. Fixture swap: `test-fixtures.ts` reads `Meraja Dalam Hatiku.mxl` as bytes; rewrite the 4 GITF assertions; delete `great-is-thy-faithfulness.xml`. Update the CLAUDE.md File Map (`mxl.ts`).
