import { HelmetProvider } from "@dr.pogodin/react-helmet"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { createMemoryRouter, Outlet, RouterProvider } from "react-router"
import { beforeEach, expect, it, vi } from "vitest"
import type { Context } from "../../context"
import { HitSearchFilter, type FullHit } from "../../entities"
import Browser from "../browser.page"
import CreateHit from "../create-hit.page"
import Hit from "../hit.page"

const api = vi.hoisted(() => ({
    searchHits: vi.fn(),
    createHit: vi.fn(),
    updateHit: vi.fn(),
    deleteHit: vi.fn(),
    createIssue: vi.fn(),
    deleteIssue: vi.fn(),
    updatePack: vi.fn(),
    createPack: vi.fn(),
    deletePack: vi.fn(),
    exportHits: vi.fn(),
}))
vi.mock("../../services/hits.service", () => ({
    default: class {
        constructor() {
            return api
        }
    },
}))
vi.mock("react-youtube", () => ({ default: () => null }))
vi.mock("altcha", () => ({}))

const packs = [
    { id: "p1", name: "Starter", hits: 65 },
    { id: "p2", name: "Extras", hits: 10 },
]
const hit: FullHit = {
    id: "h1",
    title: "Synthetic title",
    artist: "Synthetic artist",
    year: 2001,
    belongs_to: "Fixture",
    playback_offset: 2,
    yt_id: "abcdefg1234",
    packs: ["p1"],
}

function mount(path: string, permissions: Record<string, boolean> = {}) {
    const context = {
        user: { permissions },
        showError: vi.fn(),
    } as unknown as Context
    const router = createMemoryRouter(
        [
            {
                element: <Outlet context={context} />,
                HydrateFallback: () => null,
                children: [
                    {
                        path: "/hits",
                        loader: () => packs,
                        element: <Browser />,
                    },
                    {
                        path: "/hits/create",
                        loader: () => packs,
                        element: <CreateHit />,
                    },
                    {
                        path: "/hits/:id",
                        loader: () => [hit, packs],
                        element: <Hit />,
                    },
                ],
            },
        ],
        { initialEntries: ["/hits", path] },
    )
    render(
        <HelmetProvider>
            <RouterProvider router={router} />
        </HelmetProvider>,
    )
    return router
}

beforeEach(() => {
    vi.clearAllMocks()
    api.searchHits.mockResolvedValue({
        results: [hit],
        start: 51,
        end: 65,
        total: 65,
    })
    api.createPack.mockResolvedValue({ id: "p3", name: "New pack", hits: 0 })
})

it("exposes copied pagination URLs and hides issue controls without permission", async () => {
    const router = mount("/hits?p=2&q=test&packs=p1&filter=hasIssues")
    expect(
        await screen.findByRole("searchbox", { name: "Search" }),
    ).toHaveValue("test")
    const table = await screen.findByRole("table", { name: "Browse hits" })
    expect(table).toContainElement(
        await screen.findByRole("link", { name: hit.title }),
    )
    expect(
        screen.queryByRole("columnheader", { name: "Issues" }),
    ).not.toBeInTheDocument()
    expect(
        screen.queryByRole("link", { name: "Create hit" }),
    ).not.toBeInTheDocument()
    expect(api.searchHits).toHaveBeenLastCalledWith(
        expect.objectContaining({
            start: 51,
            query: "test",
            packs: ["p1"],
            filters: [],
            parts: undefined,
        }),
    )
    const previous = screen.getByRole("link", { name: "Previous" })
    expect(
        new URL(
            previous.getAttribute("href")!,
            "http://localhost",
        ).searchParams.get("q"),
    ).toBe("test")
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("2")
    fireEvent.click(previous)
    await waitFor(() => expect(router.state.location.search).toContain("p=1"))
})

it("does not start dragging a sort criterion with Space", async () => {
    mount("/hits")
    const user = userEvent.setup()
    const title = await screen.findByText("Title", { selector: "li *" })

    fireEvent.keyDown(title, { key: " ", code: "Space" })
    await user.keyboard("{ArrowDown}")

    expect(title.closest('[aria-pressed="true"]')).toBeNull()
})

it("reorders sort criteria using a focused move button", async () => {
    const router = mount("/hits")
    const user = userEvent.setup()
    const move = await screen.findByRole("button", { name: "Flytta Title nedåt" })
    move.focus()
    await user.keyboard("{Enter}")

    expect(router.state.location.search).toContain(
        "sort_by=artist&sort_by=title",
    )
    expect(move).toHaveFocus()
})

it("uses a labeled native create form and preserves the payload and selected packs", async () => {
    mount("/hits/create", { write_hits: true })
    const title = await screen.findByRole("textbox", { name: "Title" })
    const youtube = screen.getByLabelText(/YouTube URL/i)
    const save = screen.getByRole("button", { name: "Save" })
    expect(youtube).toHaveAccessibleDescription()
    expect(save).toBeDisabled()
    fireEvent.change(title, { target: { value: "Fixture title" } })
    fireEvent.click(screen.getByRole("checkbox", { name: "Starter" }))
    fireEvent.change(youtube, {
        target: { value: "https://www.youtube.com/watch?v=abcdefg1234" },
    })
    expect(save).toBeEnabled()
    fireEvent.submit(title.closest("form")!)
    await waitFor(() =>
        expect(api.createHit).toHaveBeenCalledWith({
            title: "Fixture title",
            artist: "",
            year: 0,
            belongs_to: "",
            playback_offset: 0,
            packs: ["p1"],
            yt_id: "abcdefg1234",
        }),
    )
    await waitFor(() => expect(title).toHaveValue(""))
    expect(screen.getByRole("checkbox", { name: "Starter" })).toBeChecked()
})

