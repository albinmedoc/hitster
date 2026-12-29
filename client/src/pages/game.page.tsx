import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import deepcopy from "deep-copy"
import { detect } from "detect-browser"
import { useCallback, useEffect, useMemo, useRef } from "react"
import Button from "react-bootstrap/Button"
import ButtonGroup from "react-bootstrap/ButtonGroup"
import Dropdown from "react-bootstrap/Dropdown"
import DropdownButton from "react-bootstrap/DropdownButton"
import { Trans, useTranslation } from "react-i18next"
import { Link, useLoaderData, useNavigate } from "react-router"
import { titleCase } from "title-case"
import { useImmer } from "use-immer"
import PageShell from "../components/page-shell"
import { useContext } from "../context"
import {
    Game as GameEntity,
    GameEvent,
    GameMode,
    GameState,
    Hit,
    Player,
    PlayerState,
} from "../entities"
import {
    ClaimedHitData,
    Events,
    GameEndedData,
    GameStartedData,
    GuessedData,
    HitRevealedData,
    JoinedGameData,
    LeftGameData,
    ScoredData,
    SkippedHitData,
    TokenReceivedData,
} from "../events"
import FA from "../focus-anchor"
import { useModalShown } from "../hooks"
import PlayerNameModal from "../modals/player-name"
import ReportHitIssueModal from "../modals/report-hit-issue"
import GameService from "../services/games.service"
import { getErrorMessage } from "../utils"
import AddLocalPlayerScreen from "./game/add-local-player"
import GameEndScreen from "./game/end-screen"
import GameActions from "./game/game-actions"
import GameHeader from "./game/game-header"
import { deriveGameRoomState, deriveGameRoundState } from "./game/game-state"
import { HitPlayer } from "./game/hit-player"
import LeaveGameQuestion from "./game/leave-game-question"
import PlayersModal, { type PlayerFocusRequest } from "./game/players-modal"
import RoundPanel from "./game/round-panel"
import GameSettings from "./game/settings"
import SlotSelector from "./game/slot-selector"

