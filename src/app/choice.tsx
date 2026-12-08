// A native checkbox or radio button with a label, a hint below the label, and controls of its own below the hint.

import { type ReactNode, useId } from "react"

/** The type of a Choice: a checkbox, or a radio button of the group `name`, without which the arrow keys would not move the choice within the group. */
type ChoiceType = { type: "checkbox"; name?: never } | { type: "radio"; name: string }

/**
 * A native checkbox, or a radio button of the group `name`, labeled `label`, with `hint` below the label as its description, and `children`, such as a select that the option needs, below the hint.
 * A click on the label or the hint activates the input as a click on the input does, and `onChange` receives the checked state on each change event of the input, which a radio button fires only when it becomes checked.
 */
export function Choice({
  type,
  name,
  label,
  hint,
  checked,
  onChange,
  children,
}: ChoiceType & {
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
      {/* As tall as the label's line, so that the input centers on it rather than on the hint. */}
      <span className="flex h-5 shrink-0 items-center">
        <input
          id={inputId}
          type={type}
          name={name}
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
        {/* A label too, so that a click on the hint activates the input as well; `aria-labelledby` keeps it out of the input's name. */}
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
