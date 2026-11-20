"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import principlesContent from "@/src/content/principles.json"
import { handleLinkClick, preferredPrinciplesLanguage } from "@/src/routing"
import { APP_LICENSE, APP_NAME, APP_AUTHOR, APP_EMAIL, APP_RELEASE_DATE, APP_URL, APP_VERSION } from "@/src/app-info"

interface AboutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AboutDialog({ open, onOpenChange }: AboutDialogProps) {
  const principlesLanguage = preferredPrinciplesLanguage()
  const principlesPath = principlesContent[principlesLanguage].path
  const principlesLabel = principlesLanguage === "id" ? "Prinsip Fonata" : "Our principles"
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Version", value: APP_VERSION },
    { label: "Last release", value: APP_RELEASE_DATE },
    { label: "Author", value: APP_AUTHOR },
    { label: "Email", value: APP_EMAIL },
    {
      label: "Website",
      value: (
        <a href={`https://${APP_URL}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
          {APP_URL}
        </a>
      ),
    },
    { label: "License", value: APP_LICENSE },
    {
      label: "Principles",
      value: (
        <a
          href={principlesPath}
          onClick={(event) => handleLinkClick(event, principlesPath)}
          className="text-primary hover:underline"
        >
          {principlesLabel}
        </a>
      ),
    },
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="items-center text-center">
          <img src="/apple-touch-icon.png" alt="" className="mb-2 h-16 w-16 rounded-2xl" />
          <DialogTitle>{APP_NAME}</DialogTitle>
          <DialogDescription>Keyboard-first editor for not angka scores.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map((row) => (
            <div key={row.label} className="contents">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="text-right">{row.value}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
