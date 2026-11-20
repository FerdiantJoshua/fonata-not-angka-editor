// Phone keyboard → editor keys.
// Android keyboards send keydown "Unidentified" and build words gradually, so their text
// arrives only as changes to the field's value. These helpers turn both forms into plain keys.

// The key a keydown forwards as-is (the keydown is then cancelled), or null.
// Null for:
// - "Unidentified" / "Process" and keys typed mid-word: their text arrives as a value change.
// - Backspace / Enter: they always change the field, and cancelling them is unreliable on
//   phone keyboards. The value change sends them, exactly once.
export function forwardableKeydownKey(key: string, isComposing = false): string | null {
  if (isComposing || key === "Unidentified" || key === "Process" || key === "Dead") return null
  if (key.length === 1) return key
  if (key === "Delete" || key === "Tab" || key.startsWith("Arrow")) return key
  return null
}

// Keys that turn the field's text `previous` into `next`:
// 1. One Backspace per character removed after the shared start.
// 2. One key per character added ("\n" → Enter).
// So an autocorrected word becomes Backspaces + the new letters.
export function keysFromValueChange(previous: string, next: string): string[] {
  let shared = 0
  while (shared < previous.length && shared < next.length && previous[shared] === next[shared]) shared++
  const removed = previous.length - shared
  const added = [...next.slice(shared)].map((char) => (char === "\n" ? "Enter" : char))
  return [...Array<string>(removed).fill("Backspace"), ...added]
}

// Sends one key to the editor's keydown handler.
// Dispatched on <body>: the handler ignores keys whose target is a text field.
function dispatchEditorKey(key: string): void {
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
}

// Sends keys in order, one per task.
// Why: the key handler reads the store through a ref that refreshes only on a React render.
//   Two keys in the same task see stale state ("la" came out as "a").
const pendingKeys: string[] = []
let draining = false

function drainKeys(): void {
  const key = pendingKeys.shift()
  if (key === undefined) { draining = false; return }
  dispatchEditorKey(key)
  setTimeout(drainKeys, 0)
}

export function queueEditorKeys(keys: string[]): void {
  pendingKeys.push(...keys)
  if (draining || pendingKeys.length === 0) return
  draining = true
  drainKeys()
}
