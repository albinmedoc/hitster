import { HelmetProvider } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import i18n from "i18next"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
    GameMode,
    GameState,
    PlayerState,
    type Game,
    type Player,
} from "../entities"
import { Events } from "../events"
import Lobby, { LobbyView } from "./lobby.page"

const routerMocks = vi.hoisted(() => ({
    loadedGames: [] as Game[],
    navigate: vi.fn(),
    create: vi.fn(),
}))

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    useLoaderData: () => routerMocks.loadedGames,
    useNavigate: () => routerMocks.navigate,
}))

vi.mock("../context", () => ({
    useContext: () => ({ user: {}, showError: vi.fn() }),
}))

vi.mock("../services/games.service", () => ({
    default: class MockGameService {
        create = routerMocks.create
    },
}))

class MockEventSource extends EventTarget {
    static instances: MockEventSource[] = []

    readonly close = vi.fn()

    constructor(readonly url: string) {
        super()
        MockEventSource.instances.push(this)
    }

    emit(type: string, data: unknown) {
        this.dispatchEvent(
            new MessageEvent(type, { data: JSON.stringify(data) }),
        )
    }
}

function game(id = "party-room"): Game {
    return {
        id,
        players: [],
        state: GameState.Open,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
    }
}

function player(id: string, name: string): Player {
    return {
        id,
        name,
        state: PlayerState.Waiting,
        creator: false,
        hits: [],
        tokens: 3,
        slots: [],
        turn_player: false,
        guess: null,
        virtual: false,
    }
}

function renderLobby(games: Game[] | undefined, onCreateGame = vi.fn()) {
    render(
        <MemoryRouter>
            <LobbyView games={games} canCreate onCreateGame={onCreateGame} />
        </MemoryRouter>,
    )
    return onCreateGame
}

function renderLiveLobby(games: Game[]) {
    routerMocks.loadedGames = games
    return render(
        <HelmetProvider>
            <MemoryRouter>
                <Lobby />
            </MemoryRouter>
        </HelmetProvider>,
    )
}

function sourceFor(id: string) {
    return MockEventSource.instances.find(
        (source) => source.url === `/api/games/${id}/events`,
    )
}

function room(id: string) {
    return screen.getByText(id).closest("article")!
}

afterEach(async () => {
    await i18n.changeLanguage("en")
})

beforeEach(() => {
    MockEventSource.instances = []
    routerMocks.loadedGames = []
    routerMocks.navigate.mockReset()
    routerMocks.create.mockReset().mockResolvedValue(game("created-room"))
    vi.stubGlobal("EventSource", MockEventSource)
})

