import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { GameMode, GameState } from "../../entities"
import GameActions from "./game-actions"
import type { GameRoomState } from "./game-state"

const baseRoomState: GameRoomState = {
    currentPlayerId: null,
    isParticipant: false,
    isCreator: false,
    canEdit: false,
    canJoin: true,
    canLeave: false,
    canStart: false,
    canStop: false,
    leaveRequiresConfirmation: false,
    canAddLocalPlayer: false,
}

function renderActions(
    roomState: GameRoomState,
    overrides: Partial<React.ComponentProps<typeof GameActions>> = {},
) {
    const props: React.ComponentProps<typeof GameActions> = {
        mode: GameMode.Public,
        state: GameState.Open,
        playerCount: 2,
        roomState,
        onJoinOrLeave: vi.fn(),
        onStartOrStop: vi.fn(),
        onOpenSettings: vi.fn(),
        onAddLocalPlayer: vi.fn(),
        ...overrides,
    }
    render(<GameActions {...props} />)
    return props
}

describe("GameActions", () => {
    it("offers join to an outsider in an open room", async () => {
        const props = renderActions(baseRoomState)
        const user = userEvent.setup()

        const join = screen.getByRole("button", { name: "Join game" })
        expect(join).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+J")
        await user.click(join)
        expect(props.onJoinOrLeave).toHaveBeenCalledOnce()
        expect(screen.queryByRole("button", { name: "Start game" })).toBeNull()
    })

    it("offers leave and stop to a creator in a running room", () => {
        renderActions(
            {
                ...baseRoomState,
                currentPlayerId: "host",
                isParticipant: true,
                isCreator: true,
                canJoin: false,
                canLeave: true,
                canStop: true,
                leaveRequiresConfirmation: true,
            },
            { state: GameState.Guessing },
        )

        expect(
            screen.getByRole("button", { name: "Leave game" }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+Q")
        expect(
            screen.getByRole("button", { name: "Stop game" }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+S")
        expect(
            screen.getByText("You will be asked to confirm before leaving."),
        ).toBeInTheDocument()
    })

    it("keeps the start label concise and explains the disabled requirement", () => {
        renderActions(
            {
                ...baseRoomState,
                currentPlayerId: "host",
                isParticipant: true,
                isCreator: true,
                canJoin: false,
                canLeave: true,
            },
            { playerCount: 1 },
        )

        expect(
            screen.getByRole("button", { name: "Start game" }),
        ).toBeDisabled()
        expect(
            screen.getByText("At least two players must be part of a game"),
        ).toBeInTheDocument()
    })

    it("shows local-player controls only to the creator and explains unavailable states", () => {
        const { rerender } = render(
            <GameActions
                mode={GameMode.Local}
                state={GameState.Open}
                playerCount={2}
                roomState={{
                    ...baseRoomState,
                    isParticipant: true,
                    canJoin: false,
                }}
                onJoinOrLeave={vi.fn()}
                onStartOrStop={vi.fn()}
                onOpenSettings={vi.fn()}
                onAddLocalPlayer={vi.fn()}
            />,
        )
        expect(
            screen.queryByRole("button", { name: "Add local player" }),
        ).toBeNull()

        rerender(
            <GameActions
                mode={GameMode.Local}
                state={GameState.Guessing}
                playerCount={2}
                roomState={{
                    ...baseRoomState,
                    currentPlayerId: "host",
                    isParticipant: true,
                    isCreator: true,
                    canJoin: false,
                    canLeave: true,
                }}
                onJoinOrLeave={vi.fn()}
                onStartOrStop={vi.fn()}
                onOpenSettings={vi.fn()}
                onAddLocalPlayer={vi.fn()}
            />,
        )

        expect(
            screen.getByRole("button", { name: "Add local player" }),
        ).toBeDisabled()
        expect(
            screen.getByText(
                "Local players can only be added while the game is open.",
            ),
        ).toBeInTheDocument()
    })

    it("keeps settings available for noncreators", () => {
        renderActions(baseRoomState)

        expect(
            screen.getByRole("button", { name: "Game settings" }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+E")
    })
})
