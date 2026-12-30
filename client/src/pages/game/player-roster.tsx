import type { CSSProperties } from "react"
import { useTranslation } from "react-i18next"
import { BsDisc, BsPersonX, BsStarFill } from "react-icons/bs"
import { Button } from "../../components/ui/controls"
import type { Player } from "../../entities"
import HitsView from "./hits-view"

interface PlayerRosterProps {
    gameId: string
    players: Player[]
    currentUserId: string | null
    isCreator: boolean
    showTurn?: boolean
    openedHitsPlayerId: string | null
    onShowHits: (playerId: string) => void
    onHideHits: () => void
    mutationsDisabled?: boolean
    onKick: (playerId: string) => void
}

export default function PlayerRoster({
    gameId,
    players,
    currentUserId,
    isCreator,
    showTurn = true,
    openedHitsPlayerId,
    onShowHits,
    onHideHits,
    onKick,
    mutationsDisabled = false,
}: PlayerRosterProps) {
    const { t } = useTranslation()

    return (
        <div className="player-roster__list">
            {players.map((player) => (
                <article
                    key={player.id}
                    className="player-card tw:ui-focus"
                    tabIndex={-1}
                    data-player-id={player.id}
                    aria-label={t("playerCardLabel", {
                        player: player.name,
                    })}
                    style={
                        {
                            "--player-color": `hsl(${[...player.id].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 360} 62% 48%)`,
                        } as CSSProperties
                    }
                >
                    <div className="player-card__identity">
                        <span
                            className="player-card__color"
                            aria-hidden="true"
                        />
                        <div>
                            <h3>{player.name}</h3>
                            <div className="player-card__context">
                                {player.creator ? (
                                    <span>
                                        <BsStarFill aria-hidden="true" />
                                        {t("host")}
                                    </span>
                                ) : null}
                                {showTurn && player.turn_player ? (
                                    <span>{t("currentTurn")}</span>
                                ) : null}
                            </div>
                        </div>
                    </div>
                    <dl className="player-card__stats">
                        <div>
                            <dt>{t("hit", { count: 2 })}</dt>
                            <dd>
                                {player.hits.length}{" "}
                                {t("hit", { count: player.hits.length })}
                            </dd>
                        </div>
                        <div>
                            <dt>{t("token", { count: 2 })}</dt>
                            <dd>
                                {player.tokens}{" "}
                                {t("token", { count: player.tokens })}
                            </dd>
                        </div>
                    </dl>
                    <div className="player-card__actions">
                        <Button
                            variant="secondary"
                            disabled={player.hits.length === 0}
                            aria-expanded={openedHitsPlayerId === player.id}
                            aria-controls={
                                openedHitsPlayerId === player.id
                                    ? `won-hits-${player.id}`
                                    : undefined
                            }
                            aria-label={t("viewHitsForPlayer", {
                                player: player.name,
                            })}
                            onClick={() =>
                                openedHitsPlayerId === player.id
                                    ? onHideHits()
                                    : onShowHits(player.id)
                            }
                        >
                            <BsDisc aria-hidden="true" />
                            {t("viewHits")}
                        </Button>
                        {isCreator ? (
                            <Button
                                variant="danger"
                                disabled={
                                    mutationsDisabled ||
                                    currentUserId === player.id
                                }
                                aria-label={t("kickPlayer", {
                                    player: player.name,
                                })}
                                onClick={() => onKick(player.id)}
                            >
                                <BsPersonX aria-hidden="true" />
                                {t("kick")}
                            </Button>
                        ) : null}
                    </div>
                    {openedHitsPlayerId === player.id &&
                    player.hits.length > 0 ? (
                        <HitsView player={player} gameId={gameId} />
                    ) : null}
                </article>
            ))}
        </div>
    )
}
