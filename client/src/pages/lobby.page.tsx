import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import { detect } from "detect-browser"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import Modal from "react-bootstrap/Modal"
import Spinner from "react-bootstrap/Spinner"
import { useTranslation } from "react-i18next"
import { BsMusicNoteList, BsPeople, BsPlusLg } from "react-icons/bs"
import { Link, useLoaderData, useNavigate } from "react-router"
import EmptyState from "../components/empty-state"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import StatusBadge from "../components/status-badge"
import { useContext } from "../context"
import { Game, GameEvent, GameMode, GameState } from "../entities"
import {
    Events,
    GameCreatedData,
    GameRemovedData,
    JoinedGameData,
} from "../events"
import FA from "../focus-anchor"
import { useModalShown } from "../hooks"
import PlayerNameModal from "../modals/player-name"
import GameService from "../services/games.service"
import { removeGame } from "./lobby-state"

function RoomCard({ game }: { game: Game }) {
    const { t } = useTranslation()
    const headingId = useId()
    const isOpen = game.state === GameState.Open
    const action = isOpen ? t("joinGame") : t("viewGame")

    return (
        <article className="room-card" aria-labelledby={headingId}>
            <div className="room-card__topline">
                <span className="room-card__id-label">{t("gameId")}</span>
                <StatusBadge tone={isOpen ? "success" : "warm"}>
                    {isOpen ? t("open") : t("running")}
                </StatusBadge>
            </div>
            <h3 id={headingId} title={game.id}>
                {game.id}
            </h3>
            <dl className="room-card__details">
                <div>
                    <dt>
                        <BsPeople aria-hidden="true" />
                        {t("player", { count: 2 })}
                    </dt>
                    <dd>
                        {game.players.length}{" "}
                        {t("player", { count: game.players.length })}
                    </dd>
                </div>
                <div>
                    <dt>{t("mode")}</dt>
                    <dd>{t(`${game.mode.toLowerCase()}Game`)}</dd>
                </div>
            </dl>
            <Link
                className="btn btn-primary room-card__action"
                to={`/game/${game.id}`}
                aria-label={`${action} ${game.id}`}
            >
                {action}
            </Link>
        </article>
    )
}

