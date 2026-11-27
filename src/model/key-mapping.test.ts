import { describe, it, expect } from "vitest"
import { SELECTABLE_TONIC_MODES, tonicModeLabel, tonicNameInMode } from "@/src/model"

describe("tonic mode labels", () => {
  it("v1 offers Do and La only", () => {
    expect(SELECTABLE_TONIC_MODES).toEqual(["do", "la"])
  })

  it("capitalizes the mode syllable", () => {
    expect(tonicModeLabel("do")).toBe("Do")
    expect(tonicModeLabel("la")).toBe("La")
    expect(tonicModeLabel("sol")).toBe("Sol")
  })

  it("La shows the relative minor of the same key signature, other modes the major tonic", () => {
    expect(tonicNameInMode("G", "la")).toBe("E")
    expect(tonicNameInMode("Eb", "la")).toBe("C")
    expect(tonicNameInMode("G", "do")).toBe("G")
    expect(tonicNameInMode("G", "sol")).toBe("G")
  })
})
