import { detect } from "detect-browser"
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
    startPending?: boolean
    reconnecting?: boolean
    showPlayers: boolean
    playersButtonRef?: Ref<HTMLButtonElement>
    onOpenPlayers: (opener: HTMLButtonElement) => void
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
    startPending = false,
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
        !reconnecting &&
        (isOpen ? roomState.canStart && !startPending : roomState.canStop)
    const startStopShortcut = isOpen
        ? t("startGameShortcut")
        : t("stopGameShortcut")
    const startStopLabel = isOpen ? t("startGame") : t("stopGame")
    const startStopReason =
        playerCount < 2 ? t("startGameNotEnoughPlayers") : null
    const addPlayerReason = !isOpen ? t("addPlayerNotWaitingShort") : null

    return (
        <section className="game-actions" aria-label={t("gameActionsHeading")}>
            <div className="game-actions__buttons">
                <Button
                    ref={playersButtonRef}
                    variant="secondary"
                    aria-haspopup="dialog"
                    aria-expanded={showPlayers}
                    onClick={(event) => onOpenPlayers(event.currentTarget)}
                >
                    <BsPerson aria-hidden="true" />
                    {t("playersButton", { total: playerCount })}
                </Button>
                {roomState.isParticipant ? (
                    <Button
                        variant="secondary"
                        onClick={onJoinOrLeave}
                        disabled={reconnecting}
                        aria-keyshortcuts={
                            reconnecting ? undefined : t("leaveGameShortcut")
                        }
                    >
                        {t("leaveGame")}
                    </Button>
                ) : (
                    <Button
                        disabled={reconnecting || !roomState.canJoin}
                        onClick={onJoinOrLeave}
                        aria-keyshortcuts={
                            !reconnecting && roomState.canJoin
                                ? t("joinGameShortcut")
                                : undefined
                        }
                    >
                        <BsBoxArrowInRight aria-hidden="true" />
                        {t("joinGame")}
                    </Button>
                )}

                {roomState.isCreator ? (
                    <div className="game-action-group">
                        <Button
                            variant={isOpen ? "primary" : "danger"}
                            disabled={!canStartOrStop}
                            onClick={onStartOrStop}
                            aria-keyshortcuts={
                                canStartOrStop ? startStopShortcut : undefined
                            }
                            aria-label={
                                detect()?.name === "firefox" && canStartOrStop
                                    ? `${startStopShortcut} ${startStopLabel}`
                                    : undefined
                            }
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
                        <small
                            aria-live="polite"
                            aria-atomic="true"
                            className={
                                isOpen && startPending
                                    ? undefined
                                    : "tw:sr-only"
                            }
                        >
                            {isOpen && startPending ? t("startingGame") : ""}
                        </small>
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
                        aria-keyshortcuts={
                            reconnecting ? undefined : t("gameSettingsShortcut")
                        }
                        aria-label={
                            detect()?.name === "firefox"
                                ? `${t("gameSettingsShortcut")} ${t("gameSettings")}`
                                : undefined
                        }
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
