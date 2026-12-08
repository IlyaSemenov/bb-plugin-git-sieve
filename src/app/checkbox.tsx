// A native checkbox with a label, a hint below the label, and controls of its own below the hint.

import { type ReactNode, useId } from "react"

/** A native checkbox labeled `label`, with `hint` below the label as its description, and `children`, such as a select that the option needs, below the hint; a click on the label or the hint toggles it through `onChange`. */
export function Checkbox({
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  label: string
  hint: string
  checked: boolean
  onChange(checked: boolean): void
  children?: ReactNode
}) {
  const inputId = useId()
  const labelId = useId()
  const hintId = useId()
  return (
    <div className="flex gap-2 text-sm">
      {/* As tall as the label's line, so that the box centers on it rather than on the hint. */}
      <span className="flex h-5 shrink-0 items-center">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          aria-labelledby={labelId}
          aria-describedby={hintId}
          onChange={event => onChange(event.target.checked)}
          className="m-0 cursor-pointer"
        />
      </span>
      <div className="flex min-w-0 flex-col items-start gap-0.5">
        <label id={labelId} htmlFor={inputId} className="cursor-pointer leading-5 font-medium">
          {label}
        </label>
        {/* A label too, so that a click on the hint toggles the box as well; `aria-labelledby` keeps it out of the box's name. */}
        <label
          id={hintId}
          htmlFor={inputId}
          className="cursor-pointer text-xs text-muted-foreground"
        >
          {hint}
        </label>
        {children}
      </div>
    </div>
  )
}
