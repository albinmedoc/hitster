import type { CSSProperties } from "react"
import Button from "react-bootstrap/Button"
import { useTranslation } from "react-i18next"
import { BsDisc, BsPersonX, BsStarFill } from "react-icons/bs"
import type { Player } from "../../entities"
import HitsView from "./hits-view"

interface PlayerRosterProps {
    gameId: string
    players: Player[]
    currentUserId: string | null
    isCreator: boolean
    openedHitsPlayerId: string | null
    onShowHits: (playerId: string) => void
    onHideHits: () => void
    onKick: (playerId: string) => void
}

export default function PlayerRoster({
    gameId,
    players,
    currentUserId,
    isCreator,
    openedHitsPlayerId,
    onShowHits,
    onHideHits,
    onKick,
}: PlayerRosterProps) {
    const { t } = useTranslation()

    return (
        <section
            className="player-roster"
            aria-labelledby="player-roster-title"
        >
            <div className="player-roster__heading">
                <div>
                    <span className="game-section__eyebrow">
                        {t("roomRoster")}
                    </span>
                    <h2 id="player-roster-title">
                        {t("player", { count: 2 })}
                    </h2>
                </div>
                <span className="player-roster__count">{players.length}</span>
            </div>
            <div className="player-roster__list">
                {players.map((player) => (
                    <article
                        key={player.id}
                        className="player-card"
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
                                    {player.turn_player ? (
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
                                variant="outline-primary"
                                disabled={player.hits.length === 0}
                                aria-expanded={openedHitsPlayerId === player.id}
                                aria-label={t("viewHitsForPlayer", {
                                    player: player.name,
                                })}
                                onClick={() => onShowHits(player.id)}
                            >
                                <BsDisc aria-hidden="true" />
                                {t("viewHits")}
                            </Button>
                            {isCreator ? (
                                <Button
                                    variant="outline-danger"
                                    disabled={currentUserId === player.id}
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
                        <HitsView
                            show={openedHitsPlayerId === player.id}
                            onHide={onHideHits}
                            player={player}
                            gameId={gameId}
                        />
                    </article>
                ))}
            </div>
        </section>
    )
}
