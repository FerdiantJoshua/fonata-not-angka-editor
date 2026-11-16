import { describe, it, expect } from "vitest"
import { CHORD_TICKS_PER_QUARTER, gcd, lcm } from "./ticks"
import { DEFAULT_DIVISION, MIN_TUPLET_ACTUAL, MAX_TUPLET_ACTUAL } from "../constants"

describe("chord tick unit", () => {
  // Pins the derived value. If this fails, DEFAULT_DIVISION or the tuplet bounds changed:
  // stored Score.chords[].tickOffset values need a rescaling migration before the pin moves.
  it("is 27720 ticks per quarter note", () => {
    expect(CHORD_TICKS_PER_QUARTER).toBe(27720)
  })

  it("is a multiple of the default division and of every allowed tuplet size", () => {
    expect(CHORD_TICKS_PER_QUARTER % DEFAULT_DIVISION).toBe(0)
    for (let actual = MIN_TUPLET_ACTUAL; actual <= MAX_TUPLET_ACTUAL; actual++) {
      expect(CHORD_TICKS_PER_QUARTER % lcm(DEFAULT_DIVISION, actual)).toBe(0)
    }
  })

  it("gcd / lcm", () => {
    expect(gcd(12, 18)).toBe(6)
    expect(lcm(120, 7)).toBe(840)
  })
})
