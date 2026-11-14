import { useEffect } from "react"

// Attached only while dirty: an always-on beforeunload listener can disable the back/forward
// cache on clean pages. Returns the detach function.
export function attachUnsavedChangesGuard(target: EventTarget, isDirty: boolean): () => void {
  if (!isDirty) return () => {}
  const onBeforeUnload = (event: Event) => {
    event.preventDefault()
    ;(event as BeforeUnloadEvent).returnValue = ""   // older browsers
  }
  target.addEventListener("beforeunload", onBeforeUnload)
  return () => target.removeEventListener("beforeunload", onBeforeUnload)
}

export function useUnsavedChangesGuard(isDirty: boolean): void {
  useEffect(() => attachUnsavedChangesGuard(window, isDirty), [isDirty])
}
