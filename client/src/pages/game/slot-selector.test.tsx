import EventManager from "@lomray/event-manager"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
    GameMode,
    GameState,
    PlayerState,
    type Game,
    type Player,
    type User,
} from "../../entities"
import { Events } from "../../events"
import SlotSelector from "./slot-selector"

type TestKeyEvent = {
    finalKeyEvent: { preventDefault: () => void }
}

const state = vi.hoisted(() => ({
    user: null as User | null,
    bindings: new Map<string, { onPressed: (event: TestKeyEvent) => void }>(),
    guess: vi.fn(),
    confirm: vi.fn(),
}))

vi.mock("@rwh/keystrokes", () => ({
    bindKeyCombo: (
        combo: string,
        handler: { onPressed: (event: TestKeyEvent) => void },
    ) => state.bindings.set(combo, handler),
    unbindKeyCombo: (combo: string) => state.bindings.delete(combo),
}))
vi.mock("../../context", () => ({ useContext: () => ({ user: state.user }) }))
vi.mock("../../services/games.service", () => ({
    default: class MockGameService {
        guess = state.guess
        confirm = state.confirm
    },
}))
vi.mock("detect-browser", () => ({ detect: () => ({ name: "chrome" }) }))

const alexId = "00000000-0000-4000-8000-000000000001"
const beaId = "00000000-0000-4000-8000-000000000002"

function player(overrides: Partial<Player> = {}): Player {
    return {
        id: alexId,
        name: "Alex",
        state: PlayerState.Guessing,
        creator: true,
        hits: [],
        tokens: 3,
        slots: [
            { id: 1, from_year: 0, to_year: 1980 },
            { id: 2, from_year: 1980, to_year: 2000 },
            { id: 3, from_year: 2000, to_year: 0 },
        ],
        turn_player: true,
        guess: null,
        virtual: false,
        ...overrides,
    }
}

function game(overrides: Partial<Game> = {}): Game {
    return {
        id: "party-room",
        players: [player()],
        state: GameState.Guessing,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
        ...overrides,
    }
}

function user(id = alexId): User {
    return {
        id,
        name: "Alex",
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

function press(combo: string) {
    act(() => {
        state.bindings.get(combo)?.onPressed({
            finalKeyEvent: { preventDefault: vi.fn() },
        })
    })
}

beforeEach(() => {
    state.user = user()
    state.bindings.clear()
    state.guess.mockReset().mockResolvedValue(undefined)
    state.confirm.mockReset().mockResolvedValue(undefined)
    vi.spyOn(EventManager, "publish").mockClear()
})

describe("SlotSelector timeline", () => {
    it("keeps occupied slots disabled and identifies their player without relying on color", () => {
        const occupied = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Waiting,
            turn_player: false,
            slots: [],
            guess: { id: 2, from_year: 1980, to_year: 2000 },
        })
        render(<SlotSelector game={game({ players: [player(), occupied] })} />)

        const slot = screen.getByRole("radio", {
            name: /between 1980 and 2000.*Occupied by Bea/,
        })
        expect(slot).toBeDisabled()
        expect(screen.getByText("Occupied by Bea")).toBeInTheDocument()
    })

    it("selects a timeline gap and submits the exact public guess payload", async () => {
        const currentGame = game()
        const userActions = userEvent.setup()
        render(<SlotSelector game={currentGame} />)

        const slot = screen.getByRole("radio", { name: /before 1980/ })
        await userActions.click(slot)

        expect(slot).toBeChecked()
        expect(screen.getByText("Selected")).toBeInTheDocument()
        expect(EventManager.publish).toHaveBeenCalledWith(Events.slotSelected, {
            unavailable: false,
            slot: currentGame.players[0].slots[0],
            from_year: 1980,
            to_year: 2000,
            slot_count: 3,
        })

        await userActions.click(
            screen.getByRole("button", { name: "Submit guess" }),
        )
        expect(state.guess).toHaveBeenCalledWith("party-room", 1, undefined)
    })

    it("allows an intercepting player to opt out with the exact local player identity", async () => {
        const interceptor = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Intercepting,
            turn_player: false,
            slots: [],
        })
        const currentGame = game({
            mode: GameMode.Local,
            state: GameState.Intercepting,
            players: [player({ state: PlayerState.Waiting }), interceptor],
        })
        const userActions = userEvent.setup()
        render(<SlotSelector game={currentGame} />)

        expect(
            screen.getByRole("radio", { name: "Don't intercept" }),
        ).toBeChecked()
        await userActions.click(
            screen.getByRole("button", { name: "Submit guess" }),
        )

        expect(state.guess).toHaveBeenCalledWith("party-room", null, beaId)
    })

    it("sends confirmation yes and no without changing their meaning", async () => {
        const confirmingPlayer = player({ state: PlayerState.Confirming })
        const userActions = userEvent.setup()
        render(
            <SlotSelector
                game={game({
                    state: GameState.Confirming,
                    players: [confirmingPlayer],
                })}
            />,
        )

        await userActions.click(screen.getByRole("button", { name: "No" }))
        await userActions.click(screen.getByRole("button", { name: "Yes" }))

        expect(state.confirm).toHaveBeenNthCalledWith(1, "party-room", false)
        expect(state.confirm).toHaveBeenNthCalledWith(2, "party-room", true)
    })

    it("preserves keyboard next, reset, and submit behavior and publications", async () => {
        const currentGame = game()
        render(<SlotSelector game={currentGame} />)

        press("alt + shift + ArrowDown")
        expect(screen.getByRole("radio", { name: /before 1980/ })).toBeChecked()
        expect(EventManager.publish).toHaveBeenCalledWith(Events.slotSelected, {
            unavailable: false,
            slot: currentGame.players[0].slots[0],
            from_year: 1980,
            to_year: 2000,
            slot_count: 3,
        })

        press("alt + shift + Backspace")
        expect(
            screen.getByRole("radio", { name: /before 1980/ }),
        ).not.toBeChecked()
        expect(EventManager.publish).toHaveBeenCalledWith(Events.slotSelected, {
            unavailable: true,
            slot: null,
            from_year: 1980,
            to_year: 2000,
            slot_count: 3,
        })

        press("alt + shift + ArrowUp")
        expect(screen.getByRole("radio", { name: /after 2000/ })).toBeChecked()
        expect(EventManager.publish).toHaveBeenCalledWith(Events.slotSelected, {
            unavailable: false,
            slot: currentGame.players[0].slots[2],
            from_year: 1980,
            to_year: 2000,
            slot_count: 3,
        })

        press("alt + shift + Backspace")
        press("alt + shift + ArrowDown")
        press("alt + shift + Enter")
        await waitFor(() =>
            expect(state.guess).toHaveBeenCalledWith(
                "party-room",
                1,
                undefined,
            ),
        )
    })

    it("renders safely when no turn player or timeline exists", () => {
        expect(() =>
            render(
                <SlotSelector
                    game={game({
                        players: [
                            player({
                                turn_player: false,
                                state: PlayerState.Waiting,
                                slots: [],
                            }),
                        ],
                    })}
                />,
            ),
        ).not.toThrow()
        expect(
            screen.getByText("No timeline available yet."),
        ).toBeInTheDocument()
        expect(() => press("alt + shift + ArrowDown")).not.toThrow()
        expect(() => press("alt + shift + ArrowUp")).not.toThrow()
        expect(() => press("alt + shift + Backspace")).not.toThrow()
    })
})
