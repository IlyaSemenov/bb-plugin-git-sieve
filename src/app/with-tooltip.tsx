// A tooltip as bb's own buttons show it, rather than the browser's slow native one.

import type { ReactElement } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/** Shows `text` in bb's tooltip over `children`, a single element such as a button, which takes the trigger's props. */
export function WithTooltip({ text, children }: { text: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}