describe("LobbyView", () => {
    it("starts private solo practice directly from the lobby with a guest name", async () => {
        renderLiveLobby([])
        const user = userEvent.setup()
        const opener = screen.getByRole("button", { name: "Solo practice" })
        await user.click(opener)
        const dialog = screen.getByRole("dialog", { name: "Solo practice" })
        expect(screen.queryByText("Choose your game")).not.toBeInTheDocument()
        expect(
            within(dialog).getByRole("textbox", { name: "Your name" }),
        ).toHaveFocus()
        await user.keyboard("{Escape}")
        await waitFor(() => expect(opener).toHaveFocus())
        expect(routerMocks.create).not.toHaveBeenCalled()

        await user.click(opener)
        await user.type(
            screen.getByRole("textbox", { name: "Your name" }),
            "  Astrid  ",
        )
        await user.click(
            within(screen.getByRole("dialog")).getByRole("button", {
                name: "Start practice",
            }),
        )
        expect(routerMocks.create).toHaveBeenCalledExactlyOnceWith(
            "Solo",
            "Astrid",
        )
        expect(routerMocks.navigate).toHaveBeenCalledExactlyOnceWith(
            "/game/created-room",
        )
    })
    it("shows every room detail and an explicit action", () => {
        renderLobby([game()])

        expect(
            screen.getByRole("heading", { name: "Find your next music night" }),
        ).toBeInTheDocument()
        expect(screen.getByText("party-room")).toBeInTheDocument()
        expect(screen.getByText("0 Players")).toBeInTheDocument()
        expect(screen.getByText("Public game")).toBeInTheDocument()
        expect(screen.getByText("Open")).toBeInTheDocument()
        expect(
            screen.getByRole("link", { name: "Join game party-room" }),
        ).toHaveAttribute("href", "/game/party-room")
    })

    it("gives each room landmark and action a room-specific name", () => {
        const runningGame = { ...game("beta"), state: GameState.Guessing }
        renderLobby([game("alpha"), runningGame])

        expect(
            screen.getByRole("article", { name: "alpha" }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole("article", { name: "beta" }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole("link", { name: "Join game alpha" }),
        ).toHaveAttribute("href", "/game/alpha")
        expect(
            screen.getByRole("link", { name: "View game beta" }),
        ).toHaveAttribute("href", "/game/beta")
    })

    it("offers described game types and asks for the creator's name", async () => {
        const onCreateGame = renderLobby([])
        const user = userEvent.setup()

        await user.click(
            screen.getByRole("button", { name: "Create new game" }),
        )

        expect(
            screen.getByRole("dialog", { name: "Choose your game" }),
        ).toBeInTheDocument()
        expect(
            screen.getByText(/Anyone can discover and join/),
        ).toBeInTheDocument()
        expect(screen.getByText(/Share the room code/)).toBeInTheDocument()
        expect(screen.getByText(/Pass one device around/)).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Private game" }))
        expect(onCreateGame).not.toHaveBeenCalled()
        const dialog = await screen.findByRole("dialog", {
            name: "Create new game",
        })
        expect(
            within(dialog).getByRole("button", { name: "Create new game" }),
        ).toBeDisabled()
        await user.type(
            within(dialog).getByRole("textbox", { name: "Your name" }),
            "  Björk  ",
        )
        await user.keyboard("{Enter}")
        expect(onCreateGame).toHaveBeenCalledWith(GameMode.Private, "Björk")
    })

    it("returns focus to Create new game when Escape cancels the private room name", async () => {
        const onCreateGame = renderLobby([])
        const user = userEvent.setup()
        const opener = screen.getByRole("button", { name: "Create new game" })

        await user.click(opener)
        await user.click(screen.getByRole("button", { name: "Private game" }))
        const dialog = await screen.findByRole("dialog", {
            name: "Create new game",
        })
        expect(
            within(dialog).getByRole("textbox", { name: "Your name" }),
        ).toHaveFocus()

        await user.keyboard("{Escape}")

        expect(dialog).not.toBeInTheDocument()
        expect(onCreateGame).not.toHaveBeenCalled()
        await waitFor(() => expect(opener).toHaveFocus())
    })

    it("localizes the create dialog close control", async () => {
        await i18n.changeLanguage("de")
        const user = userEvent.setup()
        renderLobby([])

        await user.click(
            screen.getByRole("button", { name: "Spiel erstellen" }),
        )

        expect(
            screen.getByRole("button", { name: "Schließen" }),
        ).toBeInTheDocument()
        await i18n.changeLanguage("en")
    })

    it("restores the empty-state opener after cancelling the name dialog via backdrop", async () => {
        const onCreateGame = renderLobby([])
        const user = userEvent.setup()
        const opener = screen.getByRole("button", {
            name: /create.*first game/i,
        })
        await user.click(opener)
        await user.click(screen.getByRole("button", { name: "Private game" }))

        const dialog = await screen.findByRole("dialog", {
            name: "Create new game",
        })
        expect(dialog).toHaveAttribute("data-ui-overlay", "dialog")
        await user.click(document.querySelector("[data-ui-backdrop]")!)

        await waitFor(() => expect(opener).toHaveFocus())
        expect(dialog).not.toBeInTheDocument()
        expect(onCreateGame).not.toHaveBeenCalled()
    })

    it("keeps a pending name submission open and returns to the field on rejection", async () => {
        let reject!: (error: Error) => void
        const request = new Promise<void>((_, fail) => {
            reject = fail
        })
        const onCreateGame = renderLobby(
            [],
            vi.fn(() => request),
        )
        const user = userEvent.setup()
        await user.click(
            screen.getByRole("button", { name: "Create new game" }),
        )
        await user.click(screen.getByRole("button", { name: "Local game" }))
        const dialog = screen.getByRole("dialog", { name: "Create new game" })
        const field = within(dialog).getByRole("textbox", { name: "Your name" })
        const submit = within(dialog).getByRole("button", {
            name: "Create new game",
        })
        await user.type(field, "Mina")
        await user.click(submit)
        await user.keyboard("{Escape}")
        await user.click(document.querySelector("[data-ui-backdrop]")!)
        expect(submit).toBeDisabled()
        expect(dialog).toBeInTheDocument()
        expect(onCreateGame).toHaveBeenCalledOnce()

        await act(async () => reject(new Error("Network unavailable")))
        expect(within(dialog).getByRole("alert")).toBeVisible()
        expect(field).toHaveFocus()
        expect(submit).toBeEnabled()
    })

    it("distinguishes loading from an empty lobby", () => {
        const { rerender } = render(
            <MemoryRouter>
                <LobbyView games={undefined} canCreate onCreateGame={vi.fn()} />
            </MemoryRouter>,
        )

        expect(screen.getByText("Loading games…")).toBeInTheDocument()

        rerender(
            <MemoryRouter>
                <LobbyView games={[]} canCreate onCreateGame={vi.fn()} />
            </MemoryRouter>,
        )
        expect(screen.getByText("No open games yet")).toBeInTheDocument()
    })
})

describe("Lobby live updates", () => {
    it.each(["u", "r", "l"])(
        "does not open a creation flow on Alt+Shift+%s",
        async (key) => {
            renderLiveLobby([])
            const user = userEvent.setup()

            await user.keyboard(`{Alt>}{Shift>}${key}{/Shift}{/Alt}`)

            expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
            expect(routerMocks.create).not.toHaveBeenCalled()
        },
    )

    it("creates a private game once after submitting the chosen name", async () => {
        renderLiveLobby([])
        const user = userEvent.setup()

        await user.click(
            screen.getByRole("button", { name: "Create new game" }),
        )
        await user.click(screen.getByRole("button", { name: "Private game" }))

        expect(routerMocks.create).not.toHaveBeenCalled()
        const dialog = await screen.findByRole("dialog", {
            name: "Create new game",
        })
        await user.type(
            within(dialog).getByRole("textbox", { name: "Your name" }),
            "Mina",
        )
        await user.keyboard("{Enter}")
        await waitFor(() => expect(routerMocks.create).toHaveBeenCalledOnce())
        expect(routerMocks.create).toHaveBeenCalledWith(
            GameMode.Private,
            "Mina",
        )
    })

    it("opens the name dialog from the local game option without creating until submit", async () => {
        renderLiveLobby([])
        const user = userEvent.setup()
        await user.click(
            screen.getByRole("button", { name: "Create new game" }),
        )
        await user.click(screen.getByRole("button", { name: "Local game" }))

        const dialog = screen.getByRole("dialog", { name: "Create new game" })
        expect(routerMocks.create).not.toHaveBeenCalled()
        await user.type(
            within(dialog).getByRole("textbox", { name: "Your name" }),
            "Host",
        )
        await user.keyboard("{Enter}")
        expect(routerMocks.create).toHaveBeenCalledWith(GameMode.Local, "Host")
        expect(routerMocks.navigate).toHaveBeenCalledWith("/game/created-room")
    })

    it("opens one event source for each initially loaded game", () => {
        renderLiveLobby([game("alpha"), game("beta")])

        expect(MockEventSource.instances.map(({ url }) => url)).toEqual([
            "/api/games/alpha/events",
            "/api/games/beta/events",
        ])
    })

    it("reconciles rooms and subscriptions when loader data changes", () => {
        const { rerender } = renderLiveLobby([game("alpha")])
        const alphaSource = sourceFor("alpha")!

        routerMocks.loadedGames = [game("beta")]
        rerender(
            <HelmetProvider>
                <MemoryRouter>
                    <Lobby />
                </MemoryRouter>
            </HelmetProvider>,
        )

        expect(screen.queryByText("alpha")).not.toBeInTheDocument()
        expect(screen.getByText("beta")).toBeInTheDocument()
        expect(alphaSource.close).toHaveBeenCalledOnce()
        expect(
            MockEventSource.instances.filter(
                ({ url }) => url === "/api/games/beta/events",
            ),
        ).toHaveLength(1)

        act(() => {
            EventManager.publish(Events.gameCreated, { game: game("alpha") })
        })
        const alphaSources = MockEventSource.instances.filter(
            ({ url }) => url === "/api/games/alpha/events",
        )
        expect(alphaSources).toHaveLength(2)
        expect(alphaSources[1]).not.toBe(alphaSource)
    })

    it("adds a created game and subscribes to its ID only once", () => {
        renderLiveLobby([])

        act(() => {
            EventManager.publish(Events.gameCreated, { game: game("new-room") })
            EventManager.publish(Events.gameCreated, { game: game("new-room") })
        })

        expect(screen.getAllByText("new-room")).toHaveLength(1)
        expect(
            MockEventSource.instances.filter(
                ({ url }) => url === "/api/games/new-room/events",
            ),
        ).toHaveLength(1)
    })

    it("applies join, leave, and state events only to their matching room", () => {
        renderLiveLobby([game("alpha"), game("beta")])
        const joined = player("00000000-0000-4000-8000-000000000001", "Mina")

        act(() => sourceFor("alpha")!.emit("join", { players: [joined] }))

        expect(within(room("alpha")).getByText("1 Player")).toBeInTheDocument()
        expect(within(room("beta")).getByText("0 Players")).toBeInTheDocument()

        act(() =>
            sourceFor("beta")!.emit("change_state", {
                state: GameState.Guessing,
            }),
        )

        expect(within(room("alpha")).getByText("Open")).toBeInTheDocument()
        expect(within(room("beta")).getByText("Running")).toBeInTheDocument()

        act(() => sourceFor("alpha")!.emit("leave", { players: [joined] }))

        expect(within(room("alpha")).getByText("0 Players")).toBeInTheDocument()
        expect(within(room("beta")).getByText("0 Players")).toBeInTheDocument()
    })

    it("removes and closes only the matching game subscription", () => {
        renderLiveLobby([game("alpha"), game("beta")])
        const alphaSource = sourceFor("alpha")!
        const betaSource = sourceFor("beta")!

        act(() => {
            EventManager.publish(Events.gameRemoved, { game: "alpha" })
        })

        expect(screen.queryByText("alpha")).not.toBeInTheDocument()
        expect(screen.getByText("beta")).toBeInTheDocument()
        expect(alphaSource.close).toHaveBeenCalledOnce()
        expect(betaSource.close).not.toHaveBeenCalled()

        act(() => {
            EventManager.publish(Events.gameCreated, { game: game("alpha") })
        })
        const alphaSources = MockEventSource.instances.filter(
            ({ url }) => url === "/api/games/alpha/events",
        )
        expect(alphaSources).toHaveLength(2)
        expect(alphaSources[1]).not.toBe(alphaSource)
    })

    it("closes all remaining event sources on unmount", () => {
        const { unmount } = renderLiveLobby([game("alpha"), game("beta")])
        const sources = [...MockEventSource.instances]

        unmount()

        expect(sources).toHaveLength(2)
        sources.forEach((source) => expect(source.close).toHaveBeenCalledOnce())
    })
})
