import { describe, it, expect } from "vitest"
import { attachUnsavedChangesGuard } from "./useUnsavedChangesGuard"

const unload = () => new Event("beforeunload", { cancelable: true })

describe("attachUnsavedChangesGuard", () => {
  it("prevents unload while dirty", () => {
    const target = new EventTarget()
    attachUnsavedChangesGuard(target, true)
    const event = unload()
    target.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it("attaches nothing when clean", () => {
    const target = new EventTarget()
    attachUnsavedChangesGuard(target, false)
    const event = unload()
    target.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it("detaches on cleanup (dirty → clean)", () => {
    const target = new EventTarget()
    const detach = attachUnsavedChangesGuard(target, true)
    detach()
    const event = unload()
    target.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})
