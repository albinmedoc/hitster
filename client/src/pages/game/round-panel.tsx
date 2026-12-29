import { useLayoutEffect, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type RoundPanelProps = {
    status: ReactNode
    nextAction?: string
    hasTurn: boolean
    playback: ReactNode
    move: ReactNode
    actions: ReactNode
}

export default function RoundPanel({
    status,
    nextAction,
    hasTurn,
    playback,
    move,
    actions,
}: RoundPanelProps) {
    const { t } = useTranslation()
    const heading = useRef<HTMLHeadingElement>(null)
    const focusedControl = useRef<EventTarget & HTMLElement>(null)

    useLayoutEffect(() => {
        // An SSE update can remove the focused choice or confirmation button.
        // Only recover lost focus; never pull it away from another control.
        const previous = focusedControl.current
        if (previous && !previous.isConnected) {
            focusedControl.current = null
            if (document.activeElement === document.body)
                heading.current?.focus()
        }
    })

    return (
        <section
            className="round-panel"
            aria-label={t("activeRound")}
            onFocus={(event) => {
                focusedControl.current = event.target
            }}
            onBlur={(event) => {
                if (event.relatedTarget) focusedControl.current = null
            }}
        >
            <header className="round-panel__status">
                {hasTurn && (
                    <span className="game-section__eyebrow">
                        {t("currentTurn")}
                    </span>
                )}
                <div role="status" aria-live="polite" aria-atomic="true">
                    <h2 id="round-panel-title" ref={heading} tabIndex={-1}>
                        {status}
                    </h2>
                    {nextAction && (
                        <p className="round-panel__next-action">{nextAction}</p>
                    )}
                </div>
            </header>
            <div
                className="round-panel__playback"
                role="group"
                aria-label={t("nowPlaying")}
            >
                {playback}
            </div>
            {move}
            <div
                className="round-panel__actions"
                role="group"
                aria-label={t("roundActions")}
            >
                {actions}
            </div>
        </section>
    )
}
