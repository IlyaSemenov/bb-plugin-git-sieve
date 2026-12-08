// A native checkbox with a label and a hint below the label.

import { useId } from "react"

/** A native checkbox labeled `label`, with `hint` below the label as its description; a click on either toggles it through `onChange`. */
export function Checkbox({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange(checked: boolean): void
}) {
  const labelId = useId()
  const hintId = useId()
  return (
    <label className="flex cursor-pointer gap-2 text-sm">
      {/* As tall as the label's line, so that the box centers on it rather than on the hint. */}
      <span className="flex h-5 shrink-0 items-center">
        <input
          type="checkbox"
          checked={checked}
          aria-labelledby={labelId}
          aria-describedby={hintId}
          onChange={event => onChange(event.target.checked)}
          className="m-0"
        />
      </span>
      <span className="flex flex-col gap-0.5">
        <span id={labelId} className="leading-5 font-medium">
          {label}
        </span>
        <span id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </span>
      </span>
    </label>
  )
}
