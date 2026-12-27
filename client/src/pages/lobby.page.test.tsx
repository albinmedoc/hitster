import { HelmetProvider } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import { act, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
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
}))

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    useLoaderData: () => routerMocks.loadedGames,
    useNavigate: () => routerMocks.navigate,
}))

vi.mock("../context", () => ({
    useContext: () => ({ user: null, showError: vi.fn() }),
}))

vi.mock("../hooks", () => ({
    useModalShown: () => false,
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

beforeEach(() => {
    MockEventSource.instances = []
    routerMocks.loadedGames = []
    routerMocks.navigate.mockReset()
    vi.stubGlobal("EventSource", MockEventSource)
})

describe("LobbyView", () => {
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

        expect(screen.getByRole("article", { name: "alpha" })).toBeInTheDocument()
        expect(screen.getByRole("article", { name: "beta" })).toBeInTheDocument()
        expect(
            screen.getByRole("link", { name: "Join game alpha" }),
        ).toHaveAttribute("href", "/game/alpha")
        expect(
            screen.getByRole("link", { name: "View game beta" }),
        ).toHaveAttribute("href", "/game/beta")
    })

    it("offers described game types and creates the selected mode", async () => {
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
        expect(onCreateGame).toHaveBeenCalledWith(GameMode.Private)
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
        const joined = player(
            "00000000-0000-4000-8000-000000000001",
            "Mina",
        )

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
