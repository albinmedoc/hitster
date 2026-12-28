import { HelmetProvider } from "@dr.pogodin/react-helmet"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
    GameMode,
    GameState,
    PlayerState,
    type Game as GameEntity,
    type Player,
    type User,
} from "../entities"
import Game from "./game.page"

const testState = vi.hoisted(() => ({
    game: null as GameEntity | null,
    user: null as User | null,
    bindings: new Map<string, { onPressed: (event: unknown) => void }>(),
    join: vi.fn<(gameId: string, playerName: string) => Promise<void>>(),
    navigate: vi.fn(),
    showError: vi.fn(),
    hitPlayerProps: null as Record<string, unknown> | null,
}))

vi.mock("@rwh/keystrokes", () => ({
    bindKeyCombo: (
        combo: string,
        handler: { onPressed: (event: unknown) => void },
    ) => testState.bindings.set(combo, handler),
    unbindKeyCombo: (combo: string) => testState.bindings.delete(combo),
}))

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    useLoaderData: () => testState.game,
    useNavigate: () => testState.navigate,
}))

vi.mock("../context", () => ({
    useContext: () => ({
        user: testState.user,
        showError: testState.showError,
    }),
}))

vi.mock("../services/games.service", () => ({
    default: class MockGameService {
        join = testState.join
        leave = vi.fn()
        start = vi.fn()
        stop = vi.fn()
        skip = vi.fn()
        claim = vi.fn()
        kickPlayer = vi.fn()
    },
}))

vi.mock("../components/page-shell", () => ({
    default: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock("../focus-anchor", () => ({
    default: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock("./game/add-local-player", () => ({ default: () => null }))
vi.mock("./game/end-screen", () => ({ default: () => null }))

vi.mock("./game/game-header", () => ({ default: () => null }))
vi.mock("./game/hit-player", () => ({
    HitPlayer: (props: Record<string, unknown>) => {
        testState.hitPlayerProps = props
        return <div>Playback card</div>
    },
}))
vi.mock("./game/leave-game-question", () => ({ default: () => null }))
vi.mock("./game/player-roster", () => ({ default: () => null }))
vi.mock("./game/settings", () => ({ default: () => null }))
vi.mock("./game/round-panel", () => ({
    default: ({
        status,
        playback,
        timeline,
        actions,
    }: {
        status: React.ReactNode
        playback: React.ReactNode
        timeline: React.ReactNode
        actions: React.ReactNode
    }) => (
        <section aria-label="Active round panel">
            <h2>{status}</h2>
            {playback}
            {timeline}
            {actions}
        </section>
    ),
}))
vi.mock("./game/slot-selector", () => ({
    default: () => <div>Timeline selector</div>,
}))
vi.mock("../modals/report-hit-issue", () => ({ default: () => null }))

class MockEventSource extends EventTarget {
    close = vi.fn()
}

const hostId = "00000000-0000-4000-8000-000000000001"
const outsiderId = "00000000-0000-4000-8000-000000000002"

function player(id: string): Player {
    return {
        id,
        name: "Host",
        state: PlayerState.Waiting,
        creator: true,
        hits: [],
        tokens: 3,
        slots: [],
        turn_player: true,
        guess: null,
        virtual: false,
    }
}

function game(state: GameState): GameEntity {
    return {
        id: "party-room",
        players: [player(hostId)],
        state,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
    }
}

function user(): User {
    return {
        id: outsiderId,
        name: "Guest",
        virtual: false,
        valid_until: new Date("2030-01-01T00:00:00Z"),
        permissions: {
            write_hits: false,
            write_packs: false,
            read_issues: false,
            write_issues: false,
            delete_issues: false,
        },
    }
}

function renderGame() {
    render(
        <HelmetProvider>
            <MemoryRouter>
                <Game />
            </MemoryRouter>
        </HelmetProvider>,
    )
}

function pressJoinShortcut() {
    const binding = testState.bindings.get("alt + shift + j")
    if (!binding) return

    act(() => {
        binding.onPressed({
            finalKeyEvent: { preventDefault: vi.fn() },
        })
    })
}

beforeEach(() => {
    testState.bindings.clear()
    testState.join.mockReset().mockResolvedValue(undefined)
    testState.user = user()
    testState.game = game(GameState.Open)
    testState.hitPlayerProps = null
    vi.stubGlobal("EventSource", MockEventSource)
})

describe("Game join keyboard shortcut", () => {
    it("does not join when a nonparticipant views a running game", () => {
        testState.game = game(GameState.Guessing)
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })

    it("asks for a name before joining an open room with the shortcut", async () => {
        const user = userEvent.setup()
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        const name = screen.getByRole("textbox", { name: "Your name" })
        await waitFor(() => expect(name).toHaveFocus())
        await user.type(name, "  Astrid  ")
        await user.keyboard("{Enter}")
        expect(testState.join).toHaveBeenCalledOnce()
        expect(testState.join).toHaveBeenCalledWith("party-room", "Astrid")
    })

    it("opens the name dialog with the room's join button and cancels without joining", async () => {
        const user = userEvent.setup()
        renderGame()

        await user.click(screen.getByRole("button", { name: "Join game" }))
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        await user.click(screen.getByRole("button", { name: "Close" }))
        expect(testState.join).not.toHaveBeenCalled()
    })

    it("suppresses and restores the join shortcut with an offcanvas overlay", async () => {
        renderGame()

        const offcanvas = document.createElement("div")
        offcanvas.className = "offcanvas show"
        document.body.append(offcanvas)
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + j")).toBe(false),
        )

        pressJoinShortcut()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

        offcanvas.remove()
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + j")).toBe(true),
        )
        pressJoinShortcut()
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        expect(testState.join).not.toHaveBeenCalled()
    })

    it("does not join when the viewer is unauthenticated", () => {
        testState.user = null
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })
})

describe("Game active round composition", () => {
    it("composes playback, timeline, and contextual actions in the round panel", () => {
        const runningGame = game(GameState.Guessing)
        runningGame.players[0].state = PlayerState.Guessing
        testState.user = { ...user(), id: hostId }
        testState.game = runningGame

        renderGame()

        expect(
            screen.getByRole("region", { name: "Active round panel" }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole("heading", {
                name: "Host is placing the mystery song",
            }),
        ).toBeInTheDocument()
        expect(screen.getByText("Playback card")).toBeInTheDocument()
        expect(screen.getByText("Timeline selector")).toBeInTheDocument()
        expect(testState.hitPlayerProps).toMatchObject({ hit: null })
    })
})
