import { describe, expect, it } from "vitest"
import { parseFileState } from "@/src/store/useEditorStore"

describe("parseFileState", () => {
  it("restores a stored file name and not-in-a-file flag", () => {
    expect(parseFileState(JSON.stringify({ currentFilename: "hymn.fonata", isDirty: true })))
      .toEqual({ currentFilename: "hymn.fonata", isDirty: true })
  })

  it("starts clean with nothing stored, bad JSON or wrong field types", () => {
    const clean = { currentFilename: "", isDirty: false }
    expect(parseFileState(null)).toEqual(clean)
    expect(parseFileState("{not json")).toEqual(clean)
    expect(parseFileState(JSON.stringify({ currentFilename: 3, isDirty: "yes" }))).toEqual(clean)
  })
})
