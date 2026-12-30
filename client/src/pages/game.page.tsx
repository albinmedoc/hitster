import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import deepcopy from "deep-copy"
import { detect } from "detect-browser"
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react"
import { Trans, useTranslation } from "react-i18next"
import { Link, useLoaderData, useNavigate } from "react-router"
import { titleCase } from "title-case"
import { useImmer } from "use-immer"
import PageShell from "../components/page-shell"
import { Button } from "../components/ui/controls"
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
import "./game/game-room.css"
import { deriveGameRoomState, deriveGameRoundState } from "./game/game-state"
import { HitPlayer } from "./game/hit-player"
import LeaveGameQuestion from "./game/leave-game-question"
import LocalClaimDisclosure from "./game/local-claim-disclosure"
import PlayersModal, { type PlayerFocusRequest } from "./game/players-modal"
import ReplaceClipDialog from "./game/replace-clip-dialog"
import RoundPanel from "./game/round-panel"
import GameSettings from "./game/settings"
import SlotSelector from "./game/slot-selector"

const RECOVERY_MUTATION_WAIT = 1000
const START_EVENT_GRACE = 1000
const START_SNAPSHOT_TIMEOUT = 5000
type StartRequest = { dismissed: boolean }

export default function Game() {
    const gameService = useMemo(() => new GameService(), [])
    const { user, showError } = useContext()
    const [game, setGame] = useImmer(useLoaderData() as GameEntity)
    const [hitSrc, setHitSrc] = useImmer("")
    const [reconnecting, setReconnecting] = useState(false)
    const [recoveryCount, setRecoveryCount] = useState(0)
    const recoveringRef = useRef(false)
    const pendingMutations = useRef(
        new Map<Promise<void>, "start" | undefined>(),
    )
    const onMutationSettled = useRef<() => void>(undefined)
    const trackMutation = useCallback(
        async (request: () => Promise<void>, kind?: "start") => {
            const pending = request()
            pendingMutations.current.set(pending, kind)
            try {
                await pending
            } finally {
                if (pendingMutations.current.delete(pending))
                    onMutationSettled.current?.()
            }
        },
        [],
    )
    const mutationsAllowed = useCallback(() => !recoveringRef.current, [])
    const [replacementFor, setReplacementFor] = useImmer<string | null>(null)
    const [showPlayers, setShowPlayers] = useImmer(false)
    const playersButton = useRef<HTMLButtonElement>(null)
    const playersOpener = useRef<HTMLElement | null>(null)
    const [playerFocusRequest, setPlayerFocusRequest] =
        useImmer<PlayerFocusRequest | null>(null)
    const [gameResult, setGameResult] = useImmer<GameEndedData | null>(null)
    const startRequest = useRef<StartRequest | null>(null)
    const onStartAccepted = useRef<(request: StartRequest) => void>(undefined)
    const [startPending, setStartPending] = useImmer(false)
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
    const replaceableClip =
        !reconnecting &&
        roomState.isCreator &&
        game.state === GameState.Guessing &&
        game.players.every((player) => player.guess === null)
            ? (game.clip_id ?? null)
            : null
    const showReplacement =
        replacementFor !== null && replacementFor === replaceableClip
    if (replacementFor !== null && !showReplacement) setReplacementFor(null)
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
        showReplacement ||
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

    const restorePlayersFocus = useCallback(() => {
        const opener = playersOpener.current
        playersOpener.current = null
        // The overlay's focus scope has released; don't disturb a new owner.
        if (document.activeElement !== document.body) return
        if (opener?.isConnected) opener.focus()
        if (document.activeElement === document.body)
            playersButton.current?.focus()
    }, [])

    const joinOrLeaveGame = useCallback(async () => {
        if (!mutationsAllowed()) return
        if (game.players.some((p) => p.id === user?.id))
            if (game.state === "Open") await gameService.leave(game.id)
            else setShowLeaveGameQuestion(true)
        else if (roomState.canJoin) setShowJoin(true)
    }, [
        game.id,
        game.players,
        game.state,
        gameService,
        mutationsAllowed,
        roomState.canJoin,
        setShowJoin,
        setShowLeaveGameQuestion,
        user,
    ])

    const startGame = useCallback(
        async (fromResults = false) => {
            if (
                !mutationsAllowed() ||
                !roomState.canStart ||
                startRequest.current
            )
                return

            const request = { dismissed: false }
            startRequest.current = request
            setStartPending(true)
            if (fromResults) setRematchError(null)

            try {
                // Keep Start pending until the stream or recovery confirms the transition.
                await trackMutation(() => gameService.start(game.id), "start")
                if (startRequest.current === request)
                    onStartAccepted.current?.(request)
            } catch (error) {
                // Ignore a late failure after the room has confirmed the start.
                if (startRequest.current !== request) return
                startRequest.current = null
                setStartPending(false)
                if (fromResults && !request.dismissed) {
                    setRematchError(getErrorMessage(error))
                    return
                }
                showError(getErrorMessage(error))
            }
        },
        [
            game.id,
            gameService,
            mutationsAllowed,
            roomState.canStart,
            setRematchError,
            setStartPending,
            showError,
            trackMutation,
        ],
    )

    const reportActionError = useCallback(
        (error: unknown) => showError(getErrorMessage(error)),
        [showError],
    )

    const startOrStopGame = useCallback(async () => {
        if (!mutationsAllowed()) return
        if (game.state === GameState.Open) await startGame()
        else
            await trackMutation(() => gameService.stop(game.id)).catch(
                reportActionError,
            )
    }, [
        game.id,
        game.state,
        gameService,
        mutationsAllowed,
        reportActionError,
        startGame,
        trackMutation,
    ])

    const dismissResults = () => {
        if (startRequest.current) startRequest.current.dismissed = true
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

    const skipHit = useCallback(() => {
        if (!mutationsAllowed()) return
        return trackMutation(() =>
            gameService.skip(
                game.id,
                game.mode === GameMode.Local
                    ? game.players.find((p) => p.turn_player)?.id
                    : undefined,
            ),
        ).catch(reportActionError)
    }, [
        game.id,
        game.mode,
        game.players,
        gameService,
        mutationsAllowed,
        reportActionError,
        trackMutation,
    ])

    const claimHit = (playerId?: string) => {
        if (!mutationsAllowed()) return
        return trackMutation(() => gameService.claim(game.id, playerId)).catch(
            reportActionError,
        )
    }

    const canStartOrStopGame = useCallback((): boolean => {
        return game.state === GameState.Open
            ? roomState.canStart && !startPending
            : roomState.canStop
    }, [game.state, startPending, roomState.canStart, roomState.canStop])

    useEffect(() => {
        const eventSource = new EventSource(`/api/games/${game.id}/events`)
        const legacyHitSource = () =>
            `/api/games/${game.id}/hit?key=${Math.random()}`
        const reloadHit = () => setHitSrc(legacyHitSource())
        let startSnapshot: AbortController | undefined
        let startGrace: ReturnType<typeof setTimeout> | undefined
        let startDeadline: ReturnType<typeof setTimeout> | undefined
        let reconciledStartClip: string | undefined
        const cancelStartSnapshot = () => {
            startSnapshot?.abort()
            startSnapshot = undefined
            clearTimeout(startGrace)
            clearTimeout(startDeadline)
        }
        const clearPendingStart = () => {
            cancelStartSnapshot()
            startRequest.current = null
            setStartPending(false)
        }
        const clearResults = () => {
            // An active room confirms the transition even if /start still
            // has not responded. Its late completion no longer guards moves.
            for (const [pending, kind] of pendingMutations.current)
                if (kind === "start") pendingMutations.current.delete(pending)
            clearPendingStart()
            setRematchError(null)
            setGameResult(null)
        }
        let revision = 0
        let controller: AbortController | undefined
        let retry: ReturnType<typeof setTimeout> | undefined
        let waitForMoves: ReturnType<typeof setTimeout> | undefined
        let snapshotProvisional = false

        const cancelRecovery = () => {
            controller?.abort()
            controller = undefined
            clearTimeout(retry)
            clearTimeout(waitForMoves)
            waitForMoves = undefined
            snapshotProvisional = false
        }

        const recover = async (signal: AbortSignal, start?: StartRequest) => {
            if (!start) snapshotProvisional = false
            try {
                const requestedAt = revision
                const snapshot = await gameService.get(game.id, signal)
                if (signal.aborted || (start && startRequest.current !== start))
                    return
                if (snapshot?.id !== game.id)
                    throw new Error("Room snapshot unavailable")
                // The stream has no sequence IDs. If any room event arrived
                // during the read, fetch again rather than overwrite newer data
                // or let a partial event stand in for the missed room state.
                if (requestedAt !== revision) {
                    if (start) scheduleStartSnapshot(start)
                    else void recover(signal)
                    return
                }
                // Unlike a reconnect, this read hasn't blocked other actions.
                // Don't apply even a provisional snapshot across another write.
                if (start && pendingMutations.current.size) {
                    scheduleStartSnapshot(start)
                    return
                }

                setGame(snapshot)
                if (snapshot.state === GameState.Open) {
                    // An Open snapshot taken before /start settles does not
                    // prove the request failed; keep the duplicate guard.
                    if (!pendingMutations.current.size) clearPendingStart()
                    setHitSrc("")
                } else {
                    if (start)
                        reconciledStartClip = snapshot.clip_id ?? undefined
                    clearResults()
                    // The snapshot's clip ID drives playback. A roster-only
                    // refresh must not restart audio, even for a legacy room.
                    if (!snapshot.clip_id)
                        setHitSrc((src) => src || legacyHitSource())
                }
                if (start) return
                if (pendingMutations.current.size) {
                    // Show the snapshot, but do not authorize overlapping moves
                    // until another event or HTTP settlement can trigger a read.
                    snapshotProvisional = true
                    return
                }
                setRecoveryCount((count) => count + 1)
                setReconnecting(false)
            } catch {
                if (signal.aborted) return
                if (start) scheduleStartSnapshot(start)
                else retry = setTimeout(() => void recover(signal), 1000)
            }
        }

        function scheduleStartSnapshot(start: StartRequest) {
            if (startRequest.current !== start || recoveringRef.current) return
            cancelStartSnapshot()
            // Normally SSE wins. If the event was lost, retry bounded reads
            // rather than releasing Start based on a timeout or a failed GET.
            startGrace = setTimeout(() => {
                const attempt = new AbortController()
                startSnapshot = attempt
                startDeadline = setTimeout(
                    () => scheduleStartSnapshot(start),
                    START_SNAPSHOT_TIMEOUT,
                )
                void recover(attempt.signal, start)
            }, START_EVENT_GRACE)
        }
        onStartAccepted.current = scheduleStartSnapshot

        const readSnapshot = (signal: AbortSignal) => {
            clearTimeout(waitForMoves)
            waitForMoves = undefined
            void recover(signal)
        }
        onMutationSettled.current = () => {
            revision++
            if (
                controller &&
                (snapshotProvisional ||
                    (waitForMoves !== undefined &&
                        !pendingMutations.current.size))
            )
                readSnapshot(controller.signal)
        }

        eventSource.addEventListener("open", () => {
            if (!recoveringRef.current || controller) return
            controller = new AbortController()
            const { signal } = controller
            // Prefer a read after in-flight moves settle, but a stalled HTTP
            // response must not prevent us from reading committed room state.
            if (pendingMutations.current.size)
                waitForMoves = setTimeout(
                    () => readSnapshot(signal),
                    RECOVERY_MUTATION_WAIT,
                )
            else readSnapshot(signal)
        })

        eventSource.addEventListener("error", () => {
            cancelStartSnapshot()
            cancelRecovery()
            recoveringRef.current = true
            setReconnecting(true)
            // Discard forms/confirmations based on stale room permissions.
            setShowJoin(false)
            setShowLeaveGameQuestion(false)
            setShowSettings(false)
            setShowAddPlayer(false)
            setShowReportIssueModal(false)
            setReplacementFor(null)
        })

        const listen = (
            type: string,
            handler: (event: MessageEvent) => void,
        ) => {
            eventSource.addEventListener(type, (event) => {
                revision++
                handler(event as MessageEvent)
                if (controller && snapshotProvisional)
                    void recover(controller.signal)
            })
        }

        listen("change_state", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))

            if (ge.state === GameState.Guessing) {
                // The start snapshot can arrive before its delayed SSE frame.
                if (reconciledStartClip && ge.clip_id === reconciledStartClip) {
                    reconciledStartClip = undefined
                    return
                }
                reconciledStartClip = undefined
                clearResults()
                reloadHit()
            } else if (ge.state === GameState.Open) {
                reconciledStartClip = undefined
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
                if (
                    ge.state === GameState.Open ||
                    ge.state === GameState.Guessing
                )
                    g.clip_id = ge.clip_id ?? null

                if (ge.players !== undefined) g.players = ge.players
            })
        })

        listen("join", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.joinedGame, {
                player: (ge.players as Player[])[0],
            } satisfies JoinedGameData)
            setGame((g) => {
                const player = ge.players?.[0]
                if (player && !g.players.some((p) => p.id === player.id))
                    g.players.push(player)
            })
        })

        listen("leave", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            const player = ge.players?.[0]
            if (!player) return
            // Leave publishes its own change_state, possibly on the same clip.
            reconciledStartClip = undefined
            EventManager.publish(Events.leftGame, {
                player,
            } satisfies LeftGameData)
            setGame((g) => {
                const index = g.players.findIndex((p) => p.id === player.id)
                if (index === -1) return
                g.players.splice(index, 1)

                if (
                    !recoveringRef.current &&
                    g.players.filter((p) => !p.virtual).length === 0
                )
                    navigate("/")
            })
        })

        listen("guess", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            setGame((g) => {
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    if (idx !== -1) g.players[idx] = pe
                })
            })

            if (ge.players !== undefined) {
                EventManager.publish(Events.guessed, {
                    player: ge.players[0],
                } satisfies GuessedData)
            }
        })

        listen("skip", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.skippedHit, {
                player: (ge.players as Player[])[0],
                hit: ge.hit as Hit,
            } satisfies SkippedHitData)
            setGame((g) => {
                g.clip_id = ge.clip_id ?? null
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    if (idx !== -1) g.players[idx] = pe
                })
            })

            reloadHit()
        })

        listen("replace_clip", (e) => {
            const { clip_id } = GameEvent.parse(JSON.parse(e.data))
            if (clip_id)
                setGame((g) => {
                    g.clip_id = clip_id
                })
        })

        listen("claim", (e) => {
            const ge = GameEvent.parse(JSON.parse(e.data))
            EventManager.publish(Events.claimedHit, {
                player: (ge.players as Player[])[0],
                hit: ge.hit as Hit,
                game_mode: game.mode,
            } satisfies ClaimedHitData)
            setGame((g) => {
                ge.players?.forEach((pe) => {
                    const idx = g.players.findIndex((p) => p.id === pe.id)
                    if (idx !== -1) g.players[idx] = pe
                })
            })
        })

        listen("update", (e) => {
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

        if (game.state !== GameState.Open) reloadHit()

        return () => {
            startRequest.current = null
            onStartAccepted.current = undefined
            onMutationSettled.current = undefined
            cancelStartSnapshot()
            cancelRecovery()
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
        setStartPending,
        setReplacementFor,
    ])

    useLayoutEffect(() => {
        // Keep synchronous guards armed until the recovered render commits.
        if (!reconnecting) recoveringRef.current = false
    }, [reconnecting, recoveryCount])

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

        if (!backgroundBlocked && !reconnecting) {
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
        reconnecting,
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

    let nextAction: string | undefined
    if (reconnecting) {
        roundStatus = t("gameReconnecting")
        nextAction = t("gameReconnectingHint")
    } else if (round.actionPlayer) {
        const { action, actionPlayer } = round
        const sharedMove =
            game.mode === GameMode.Local && actionPlayer.id !== user?.id
        roundStatus = sharedMove
            ? t("roundActionForPlayer", { player: actionPlayer.name })
            : action === PlayerState.Guessing
              ? t("roundYourTurn")
              : t("roundYourMove")
        if (action === PlayerState.Guessing) nextAction = t("roundNextGuess")
        else if (action === PlayerState.Intercepting)
            nextAction = t("roundNextIntercept")
        else if (action === PlayerState.Confirming)
            nextAction = t("roundNextConfirm", {
                player: turnPlayer?.name ?? t("noone"),
            })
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
                            roomState={roomState}
                            startPending={startPending}
                            reconnecting={reconnecting}
                            showPlayers={showPlayers}
                            playersButtonRef={playersButton}
                            onOpenPlayers={openPlayers}
                            onJoinOrLeave={() => void joinOrLeaveGame()}
                            onStartOrStop={() => void startOrStopGame()}
                            onOpenSettings={() => {
                                if (mutationsAllowed()) setShowSettings(true)
                            }}
                            onAddLocalPlayer={() => {
                                if (mutationsAllowed()) setShowAddPlayer(true)
                            }}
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
                            onExit={restorePlayersFocus}
                            onHide={() => {
                                setShowPlayers(false)
                                setPlayerFocusRequest(null)
                            }}
                            onKick={(playerId) => {
                                if (mutationsAllowed())
                                    void gameService.kickPlayer(
                                        game.id,
                                        playerId,
                                    )
                            }}
                            mutationsDisabled={reconnecting}
                        />
                    )}

                    {showJoin && roomState.canJoin && (
                        <PlayerNameModal
                            title={t("joinGame")}
                            action={t("joinGame")}
                            onHide={() => setShowJoin(false)}
                            onSubmit={async (name) => {
                                if (mutationsAllowed())
                                    await gameService.join(game.id, name)
                            }}
                        />
                    )}
                    <LeaveGameQuestion
                        show={showLeaveGameQuestion}
                        onHide={(yes: boolean) => {
                            if (yes && roomState.canLeave && mutationsAllowed())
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
                        nextAction={nextAction}
                        hasTurn={
                            !reconnecting &&
                            !round.actionPlayer &&
                            game.state !== GameState.Open &&
                            !!turnPlayer
                        }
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
                                    src={
                                        game.clip_id
                                            ? `/api/games/${game.id}/hit?clip_id=${game.clip_id}`
                                            : hitSrc
                                    }
                                    duration={
                                        game.state === GameState.Confirming
                                            ? 0
                                            : game.hit_duration
                                    }
                                    shortcut={t("playOrStopHitShortcut")}
                                    playbackBlocked={reconnecting}
                                    canStartPlayback={mutationsAllowed}
                                    hit={game.hit}
                                    onReplace={
                                        replaceableClip
                                            ? () => {
                                                  if (mutationsAllowed())
                                                      setReplacementFor(
                                                          replaceableClip,
                                                      )
                                              }
                                            : undefined
                                    }
                                />
                                {showReplacement && replacementFor && (
                                    <ReplaceClipDialog
                                        key={replacementFor}
                                        onCancel={() => setReplacementFor(null)}
                                        onConfirm={async () => {
                                            if (!mutationsAllowed()) return
                                            await trackMutation(async () => {
                                                const clip =
                                                    await gameService.replaceClip(
                                                        game.id,
                                                        replacementFor,
                                                    )
                                                if (!mutationsAllowed()) return
                                                // SSE may already have moved to another clip.
                                                setGame((g) => {
                                                    if (
                                                        g.id === game.id &&
                                                        g.clip_id ===
                                                            replacementFor
                                                    )
                                                        g.clip_id = clip
                                                })
                                            })
                                        }}
                                    />
                                )}
                            </>
                        }
                        move={
                            <SlotSelector
                                key={`${recoveryCount}:${game.clip_id ?? ""}:${game.state}:${turnPlayer?.id ?? ""}:${round.action}:${round.actionPlayer?.id ?? ""}`}
                                game={game}
                                round={round}
                                backgroundBlocked={backgroundBlocked}
                                mutationsDisabled={reconnecting}
                                mutationsAllowed={mutationsAllowed}
                                trackMutation={trackMutation}
                                playersModalOpen={showPlayers}
                                onReadPlayerStats={focusPlayerStats}
                                onActionError={reportActionError}
                            />
                        }
                        actions={
                            <div className="round-actions tw:grid tw:grid-cols-[minmax(0,1fr)] tw:gap-2.5 tw:[&>button]:min-h-12 tw:[&>button]:w-full tw:[&>button]:wrap-anywhere">
                                {user?.permissions.write_issues &&
                                game.state !== GameState.Open &&
                                game.hit !== null ? (
                                    <>
                                        <Button
                                            variant="secondary"
                                            disabled={reconnecting}
                                            onClick={() =>
                                                mutationsAllowed() &&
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
                                    variant="secondary"
                                    disabled={reconnecting || !canSkip()}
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
                                        variant="secondary"
                                        disabled={
                                            reconnecting ||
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
                                    <LocalClaimDisclosure
                                        label={
                                            game.players.every((p) =>
                                                canClaim(p),
                                            )
                                                ? t("claimHit")
                                                : t("cannotClaimHit")
                                        }
                                        disabled={
                                            backgroundBlocked ||
                                            reconnecting ||
                                            game.players.every(
                                                (p) => !canClaim(p),
                                            )
                                        }
                                        choices={game.players.map((player) => ({
                                            id: player.id,
                                            name: player.name,
                                            disabled:
                                                reconnecting ||
                                                !canClaim(player),
                                        }))}
                                        onClaim={claimHit}
                                    />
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
                            rematchPending={startPending}
                            rematchError={rematchError}
                            reconnecting={reconnecting}
                        />
                    ) : null}
                </div>
            </PageShell>
        </>
    )
}