export function LobbyView({
    canCreate,
    games,
    onCreateGame,
}: {
    canCreate: boolean
    games: Game[] | undefined
    onCreateGame: (mode: GameMode, name: string) => Promise<void>
}) {
    const { t } = useTranslation()
    const [dialog, setDialog] = useState<GameMode | "mode" | null>(null)
    const createButton = useRef<HTMLButtonElement>(null)
    const modePickerOpener = useRef<HTMLButtonElement | null>(null)
    const modalShown = useModalShown(
        dialog === "mode" ? "#create-game-modal" : undefined,
    )
    const askingForName = dialog !== null && dialog !== "mode"

    useEffect(() => {
        // The name dialog's own restore target was inside the unmounted picker.
        const opener = modePickerOpener.current
        if (dialog !== null || !opener) return
        modePickerOpener.current = null
        const target = opener.isConnected ? opener : createButton.current
        target?.focus()
    }, [dialog])

    const openModePicker = (opener: HTMLButtonElement) => {
        modePickerOpener.current = opener
        setDialog("mode")
    }

    useEffect(() => {
        if (!canCreate || modalShown || askingForName) return

        const bindings = (
            [
                ["alt + shift + u", GameMode.Public],
                ["alt + shift + r", GameMode.Private],
                ["alt + shift + l", GameMode.Local],
            ] as const
        ).map(
            ([combo, mode]) =>
                [
                    combo,
                    {
                        onPressed: (event: BrowserKeyComboEvent) => {
                            event.finalKeyEvent.preventDefault()
                            setDialog((current) =>
                                current === null || current === "mode"
                                    ? mode
                                    : current,
                            )
                        },
                    },
                ] as const,
        )

        bindings.forEach(([combo, handler]) => bindKeyCombo(combo, handler))
        return () =>
            bindings.forEach(([combo, handler]) =>
                unbindKeyCombo(combo, handler),
            )
    }, [askingForName, canCreate, modalShown])

    return (
        <PageShell>
            <FA>
                <PageHeader
                    eyebrow={t("musicPartyEyebrow")}
                    title={t("lobbyHeading")}
                    description={t("lobbyDescription")}
                    actions={
                        <Button
                            ref={createButton}
                            size="lg"
                            disabled={!canCreate}
                            onClick={(event) =>
                                openModePicker(event.currentTarget)
                            }
                        >
                            <BsPlusLg aria-hidden="true" />
                            {t("createNewGame")}
                        </Button>
                    }
                />
            </FA>

            {games === undefined ? (
                <div className="lobby-loading" role="status">
                    <Spinner animation="border" size="sm" aria-hidden="true" />
                    <span>{t("loadingGames")}</span>
                </div>
            ) : games.length === 0 ? (
                <EmptyState
                    icon={<BsMusicNoteList />}
                    title={t("emptyLobbyTitle")}
                    description={t("emptyLobbyDescription")}
                    action={
                        <Button
                            variant="outline-primary"
                            disabled={!canCreate}
                            onClick={(event) =>
                                openModePicker(event.currentTarget)
                            }
                        >
                            {t("createFirstGame")}
                        </Button>
                    }
                />
            ) : (
                <section aria-labelledby="open-games-heading">
                    <div className="section-heading">
                        <div>
                            <span className="page-header__eyebrow">
                                {t("availableNow")}
                            </span>
                            <h2 id="open-games-heading">{t("openGames")}</h2>
                        </div>
                        <span className="section-heading__count">
                            {games.length}
                        </span>
                    </div>
                    <div className="room-grid">
                        {games.map((game) => (
                            <RoomCard key={game.id} game={game} />
                        ))}
                    </div>
                </section>
            )}

            {!askingForName && (
                <Modal
                    id="create-game-modal"
                    show={dialog === "mode"}
                    onHide={() => {
                        modePickerOpener.current = null
                        setDialog(null)
                    }}
                    centered
                    aria-labelledby="create-game-title"
                    contentClassName="create-game-modal"
                >
                    <Modal.Header closeButton closeLabel={t("close")}>
                        <Modal.Title id="create-game-title">
                            {t("chooseGame")}
                        </Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <p className="create-game-modal__intro">
                            {t("chooseGameDescription")}
                        </p>
                        <div className="game-mode-list">
                            {[
                                {
                                    mode: GameMode.Public,
                                    title: t("publicGame"),
                                    description: t("publicGameDescription"),
                                    shortcut: t("publicGameShortcut"),
                                },
                                {
                                    mode: GameMode.Private,
                                    title: t("privateGame"),
                                    description: t("privateGameDescription"),
                                    shortcut: t("privateGameShortcut"),
                                },
                                {
                                    mode: GameMode.Local,
                                    title: t("localGame"),
                                    description: t("localGameDescription"),
                                    shortcut: t("localGameShortcut"),
                                },
                            ].map((option) => (
                                <Button
                                    key={option.mode}
                                    variant="outline-primary"
                                    className="game-mode-option"
                                    aria-keyshortcuts={option.shortcut}
                                    aria-label={
                                        detect()?.name === "firefox"
                                            ? `${option.shortcut} ${option.title}`
                                            : option.title
                                    }
                                    onClick={() => setDialog(option.mode)}
                                >
                                    <span>
                                        <strong>{option.title}</strong>
                                        <small>{option.description}</small>
                                    </span>
                                    <span
                                        className="game-mode-option__arrow"
                                        aria-hidden="true"
                                    >
                                        →
                                    </span>
                                </Button>
                            ))}
                        </div>
                    </Modal.Body>
                </Modal>
            )}
            {askingForName && (
                <PlayerNameModal
                    title={t("createNewGame")}
                    action={t("createNewGame")}
                    onHide={() => setDialog(null)}
                    onSubmit={(name) => onCreateGame(dialog, name)}
                />
            )}
        </PageShell>
    )
}

