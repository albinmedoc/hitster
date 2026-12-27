import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"
import { GameMode, GameState, type Game } from "../entities"
import { LobbyView } from "./lobby.page"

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

function renderLobby(games: Game[] | undefined, onCreateGame = vi.fn()) {
    render(
        <MemoryRouter>
            <LobbyView games={games} canCreate onCreateGame={onCreateGame} />
        </MemoryRouter>,
    )
    return onCreateGame
}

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
        expect(screen.getByRole("link", { name: "Join game" })).toHaveAttribute(
            "href",
            "/game/party-room",
        )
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
