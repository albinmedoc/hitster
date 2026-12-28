import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { GameMode, GameState } from "../../entities"
import GameActions from "./game-actions"
import type { GameRoomState } from "./game-state"

const detectedBrowser = vi.hoisted(() => ({ name: "chrome" as string | null }))

vi.mock("detect-browser", () => ({
    detect: () =>
        detectedBrowser.name === null ? null : { name: detectedBrowser.name },
}))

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
        showPlayers: false,
        onOpenPlayers: vi.fn(),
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
    beforeEach(() => {
        detectedBrowser.name = "chrome"
    })

    it("offers join to an outsider in an open room", async () => {
        const props = renderActions(baseRoomState)
        const user = userEvent.setup()

        const join = screen.getByRole("button", { name: "Join game" })
        expect(join).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+J")
        await user.click(join)
        expect(props.onJoinOrLeave).toHaveBeenCalledOnce()
        expect(screen.queryByRole("button", { name: "Start game" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Leave game" })).toBeNull()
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

    it("keeps local-player controls in local games and explains why they are disabled during play", () => {
        const { rerender } = render(
            <GameActions
                mode={GameMode.Local}
                state={GameState.Open}
                playerCount={2}
                showPlayers={false}
                onOpenPlayers={vi.fn()}
                roomState={{
                    ...baseRoomState,
                    isParticipant: true,
                    canJoin: false,
                    canAddLocalPlayer: true,
                }}
                onJoinOrLeave={vi.fn()}
                onStartOrStop={vi.fn()}
                onOpenSettings={vi.fn()}
                onAddLocalPlayer={vi.fn()}
            />,
        )
        expect(
            screen.getByRole("button", { name: "Add local player" }),
        ).toBeEnabled()

        rerender(
            <GameActions
                mode={GameMode.Public}
                state={GameState.Open}
                playerCount={2}
                showPlayers={false}
                onOpenPlayers={vi.fn()}
                roomState={{ ...baseRoomState, canJoin: false }}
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
                showPlayers={false}
                onOpenPlayers={vi.fn()}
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

    it("keeps room settings out of noncreator controls", () => {
        renderActions(baseRoomState)

        expect(
            screen.queryByRole("button", { name: "Game settings" }),
        ).not.toBeInTheDocument()
    })

    it("opens Players independently and uses a text-only leave button", async () => {
        const onOpenPlayers = vi.fn()
        const props = renderActions(
            {
                ...baseRoomState,
                isParticipant: true,
                canLeave: true,
                canJoin: false,
            },
            { showPlayers: true, onOpenPlayers },
        )
        const trigger = screen.getByRole("button", { name: "Players (2)" })
        expect(trigger).toHaveAttribute("aria-expanded", "true")
        await userEvent.click(trigger)
        expect(onOpenPlayers).toHaveBeenCalledOnce()
        const leave = screen.getByRole("button", { name: "Leave game" })
        expect(leave.querySelector("svg")).toBeNull()
        await userEvent.click(leave)
        expect(props.onJoinOrLeave).toHaveBeenCalledOnce()
    })

    it("routes start, settings, and add-local-player clicks only to their callbacks", async () => {
        const onStart = vi.fn()
        const onOpenSettings = vi.fn()
        const onAddLocalPlayer = vi.fn()
        const onJoinOrLeave = vi.fn()
        renderActions(
            {
                ...baseRoomState,
                currentPlayerId: "host",
                isParticipant: true,
                isCreator: true,
                canJoin: false,
                canLeave: true,
                canStart: true,
                canAddLocalPlayer: true,
            },
            {
                mode: GameMode.Local,
                onJoinOrLeave,
                onStartOrStop: onStart,
                onOpenSettings,
                onAddLocalPlayer,
            },
        )
        const user = userEvent.setup()

        await user.click(screen.getByRole("button", { name: "Start game" }))
        expect(onStart).toHaveBeenCalledOnce()
        expect(onOpenSettings).not.toHaveBeenCalled()
        expect(onAddLocalPlayer).not.toHaveBeenCalled()
        expect(onJoinOrLeave).not.toHaveBeenCalled()

        await user.click(screen.getByRole("button", { name: "Game settings" }))
        expect(onStart).toHaveBeenCalledOnce()
        expect(onOpenSettings).toHaveBeenCalledOnce()
        expect(onAddLocalPlayer).not.toHaveBeenCalled()
        expect(onJoinOrLeave).not.toHaveBeenCalled()

        await user.click(
            screen.getByRole("button", { name: "Add local player" }),
        )
        expect(onStart).toHaveBeenCalledOnce()
        expect(onOpenSettings).toHaveBeenCalledOnce()
        expect(onAddLocalPlayer).toHaveBeenCalledOnce()
        expect(onJoinOrLeave).not.toHaveBeenCalled()
    })

    it("routes a stop click only to the stop callback", async () => {
        const onStop = vi.fn()
        const onOpenSettings = vi.fn()
        const onAddLocalPlayer = vi.fn()
        const onJoinOrLeave = vi.fn()
        renderActions(
            {
                ...baseRoomState,
                currentPlayerId: "host",
                isParticipant: true,
                isCreator: true,
                canJoin: false,
                canLeave: true,
                canStop: true,
            },
            {
                state: GameState.Guessing,
                onJoinOrLeave,
                onStartOrStop: onStop,
                onOpenSettings,
                onAddLocalPlayer,
            },
        )
        const user = userEvent.setup()

        await user.click(screen.getByRole("button", { name: "Stop game" }))

        expect(onStop).toHaveBeenCalledOnce()
        expect(onOpenSettings).not.toHaveBeenCalled()
        expect(onAddLocalPlayer).not.toHaveBeenCalled()
        expect(onJoinOrLeave).not.toHaveBeenCalled()
    })

    it("includes enabled start and settings shortcuts in Firefox accessible names", () => {
        detectedBrowser.name = "firefox"
        renderActions({
            ...baseRoomState,
            currentPlayerId: "host",
            isParticipant: true,
            isCreator: true,
            canJoin: false,
            canLeave: true,
            canStart: true,
        })

        expect(
            screen.getByRole("button", {
                name: "Alt+Shift+S Start game",
            }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+S")
        expect(
            screen.getByRole("button", {
                name: "Alt+Shift+E Game settings",
            }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+E")
    })

    it("includes the enabled stop shortcut in the Firefox accessible name", () => {
        detectedBrowser.name = "firefox"
        renderActions(
            {
                ...baseRoomState,
                currentPlayerId: "host",
                isParticipant: true,
                isCreator: true,
                canJoin: false,
                canLeave: true,
                canStop: true,
            },
            { state: GameState.Guessing },
        )

        expect(
            screen.getByRole("button", {
                name: "Alt+Shift+S Stop game",
            }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+S")
    })

    it("keeps concise accessible names outside Firefox", () => {
        renderActions({
            ...baseRoomState,
            currentPlayerId: "host",
            isParticipant: true,
            isCreator: true,
            canJoin: false,
            canLeave: true,
            canStart: true,
        })

        expect(
            screen.getByRole("button", { name: "Start game" }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+S")
        expect(
            screen.getByRole("button", { name: "Game settings" }),
        ).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+E")
    })
})
