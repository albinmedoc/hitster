import { useId, useState, type ReactNode } from "react"

export default function TimelineSlotCard({
    children,
    className,
    label,
    occupant,
}: {
    children: ReactNode
    className: string
    label: string
    occupant?: string
}) {
    const hintId = useId()
    const [focused, setFocused] = useState(false)
    const [hovered, setHovered] = useState(false)
    const [dismissed, setDismissed] = useState(false)
    const showHint =
        occupant !== undefined && (focused || hovered) && !dismissed

    return (
        <div
            className={`${className} tw:ui-focus`}
            {...(occupant === undefined
                ? {}
                : {
                      role: "group",
                      tabIndex: 0,
                      "aria-label": label,
                      "aria-describedby": showHint ? hintId : undefined,
                      onFocus: () => {
                          setFocused(true)
                          setDismissed(false)
                      },
                      onBlur: () => setFocused(false),
                      onMouseEnter: () => {
                          setHovered(true)
                          setDismissed(false)
                      },
                      onMouseLeave: () => setHovered(false),
                      onKeyDown: (event: React.KeyboardEvent) => {
                          if (event.key === "Escape" && showHint)
                              setDismissed(true)
                      },
                  })}
        >
            {children}
            {showHint && (
                <span
                    id={hintId}
                    role="tooltip"
                    className="tw:absolute tw:inset-x-1 tw:top-1 tw:z-10 tw:rounded-control tw:bg-ink tw:px-2 tw:py-1 tw:text-center tw:text-xs tw:wrap-anywhere tw:text-surface tw:shadow-panel"
                >
                    {occupant}
                </span>
            )}
        </div>
    )
}