export default function Game() {
    const gameService = useMemo(() => new GameService(), [])
    const { user, showError } = useContext()
    const [game, setGame] = useImmer(useLoaderData() as GameEntity)
    const [hitSrc, setHitSrc] = useImmer("")
    const [showPlayers, setShowPlayers] = useImmer(false)
    const playersButton = useRef<HTMLButtonElement>(null)
    const playersOpener = useRef<HTMLElement | null>(null)
    const [playerFocusRequest, setPlayerFocusRequest] =
        useImmer<PlayerFocusRequest | null>(null)
    const [gameResult, setGameResult] = useImmer<GameEndedData | null>(null)
    const rematchRequest = useRef<{ dismissed: boolean } | null>(null)
    const [rematchPending, setRematchPending] = useImmer(false)
    const [rematchError, setRematchError] = useImmer<string | null>(null)
    const [showSettings, setShowSettings] = useImmer<boolean>(false)
    const [showAddPlayer, setShowAddPlayer] = useImmer(false)
    const [showReportIssueModal, setShowReportIssueModal] = useImmer(false)
    const navigate = useNavigate()
    const { t } = useTranslation()
    const modalShown = useModalShown()
    const otherModalShown = useModalShown(".game-end-screen")
    const [showLeaveGameQuestion, setShowLeaveGameQuestion] = useImmer(false)
    const [showJoin, setShowJoin] = useImmer(false)
    const roomState = useMemo(
        () => deriveGameRoomState(game, user?.id),
        [game, user?.id],
    )

    if (showJoin && !roomState.canJoin) setShowJoin(false)
    if (showSettings && !roomState.isCreator) setShowSettings(false)
    if (
        showReportIssueModal &&
        (game.hit === null || game.state === GameState.Open)
    )
        setShowReportIssueModal(false)

    const roomOverlayOpen =
        showPlayers ||
        showJoin ||
        showSettings ||
        showAddPlayer ||
        showReportIssueModal ||
        showLeaveGameQuestion
    const showGameEnd =
        gameResult !== null && !roomOverlayOpen && !otherModalShown
    const backgroundBlocked = roomOverlayOpen || showGameEnd || modalShown
    const openPlayers = useCallback(
        (opener: Element | null) => {
            if (showPlayers) return
            playersOpener.current =
                opener instanceof HTMLElement ? opener : playersButton.current
            setShowPlayers(true)
        },
        [showPlayers, setShowPlayers],
    )
    const focusPlayerStats = useCallback(
        (playerId: string) => {
            openPlayers(document.activeElement)
            setPlayerFocusRequest({ playerId })
        },
        [openPlayers, setPlayerFocusRequest],
    )

    useEffect(() => {
        if (showPlayers || !playersOpener.current) return
        const opener = playersOpener.current
        playersOpener.current = null
        // Players has no exit animation. Wait for its unmount/focus-trap cleanup,
        // and only restore lost focus, never focus another control has acquired.
        if (document.activeElement !== document.body) return
        if (opener.isConnected) opener.focus()
        if (document.activeElement === document.body)
            playersButton.current?.focus()
    }, [showPlayers])

    const joinOrLeaveGame = useCallback(async () => {
        if (game.players.some((p) => p.id === user?.id))
            if (game.state === "Open") await gameService.leave(game.id)
            else setShowLeaveGameQuestion(true)
        else if (roomState.canJoin) setShowJoin(true)
    }, [
        game.id,
        game.players,
        game.state,
        gameService,
        roomState.canJoin,
        setShowJoin,
        setShowLeaveGameQuestion,
        user,
    ])

    const startGame = useCallback(
        async (fromResults = false) => {
            if (!roomState.canStart || rematchRequest.current) return

            const request = fromResults ? { dismissed: false } : null
            if (request) {
                rematchRequest.current = request
                setRematchPending(true)
                setRematchError(null)
            }

            try {
                // A successful rematch stays pending until SSE starts the round.
                await gameService.start(game.id)
            } catch (error) {
                if (request) {
                    // A late failure cannot affect the next round's results.
                    if (rematchRequest.current !== request) return
                    rematchRequest.current = null
                    setRematchPending(false)
                    if (!request.dismissed) {
                        setRematchError(getErrorMessage(error))
                        return
                    }
                }
                showError(getErrorMessage(error))
            }
        },
        [
            game.id,
            gameService,
            roomState.canStart,
            setRematchError,
            setRematchPending,
            showError,
        ],
    )

    const startOrStopGame = useCallback(
        () =>
            game.state === GameState.Open
                ? startGame()
                : gameService.stop(game.id),
        [game.id, game.state, gameService, startGame],
    )

    const dismissResults = () => {
        if (rematchRequest.current) rematchRequest.current.dismissed = true
        setGameResult(null)
        setRematchError(null)
    }

    const canSkip = useCallback(() => {
        return (
            user !== null &&
            ((game.mode === GameMode.Local &&
                game.players.find((p) => p.turn_player)?.state ===
                    PlayerState.Guessing) ||
                (game.mode !== GameMode.Local &&
                    game.players.find((p) => p.id === user.id)?.state ===
                        PlayerState.Guessing)) &&
            (game.players.find((p) => p.turn_player)?.tokens ?? 0) > 0
        )
    }, [game.mode, game.players, user])

    const canClaim = (p?: Player) => {
        return p && p.tokens >= 3
    }

    const reportActionError = useCallback(
        (error: unknown) => showError(getErrorMessage(error)),
        [showError],
    )

    const skipHit = useCallback(
        () =>
            gameService
                .skip(
                    game.id,
                    game.mode === GameMode.Local
                        ? game.players.find((p) => p.turn_player)?.id
                        : undefined,
                )
                .catch(reportActionError),
        [game.id, game.mode, game.players, gameService, reportActionError],
    )

    const claimHit = (playerId?: string) =>
        gameService.claim(game.id, playerId).catch(reportActionError)

    const canStartOrStopGame = useCallback((): boolean => {
        return game.state === GameState.Open
            ? roomState.canStart && !rematchPending
            : roomState.canStop
    }, [game.state, rematchPending, roomState.canStart, roomState.canStop])

    useEffect(() => {
        const eventSource = new EventSource(`/api/games/${game.id}/events`)

        eventSource.addEventListener("change_state", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))

            if (ge.state === GameState.Guessing) {
                rematchRequest.current = null
                setRematchPending(false)
                setRematchError(null)
                setGameResult(null)
                setHitSrc(`/api/games/${game.id}/hit?key=${Math.random()}`)
            } else if (ge.state === GameState.Open) {
                setHitSrc("")
            } else if (ge.state === GameState.Confirming) {
                EventManager.publish(Events.scored, {
                    winner: ge.last_scored?.id ?? null,
                    players: deepcopy(ge.players ?? []),
                    game_mode: game.mode,
                } satisfies ScoredData)
            }

            if (ge.hit)
                EventManager.publish(Events.hitRevealed, {
                    hit: ge.hit,
                    player: ge.last_scored ?? null,
                } satisfies HitRevealedData)

            setGame((g) => {
                if (ge.state === GameState.Open && g.state !== GameState.Open) {
                    // The Open payload resets the lobby roster. Preserve the active
                    // scores, using the winner's payload for their final move.
                    const finalGame = deepcopy(g)
                    const winner = ge.winner ?? null
                    if (winner)
                        finalGame.players = finalGame.players.map((p) =>
                            p.id === winner.id ? winner : p,
                        )
                    EventManager.publish(Events.gameEnded, {
                        game: finalGame,
                        winner,
                    } satisfies GameEndedData)
                } else if (ge.state === GameState.Guessing) {
                    if (g.state === GameState.Open) {
                        EventManager.publish(Events.gameStarted, {
                            game_id: g.id,
                        } satisfies GameStartedData)
                    } else if (g.state === GameState.Confirming) {
                        const turn_player = g.players.find((p) => p.turn_player)

                        if (
                            turn_player?.tokens !==
                            (ge.players ?? []).find(
                                (p) => p.id === turn_player?.id,
                            )?.tokens
                        ) {
                            EventManager.publish(Events.tokenReceived, {
                                player: turn_player as Player,
                                game_mode: g.mode,
                            } satisfies TokenReceivedData)
                        }
                    }
                }

                g.last_scored = ge.last_scored ?? null
                g.state = ge.state as GameState
                g.hit = ge.hit ?? null

                if (ge.players !== undefined) g.players = ge.players
            })
        })

        eventSource.addEventListener("join", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.joinedGame, {
                player: (ge.players as Player[])[0],
            } satisfies JoinedGameData)
            setGame((g) => {
                g.players.push((ge.players as Player[])[0])
            })
        })

        eventSource.addEventListener("leave", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            const player = ge.players?.[0]
            if (!player) return
            EventManager.publish(Events.leftGame, {
                player,
            } satisfies LeftGameData)
            setGame((g) => {
                const index = g.players.findIndex((p) => p.id === player.id)
                if (index === -1) return
                g.players.splice(index, 1)

                if (g.players.filter((p) => !p.virtual).length === 0)
                    navigate("/")
            })
        })

        eventSource.addEventListener("guess", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            setGame((g) => {
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    g.players[idx] = pe
                })
            })

            if (ge.players !== undefined) {
                EventManager.publish(Events.guessed, {
                    player: ge.players[0],
                } satisfies GuessedData)
            }
        })

        eventSource.addEventListener("skip", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.skippedHit, {
                player: (ge.players as Player[])[0],
                hit: ge.hit as Hit,
            } satisfies SkippedHitData)
            setGame((g) => {
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    g.players[idx] = pe
                })
            })

            setHitSrc(`/api/games/${game.id}/hit?key=${Math.random()}`)
        })

        eventSource.addEventListener("claim", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.claimedHit, {
                player: (ge.players as Player[])[0],
                hit: ge.hit as Hit,
                game_mode: game.mode,
            } satisfies ClaimedHitData)
            setGame((g) => {
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    g.players[idx] = pe
                })
            })
        })

        eventSource.addEventListener("update", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            setGame((g) => {
                if (ge.settings !== undefined) {
                    g.hit_duration = ge.settings.hit_duration ?? g.hit_duration
                    g.start_tokens = ge.settings.start_tokens ?? g.start_tokens
                    g.goal = ge.settings.goal ?? g.goal
                    g.packs = ge.settings.packs ?? g.packs
                }
            })
        })

        const unsubscribeGameEnded = EventManager.subscribe(
            Events.gameEnded,
            (e: GameEndedData) => {
                setGameResult((pending) => pending ?? e)
            },
        )

        if (game.state !== GameState.Open)
            setHitSrc(`/api/games/${game.id}/hit?key=${Math.random()}`)

        return () => {
            rematchRequest.current = null
            eventSource.close()
            unsubscribeGameEnded()
        }

        // this is by way no good practice, please don't do this at home kids
        // we're waiting for useEffectEvent to become stable
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        navigate,
        setGame,
        setGameResult,
        setHitSrc,
        setRematchError,
        setRematchPending,
    ])

    // register keystrokes
    useEffect(() => {
        const handleJoinGame = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                void joinOrLeaveGame()
            },
        }
        const handleLeaveGame = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                void joinOrLeaveGame()
            },
        }
        const handleStartOrStopGame = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (canStartOrStopGame()) startOrStopGame()
            },
        }
        const handleShowSettings = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (roomState.isCreator) setShowSettings(true)
            },
        }
        const handleSkipHit = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (canSkip()) skipHit()
            },
        }

        if (!backgroundBlocked) {
            if (game.players.some((p) => p.id === user?.id))
                bindKeyCombo("alt + shift + q", handleLeaveGame)
            else if (roomState.canJoin)
                bindKeyCombo("alt + shift + j", handleJoinGame)

            bindKeyCombo("alt + shift + s", handleStartOrStopGame)
            bindKeyCombo("alt + shift + i", handleSkipHit)
            if (roomState.isCreator)
                bindKeyCombo("alt + shift + e", handleShowSettings)
        }

        return () => {
            unbindKeyCombo("alt + shift + j", handleJoinGame)
            unbindKeyCombo("alt + shift + q", handleLeaveGame)
            unbindKeyCombo("alt + shift + e", handleShowSettings)
            unbindKeyCombo("alt + shift + s", handleStartOrStopGame)
            unbindKeyCombo("alt + shift + i", handleSkipHit)
        }
    }, [
        canSkip,
        canStartOrStopGame,
        game.state,
        game.players,
        joinOrLeaveGame,
        backgroundBlocked,
        roomState.canJoin,
        roomState.isCreator,
        setShowSettings,
        skipHit,
        startOrStopGame,
        user,
    ])

    const round = deriveGameRoundState(game, user?.id)
    const { turnPlayer } = round
    const confirmer = game.players.find(
        (p) => p.state === PlayerState.Confirming,
    )
    let roundStatus = t("gameNotStarted")
    if (game.state !== GameState.Open) {
        if (!turnPlayer) roundStatus = t("waitingForMove")
        else {
            const player = turnPlayer.name
            if (
                game.state === GameState.Guessing &&
                turnPlayer.state === PlayerState.Guessing
            )
                roundStatus = t("roundStatusGuessing", { player })
            else if (
                game.state === GameState.Intercepting &&
                game.players.some((p) => p.state === PlayerState.Intercepting)
            )
                roundStatus = t("roundStatusIntercepting", { player })
            else if (game.state === GameState.Confirming && confirmer)
                roundStatus = t("roundStatusConfirming", {
                    player,
                    confirmer: confirmer.name,
                })
            else roundStatus = t("roundStatusWaiting", { player })
        }
    }

    return (
        <>
            <Helmet>
                <title>
                    {game.id.toString() +
                        " - " +
                        t("game", { count: 1 }) +
                        " - Hitster"}
                </title>
            </Helmet>
            <PageShell>
                <div
                    className="game-page"
                    onClickCapture={(event) => {
                        if (
                            backgroundBlocked &&
                            event.currentTarget.contains(event.target as Node)
                        ) {
                            event.preventDefault()
                            event.stopPropagation()
                        }
                    }}
                >
                    <FA>
                        <GameHeader
                            gameId={game.id}
                            mode={game.mode}
                            state={game.state}
                            isParticipant={roomState.isParticipant}
                            isCreator={roomState.isCreator}
                        />
                    </FA>
                    <div className="game-page__overview">
                        <GameActions
                            mode={game.mode}
                            state={game.state}
                            playerCount={game.players.length}
                            roomState={{
                                ...roomState,
                                canStart: roomState.canStart && !rematchPending,
                            }}
                            showPlayers={showPlayers}
                            playersButtonRef={playersButton}
                            onOpenPlayers={openPlayers}
                            onJoinOrLeave={() => void joinOrLeaveGame()}
                            onStartOrStop={() => void startOrStopGame()}
                            onOpenSettings={() => setShowSettings(true)}
                            onAddLocalPlayer={() => setShowAddPlayer(true)}
                        />
                    </div>
                    {showPlayers && (
                        <PlayersModal
                            gameId={game.id}
                            players={game.players}
                            currentUserId={user?.id ?? null}
                            isCreator={roomState.isCreator}
                            hasActiveTurn={game.state !== GameState.Open}
                            focusRequest={playerFocusRequest}
                            onHide={() => {
                                setShowPlayers(false)
                                setPlayerFocusRequest(null)
                            }}
                            onKick={(playerId) =>
                                void gameService.kickPlayer(game.id, playerId)
                            }
                        />
                    )}

                    {showJoin && roomState.canJoin && (
                        <PlayerNameModal
                            title={t("joinGame")}
                            action={t("joinGame")}
                            onHide={() => setShowJoin(false)}
                            onSubmit={(name) => gameService.join(game.id, name)}
                        />
                    )}
                    <LeaveGameQuestion
                        show={showLeaveGameQuestion}
                        onHide={(yes: boolean) => {
                            if (yes && roomState.canLeave)
                                void (async () =>
                                    await gameService.leave(game.id))()
                            setShowLeaveGameQuestion(false)
                        }}
                    />
                    <GameSettings
                        show={showSettings && roomState.isCreator}
                        game={game}
                        editable={roomState.canEdit}
                        onHide={() => setShowSettings(false)}
                    />
                    {showAddPlayer ? (
                        <AddLocalPlayerScreen
                            show={showAddPlayer}
                            onHide={() => setShowAddPlayer(false)}
                            game={game}
                        />
                    ) : null}

                    <RoundPanel
                        status={roundStatus}
                        hasTurn={game.state !== GameState.Open && !!turnPlayer}
                        playback={
                            <>
                                <h3 className="now-playing__heading">
                                    {t("hitHeading")}
                                </h3>
                                <p>
                                    {game.state === GameState.Open ? (
                                        t("hitNoGameRunning")
                                    ) : game.hit === null ? (
                                        t("hitUnknown")
                                    ) : game.hit?.belongs_to === "" ? (
                                        <Trans
                                            i18nKey="hitRevealed"
                                            values={{
                                                title: game.hit.title,
                                                artist: game.hit.artist,
                                                year: game.hit.year,
                                                player: titleCase(
                                                    game.last_scored?.name ??
                                                        t("noone"),
                                                ),
                                            }}
                                            components={[
                                                <b />,
                                                <Link
                                                    to={`/hits/${game.hit.id}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <b />
                                                </Link>,
                                                <b />,
                                                <b />,
                                            ]}
                                            shouldUnescape={true}
                                            tOptions={{
                                                interpolation: {
                                                    escapeValue: true,
                                                },
                                            }}
                                        />
                                    ) : (
                                        <Trans
                                            i18nKey="hitRevealedBelonging"
                                            values={{
                                                title: game.hit.title,
                                                artist: game.hit.artist,
                                                year: game.hit.year,
                                                belongs_to: game.hit.belongs_to,
                                                player: titleCase(
                                                    game.last_scored?.name ??
                                                        t("noone"),
                                                ),
                                            }}
                                            components={[
                                                <b />,
                                                <Link
                                                    to={`/hits/${game.hit.id}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    <b />
                                                </Link>,
                                                <b />,
                                                <b />,
                                                <b />,
                                            ]}
                                            shouldUnescape={true}
                                            tOptions={{
                                                interpolation: {
                                                    escapeValue: true,
                                                },
                                            }}
                                        />
                                    )}
                                </p>
                                <HitPlayer
                                    src={hitSrc}
                                    duration={
                                        game.state === GameState.Confirming
                                            ? 0
                                            : game.hit_duration
                                    }
                                    shortcut={t("playOrStopHitShortcut")}
                                    hit={game.hit}
                                />
                            </>
                        }
                        move={
                            <SlotSelector
                                key={`${game.state}:${turnPlayer?.id ?? ""}:${round.action}:${round.actionPlayer?.id ?? ""}`}
                                game={game}
                                round={round}
                                backgroundBlocked={backgroundBlocked}
                                playersModalOpen={showPlayers}
                                onReadPlayerStats={focusPlayerStats}
                                onActionError={reportActionError}
                            />
                        }
                        actions={
                            <div className="round-actions">
                                {user?.permissions.write_issues &&
                                game.state !== GameState.Open &&
                                game.hit !== null ? (
                                    <>
                                        <Button
                                            onClick={() =>
                                                setShowReportIssueModal(true)
                                            }
                                        >
                                            {t("reportIssue")}
                                        </Button>
                                        <ReportHitIssueModal
                                            show={showReportIssueModal}
                                            hitId={game.hit.id}
                                            onHide={() =>
                                                setShowReportIssueModal(false)
                                            }
                                        />
                                    </>
                                ) : null}
                                <Button
                                    className="me-2"
                                    disabled={!canSkip()}
                                    aria-keyshortcuts={
                                        canSkip() ? t("skipHitShortcut") : ""
                                    }
                                    aria-label={
                                        detect()?.name === "firefox"
                                            ? canSkip()
                                                ? `${t("skipHitShortcut")} ${t("skipHit")}`
                                                : ""
                                            : ""
                                    }
                                    onClick={skipHit}
                                >
                                    {canSkip()
                                        ? t("skipHit")
                                        : game.players.find(
                                                (p) => p.id === user?.id,
                                            )?.state === PlayerState.Guessing
                                          ? t("skipHitNotGuessing")
                                          : game.players.find(
                                                  (p) => p.id === user?.id,
                                              )?.tokens === 0
                                            ? t("skipHitNoToken")
                                            : t("cannotSkipHit")}
                                </Button>
                                {game.mode !== GameMode.Local ? (
                                    <Button
                                        className="me-2"
                                        disabled={
                                            !canClaim(
                                                game.players.find(
                                                    (p) => p.id === user?.id,
                                                ),
                                            )
                                        }
                                        onClick={() => claimHit()}
                                    >
                                        {canClaim(
                                            game.players.find(
                                                (p) => p.id === user?.id,
                                            ),
                                        )
                                            ? t("claimHit")
                                            : (game.players.find(
                                                    (p) => p.id === user?.id,
                                                )?.tokens ?? 0) < 3
                                              ? t("claimHitNoToken")
                                              : t("cannotClaimHit")}
                                    </Button>
                                ) : (
                                    <DropdownButton
                                        as={ButtonGroup}
                                        title={
                                            game.players.every((p) =>
                                                canClaim(p),
                                            )
                                                ? t("claimHit")
                                                : t("cannotClaimHit")
                                        }
                                        className="me-2"
                                        disabled={game.players.every(
                                            (p) => !canClaim(p),
                                        )}
                                    >
                                        {game.players.map((p) => (
                                            <Dropdown.Item
                                                as="button"
                                                eventKey={p.id}
                                                key={p.id}
                                                disabled={!canClaim(p)}
                                                onClick={() => claimHit(p.id)}
                                            >
                                                {p.name}
                                            </Dropdown.Item>
                                        ))}
                                    </DropdownButton>
                                )}
                            </div>
                        }
                    />
                    {showGameEnd ? (
                        <GameEndScreen
                            game={gameResult.game}
                            show={true}
                            winner={gameResult.winner}
                            onHide={dismissResults}
                            onPlayAgain={
                                roomState.canStart
                                    ? () => void startGame(true)
                                    : undefined
                            }
                            rematchPending={rematchPending}
                            rematchError={rematchError}
                        />
                    ) : null}
                </div>
            </PageShell>
        </>
    )
}
