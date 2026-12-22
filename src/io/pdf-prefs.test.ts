import { describe, it, expect } from "vitest"
import { DEFAULT_PDF_PREFS, readPdfPrefs, samePdfPrefs, withPdfPrefs } from "./pdf-prefs"

describe("pdf prefs", () => {
  it("gives the defaults when nothing is saved, with the main switch off", () => {
    expect(readPdfPrefs({})).toEqual(DEFAULT_PDF_PREFS)
    expect(readPdfPrefs({ pdf: "nonsense" })).toEqual(DEFAULT_PDF_PREFS)
    expect(DEFAULT_PDF_PREFS.customLayout).toBe(false)
  })
  it("falls back per field on a bad value", () => {
    const prefs = readPdfPrefs({ pdf: { customLayout: true, fillPageHeight: "yes", stretchRows: false } })
    expect(prefs).toEqual({ ...DEFAULT_PDF_PREFS, customLayout: true, stretchRows: false })
  })
  it("keeps other exportPrefs keys and round-trips", () => {
    const written = withPdfPrefs({ musicxml: { baseOctave: 3 } }, { ...DEFAULT_PDF_PREFS, customLayout: true })
    expect(written.musicxml).toEqual({ baseOctave: 3 })
    expect(readPdfPrefs(written).customLayout).toBe(true)
  })
  it("compares field by field", () => {
    expect(samePdfPrefs(DEFAULT_PDF_PREFS, readPdfPrefs({}))).toBe(true)
    expect(samePdfPrefs(DEFAULT_PDF_PREFS, { ...DEFAULT_PDF_PREFS, verseNumbers: false })).toBe(false)
  })
})
