import { useRef, useState, type PointerEvent } from "react"

// Touch / pen: open the menu on click (a tap), not on pointer-down. Mouse: unchanged.
// Why: Radix opens on pointer-down, which on touch fires when a swipe starts.
//   Scrolling the top bar opened a menu, and its modal layer then blocked the scroll.
// Use: `menuProps` on <DropdownMenu>, `triggerProps` on <DropdownMenuTrigger>.
export function useTapOpenMenu(onOpenChange?: (open: boolean) => void) {
  const [open, setOpen] = useState(false)
  const lastPointerType = useRef<string>("mouse")
  const wasOpenAtPointerDown = useRef(false)

  const changeOpen = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
  }

  return {
    menuProps: { open, onOpenChange: changeOpen },
    triggerProps: {
      onPointerDown: (event: PointerEvent) => {
        lastPointerType.current = event.pointerType
        wasOpenAtPointerDown.current = open
        if (event.pointerType !== "mouse") event.preventDefault()   // skips Radix's open-on-pointer-down
      },
      // Tap on an open menu's trigger → stays closed.
      // Radix's outside-press already closed it, so toggling `open` here would reopen it.
      onClick: () => {
        if (lastPointerType.current !== "mouse") changeOpen(!wasOpenAtPointerDown.current)
      },
    },
  }
}
