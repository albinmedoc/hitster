import { HelmetProvider } from "@dr.pogodin/react-helmet"
import { act, render } from "@testing-library/react"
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
    join: vi.fn<() => Promise<void>>(),
    navigate: vi.fn(),
    showError: vi.fn(),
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

vi.mock("../hooks", () => ({
    useModalShown: () => false,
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
vi.mock("./game/game-actions", () => ({ default: () => null }))
vi.mock("./game/game-header", () => ({ default: () => null }))
vi.mock("./game/hit-player", () => ({ HitPlayer: () => null }))
vi.mock("./game/leave-game-question", () => ({ default: () => null }))
vi.mock("./game/player-roster", () => ({ default: () => null }))
vi.mock("./game/settings", () => ({ default: () => null }))
vi.mock("./game/slot-selector", () => ({ default: () => null }))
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
    vi.stubGlobal("EventSource", MockEventSource)
})

describe("Game join keyboard shortcut", () => {
    it("does not join when a nonparticipant views a running game", () => {
        testState.game = game(GameState.Guessing)
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })

    it("joins once when an authenticated nonparticipant views an open game", () => {
        renderGame()

        pressJoinShortcut()

        expect(testState.join).toHaveBeenCalledOnce()
        expect(testState.join).toHaveBeenCalledWith("party-room")
    })

    it("does not join when the viewer is unauthenticated", () => {
        testState.user = null
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })
})
