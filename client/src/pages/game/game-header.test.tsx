import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { describe, expect, it } from "vitest"
import { GameMode, GameState } from "../../entities"
import GameHeader from "./game-header"

function renderHeader() {
    render(
        <MemoryRouter>
            <GameHeader
                gameId="party-room"
                mode={GameMode.Private}
                state={GameState.Guessing}
                isParticipant
                isCreator
            />
        </MemoryRouter>,
    )
}

describe("GameHeader", () => {
    it("exposes the room identity and room-specific lobby navigation", () => {
        renderHeader()

        expect(
            screen.getByRole("heading", { name: "Game room party-room" }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole("link", {
                name: "Back to lobby from room party-room",
            }),
        ).toHaveAttribute("href", "/")
        expect(screen.getByText("Private game")).toBeInTheDocument()
        expect(screen.getByText("Running")).toBeInTheDocument()
        expect(screen.getByText("You are the host")).toBeInTheDocument()
    })
})
