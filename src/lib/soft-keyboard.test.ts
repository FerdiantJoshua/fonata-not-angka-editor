import { describe, expect, it } from "vitest"
import { forwardableKeydownKey, keysFromValueChange } from "./soft-keyboard"

describe("forwardableKeydownKey", () => {
  it("forwards printable keys and editing keys", () => {
    expect(forwardableKeydownKey("5")).toBe("5")
    expect(forwardableKeydownKey(".")).toBe(".")
    expect(forwardableKeydownKey("ArrowLeft")).toBe("ArrowLeft")
  })

  it("skips keys whose text shows up as a value change instead", () => {
    expect(forwardableKeydownKey("Unidentified")).toBeNull()
    expect(forwardableKeydownKey("Process")).toBeNull()
    expect(forwardableKeydownKey("Shift")).toBeNull()
    expect(forwardableKeydownKey("a", true)).toBeNull()
  })

  it("leaves Backspace and Enter to the value change, so they are sent once", () => {
    expect(forwardableKeydownKey("Backspace")).toBeNull()
    expect(forwardableKeydownKey("Enter")).toBeNull()
  })
})

describe("keysFromValueChange", () => {
  it("types each added character", () => {
    expect(keysFromValueChange(" ", " 12")).toEqual(["1", "2"])
  })

  it("follows a composing word letter by letter", () => {
    expect(keysFromValueChange(" h", " ha")).toEqual(["a"])
  })

  it("sends Backspace for a removed character, including the sentinel", () => {
    expect(keysFromValueChange(" ha", " h")).toEqual(["Backspace"])
    expect(keysFromValueChange(" ", "")).toEqual(["Backspace"])
  })

  it("turns an autocorrected word into Backspaces plus the new letters", () => {
    expect(keysFromValueChange(" teh", " the")).toEqual(["Backspace", "Backspace", "h", "e"])
  })

  it("maps a newline to Enter", () => {
    expect(keysFromValueChange(" ", " \n")).toEqual(["Enter"])
  })
})
