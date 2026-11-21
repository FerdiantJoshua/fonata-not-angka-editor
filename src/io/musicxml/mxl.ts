// Compressed MusicXML (.mxl) <-> the score's XML text. Pure, no DOM.
//
// - An .mxl is a ZIP. META-INF/container.xml lists the score as the first MusicXML <rootfile>.
// - Import: unpackMxl picks the score entry and returns its text. Nothing else in the archive is read.
// - Export: packMxl writes mimetype + container + score.musicxml with a fixed time, so bytes are deterministic.
// - Size cap: checked on each entry's declared size before inflating. fflate inflates into a buffer of
//   the declared size, so an archive that lies about it cannot grow past the cap.
import { unzipSync, zipSync, strToU8, strFromU8, type Unzipped } from "fflate"
import { XMLParser, XMLValidator } from "fast-xml-parser"

export const MXL_MAX_SCORE_BYTES = 50 * 1024 * 1024        // uncompressed score entry
export const MXL_MAX_CONTAINER_BYTES = 1024 * 1024
export const MXL_FIXED_MTIME = new Date(1980, 0, 1)         // earliest DOS date; keeps export bytes stable

export const MXL_MIMETYPE = "application/vnd.recordare.musicxml"
export const MUSICXML_MEDIA_TYPE = "application/vnd.recordare.musicxml+xml"
const MUSICXML_MEDIA_TYPES = new Set([MUSICXML_MEDIA_TYPE, MXL_MIMETYPE])

const CONTAINER_PATH = "META-INF/container.xml"
const META_FOLDER = "META-INF/"
export const MXL_SCORE_ENTRY = "score.musicxml"

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]   // "PK\x03\x04"

export function isZip(bytes: Uint8Array): boolean {
  return ZIP_SIGNATURE.every((value, index) => bytes[index] === value)
}

export type UnpackFailure = "archive" | "too-large"
export type UnpackResult = { ok: true; text: string } | { ok: false; reason: UnpackFailure }

function isScoreLike(path: string): boolean {
  const lower = path.toLowerCase()
  return !path.startsWith(META_FOLDER) && (lower.endsWith(".musicxml") || lower.endsWith(".xml"))
}

interface Rootfile { fullPath: string; mediaType: string | undefined }

const containerParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  processEntities: true,
  isArray: (name) => name === "rootfile",
})

function readRootfiles(containerText: string): Rootfile[] {
  if (XMLValidator.validate(containerText) !== true) return []
  try {
    const parsed = containerParser.parse(containerText) as Record<string, unknown>
    const container = parsed.container as Record<string, unknown> | undefined
    const rootfiles = (container?.rootfiles as Record<string, unknown> | undefined)?.rootfile
    if (!Array.isArray(rootfiles)) return []
    return rootfiles.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return []
      const record = entry as Record<string, unknown>
      const fullPath = record["full-path"]
      if (typeof fullPath !== "string" || fullPath === "") return []
      const mediaType = typeof record["media-type"] === "string" ? record["media-type"] : undefined
      return [{ fullPath, mediaType }]
    })
  } catch {
    return []
  }
}

export function unpackMxl(bytes: Uint8Array): UnpackResult {
  const declaredOrder: string[] = []
  const oversized = new Set<string>()
  let files: Unzipped
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        const isContainer = file.name === CONTAINER_PATH
        if (!isContainer && !isScoreLike(file.name)) return false
        declaredOrder.push(file.name)
        const cap = isContainer ? MXL_MAX_CONTAINER_BYTES : MXL_MAX_SCORE_BYTES
        if (Math.max(file.size, file.originalSize) > cap) {
          oversized.add(file.name)
          return false
        }
        return true
      },
    })
  } catch {
    return { ok: false, reason: "archive" }
  }

  const exists = (path: string) => path in files || oversized.has(path)
  let scorePath: string | undefined
  if (files[CONTAINER_PATH]) {
    const rootfile = readRootfiles(strFromU8(files[CONTAINER_PATH])).find((candidate) =>
      (candidate.mediaType === undefined || MUSICXML_MEDIA_TYPES.has(candidate.mediaType)) && exists(candidate.fullPath))
    scorePath = rootfile?.fullPath
  }
  // Fallback: first score-like entry in archive order (an oversized one counts, so it reports too-large).
  scorePath ??= declaredOrder.find(isScoreLike)
  if (scorePath === undefined) return { ok: false, reason: "archive" }
  if (oversized.has(scorePath)) return { ok: false, reason: "too-large" }
  return { ok: true, text: new TextDecoder("utf-8").decode(files[scorePath]) }
}

function containerXml(): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<container>",
    "  <rootfiles>",
    `    <rootfile full-path="${MXL_SCORE_ENTRY}" media-type="${MUSICXML_MEDIA_TYPE}"/>`,
    "  </rootfiles>",
    "</container>",
    "",
  ].join("\n")
}

export function packMxl(xml: string): Uint8Array {
  // Object key order = entry order. mimetype first and stored, as the MusicXML spec asks.
  return zipSync({
    mimetype: [strToU8(MXL_MIMETYPE), { level: 0 }],
    [CONTAINER_PATH]: strToU8(containerXml()),
    [MXL_SCORE_ENTRY]: strToU8(xml),
  }, { mtime: MXL_FIXED_MTIME, level: 6 })
}
