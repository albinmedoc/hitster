import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import { detect } from "detect-browser"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { BsMusicNoteList, BsPeople, BsPlusLg } from "react-icons/bs"
import { Link, useLoaderData, useNavigate } from "react-router"
import EmptyState from "../components/empty-state"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import StatusBadge from "../components/status-badge"
import { buttonClass } from "../components/ui/button-class"
import { Button } from "../components/ui/controls"
import { Dialog } from "../components/ui/overlays"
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
        <article
            className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4 tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-4 tw:sm:p-5"
            aria-labelledby={headingId}
        >
            <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
                <span className="tw:text-xs tw:font-semibold tw:tracking-wider tw:text-muted tw:uppercase">
                    {t("gameId")}
                </span>
                <StatusBadge tone={isOpen ? "success" : "warm"}>
                    {isOpen ? t("open") : t("running")}
                </StatusBadge>
            </div>
            <h3
                id={headingId}
                title={game.id}
                className="tw:m-0! tw:text-xl! tw:font-bold tw:wrap-anywhere"
            >
                {game.id}
            </h3>
            <dl className="tw:m-0! tw:grid tw:grid-cols-2 tw:gap-3 tw:rounded-control tw:bg-surface-raised tw:p-3 tw:text-sm tw:[&_dt]:font-medium tw:[&_dt]:text-muted tw:[&_dd]:m-0! tw:[&_dd]:font-semibold tw:[&_dd]:wrap-anywhere">
                <div>
                    <dt className="tw:flex tw:items-center tw:gap-1.5">
                        <BsPeople aria-hidden="true" className="tw:shrink-0" />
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
                className={`${buttonClass(isOpen ? "primary" : "secondary")} tw:mt-auto tw:w-full tw:no-underline! ${isOpen ? "tw:text-on-accent!" : "tw:text-ink!"}`}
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
    const pendingMode = useRef<GameMode | null>(null)
    const modalShown = useModalShown(
        dialog === "mode" ? ".create-game-modal" : undefined,
    )
    const askingForName = dialog !== null && dialog !== "mode"

    const restorePickerOpener = () => {
        const opener = modePickerOpener.current
        modePickerOpener.current = null
        if (!opener || document.activeElement !== document.body) return
        if (opener?.isConnected) opener.focus({ preventScroll: true })
        if (document.activeElement === document.body)
            createButton.current?.focus({ preventScroll: true })
    }

    const chooseFromPicker = (mode: GameMode) => {
        pendingMode.current = mode
        setDialog(null)
    }

    const onPickerExit = () => {
        const mode = pendingMode.current
        pendingMode.current = null
        if (mode === null) restorePickerOpener()
        else setDialog(mode)
    }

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
                            if (pendingMode.current !== null) return
                            event.finalKeyEvent.preventDefault()
                            if (dialog === "mode") chooseFromPicker(mode)
                            else setDialog((current) => current ?? mode)
                        },
                    },
                ] as const,
        )

        bindings.forEach(([combo, handler]) => bindKeyCombo(combo, handler))
        return () =>
            bindings.forEach(([combo, handler]) =>
                unbindKeyCombo(combo, handler),
            )
    }, [askingForName, canCreate, dialog, modalShown])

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
                            className="tw:w-full tw:sm:w-auto"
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
                <div
                    className="tw:flex tw:items-center tw:gap-3 tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-5 tw:text-muted"
                    role="status"
                >
                    <span
                        className="tw:size-5 tw:rounded-full tw:border-2 tw:border-solid tw:border-accent tw:border-r-transparent tw:motion-safe:animate-spin"
                        aria-hidden="true"
                    />
                    <span>{t("loadingGames")}</span>
                </div>
            ) : games.length === 0 ? (
                <EmptyState
                    icon={<BsMusicNoteList />}
                    title={t("emptyLobbyTitle")}
                    description={t("emptyLobbyDescription")}
                    action={
                        <Button
                            variant="secondary"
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
                    <div className="tw:mb-4 tw:flex tw:flex-wrap tw:items-end tw:justify-between tw:gap-2">
                        <div>
                            <span className="tw:text-xs tw:font-semibold tw:tracking-wider tw:text-muted tw:uppercase">
                                {t("availableNow")}
                            </span>
                            <h2
                                id="open-games-heading"
                                className="tw:m-0! tw:text-2xl! tw:font-bold"
                            >
                                {t("openGames")}
                            </h2>
                        </div>
                        <StatusBadge>{games.length}</StatusBadge>
                    </div>
                    <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2 tw:lg:grid-cols-3 tw:lg:gap-4">
                        {games.map((game) => (
                            <RoomCard key={game.id} game={game} />
                        ))}
                    </div>
                </section>
            )}

            <Dialog
                open={dialog === "mode"}
                title={t("chooseGame")}
                description={t("chooseGameDescription")}
                closeLabel={t("close")}
                className="create-game-modal tw:border-line! tw:bg-surface!"
                restoreFocus={false}
                onClose={() => setDialog(null)}
                onExit={onPickerExit}
            >
                <div id="create-game-modal" className="tw:grid tw:gap-2">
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
                            variant="secondary"
                            className="tw:w-full tw:justify-between tw:px-4 tw:py-3 tw:text-left"
                            aria-keyshortcuts={option.shortcut}
                            aria-label={
                                detect()?.name === "firefox"
                                    ? `${option.shortcut} ${option.title}`
                                    : option.title
                            }
                            onClick={() => chooseFromPicker(option.mode)}
                        >
                            <span className="tw:grid tw:gap-1">
                                <strong>{option.title}</strong>
                                <small className="tw:text-sm! tw:font-normal tw:text-muted">
                                    {option.description}
                                </small>
                            </span>
                            <span
                                className="tw:shrink-0 tw:text-lg tw:text-accent"
                                aria-hidden="true"
                            >
                                →
                            </span>
                        </Button>
                    ))}
                </div>
            </Dialog>
            {askingForName && (
                <PlayerNameModal
                    title={t("createNewGame")}
                    action={t("createNewGame")}
                    onHide={() => setDialog(null)}
                    onExit={restorePickerOpener}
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
