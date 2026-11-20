// Platform detection + shortcut labels.
// Write shortcuts once, PC-style ("Ctrl+Alt+S"). On a Mac they display as "Cmd+Option+S".
// Cmd works wherever Ctrl does (normalizeMacModifiers in useKeyboardHandler); Control still works.

interface NavigatorWithUAData extends Navigator {
  userAgentData?: { platform?: string }
}

function detectMac(): boolean {
  if (typeof navigator === "undefined") return false
  const nav = navigator as NavigatorWithUAData
  const platform = nav.userAgentData?.platform ?? nav.platform ?? ""
  if (/mac/i.test(platform)) return true
  // iPadOS reports "MacIntel" above. This catches iPhone/iPad user agents.
  return /Mac OS X|Macintosh|iPad|iPhone/.test(nav.userAgent ?? "")
}

export const IS_MAC = detectMac()

const MAC_KEY_NAMES: Record<string, string> = { Ctrl: "Cmd", Alt: "Option" }

// One key token from a shortcut list, e.g. "Ctrl" → "Cmd" on a Mac. Other tokens pass through.
export function keyTokenLabel(token: string, isMac: boolean = IS_MAC): string {
  return isMac ? (MAC_KEY_NAMES[token] ?? token) : token
}

// Relabels every Ctrl / Alt word in a text, e.g. "Ctrl+Alt+K" or "press Ctrl+V to paste".
export function shortcutLabel(text: string, isMac: boolean = IS_MAC): string {
  return isMac ? text.replace(/\b(Ctrl|Alt)\b/g, (word) => MAC_KEY_NAMES[word]) : text
}
