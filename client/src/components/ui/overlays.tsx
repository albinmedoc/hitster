import * as Radix from "@radix-ui/react-dialog"
import classNames from "classnames"
import { useRef, type ComponentPropsWithRef, type ReactNode } from "react"
import { IconButton } from "./controls"

export type DialogProps = {
    open: boolean
    onClose: () => void
    title: ReactNode
    description?: ReactNode
    /** Localized; omit to hide the header close button. */
    closeLabel?: string
    dismissOnEscape?: boolean
    dismissOnBackdrop?: boolean
    restoreFocus?: boolean
    /** Called before default autofocus; focus a descendant here to override it. */
    onOpen?: (panel: HTMLDivElement) => void
    /** Called after the panel is gone and the focus scope has been released. */
    onExit?: () => void
    titleHidden?: boolean
    className?: string
    bodyClassName?: string
    bodyRef?: ComponentPropsWithRef<"div">["ref"]
    bodyTabIndex?: number
    onFocus?: ComponentPropsWithRef<"div">["onFocus"]
    children?: ReactNode
    footer?: ReactNode
    size?: "sm" | "md" | "lg" | "xl"
}

export type DrawerProps = Omit<DialogProps, "size"> & {
    side?: "left" | "right"
}

type OverlaySessionProps = Omit<DialogProps, "open"> & {
    side?: DrawerProps["side"]
}

const dialogSizes = {
    sm: "tw:max-w-sm",
    md: "tw:max-w-lg",
    lg: "tw:max-w-2xl",
    xl: "tw:max-w-4xl",
}

// A fresh session for each opening keeps restoration isolated even when
// callers swap two dialogs in one render or unmount their owning component.
function OverlaySession({
    onClose,
    title,
    description,
    closeLabel,
    dismissOnEscape = true,
    dismissOnBackdrop = true,
    restoreFocus = true,
    onOpen,
    onExit,
    titleHidden,
    className,
    bodyClassName,
    bodyRef,
    bodyTabIndex,
    onFocus,
    children,
    footer,
    size = "md",
    side,
}: OverlaySessionProps) {
    const priorFocus = useRef<HTMLElement | null>(null)
    const opened = useRef(false)
    const backdrop = useRef<HTMLDivElement>(null)
    const panel = useRef<HTMLDivElement>(null)

    return (
        <Radix.Root
            open
            onOpenChange={(open) => {
                if (!open) onClose()
            }}
        >
            <Radix.Portal>
                <Radix.Overlay
                    ref={backdrop}
                    data-ui-backdrop=""
                    className="tw:fixed tw:inset-0 tw:z-[1100] tw:bg-backdrop"
                />
                <Radix.Content
                    ref={panel}
                    data-ui-overlay={side ? "drawer" : "dialog"}
                    aria-modal="true"
                    {...(description == null
                        ? { "aria-describedby": undefined }
                        : {})}
                    className={classNames(
                        "tw:fixed tw:z-[1101] tw:flex tw:min-w-0 tw:flex-col tw:overflow-hidden tw:border tw:border-solid tw:border-line tw:bg-surface tw:text-ink tw:shadow-panel",
                        side
                            ? [
                                  "tw:inset-y-0 tw:w-full tw:max-w-sm",
                                  side === "left" ? "tw:left-0" : "tw:right-0",
                              ]
                            : [
                                  "tw:top-1/2 tw:left-1/2 tw:max-h-[calc(100dvh_-_1.5rem)] tw:w-[calc(100%_-_1.5rem)] tw:-translate-1/2 tw:rounded-panel",
                                  dialogSizes[size],
                              ],
                        className,
                    )}
                    onFocus={onFocus}
                    onEscapeKeyDown={(event) => {
                        if (!dismissOnEscape) event.preventDefault()
                    }}
                    onPointerDownOutside={(event) => {
                        if (
                            !dismissOnBackdrop ||
                            event.target !== backdrop.current
                        )
                            event.preventDefault()
                    }}
                    onOpenAutoFocus={(event) => {
                        const active = document.activeElement
                        if (!opened.current && panel.current) {
                            opened.current = true
                            if (active instanceof HTMLElement)
                                priorFocus.current = active
                            onOpen?.(panel.current)
                        }
                        if (panel.current?.contains(document.activeElement))
                            event.preventDefault()
                    }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault()
                        // Radix removes the focus scope just after this event.
                        queueMicrotask(() => {
                            if (panel.current?.isConnected) return
                            if (
                                restoreFocus &&
                                priorFocus.current?.isConnected &&
                                document.activeElement === document.body
                            ) {
                                priorFocus.current.focus({
                                    preventScroll: true,
                                })
                            }
                            onExit?.()
                        })
                    }}
                >
                    <header className="tw:flex tw:shrink-0 tw:items-start tw:justify-between tw:gap-3 tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-4 tw:py-3 tw:sm:px-6">
                        <div className="tw:min-w-0 tw:self-center">
                            <Radix.Title
                                className={
                                    titleHidden
                                        ? "tw:sr-only"
                                        : "tw:m-0! tw:text-xl! tw:leading-tight! tw:font-semibold! tw:wrap-anywhere"
                                }
                            >
                                {title}
                            </Radix.Title>
                            {description != null && (
                                <Radix.Description className="tw:mt-1! tw:mb-0! tw:text-sm tw:text-muted">
                                    {description}
                                </Radix.Description>
                            )}
                        </div>
                        {closeLabel && (
                            <Radix.Close asChild>
                                <IconButton
                                    aria-label={closeLabel}
                                    className="tw:shrink-0"
                                >
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 24 24"
                                        className="tw:size-5"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.75"
                                        strokeLinecap="round"
                                    >
                                        <path d="m6 6 12 12M18 6 6 18" />
                                    </svg>
                                </IconButton>
                            </Radix.Close>
                        )}
                    </header>
                    <div
                        ref={bodyRef}
                        tabIndex={bodyTabIndex}
                        className={classNames(
                            "tw:min-h-0 tw:min-w-0 tw:flex-1 tw:overflow-y-auto tw:overscroll-contain tw:px-4 tw:py-4 tw:sm:px-6",
                            bodyClassName,
                        )}
                    >
                        {children}
                    </div>
                    {footer != null && (
                        <footer className="tw:flex tw:shrink-0 tw:flex-wrap tw:justify-end tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:px-4 tw:py-3 tw:sm:px-6">
                            {footer}
                        </footer>
                    )}
                </Radix.Content>
            </Radix.Portal>
        </Radix.Root>
    )
}

export function Dialog({ open, ...props }: DialogProps) {
    return open ? <OverlaySession {...props} /> : null
}

export function Drawer({ open, side = "right", ...props }: DrawerProps) {
    return open ? <OverlaySession {...props} side={side} /> : null
}
