import { describe, it, expect } from "vitest"
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate"
import { isZip, packMxl, unpackMxl, MXL_MAX_SCORE_BYTES, MXL_MIMETYPE, MXL_SCORE_ENTRY } from "./mxl"

const SCORE = '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part id="P1"/></score-partwise>'

function container(...rootfiles: string[]): Uint8Array {
  return strToU8(`<?xml version="1.0"?><container><rootfiles>${rootfiles.join("")}</rootfiles></container>`)
}

const CENTRAL_HEADER = 0x02014b50
const CENTRAL_UNCOMPRESSED_SIZE_OFFSET = 24
const CENTRAL_NAME_LENGTH_OFFSET = 28
const CENTRAL_FIXED_LENGTH = 46

// Rewrites the declared uncompressed size of one entry in the central directory (what fflate's filter sees).
function withDeclaredSize(archive: Uint8Array, entryName: string, size: number): Uint8Array {
  const bytes = archive.slice()
  const view = new DataView(bytes.buffer)
  for (let offset = 0; offset + CENTRAL_FIXED_LENGTH <= bytes.length; offset++) {
    if (view.getUint32(offset, true) !== CENTRAL_HEADER) continue
    const nameLength = view.getUint16(offset + CENTRAL_NAME_LENGTH_OFFSET, true)
    const name = strFromU8(bytes.subarray(offset + CENTRAL_FIXED_LENGTH, offset + CENTRAL_FIXED_LENGTH + nameLength))
    if (name === entryName) {
      view.setUint32(offset + CENTRAL_UNCOMPRESSED_SIZE_OFFSET, size, true)
      return bytes
    }
  }
  throw new Error(`no central entry ${entryName}`)
}

describe("packMxl / unpackMxl", () => {
  it("round-trips the XML text exactly", () => {
    const xml = `${SCORE}\n<!-- ünïcødé ♭ -->`
    expect(unpackMxl(packMxl(xml))).toEqual({ ok: true, text: xml })
  })

  it("gives identical bytes every time", () => {
    expect(packMxl(SCORE)).toEqual(packMxl(SCORE))
  })

  it("writes mimetype (stored), container, score in that order", () => {
    const archive = packMxl(SCORE)
    expect(isZip(archive)).toBe(true)
    const entries = unzipSync(archive)
    expect(Object.keys(entries)).toEqual(["mimetype", "META-INF/container.xml", MXL_SCORE_ENTRY])
    expect(strFromU8(entries.mimetype)).toBe(MXL_MIMETYPE)
    expect(strFromU8(entries[MXL_SCORE_ENTRY])).toBe(SCORE)
    // A stored mimetype puts its text right after the first local header (30 bytes + "mimetype").
    expect(strFromU8(archive.subarray(38, 38 + MXL_MIMETYPE.length))).toBe(MXL_MIMETYPE)
  })
})

describe("unpackMxl: choosing the score entry", () => {
  it("reads a rootfile with no media-type (MuseScore 4)", () => {
    const archive = zipSync({ "META-INF/container.xml": container('<rootfile full-path="score.xml"></rootfile>'), "score.xml": strToU8(SCORE) })
    expect(unpackMxl(archive)).toEqual({ ok: true, text: SCORE })
  })

  it("skips a non-MusicXML rootfile listed first", () => {
    const archive = zipSync({
      "META-INF/container.xml": container(
        '<rootfile full-path="print.pdf" media-type="application/pdf"/>',
        '<rootfile full-path="music/song.xml" media-type="application/vnd.recordare.musicxml+xml"/>'),
      "print.pdf": strToU8("%PDF"),
      "other.xml": strToU8("<not-this/>"),
      "music/song.xml": strToU8(SCORE),
    })
    expect(unpackMxl(archive)).toEqual({ ok: true, text: SCORE })
  })

  it("skips a rootfile whose path is not in the archive", () => {
    const archive = zipSync({ "META-INF/container.xml": container('<rootfile full-path="missing.xml"/>', '<rootfile full-path="real.xml"/>'), "real.xml": strToU8(SCORE) })
    expect(unpackMxl(archive)).toEqual({ ok: true, text: SCORE })
  })

  it("falls back to the first score-like entry outside META-INF without a container", () => {
    const archive = zipSync({ "readme.txt": strToU8("hi"), "META-INF/extra.xml": strToU8("<x/>"), "song.musicxml": strToU8(SCORE), "b.xml": strToU8("<b/>") })
    expect(unpackMxl(archive)).toEqual({ ok: true, text: SCORE })
  })

  it("fails as archive when there is no score entry", () => {
    const archive = zipSync({ "META-INF/container.xml": container('<rootfile full-path="gone.xml"/>'), "readme.txt": strToU8("hi") })
    expect(unpackMxl(archive)).toEqual({ ok: false, reason: "archive" })
  })

  it("fails as archive on garbage after the ZIP signature", () => {
    expect(unpackMxl(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]))).toEqual({ ok: false, reason: "archive" })
  })
})

describe("unpackMxl: size cap", () => {
  it("rejects a score entry declared over 50 MB without inflating it", () => {
    const archive = withDeclaredSize(packMxl(SCORE), MXL_SCORE_ENTRY, MXL_MAX_SCORE_BYTES + 1)
    expect(unpackMxl(archive)).toEqual({ ok: false, reason: "too-large" })
  })

  it("never returns more than the declared size when an entry lies small", () => {
    const big = SCORE + "<!--" + "x".repeat(100_000) + "-->"
    const declared = 10
    const result = unpackMxl(withDeclaredSize(packMxl(big), MXL_SCORE_ENTRY, declared))
    if (result.ok) expect(result.text.length).toBeLessThanOrEqual(declared)
    else expect(result.reason).toBe("archive")
  })
})
