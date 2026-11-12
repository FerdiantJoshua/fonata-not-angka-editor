import { describe, it, expect } from "vitest"
import { DEFAULT_DISPLAY_SETTINGS, resolveLyricFontSize } from "./constants"

describe("resolveLyricFontSize", () => {
  it("follows the score font when null", () => {
    expect(resolveLyricFontSize({ ...DEFAULT_DISPLAY_SETTINGS, fontSize: 16, lyricFontSize: null })).toBeCloseTo(13.12)
    expect(resolveLyricFontSize({ ...DEFAULT_DISPLAY_SETTINGS, fontSize: 20, lyricFontSize: null })).toBeCloseTo(16.4)
  })
  it("uses the explicit size when set", () => {
    expect(resolveLyricFontSize({ ...DEFAULT_DISPLAY_SETTINGS, fontSize: 20, lyricFontSize: 14 })).toBe(14)
  })
})
