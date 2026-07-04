// Internal clipboard singleton (M7). Lives outside the Zustand store: no rendering depends
// on clipboard contents, so keeping it out of `score` means copy/cut/paste never create their
// own undo entries beyond the score mutation paste/cut itself performs, and it's never persisted
// to localStorage. Best-effort mirrored to the system clipboard as JSON; every deviation
// (permission denied, foreign/unparseable content, mirror write failure) is logged and toasted,
// but never blocks the internal clipboard from working.

import { toast } from "@/hooks/use-toast"
import type { ClipboardPayload } from "./types"

let _clipboard: ClipboardPayload | null = null

export function setClipboard(payload: ClipboardPayload): void {
  _clipboard = payload
  void navigator.clipboard?.writeText(JSON.stringify(payload)).catch((err) => {
    console.warn("[clipboard] system clipboard mirror write failed", err)
    toast({
      title: "Clipboard sync failed",
      description: "Copied inside the editor, but couldn't sync to your system clipboard.",
      variant: "destructive",
    })
  })
}

export function getClipboard(): ClipboardPayload | null {
  return _clipboard
}

function isClipboardPayload(value: unknown): value is ClipboardPayload {
  return (
    !!value &&
    typeof value === "object" &&
    (value as ClipboardPayload).schemaVersion === 1 &&
    Array.isArray((value as ClipboardPayload).notes)
  )
}

// Internal clipboard wins; falls back to the system clipboard only when it holds a
// schemaVersion-tagged payload. Returns null (with a toast) when nothing usable is available.
export async function readClipboardForPaste(): Promise<ClipboardPayload | null> {
  if (_clipboard) return _clipboard
  try {
    const text = await navigator.clipboard?.readText()
    const parsed = text ? JSON.parse(text) : null
    if (isClipboardPayload(parsed)) return parsed
  } catch (err) {
    console.warn("[clipboard] system clipboard read failed", err)
  }
  toast({
    title: "Nothing to paste",
    description: "No score clipboard data is available.",
    variant: "destructive",
  })
  return null
}
