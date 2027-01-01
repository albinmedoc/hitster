import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"
import { GameMode, GameState } from "../../entities"
import GameHeader from "./game-header"

function renderHeader(
    overrides: Partial<React.ComponentProps<typeof GameHeader>> = {},
) {
    return render(
        <MemoryRouter
            initialEntries={["/game/party-room?unrelated=query#fragment"]}
        >
            <GameHeader
                gameId="party-room"
                mode={GameMode.Private}
                state={GameState.Guessing}
                isParticipant
                isCreator
                {...overrides}
            />
        </MemoryRouter>,
    )
}

describe("GameHeader", () => {
    it("identifies a solo session without offering an invitation after a run", () => {
        renderHeader({ mode: GameMode.Solo, state: GameState.Open })
        expect(
            screen.getByRole("heading", { name: "Solo practice" }),
        ).toBeVisible()
        expect(
            screen.queryByRole("button", { name: "Invite players" }),
        ).not.toBeInTheDocument()
    })
    it.each([GameMode.Public, GameMode.Private])(
        "copies the canonical room link for a participant in an open %s game",
        async (mode) => {
            const user = userEvent.setup()
            const writeText = vi.spyOn(navigator.clipboard, "writeText")
            renderHeader({ mode, state: GameState.Open, isCreator: false })

            const invite = screen.getByRole("button", {
                name: "Invite players",
            })
            expect(invite).toHaveAttribute("aria-expanded", "false")
            await user.click(invite)
            expect(invite).toHaveAttribute("aria-expanded", "true")

            const url = `${window.location.origin}/game/party-room`
            expect(
                screen.getByRole("textbox", { name: "Invitation link" }),
            ).toHaveValue(url)
            await user.click(
                screen.getByRole("button", { name: "Copy invitation" }),
            )
            expect(writeText).toHaveBeenCalledWith(url)
            expect(screen.getByRole("status")).toHaveTextContent(
                "Invitation copied.",
            )
            writeText.mockRestore()
        },
    )

    it("keeps the link available for manual copying when clipboard permission is denied", async () => {
        const user = userEvent.setup()
        const writeText = vi.spyOn(navigator.clipboard, "writeText")
        writeText.mockRejectedValue(
            new DOMException("Denied", "NotAllowedError"),
        )
        renderHeader({ state: GameState.Open })

        await user.click(screen.getByRole("button", { name: "Invite players" }))
        await user.click(
            screen.getByRole("button", { name: "Copy invitation" }),
        )
        expect(screen.getByRole("status")).toHaveTextContent(
            "Couldn't copy automatically. Copy the invitation link manually.",
        )
        const field = screen.getByRole<HTMLInputElement>("textbox", {
            name: "Invitation link",
        })
        expect(field).toHaveAttribute("readonly")
        expect(field).toHaveClass("tw:min-h-target", "tw:ui-focus")
        await user.click(field)
        expect(field.selectionStart).toBe(0)
        expect(field.selectionEnd).toBe(field.value.length)
        writeText.mockRestore()
    })

    it("renders an accessible inline QR only while the invitation is expanded", async () => {
        const user = userEvent.setup()
        renderHeader({ state: GameState.Open })
        const invite = screen.getByRole("button", { name: "Invite players" })
        expect(
            screen.queryByRole("img", { name: "Invitation QR code" }),
        ).toBeNull()

        invite.focus()
        await user.keyboard("{Enter}")
        const qr = screen.getByRole("img", { name: "Invitation QR code" })
        expect(qr.tagName).toBe("svg")
        expect(qr.querySelector("path")).not.toBeNull()
        expect(qr.querySelector("image")).toBeNull()

        await user.keyboard("{Enter}")
        expect(
            screen.queryByRole("img", { name: "Invitation QR code" }),
        ).toBeNull()
        expect(invite).toHaveFocus()
    })

    it.each([
        { mode: GameMode.Local, state: GameState.Open, isParticipant: true },
        {
            mode: GameMode.Public,
            state: GameState.Guessing,
            isParticipant: true,
        },
        {
            mode: GameMode.Public,
            state: GameState.Intercepting,
            isParticipant: true,
        },
        {
            mode: GameMode.Private,
            state: GameState.Confirming,
            isParticipant: true,
        },
        { mode: GameMode.Private, state: GameState.Open, isParticipant: false },
    ])(
        "does not offer invitations for $mode/$state (participant: $isParticipant)",
        (room) => {
            renderHeader({ ...room, isCreator: false })
            expect(
                screen.queryByRole("button", { name: "Invite players" }),
            ).toBeNull()
        },
    )

    it("exposes the room identity and room-specific lobby navigation", () => {
        renderHeader()

        expect(
            screen.getByRole("heading", { name: "Game room party-room" }),
        ).toBeInTheDocument()
        const back = screen.getByRole("link", {
            name: "Back to lobby from room party-room",
        })
        expect(back).toHaveAttribute("href", "/")
        expect(back).toHaveClass("tw:min-h-target", "tw:ui-focus")
        expect(screen.getByText("Private game")).toBeInTheDocument()
        expect(screen.getByText("Running")).toBeInTheDocument()
        expect(screen.getByText("You are the host")).toBeInTheDocument()
    })
})
