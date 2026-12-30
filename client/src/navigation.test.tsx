import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import i18n from "i18next"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it } from "vitest"
import { Dialog, Drawer } from "./components/ui/overlays"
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
    it("hands off from the drawer to settings without stacking focus scopes", async () => {
        const user = userEvent.setup()
        renderNavigation(makeUser(true))
        const opener = screen.getByRole("button", { name: "Main menu" })

        // Some browsers do not move focus to buttons on pointer activation.
        fireEvent.click(opener)
        expect(
            screen.getByRole("dialog", { name: "Main menu" }),
        ).toHaveAttribute("data-ui-overlay", "drawer")
        await user.click(screen.getByRole("button", { name: "Settings" }))

        const settings = await screen.findByRole("dialog", { name: "Settings" })
        expect(settings).toHaveAttribute("data-ui-overlay", "dialog")
        expect(document.querySelectorAll("[aria-modal=true]")).toHaveLength(1)
        await user.keyboard("{Escape}")
        await waitFor(() => expect(opener).toHaveFocus())
    })

    it("lets Escape dismiss the download status disclosure and keeps focus on its trigger", async () => {
        const user = userEvent.setup()
        renderNavigation(makeUser(true))
        const trigger = screen.getByRole("button", {
            name: "Hit status: finished",
        })

        await user.click(trigger)
        const content = document.getElementById(
            trigger.getAttribute("aria-controls")!,
        )
        expect(content).toBeVisible()
        await user.keyboard("{Escape}")

        expect(trigger).toHaveAttribute("aria-expanded", "false")
        expect(trigger).toHaveFocus()
        expect(content).not.toBeVisible()
    })

    it("dismisses Hit status on Escape after tabbing to Main menu without moving focus", async () => {
        const user = userEvent.setup()
        const navigation = renderNavigation(makeUser(true))
        const trigger = screen.getByRole("button", {
            name: "Hit status: finished",
        })
        const menu = screen.getByRole("button", { name: "Main menu" })

        await user.click(trigger)
        await user.tab()
        expect(menu).toHaveFocus()
        expect(trigger).toHaveAttribute("aria-expanded", "true")
        await user.keyboard("{Escape}")
        expect(trigger).toHaveAttribute("aria-expanded", "false")
        expect(menu).toHaveFocus()

        expect(fireEvent.keyDown(menu, { key: "Escape" })).toBe(true)
        await user.click(trigger)
        navigation.unmount()
        expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true)
    })

    it.each([
        ["dialog", Dialog],
        ["drawer", Drawer],
    ] as const)(
        "lets an open %s handle Escape before Hit status",
        async (kind, Overlay) => {
            const user = userEvent.setup()
            const account = makeUser(true)
            const view = (open: boolean) => (
                <MemoryRouter>
                    <Navigation user={account} />
                    <Overlay
                        open={open}
                        title="Room overlay"
                        closeLabel="Close"
                        onClose={() => navigation.rerender(view(false))}
                    />
                </MemoryRouter>
            )
            const navigation = render(view(false))
            const trigger = screen.getByRole("button", {
                name: "Hit status: finished",
            })
            await user.click(trigger)
            navigation.rerender(view(true))
            expect(
                screen.getByRole("dialog", { name: "Room overlay" }),
            ).toHaveAttribute("data-ui-overlay", kind)

            await user.keyboard("{Escape}")
            expect(
                screen.queryByRole("dialog", { name: "Room overlay" }),
            ).not.toBeInTheDocument()
            expect(trigger).toHaveAttribute("aria-expanded", "true")
            await waitFor(() => expect(trigger).toHaveFocus())
            await user.keyboard("{Escape}")
            expect(trigger).toHaveAttribute("aria-expanded", "false")
        },
    )

    it("organizes shortcut help in a named table with column headers", async () => {
        const user = userEvent.setup()
        renderNavigation(makeUser(true))
        const opener = screen.getByRole("button", { name: "Main menu" })
        await user.click(opener)
        await user.click(
            screen.getByRole("button", { name: "Keyboard shortcuts" }),
        )

        expect(
            await screen.findByRole("table", { name: "Keyboard shortcuts" }),
        ).toBeVisible()
        expect(
            screen.getByRole("columnheader", { name: "Keyboard shortcut" }),
        ).toBeVisible()
        await user.keyboard("{Escape}")
        await waitFor(() => expect(opener).toHaveFocus())
    })

    it("links to the fork's source, main changelog, and pull requests", async () => {
        const user = userEvent.setup()
        const fork = "https://github.com/albinmedoc/hitster"
        renderNavigation(makeUser(true))

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
            "href",
            fork,
        )
        expect(screen.getByRole("link", { name: "Changelog" })).toHaveAttribute(
            "href",
            `${fork}/blob/main/CHANGELOG.md`,
        )
        expect(
            screen.getByRole("link", { name: "Pull requests" }),
        ).toHaveAttribute("href", `${fork}/pulls`)
        expect(screen.queryByRole("link", { name: /issue/i })).toBeNull()
        expect(screen.getByText(/Toni Barth & Friends/)).toBeInTheDocument()
    })

    it("opens an accessible mobile menu for a virtual player", async () => {
        const user = userEvent.setup()
        renderNavigation(
            makeUser(true, "A very long generated party player name"),
        )

        expect(screen.getByText("Hitster")).toBeInTheDocument()
        expect(screen.getByText("Game Lobby")).toBeInTheDocument()
        expect(screen.getByText("Browse hits")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(screen.queryAllByText(/A very long generated/)).toHaveLength(0)
        expect(
            screen.queryByRole("link", { name: "Login" }),
        ).not.toBeInTheDocument()
        expect(
            screen.queryByRole("link", { name: "Register" }),
        ).not.toBeInTheDocument()
    })

    it("shows logout for a signed-in administrator", async () => {
        const user = userEvent.setup()
        const administrator = makeUser(false, "Mina")
        administrator.permissions.write_packs = true
        renderNavigation(administrator)

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(screen.getAllByText("Mina")).toHaveLength(2)
        expect(
            screen.getByRole("button", { name: "Logout" }),
        ).toBeInTheDocument()
        expect(
            screen.queryByRole("link", { name: "Register" }),
        ).not.toBeInTheDocument()
    })

    it("does not show account controls for a legacy ordinary player session", async () => {
        const user = userEvent.setup()
        const player = makeUser(false)
        player.permissions.write_issues = true
        renderNavigation(player)

        await user.click(screen.getByRole("button", { name: "Main menu" }))

        expect(
            screen.queryByRole("button", { name: "Logout" }),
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
