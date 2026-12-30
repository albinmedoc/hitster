import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import type { Player } from "../../entities"
import { HitPlayer, type HitPlayerRef } from "./hit-player"

export default function HitsView({
    player,
    gameId,
}: {
    player: Player
    gameId: string
}) {
    const players = useRef(new Map<string, HitPlayerRef>())
    const { t } = useTranslation()

    return (
        <ol
            className="won-hits"
            id={`won-hits-${player.id}`}
            aria-label={t("hitsForPlayer", { player: player.name })}
        >
            {player.hits
                .toSorted((a, b) => a.year - b.year)
                .map((hit) => (
                    <li className="won-hit" key={hit.id}>
                        <div className="won-hit__details">
                            <strong>{hit.year}</strong>
                            <Link
                                className="tw:ui-focus tw:min-h-target tw:min-w-target"
                                to={`/hits/${hit.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {hit.title}
                            </Link>
                            <span>{hit.artist}</span>
                            {hit.belongs_to && (
                                <small>
                                    {t("belongsTo")}: {hit.belongs_to}
                                </small>
                            )}
                        </div>
                        <HitPlayer
                            src={`/api/games/${gameId}/hit/${hit.id}`}
                            autoplay={false}
                            duration={0}
                            sampleTitle={hit.title}
                            ref={(handle) => {
                                if (handle) players.current.set(hit.id, handle)
                                else players.current.delete(hit.id)
                            }}
                            onPlay={() => {
                                for (const [id, sample] of players.current) {
                                    if (id !== hit.id) sample.stop()
                                }
                            }}
                        />
                    </li>
                ))}
        </ol>
    )
}
