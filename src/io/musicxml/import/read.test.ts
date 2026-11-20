import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { readMusicXml, MusicXmlImportError, child, children } from "./read"

const FIXTURE = readFileSync("great-is-thy-faithfulness.xml", "utf8")

function failureKind(input: string | Uint8Array): string | undefined {
  try {
    readMusicXml(input)
  } catch (error) {
    return error instanceof MusicXmlImportError ? error.kind : "other"
  }
  return undefined
}

describe("readMusicXml", () => {
  it("rejects XML that is not well-formed", () => {
    expect(failureKind("<score-partwise><part></score-partwise>")).toBe("broken")
  })

  it("rejects a timewise file", () => {
    expect(failureKind("<score-timewise><measure number='1'><part id='P1'/></measure></score-timewise>")).toBe("timewise")
  })

  it("rejects ZIP bytes (a .mxl file), even renamed", () => {
    expect(failureKind(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBe("compressed")
  })

  it("rejects a file with no note-bearing part", () => {
    expect(failureKind("<score-partwise><part id='P1'><measure number='1'/></part></score-partwise>")).toBe("no-music")
  })

  it("parses the fixture and keeps sibling order (a backup stays between the notes it separates)", () => {
    const root = readMusicXml(FIXTURE)
    expect(root.name).toBe("score-partwise")
    const firstMeasure = children(child(root, "part")!, "measure")[0]
    const names = firstMeasure.children.map((item) => item.name)
    const backupIndex = names.indexOf("backup")
    expect(backupIndex).toBeGreaterThan(0)
    expect(names[backupIndex - 1]).toBe("note")
    expect(names[backupIndex + 1]).toBe("note")
  })

  it("accepts bytes as well as text", () => {
    expect(readMusicXml(new TextEncoder().encode(FIXTURE)).name).toBe("score-partwise")
  })
})