export default function Lobby() {
    const gameService = useMemo(() => new GameService(), [])
    const { user } = useContext()
    const loadedGames = useLoaderData() as Game[]
    const navigate = useNavigate()
    const { t } = useTranslation()

    const [games, setGames] = useState<Game[] | undefined>(loadedGames)
    const [previousLoadedGames, setPreviousLoadedGames] = useState(loadedGames)
    const events = useRef<Map<string, EventSource>>(new Map())

    if (loadedGames !== previousLoadedGames) {
        setPreviousLoadedGames(loadedGames)
        setGames(loadedGames)
    }

    const createGame = useCallback(
        async (mode: GameMode, name: string) => {
            const game = await gameService.create(mode, name)
            EventManager.publish(Events.joinedGame, {
                player: null,
            } satisfies JoinedGameData)
            navigate("/game/" + game.id)
        },
        [gameService, navigate],
    )

    const createEventSource = useCallback((id: string): EventSource => {
        const eventSource = new EventSource(`/api/games/${id}/events`)

        eventSource.addEventListener("join", (event) => {
            const data = GameEvent.parse(JSON.parse(event.data))
            setGames((current) =>
                current?.map((game) =>
                    game.id === id
                        ? {
                              ...game,
                              players: [...game.players, data.players![0]],
                          }
                        : game,
                ),
            )
        })

        eventSource.addEventListener("leave", (event) => {
            const data = GameEvent.parse(JSON.parse(event.data))
            setGames((current) =>
                current?.map((game) =>
                    game.id === id
                        ? {
                              ...game,
                              players: game.players.filter(
                                  (player) => player.id !== data.players![0].id,
                              ),
                          }
                        : game,
                ),
            )
        })

        eventSource.addEventListener("change_state", (event) => {
            const data = GameEvent.parse(JSON.parse(event.data))
            setGames((current) =>
                current?.map((game) =>
                    game.id === id ? { ...game, state: data.state! } : game,
                ),
            )
        })

        return eventSource
    }, [])

    const subscribeToGame = useCallback(
        (gameId: string) => {
            if (!events.current.has(gameId)) {
                events.current.set(gameId, createEventSource(gameId))
            }
        },
        [createEventSource],
    )

    useEffect(() => {
        const loadedGameIds = new Set(loadedGames.map((game) => game.id))

        events.current.forEach((eventSource, gameId) => {
            if (!loadedGameIds.has(gameId)) {
                eventSource.close()
                events.current.delete(gameId)
            }
        })
        loadedGames.forEach((game) => subscribeToGame(game.id))
    }, [loadedGames, subscribeToGame])

    useEffect(() => {
        const unsubscribeGameCreated = EventManager.subscribe(
            Events.gameCreated,
            (event: GameCreatedData) => {
                setGames((current) => {
                    const games = current ?? []
                    return games.some((game) => game.id === event.game.id)
                        ? games
                        : [...games, event.game]
                })
                subscribeToGame(event.game.id)
            },
        )
        const unsubscribeGameRemoved = EventManager.subscribe(
            Events.gameRemoved,
            (event: GameRemovedData) => {
                setGames((current) =>
                    current ? removeGame(current, event.game) : current,
                )
                events.current.get(event.game)?.close()
                events.current.delete(event.game)
            },
        )

        return () => {
            unsubscribeGameCreated()
            unsubscribeGameRemoved()
        }
    }, [subscribeToGame])

    useEffect(() => {
        const subscriptions = events.current
        return () => {
            subscriptions.forEach((eventSource) => eventSource.close())
            subscriptions.clear()
        }
    }, [])

    return (
        <>
            <Helmet>
                <title>{t("gameLobby")} - Hitster</title>
            </Helmet>
            <LobbyView
                games={games}
                canCreate={user !== null}
                onCreateGame={createGame}
            />
        </>
    )
}
