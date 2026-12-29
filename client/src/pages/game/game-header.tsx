import { useTranslation } from "react-i18next"
import { BsArrowLeft } from "react-icons/bs"
import { Link } from "react-router"
import StatusBadge from "../../components/status-badge"
import { GameMode, GameState } from "../../entities"
import RoomInvitation from "./room-invitation"

interface GameHeaderProps {
    gameId: string
    mode: GameMode
    state: GameState
    isParticipant: boolean
    isCreator: boolean
}

export default function GameHeader({
    gameId,
    mode,
    state,
    isParticipant,
    isCreator,
}: GameHeaderProps) {
    const { t } = useTranslation()
    const isOpen = state === GameState.Open
    const context = isCreator
        ? t("gameRoomHostContext")
        : isParticipant
          ? t("gameRoomParticipantContext")
          : t("gameRoomSpectatorContext")

    return (
        <header className="game-header">
            <Link
                className="game-header__back"
                to="/"
                aria-label={t("backToLobbyFromRoom", { room: gameId })}
            >
                <BsArrowLeft aria-hidden="true" />
                {t("backToLobby")}
            </Link>
            <div className="game-header__identity">
                <span className="game-header__eyebrow">{t("gameRoom")}</span>
                <h1>{t("gameRoomIdentity", { room: gameId })}</h1>
                <p>{context}</p>
            </div>
            <div className="game-header__badges" aria-label={t("roomStatus")}>
                <StatusBadge tone="neutral">
                    {t(`${mode.toLowerCase()}Game`)}
                </StatusBadge>
                <StatusBadge tone={isOpen ? "success" : "warm"}>
                    {isOpen ? t("open") : t("running")}
                </StatusBadge>
            </div>
            {isOpen && isParticipant && mode !== GameMode.Local && (
                <RoomInvitation key={gameId} gameId={gameId} />
            )}
        </header>
    )
}
