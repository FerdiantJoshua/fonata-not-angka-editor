import { describe, it, expect } from "vitest"
import { minimalScrollDelta } from "./useScrollCursorIntoView"

describe("minimalScrollDelta", () => {
  it("is zero when the mark is fully visible", () => {
    expect(minimalScrollDelta(100, 120, 0, 500, 16)).toBe(0)
  })
  it("scrolls back just enough when the mark is above/left of the view", () => {
    expect(minimalScrollDelta(-30, -10, 0, 500, 16)).toBe(-46)
  })
  it("scrolls forward just enough when the mark is below/right of the view", () => {
    expect(minimalScrollDelta(490, 510, 0, 500, 16)).toBe(26)
  })
  it("aligns the start of a mark bigger than the view", () => {
    expect(minimalScrollDelta(600, 1200, 0, 500, 16)).toBe(584)
  })
})
