import { describe, it, expect } from "vitest"
import { keyTokenLabel, shortcutLabel } from "./platform"

describe("shortcut labels", () => {
  it("leave PC labels alone", () => {
    expect(shortcutLabel("Ctrl+Alt+K", false)).toBe("Ctrl+Alt+K")
    expect(keyTokenLabel("Ctrl", false)).toBe("Ctrl")
  })

  it("use Cmd and Option on a Mac", () => {
    expect(shortcutLabel("Ctrl+Alt+K", true)).toBe("Cmd+Option+K")
    expect(shortcutLabel("press Ctrl+V to paste, Alt+3 for a triplet", true)).toBe("press Cmd+V to paste, Option+3 for a triplet")
    expect(keyTokenLabel("Alt", true)).toBe("Option")
    expect(keyTokenLabel("Shift", true)).toBe("Shift")
  })

  it("only replace whole words", () => {
    expect(shortcutLabel("Altitude Ctrlx", true)).toBe("Altitude Ctrlx")
  })
})
