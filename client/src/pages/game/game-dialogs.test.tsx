import { act, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, expect, it, vi } from "vitest"
import { GameMode, GameState, type Game } from "../../entities"
import AddLocalPlayer from "./add-local-player"
import LeaveGameQuestion from "./leave-game-question"
import ReplaceClipDialog from "./replace-clip-dialog"
import GameSettings from "./settings"

const service = vi.hoisted(() => ({
    addPlayer: vi.fn(),
    update: vi.fn(),
    getAllPacks: vi.fn(),
}))

vi.mock("../../services/games.service", () => ({
    default: class {
        addPlayer = service.addPlayer
        update = service.update
    },
}))
vi.mock("../../services/hits.service", () => ({
    default: class {
        getAllPacks = service.getAllPacks
    },
}))

const room: Game = {
    id: "local-room",
    state: GameState.Open,
    mode: GameMode.Local,
    players: [],
    hit_duration: 20,
    start_tokens: 3,
    goal: 10,
    hit: null,
    packs: ["pack-a"],
    last_scored: null,
}

beforeEach(() => {
    vi.clearAllMocks()
    service.getAllPacks.mockResolvedValue([
        { id: "pack-a", name: "Pack A", hits: 3 },
        { id: "pack-b", name: "Pack B", hits: 4 },
    ])
})

it("focuses the local player name and adds exactly the submitted name on Enter", async () => {
    const user = userEvent.setup()
    const onHide = vi.fn()
    render(<AddLocalPlayer game={room} show onHide={onHide} />)
    const dialog = within(
        screen.getByRole("dialog", { name: "Add local player" }),
    )
    const name = dialog.getByRole("textbox", { name: "Name" })
    expect(name).toHaveFocus()
    expect(
        dialog.getByRole("button", { name: "Add local player" }),
    ).toBeDisabled()
    await user.keyboard("Table Guest{Enter}")
    expect(service.addPlayer).toHaveBeenCalledExactlyOnceWith(
        room.id,
        "Table Guest",
    )
    expect(onHide).toHaveBeenCalledTimes(1)
})

it("saves labelled room controls and the selected pack IDs with native form submission", async () => {
    const user = userEvent.setup()
    const onHide = vi.fn()
    const { rerender } = render(
        <GameSettings game={room} editable show={false} onHide={onHide} />,
    )
    rerender(<GameSettings game={room} editable show onHide={onHide} />)
    const dialog = within(screen.getByRole("dialog", { name: "Game settings" }))
    const goal = await dialog.findByRole("spinbutton", { name: "Goal" })
    expect(goal).toHaveValue(10)
    await user.clear(goal)
    await user.type(goal, "{Backspace}0")
    expect(goal).toBeInvalid()
    await user.click(dialog.getByRole("button", { name: "Save" }))
    expect(service.update).not.toHaveBeenCalled()
    await user.type(goal, "{Backspace}8")
    await user.click(dialog.getByRole("checkbox", { name: "Select all" }))
    expect(dialog.getByRole("checkbox", { name: /Pack B/ })).toBeChecked()
    await user.click(dialog.getByRole("checkbox", { name: /Pack A/ }))
    await user.click(dialog.getByRole("button", { name: "Save" }))
    expect(service.update).toHaveBeenCalledExactlyOnceWith(room.id, {
        goal: 8,
        start_tokens: 3,
        hit_duration: 20,
        packs: ["pack-b"],
    })
})

it("keeps room settings read-only for a running game", async () => {
    render(
        <GameSettings
            game={{ ...room, state: GameState.Guessing }}
            editable={false}
            show
            onHide={vi.fn()}
        />,
    )
    const dialog = within(screen.getByRole("dialog", { name: "Game settings" }))
    expect(
        await dialog.findByRole("spinbutton", { name: "Goal" }),
    ).toBeDisabled()
    expect(dialog.getByRole("checkbox", { name: /Pack A/ })).toBeDisabled()
    expect(
        dialog.getByRole("button", { name: "The game is already running" }),
    ).toBeDisabled()
})

it("keeps a failed settings save in the same modal and lets the host retry", async () => {
    service.update.mockRejectedValueOnce(new Error("Synthetic save failure"))
    const user = userEvent.setup()
    const onHide = vi.fn()
    render(<GameSettings game={room} editable show onHide={onHide} />)
    const dialog = screen.getByRole("dialog", { name: "Game settings" })
    const panel = within(dialog)
    const save = await panel.findByRole("button", { name: "Save" })
    await user.click(save)
    expect(await panel.findByRole("alert")).toHaveTextContent(
        "Synthetic save failure",
    )
    expect(screen.getAllByRole("dialog")).toEqual([dialog])
    expect(onHide).not.toHaveBeenCalled()
    await user.click(save)
    expect(onHide).toHaveBeenCalledTimes(1)
})

it("requires an explicit answer when leaving a running game", async () => {
    const user = userEvent.setup()
    const onHide = vi.fn()
    render(<LeaveGameQuestion show onHide={onHide} />)
    const dialog = screen.getByRole("dialog", { name: "Leave game" })
    expect(dialog).toHaveAccessibleDescription(/leave the game while/)
    await user.keyboard("{Escape}")
    expect(onHide).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole("button", { name: "No" }))
    expect(onHide).toHaveBeenCalledExactlyOnceWith(false)
})

it("keeps pending replacement modal until the request reaches a result", async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    let reject!: (error: unknown) => void
    const onConfirm = vi.fn(
        () =>
            new Promise<void>((_, failure) => {
                reject = failure
            }),
    )
    render(<ReplaceClipDialog onCancel={onCancel} onConfirm={onConfirm} />)
    const dialog = screen.getByRole("dialog", { name: "Replace clip" })
    expect(dialog).toHaveAttribute("data-ui-overlay", "dialog")
    const panel = within(dialog)
    expect(dialog).toHaveAccessibleDescription(/turn and token balances/)
    await user.click(
        panel.getByRole("button", { name: "Replace without using a token" }),
    )
    await user.keyboard("{Escape}")
    expect(onCancel).not.toHaveBeenCalled()
    expect(
        panel.getByRole("button", { name: "Replacing clip…" }),
    ).toBeDisabled()
    expect(panel.queryByRole("button", { name: "Close" })).toBeNull()
    await act(async () => reject({ status: 422 }))
    expect(panel.getByRole("alert")).toBeVisible()
    await user.click(panel.getByRole("button", { name: "Cancel" }))
    expect(onCancel).toHaveBeenCalledTimes(1)
})
