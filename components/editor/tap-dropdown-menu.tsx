import type { ReactElement, ReactNode } from "react"
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useTapOpenMenu } from "@/src/hooks/useTapOpenMenu"

// DropdownMenu that opens on a tap on touch screens, never on a swipe start (see useTapOpenMenu).
// - `trigger`: the trigger element (asChild).
// - `children`: the DropdownMenuContent.
export function TapDropdownMenu({
  trigger,
  children,
  onOpenChange,
}: {
  trigger: ReactElement
  children: ReactNode
  onOpenChange?: (open: boolean) => void
}) {
  const { menuProps, triggerProps } = useTapOpenMenu(onOpenChange)
  return (
    <DropdownMenu {...menuProps}>
      <DropdownMenuTrigger asChild {...triggerProps}>
        {trigger}
      </DropdownMenuTrigger>
      {children}
    </DropdownMenu>
  )
}
