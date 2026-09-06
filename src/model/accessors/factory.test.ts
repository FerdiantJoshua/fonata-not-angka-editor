import { describe, it, expect } from "vitest"
import { createMeasureProperty } from "./factory"

describe("createMeasureProperty", () => {
  it("has no repeat state by default", () => {
    const mp = createMeasureProperty()
    expect(mp.repeatStart).toBe(false)
    expect(mp.repeatEnd).toBe(false)
    expect(mp.repetitionCount).toBeNull()
  })
})
