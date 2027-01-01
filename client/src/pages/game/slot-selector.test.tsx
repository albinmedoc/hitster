import EventManager from "@lomray/event-manager"
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react"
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
import { deriveGameRoundState } from "./game-state"
import SlotSelector from "./slot-selector"

const state = vi.hoisted(() => ({
    user: null as User | null,
    guess: vi.fn(),
    confirm: vi.fn(),
}))

vi.mock("../../services/games.service", () => ({
    default: class MockGameService {
        guess = state.guess
        confirm = state.confirm
    },
}))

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

function ViewerSlotSelector({
    game,
    backgroundBlocked,
}: {
    game: Game
    backgroundBlocked?: boolean
}) {
    return (
        <SlotSelector
            game={game}
            backgroundBlocked={backgroundBlocked}
            round={deriveGameRoundState(game, state.user?.id)}
        />
    )
}

beforeEach(() => {
    state.user = user()
    state.guess.mockReset().mockResolvedValue(undefined)
    state.confirm.mockReset().mockResolvedValue(undefined)
    vi.spyOn(EventManager, "publish").mockClear()
})

describe("SlotSelector timeline", () => {
    it("blocks confirmation while a room overlay owns focus", async () => {
        const confirming = game({
            state: GameState.Confirming,
            players: [player({ state: PlayerState.Confirming })],
        })
        const { rerender } = render(
            <ViewerSlotSelector game={confirming} backgroundBlocked />,
        )
        fireEvent.click(screen.getByRole("button", { name: "Yes" }))
        expect(state.confirm).not.toHaveBeenCalled()

        rerender(<ViewerSlotSelector game={confirming} />)
        await userEvent.click(screen.getByRole("button", { name: "Yes" }))
        expect(state.confirm).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            true,
        )
    })

    it("keeps occupied slots disabled and identifies their player without relying on color", () => {
        const occupied = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Waiting,
            turn_player: false,
            slots: [],
            guess: { id: 2, from_year: 1980, to_year: 2000 },
        })
        render(
            <ViewerSlotSelector
                game={game({ players: [player(), occupied] })}
            />,
        )

        const slot = screen.getByRole("radio", {
            name: /between 1980 and 2000.*Occupied by Bea/,
        })
        expect(slot).toBeDisabled()
        expect(screen.getByText("Occupied by Bea")).toBeInTheDocument()
    })

    it("reveals the occupied-slot hint by keyboard as well as by mouse", async () => {
        const occupied = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Waiting,
            turn_player: false,
            slots: [],
            guess: { id: 2, from_year: 1980, to_year: 2000 },
        })
        const userActions = userEvent.setup()
        render(
            <ViewerSlotSelector
                game={game({ players: [player(), occupied] })}
            />,
        )
        const target = screen.getByRole("group", {
            name: /between 1980 and 2000.*Occupied by Bea/,
        })
        const first = screen.getByRole("radio", { name: /before 1980/ })
        act(() => first.focus())
        await userActions.tab()
        expect(target).toHaveFocus()
        expect(screen.getByRole("tooltip")).toHaveTextContent("Bea")
        await userActions.keyboard("{Escape}")
        expect(screen.queryByRole("tooltip")).toBeNull()
        expect(target).toHaveFocus()
        await userActions.tab()
        await userActions.hover(target)
        expect(screen.getByRole("tooltip")).toHaveTextContent("Bea")
        await userActions.unhover(target)
        expect(screen.queryByRole("tooltip")).toBeNull()
    })

    it("keeps occupied choices unchecked when the user selects one radio in the timeline group", async () => {
        const occupied = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Waiting,
            turn_player: false,
            slots: [],
            guess: { id: 2, from_year: 1980, to_year: 2000 },
        })
        const userActions = userEvent.setup()
        render(
            <ViewerSlotSelector
                game={game({ players: [player(), occupied] })}
            />,
        )

        const group = screen.getByRole("radiogroup", { name: "Timeline" })
        const occupiedSlot = screen.getByRole("radio", {
            name: /between 1980 and 2000.*Occupied by Bea/,
        })
        const availableSlot = screen.getByRole("radio", { name: /before 1980/ })

        await userActions.click(availableSlot)

        expect(availableSlot).toBeChecked()
        expect(occupiedSlot).not.toBeChecked()
        expect(occupiedSlot).toBeDisabled()
        expect(group).toContainElement(availableSlot)
        expect(group).toContainElement(occupiedSlot)
        expect(
            within(group).getAllByRole("radio", { checked: true }),
        ).toHaveLength(1)
        expect(availableSlot).toHaveAttribute("name", "timeline-slot")
        expect(occupiedSlot).toHaveAttribute("name", "timeline-slot")
    })

    it("selects a timeline gap and submits the exact public guess payload", async () => {
        const currentGame = game()
        const userActions = userEvent.setup()
        render(<ViewerSlotSelector game={currentGame} />)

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
        expect(state.guess).toHaveBeenCalledWith(
            "party-room",
            1,
            undefined,
            undefined,
        )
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
        render(<ViewerSlotSelector game={currentGame} />)

        expect(
            screen.getByRole("radio", { name: "Don't intercept" }),
        ).toBeChecked()
        const group = screen.getByRole("radiogroup", { name: "Timeline" })
        const optOut = screen.getByRole("radio", { name: "Don't intercept" })
        expect(group).toContainElement(optOut)
        expect(optOut).toHaveAttribute("name", "timeline-slot")
        const slot = screen.getByRole("radio", { name: /before 1980/ })
        await userActions.click(slot)
        expect(slot).toBeChecked()

        await userActions.click(group.querySelector(".timeline-opt-out")!)
        expect(optOut).toBeChecked()
        expect(slot).not.toBeChecked()
        await userActions.click(
            screen.getByRole("button", { name: "Submit guess" }),
        )

        expect(state.guess).toHaveBeenCalledWith(
            "party-room",
            null,
            beaId,
            undefined,
        )
    })

    it("allows an intercepting player to submit the default remote opt-out with Enter", async () => {
        const interceptor = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Intercepting,
            creator: false,
            turn_player: false,
            slots: [],
        })
        state.user = user(beaId)
        render(
            <ViewerSlotSelector
                game={game({
                    state: GameState.Intercepting,
                    players: [
                        player({ state: PlayerState.Waiting }),
                        interceptor,
                    ],
                })}
            />,
        )

        screen.getByRole("button", { name: "Submit guess" }).focus()
        await userEvent.keyboard("{Enter}")

        await waitFor(() =>
            expect(state.guess).toHaveBeenCalledWith(
                "party-room",
                null,
                undefined,
                undefined,
            ),
        )
    })

    it("sends confirmation yes and no without changing their meaning", async () => {
        const confirmingPlayer = player({ state: PlayerState.Confirming })
        const userActions = userEvent.setup()
        render(
            <ViewerSlotSelector
                game={game({
                    state: GameState.Confirming,
                    players: [confirmingPlayer],
                })}
            />,
        )

        await userActions.keyboard("{Alt>}{Shift>}ny{/Shift}{/Alt}")
        expect(state.confirm).not.toHaveBeenCalled()
        screen.getByRole("button", { name: "No" }).focus()
        await userActions.keyboard(" ")
        await userActions.click(screen.getByRole("button", { name: "Yes" }))

        expect(state.confirm).toHaveBeenNthCalledWith(1, "party-room", false)
        expect(state.confirm).toHaveBeenNthCalledWith(2, "party-room", true)
    })

    it("offers no timeline or submit control to a waiting player", () => {
        const waitingPlayer = player({
            id: beaId,
            name: "Bea",
            state: PlayerState.Waiting,
            creator: false,
            turn_player: false,
            slots: [],
        })
        const currentGame = game({
            players: [player(), waitingPlayer],
        })
        state.user = user(beaId)
        render(<ViewerSlotSelector game={currentGame} />)

        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
        expect(EventManager.publish).not.toHaveBeenCalledWith(
            Events.slotSelected,
            expect.objectContaining({ unavailable: false }),
        )
        expect(state.guess).not.toHaveBeenCalled()
    })

    it("uses native radio arrow navigation and submits the selected slot with Enter", async () => {
        const currentGame = game()
        const userActions = userEvent.setup()
        render(<ViewerSlotSelector game={currentGame} />)

        await userActions.tab() // Focus the scrollable timeline.
        await userActions.tab()
        const first = screen.getByRole("radio", { name: /before 1980/ })
        expect(first).toHaveFocus()
        await userActions.keyboard(" ")
        expect(first).toBeChecked()
        await userActions.keyboard("{ArrowDown}")
        const second = screen.getByRole("radio", {
            name: /between 1980 and 2000/,
        })
        expect(second).toHaveFocus()
        expect(second).toBeChecked()
        expect(first).not.toBeChecked()
        expect(EventManager.publish).toHaveBeenCalledWith(Events.slotSelected, {
            unavailable: false,
            slot: currentGame.players[0].slots[1],
            from_year: 1980,
            to_year: 2000,
            slot_count: 3,
        })

        await userActions.tab()
        expect(
            screen.getByRole("button", { name: "Submit guess" }),
        ).toHaveFocus()
        await userActions.keyboard("{Enter}")
        expect(state.guess).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            2,
            undefined,
            undefined,
        )
    })

    it("renders safely when no turn player or timeline exists", () => {
        expect(() =>
            render(
                <ViewerSlotSelector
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
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
    })
})
