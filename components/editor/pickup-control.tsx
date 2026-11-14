import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { pickupBeatOptions } from "@/src/model/accessors"

interface PickupControlProps {
  // null = no pickup; else beats in the time signature's beat unit.
  beats: number | null
  timeSignature: { numerator: number; denominator: number }
  onChange: (beats: number | null) => void
  idPrefix: string
  label?: string
}

// Partial-bar switch + length picker (measure panel and New Score). Stateless.
export function PickupControl({ beats, timeSignature, onChange, idPrefix, label = "Pickup bar" }: PickupControlProps) {
  const options = pickupBeatOptions(timeSignature)
  const firstOption = options.includes(1) ? 1 : (options[0] ?? 1)

  return (
    <div className="flex items-end gap-2">
      <div className="flex flex-1 items-center gap-2 pb-1.5">
        <Switch
          id={`${idPrefix}-pickup`}
          checked={beats !== null}
          onCheckedChange={(checked) => onChange(checked ? firstOption : null)}
        />
        <Label htmlFor={`${idPrefix}-pickup`} className="text-xs text-muted-foreground">{label}</Label>
      </div>
      {beats !== null && (
        <div className="flex flex-1 flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Beats</Label>
          <Select value={String(beats)} onValueChange={(v) => onChange(Number(v))}>
            <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.map((option) => <SelectItem key={option} value={String(option)}>{option}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  )
}
