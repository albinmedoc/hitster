import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type RoundPanelProps = {
    status: ReactNode
    playback: ReactNode
    timeline: ReactNode
    actions: ReactNode
}

export default function RoundPanel({
    status,
    playback,
    timeline,
    actions,
}: RoundPanelProps) {
    const { t } = useTranslation()

    return (
        <section className="round-panel" aria-label={t("activeRound")}>
            <header className="round-panel__status">
                <span className="game-section__eyebrow">
                    {t("currentTurn")}
                </span>
                <h2 id="round-panel-title">
                    <span role="status" aria-live="polite" aria-atomic="true">
                        {status}
                    </span>
                </h2>
            </header>
            <div
                className="round-panel__playback"
                role="group"
                aria-label={t("nowPlaying")}
            >
                {playback}
            </div>
            <div
                className="round-panel__timeline"
                role="group"
                aria-label={t("timeline")}
            >
                {timeline}
            </div>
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
