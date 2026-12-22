import { useEffect, useRef, useState } from "react"
import { Keyboard } from "lucide-react"
import { cn } from "@/lib/utils"
import type { EditorState } from "@/src/store/useEditorStore"
import { forwardableKeydownKey, keysFromValueChange, queueEditorKeys } from "@/src/lib/soft-keyboard"

// Phone keyboard button for the typing modes (touch screens only).
// - Tap → a hidden field gets focus → the phone keyboard opens.
// - Keys typed there go to the editor's normal key handler.
// - Tapping the score keeps the keyboard open. Tapping the button again closes it.

type EditorMode = EditorState["mode"]

// Which phone keyboard each typing mode opens. Modes not listed get no button.
const KEYBOARD_BY_MODE: Partial<Record<EditorMode, "decimal" | "text">> = {
  input: "decimal",   // numerals, "." and rest "0"
  lyrics: "text",
  chord: "text",
}

const SENTINEL = " "                 // always in the field, so Backspace on "empty" still changes it
const REFOCUS_GRACE_MS = 600         // score tap: blur on pointer-down, refocus on pointer-up
const KEYBOARD_MIN_HEIGHT_PX = 120   // min viewport shrink that means "keyboard is up"

function usesCoarsePointer(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches
  } catch {
    return false
  }
}

export function SoftKeyboardButton({ mode }: { mode: EditorMode }) {
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const [active, setActive] = useState(false)
  const [isTouch] = useState(usesCoarsePointer)
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const keyboardShownRef = useRef(false)   // viewport shrank since the button opened it
  const keyboardType = KEYBOARD_BY_MODE[mode]

  const close = () => {
    fieldRef.current?.blur()
    keyboardShownRef.current = false
    setActive(false)
  }

  // Blur first: focus() on an already-focused field won't reopen a closed keyboard.
  const open = () => {
    const field = fieldRef.current
    if (!field) return
    field.blur()
    field.focus({ preventScroll: true })
    keyboardShownRef.current = false
    setActive(true)
  }

  // Forward keys from the hidden field.
  useEffect(() => {
    const field = fieldRef.current
    if (!field) return
    let previous = SENTINEL
    let composing = false
    const resetField = () => {
      field.value = SENTINEL
      field.setSelectionRange(SENTINEL.length, SENTINEL.length)
      previous = SENTINEL
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const key = forwardableKeydownKey(event.key, event.isComposing || composing)
      if (key === null) return   // its text shows up as a value change instead
      event.preventDefault()
      queueEditorKeys([key])
    }
    const onInput = () => {
      queueEditorKeys(keysFromValueChange(previous, field.value))
      previous = field.value
      if (!composing) resetField()   // never reset mid-word: it breaks the keyboard's composition
    }
    const onCompositionStart = () => { composing = true }
    const onCompositionEnd = () => {
      composing = false
      resetField()
    }
    resetField()
    field.addEventListener("keydown", onKeyDown)
    field.addEventListener("input", onInput)
    field.addEventListener("compositionstart", onCompositionStart)
    field.addEventListener("compositionend", onCompositionEnd)
    return () => {
      field.removeEventListener("keydown", onKeyDown)
      field.removeEventListener("input", onInput)
      field.removeEventListener("compositionstart", onCompositionStart)
      field.removeEventListener("compositionend", onCompositionEnd)
    }
  }, [])

  // Detects the phone's Back / hide key (the field stays focused, no event fires):
  // - viewport shrank → keyboard up
  // - back to full height → keyboard closed → button off
  useEffect(() => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    const fullHeight = window.innerHeight
    const onResize = () => {
      const keyboardUp = viewport.height < fullHeight - KEYBOARD_MIN_HEIGHT_PX
      if (keyboardUp) keyboardShownRef.current = true
      else if (keyboardShownRef.current) close()
    }
    viewport.addEventListener("resize", onResize)
    return () => viewport.removeEventListener("resize", onResize)
  }, [active])

  // Score tap blurs the field → refocus so the keyboard stays up.
  useEffect(() => {
    if (!active) return
    const onPointerUp = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (target?.closest?.(".score-canvas-container")) fieldRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener("pointerup", onPointerUp)
    return () => document.removeEventListener("pointerup", onPointerUp)
  }, [active])

  // Mode change → close. The next mode may need the other keyboard type.
  useEffect(() => {
    close()
  }, [mode])

  const toggle = () => {
    if (active) close()
    else open()
  }

  if (!isTouch) return null
  return (
    <>
      {/* 16px font: iOS zooms the page when a smaller field gets focus. */}
      <textarea
        ref={fieldRef}
        aria-hidden="true"
        tabIndex={-1}
        inputMode={keyboardType ?? "text"}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onFocus={() => { if (blurTimerRef.current) clearTimeout(blurTimerRef.current) }}
        onBlur={() => {
          // No focus back within the grace period (tap outside the score) → off.
          if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
          blurTimerRef.current = setTimeout(() => {
            if (document.activeElement !== fieldRef.current) setActive(false)
          }, REFOCUS_GRACE_MS)
        }}
        className="pointer-events-none fixed bottom-0 left-0 h-px w-px resize-none overflow-hidden border-0 p-0 text-[16px] opacity-0"
      />
      {keyboardType && (
        <button
          type="button"
          onPointerDown={(event) => event.preventDefault()}   // keep focus in the field while toggling
          onClick={toggle}
          aria-pressed={active}
          aria-label={active ? "Hide keyboard" : "Show keyboard"}
          className={cn(
            "screen-only fixed bottom-4 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-border shadow-lg",
            active ? "bg-primary text-primary-foreground" : "bg-card text-foreground",
          )}
        >
          <Keyboard className="h-5 w-5" />
        </button>
      )}
    </>
  )
}
