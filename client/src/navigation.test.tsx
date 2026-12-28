import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import i18n from "i18next"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it } from "vitest"
import type { User } from "./entities"
import Navigation from "./navigation"

function makeUser(virtual: boolean, name = "Party Player"): User {
    return {
        id: "00000000-0000-4000-8000-000000000001",
        name,
        virtual,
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

function renderNavigation(user: User) {
    return render(
        <MemoryRouter>
            <Navigation user={user} />
        </MemoryRouter>,
    )
}

afterEach(async () => {
    await i18n.changeLanguage("en")
})

describe("Navigation", () => {
    it("opens an accessible mobile menu for a virtual player", async () => {
        const user = userEvent.setup()
        renderNavigation(
            makeUser(true, "A very long generated party player name"),
        )

        expect(screen.getByText("Hitster")).toBeInTheDocument()
        expect(screen.getByText("Game Lobby")).toBeInTheDocument()
        expect(screen.getByText("Browse hits")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(screen.getAllByText(/A very long generated/)).toHaveLength(2)
        expect(screen.getByRole("link", { name: "Login" })).toBeInTheDocument()
        expect(
            screen.getByRole("link", { name: "Register" }),
        ).toBeInTheDocument()
    })

    it("shows account actions for a registered player", async () => {
        const user = userEvent.setup()
        renderNavigation(makeUser(false, "Mina"))

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(screen.getAllByText("Mina")).toHaveLength(2)
        expect(
            screen.getByRole("button", { name: "Logout" }),
        ).toBeInTheDocument()
        expect(
            screen.queryByRole("link", { name: "Register" }),
        ).not.toBeInTheDocument()
    })

    it("localizes the mobile menu close control", async () => {
        await i18n.changeLanguage("de")
        const user = userEvent.setup()
        renderNavigation(makeUser(true))

        await user.click(screen.getByRole("button", { name: "Hauptmenü" }))

        expect(
            screen.getByRole("button", { name: "Schließen" }),
        ).toBeInTheDocument()
        await i18n.changeLanguage("en")
    })
})