it("submits edits from the native form and retains the loaded hit ID", async () => {
    mount("/hits/h1", { write_hits: true })
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }))
    const title = screen.getByRole("textbox", { name: "Title" })
    fireEvent.change(title, { target: { value: "Edited title" } })
    fireEvent.submit(title.closest("form")!)
    await waitFor(() =>
        expect(api.updateHit).toHaveBeenCalledWith({
            ...hit,
            title: "Edited title",
        }),
    )
})

it("names the delete dialog and requires explicit confirmation", async () => {
    const router = mount("/hits/h1", { write_hits: true })
    const remove = await screen.findByRole("button", { name: "Delete" })
    fireEvent.click(remove)
    const dialog = screen.getByRole("dialog", { name: "Delete hit" })
    fireEvent.keyDown(dialog, { key: "Escape" })
    expect(dialog).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "No" }))
    expect(api.deleteHit).not.toHaveBeenCalled()
    fireEvent.click(remove)
    fireEvent.click(screen.getByRole("button", { name: "Yes" }))
    await waitFor(() => expect(api.deleteHit).toHaveBeenCalledWith("h1"))
    await waitFor(() => expect(router.state.location.pathname).toBe("/hits"))
})

it("reopens the pack list and focuses the same pack after a rename reorders it", async () => {
    mount("/hits?p=2", { write_packs: true })
    fireEvent.click(
        await screen.findByRole("button", { name: /packs: 2 \/ 2/i }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Edit: Starter" }))
    const dialog = await screen.findByRole("dialog", { name: "Edit pack" })
    expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(1)
    const name = screen.getByRole("textbox", { name: "Pack" })
    expect(dialog).toContainElement(name)
    fireEvent.change(name, { target: { value: "Alpha" } })
    fireEvent.submit(name.closest("form")!)
    expect(
        await screen.findByRole("dialog", { name: "Packs" }),
    ).toBeInTheDocument()
    await waitFor(() =>
        expect(
            screen.getByRole("button", { name: "Edit: Alpha" }),
        ).toHaveFocus(),
    )
    expect(api.updatePack).toHaveBeenCalledWith("p1", "Alpha")
})

it("submits a trimmed issue through the labeled form only after ALTCHA verifies", async () => {
    mount("/hits/h1", { write_issues: true })
    fireEvent.click(await screen.findByRole("button", { name: "Report issue" }))
    const dialog = screen.getByRole("dialog", { name: "Report issue" })
    const message = screen.getByRole("textbox", { name: "Issue message" })
    const form = message.closest("form")!
    const submit = screen.getByRole("button", { name: "Submit issue" })
    fireEvent.change(message, { target: { value: "  Wrong year  " } })
    expect(submit).toBeDisabled()
    fireEvent.submit(form)
    expect(api.createIssue).not.toHaveBeenCalled()
    const widget = dialog.querySelector("altcha-widget")!
    expect(widget).toHaveAttribute("challengeurl", "/api/altcha")
    const token = document.createElement("input")
    token.type = "hidden"
    token.name = "altchaToken"
    token.value = "test-token"
    widget.append(token)
    fireEvent(
        widget,
        new CustomEvent("statechange", { detail: { state: "verified" } }),
    )
    expect(submit).toBeEnabled()
    fireEvent.submit(form)
    await waitFor(() =>
        expect(api.createIssue).toHaveBeenCalledWith(
            "h1",
            "Wrong year",
            "test-token",
        ),
    )
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
})

it("keeps a failed report and its error in the same dialog", async () => {
    api.createIssue.mockRejectedValueOnce(new Error("Fixture failure"))
    mount("/hits/h1", { write_issues: true })
    fireEvent.click(await screen.findByRole("button", { name: "Report issue" }))
    const dialog = screen.getByRole("dialog", { name: "Report issue" })
    const message = screen.getByRole("textbox", { name: "Issue message" })
    fireEvent.change(message, { target: { value: "Wrong year" } })
    const widget = dialog.querySelector("altcha-widget")!
    const token = document.createElement("input")
    token.type = "hidden"
    token.name = "altchaToken"
    token.value = "test-token"
    widget.append(token)
    fireEvent(
        widget,
        new CustomEvent("statechange", { detail: { state: "verified" } }),
    )
    fireEvent.submit(message.closest("form")!)
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Fixture failure",
    )
    expect(dialog).toContainElement(screen.getByRole("alert"))
    expect(message).toHaveValue("Wrong year")
    expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(1)
})

it("restores the create-pack opener and selects the new pack when all were selected", async () => {
    mount("/hits", { write_packs: true })
    const opener = await screen.findByRole("button", { name: /packs: 2 \/ 2/i })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.click(screen.getByRole("button", { name: "Create pack" }))
    const name = await screen.findByRole("textbox", { name: "Pack" })
    fireEvent.change(name, { target: { value: "New pack" } })
    fireEvent.submit(name.closest("form")!)
    expect(
        await screen.findByRole("checkbox", { name: /^New pack/ }),
    ).toBeChecked()
    expect(screen.getByRole("button", { name: "Create pack" })).toHaveFocus()
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(opener).toHaveFocus())
    expect(api.createPack).toHaveBeenCalledWith("New pack")
})

it("retains the administrator issue filter in query requests", async () => {
    mount("/hits?p=2", { read_issues: true })
    fireEvent.click(
        await screen.findByRole("checkbox", { name: "Only hits with issues" }),
    )
    await waitFor(() =>
        expect(api.searchHits).toHaveBeenLastCalledWith(
            expect.objectContaining({
                start: 1,
                filters: [HitSearchFilter.HasIssues],
            }),
        ),
    )
})
