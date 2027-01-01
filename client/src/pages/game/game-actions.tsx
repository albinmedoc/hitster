import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import {
    BsBoxArrowInRight,
    BsGear,
    BsPerson,
    BsPersonPlus,
    BsPlayFill,
    BsStopFill,
} from "react-icons/bs"
import { Button } from "../../components/ui/controls"
import { GameMode, GameState } from "../../entities"
import type { GameRoomState } from "./game-state"

interface GameActionsProps {
    mode: GameMode
    state: GameState
    playerCount: number
    roomState: GameRoomState
    reconnecting?: boolean
    showPlayers: boolean
    playersButtonRef?: Ref<HTMLButtonElement>
    onOpenPlayers: () => void
    onJoinOrLeave: () => void
    onStartOrStop: () => void
    onOpenSettings: () => void
    onAddLocalPlayer: () => void
}

export default function GameActions({
    mode,
    state,
    playerCount,
    roomState,
    reconnecting = false,
    showPlayers,
    playersButtonRef,
    onOpenPlayers,
    onJoinOrLeave,
    onStartOrStop,
    onOpenSettings,
    onAddLocalPlayer,
}: GameActionsProps) {
    const { t } = useTranslation()
    const isOpen = state === GameState.Open
    const canStartOrStop =
        !reconnecting && (isOpen ? roomState.canStart : roomState.canStop)
    const startStopLabel = isOpen ? t("startGame") : t("stopGame")
    const startStopReason =
        mode !== GameMode.Solo && playerCount < 2
            ? t("startGameNotEnoughPlayers")
            : null
    const addPlayerReason = !isOpen ? t("addPlayerNotWaitingShort") : null

    return (
        <section className="game-actions" aria-label={t("gameActionsHeading")}>
            <div className="game-actions__buttons">
                <Button
                    ref={playersButtonRef}
                    variant="secondary"
                    aria-haspopup="dialog"
                    aria-expanded={showPlayers}
                    onClick={onOpenPlayers}
                >
                    <BsPerson aria-hidden="true" />
                    {t("playersButton", { total: playerCount })}
                </Button>
                {roomState.isParticipant ? (
                    <Button
                        variant="secondary"
                        onClick={onJoinOrLeave}
                        disabled={reconnecting}
                    >
                        {t("leaveGame")}
                    </Button>
                ) : mode !== GameMode.Solo ? (
                    <Button
                        disabled={reconnecting || !roomState.canJoin}
                        onClick={onJoinOrLeave}
                    >
                        <BsBoxArrowInRight aria-hidden="true" />
                        {t("joinGame")}
                    </Button>
                ) : null}

                {roomState.isCreator ? (
                    <div className="game-action-group">
                        <Button
                            variant={isOpen ? "primary" : "danger"}
                            disabled={!canStartOrStop}
                            onClick={onStartOrStop}
                            aria-describedby={
                                startStopReason
                                    ? "start-stop-requirement"
                                    : undefined
                            }
                        >
                            {isOpen ? (
                                <BsPlayFill aria-hidden="true" />
                            ) : (
                                <BsStopFill aria-hidden="true" />
                            )}
                            {startStopLabel}
                        </Button>
                        {startStopReason ? (
                            <small id="start-stop-requirement">
                                {startStopReason}
                            </small>
                        ) : null}
                    </div>
                ) : null}

                {roomState.isCreator && (
                    <Button
                        variant="secondary"
                        aria-haspopup="dialog"
                        disabled={reconnecting}
                        onClick={onOpenSettings}
                    >
                        <BsGear aria-hidden="true" />
                        {t("gameSettings")}
                    </Button>
                )}

                {mode === GameMode.Local && (
                    <div className="game-action-group">
                        <Button
                            variant="secondary"
                            disabled={
                                reconnecting || !roomState.canAddLocalPlayer
                            }
                            aria-haspopup="dialog"
                            aria-describedby={
                                addPlayerReason
                                    ? "add-player-requirement"
                                    : undefined
                            }
                            onClick={onAddLocalPlayer}
                        >
                            <BsPersonPlus aria-hidden="true" />
                            {t("addPlayer")}
                        </Button>
                        {addPlayerReason ? (
                            <small id="add-player-requirement">
                                {addPlayerReason}
                            </small>
                        ) : null}
                    </div>
                )}
            </div>
            {roomState.leaveRequiresConfirmation ? (
                <p className="game-actions__note">
                    {t("leaveGameConfirmationHint")}
                </p>
            ) : null}
        </section>
    )
}
