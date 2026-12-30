import { useId, useRef, useState } from "react"
import { BsChevronDown } from "react-icons/bs"
import { Button } from "../../components/ui/controls"

type ClaimChoice = { id: string; name: string; disabled: boolean }

export default function LocalClaimDisclosure({
    label,
    choices,
    disabled,
    onClaim,
}: {
    label: string
    choices: ClaimChoice[]
    disabled: boolean
    onClaim: (playerId: string) => void
}) {
    const id = useId()
    const trigger = useRef<HTMLButtonElement>(null)
    const list = useRef<HTMLDivElement>(null)
    const [expanded, setExpanded] = useState(false)
    if (disabled && expanded) setExpanded(false)

    function closeAndRestoreFocus() {
        trigger.current?.focus({ preventScroll: true })
        setExpanded(false)
    }

    return (
        <div
            className="tw:min-w-0"
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                    setExpanded(false)
            }}
            onKeyDown={(event) => {
                if (disabled || event.defaultPrevented) return
                if (event.key === "Escape" && expanded) {
                    event.preventDefault()
                    event.stopPropagation()
                    closeAndRestoreFocus()
                    return
                }
                if (
                    event.key !== "ArrowDown" &&
                    !(expanded && event.key === "ArrowUp")
                )
                    return
                event.preventDefault()
                if (!expanded) {
                    setExpanded(true)
                    return
                }

                const items = Array.from(
                    list.current?.querySelectorAll<HTMLButtonElement>(
                        "button:not(:disabled)",
                    ) ?? [],
                )
                const current = items.findIndex((item) => item === event.target)
                const next = current + (event.key === "ArrowDown" ? 1 : -1)
                items[Math.max(0, next)]?.focus()
            }}
        >
            <Button
                ref={trigger}
                variant="secondary"
                className="tw:w-full tw:min-h-12 tw:wrap-anywhere"
                disabled={disabled}
                aria-expanded={expanded}
                aria-controls={id}
                onClick={() => setExpanded(!expanded)}
            >
                {label}
                <BsChevronDown
                    aria-hidden="true"
                    className={
                        expanded ? "tw:shrink-0 tw:rotate-180" : "tw:shrink-0"
                    }
                />
            </Button>
            <div id={id} ref={list} hidden={!expanded}>
                {expanded && (
                    <ul className="tw:mt-2! tw:mb-0! tw:grid tw:list-none tw:gap-1 tw:rounded-control tw:border tw:border-solid tw:border-line tw:bg-surface-raised tw:p-2!">
                        {choices.map((choice) => (
                            <li key={choice.id} className="tw:min-w-0">
                                <Button
                                    variant="ghost"
                                    className="tw:w-full tw:justify-start tw:text-start tw:wrap-anywhere"
                                    disabled={choice.disabled}
                                    onClick={() => {
                                        closeAndRestoreFocus()
                                        onClaim(choice.id)
                                    }}
                                >
                                    {choice.name}
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
