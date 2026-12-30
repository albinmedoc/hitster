import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import WelcomeModal from "./welcome"

const getAllPacks = vi.fn()

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((resolvePromise) => {
        resolve = resolvePromise
    })

    return { promise, resolve }
}

vi.mock("../services/hits.service", () => ({
    default: class {
        getAllPacks = getAllPacks
    },
}))

vi.mock("@lomray/event-manager", () => ({
    default: { publish: vi.fn() },
}))

beforeEach(() => {
    getAllPacks.mockResolvedValue([
        { id: "classic", name: "Classic", hits: 100 },
    ])
})

describe("WelcomeModal", () => {
    it("progresses through the three-step quick guide and returns with Back", async () => {
        const user = userEvent.setup()
        render(<WelcomeModal show onHide={vi.fn()} />)

        expect(
            await screen.findByText("Listen to a mystery song"),
        ).toBeInTheDocument()
        expect(screen.getByText("Step 1 of 3")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Next" }))
        expect(screen.getByText("Place it on the timeline")).toBeInTheDocument()
        expect(screen.getByText("Step 2 of 3")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Back" }))
        expect(screen.getByText("Listen to a mystery song")).toBeInTheDocument()
    })

    it("announces the complete current step after Next", async () => {
        const user = userEvent.setup()
        render(<WelcomeModal show onHide={vi.fn()} />)

        await screen.findByText("Listen to a mystery song")
        await user.click(screen.getByRole("button", { name: "Next" }))

        const liveRegion = screen
            .getByText("Step 2 of 3")
            .closest('[role="status"]')
        expect(liveRegion).toHaveAttribute("aria-live", "polite")
        expect(liveRegion).toHaveAttribute("aria-atomic", "true")
        expect(liveRegion).toHaveTextContent("Step 2 of 3")
        expect(liveRegion).toHaveTextContent("Place it on the timeline")
        expect(liveRegion).toHaveTextContent(
            "Decide where the song belongs among the hits you already know.",
        )
        expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-live")
    })

    it("closes from Skip and the final Start playing action", async () => {
        const user = userEvent.setup()
        const onHide = vi.fn()
        const { rerender } = render(<WelcomeModal show onHide={onHide} />)

        await screen.findByText("Listen to a mystery song")
        await user.click(screen.getByRole("button", { name: "Skip" }))
        expect(onHide).toHaveBeenCalledTimes(1)

        onHide.mockClear()
        rerender(<WelcomeModal show onHide={onHide} />)
        await user.click(screen.getByRole("button", { name: "Next" }))
        await user.click(screen.getByRole("button", { name: "Next" }))
        await user.click(screen.getByRole("button", { name: "Start playing" }))
        expect(onHide).toHaveBeenCalledTimes(1)
    })

    it("closes from the header and resets to step one when reopened", async () => {
        const user = userEvent.setup()
        const onHide = vi.fn()
        const { rerender } = render(<WelcomeModal show onHide={onHide} />)

        await screen.findByText("Listen to a mystery song")
        await user.click(screen.getByRole("button", { name: "Next" }))
        expect(screen.getByText("Step 2 of 3")).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Close" }))
        expect(onHide).toHaveBeenCalledTimes(1)

        rerender(<WelcomeModal show={false} onHide={onHide} />)
        rerender(<WelcomeModal show onHide={onHide} />)

        expect(await screen.findByText("Step 1 of 3")).toBeInTheDocument()
        expect(screen.getByText("Listen to a mystery song")).toBeInTheDocument()
    })

    it("uses the same reset close path when the modal requests dismissal", async () => {
        const user = userEvent.setup()
        const onHide = vi.fn()
        const { rerender } = render(<WelcomeModal show onHide={onHide} />)

        await screen.findByText("Listen to a mystery song")
        await user.click(screen.getByRole("button", { name: "Next" }))
        await user.keyboard("{Escape}")

        expect(onHide).toHaveBeenCalledTimes(1)
        rerender(<WelcomeModal show={false} onHide={onHide} />)
        rerender(<WelcomeModal show onHide={onHide} />)
        expect(await screen.findByText("Step 1 of 3")).toBeInTheDocument()
    })

    it("shows a translated error and retries when pack loading fails", async () => {
        const user = userEvent.setup()
        const rejection = new Error("network unavailable")
        getAllPacks
            .mockRejectedValueOnce(rejection)
            .mockResolvedValueOnce([
                { id: "classic", name: "Classic", hits: 100 },
            ])
        const unhandledRejection = vi.fn()
        window.addEventListener("unhandledrejection", unhandledRejection)

        render(<WelcomeModal show onHide={vi.fn()} />)
        await user.click(screen.getByText("Detailed guide"))

        expect(
            await screen.findByText(
                "We couldn't load the song packs. Please try again.",
            ),
        ).toBeInTheDocument()
        expect(screen.queryByText("Loading...")).toBeNull()
        expect(unhandledRejection).not.toHaveBeenCalled()

        await user.click(screen.getByRole("button", { name: "Retry" }))

        expect(await screen.findByText("Features")).toBeInTheDocument()
        expect(getAllPacks).toHaveBeenCalledTimes(2)
        window.removeEventListener("unhandledrejection", unhandledRejection)
    })

    it("treats an empty pack list as loaded content", async () => {
        const user = userEvent.setup()
        getAllPacks.mockResolvedValueOnce([])

        render(<WelcomeModal show onHide={vi.fn()} />)
        await user.click(screen.getByText("Detailed guide"))

        expect(
            await screen.findByText(/a total of 0 hits in 0 packs/),
        ).toBeInTheDocument()
        expect(screen.queryByText("Loading...")).toBeNull()
    })

    it("ignores a stale request after the modal closes and reopens", async () => {
        const user = userEvent.setup()
        const firstRequest =
            deferred<{ id: string; name: string; hits: number }[]>()
        const secondRequest =
            deferred<{ id: string; name: string; hits: number }[]>()
        getAllPacks
            .mockReturnValueOnce(firstRequest.promise)
            .mockReturnValueOnce(secondRequest.promise)
        const { rerender } = render(<WelcomeModal show onHide={vi.fn()} />)

        await waitFor(() => expect(getAllPacks).toHaveBeenCalledTimes(1))
        rerender(<WelcomeModal show={false} onHide={vi.fn()} />)
        rerender(<WelcomeModal show onHide={vi.fn()} />)
        await waitFor(() => expect(getAllPacks).toHaveBeenCalledTimes(2))
        await user.click(screen.getByText("Detailed guide"))
        secondRequest.resolve([{ id: "latest", name: "Latest", hits: 200 }])
        expect(
            await screen.findByText(/a total of 200 hits in 1 packs/),
        ).toBeInTheDocument()

        firstRequest.resolve([{ id: "old", name: "Old", hits: 50 }])

        expect(
            await screen.findByText(/a total of 200 hits in 1 packs/),
        ).toBeInTheDocument()
        expect(screen.queryByText(/a total of 50 hits in 1 packs/)).toBeNull()
    })

    it("shows loading instead of stale pack content when reopened", async () => {
        const user = userEvent.setup()
        const reopenedRequest =
            deferred<{ id: string; name: string; hits: number }[]>()
        getAllPacks
            .mockResolvedValueOnce([{ id: "old", name: "Old", hits: 100 }])
            .mockReturnValueOnce(reopenedRequest.promise)
        const onHide = vi.fn()
        const { rerender } = render(<WelcomeModal show onHide={onHide} />)
        await user.click(screen.getByText("Detailed guide"))
        expect(
            await screen.findByText(/a total of 100 hits in 1 packs/),
        ).toBeInTheDocument()

        rerender(<WelcomeModal show={false} onHide={onHide} />)
        rerender(<WelcomeModal show onHide={onHide} />)

        expect(await screen.findByText("Loading...")).toBeInTheDocument()
        expect(screen.queryByText(/a total of 100 hits in 1 packs/)).toBeNull()
    })

    it("links guide tabs to their panels and supports End and Home", async () => {
        const user = userEvent.setup()
        render(<WelcomeModal show onHide={vi.fn()} />)
        await user.click(screen.getByText("Detailed guide"))

        const basic = await screen.findByRole("tab", { name: "Basic" })
        await user.click(basic)
        await user.keyboard("{End}")
        const advanced = screen.getByRole("tab", { name: "Advanced" })
        expect(advanced).toHaveFocus()
        expect(advanced).toHaveAttribute("aria-controls")
        expect(
            screen.getByRole("tabpanel", { name: "Advanced" }),
        ).toHaveAttribute("id", advanced.getAttribute("aria-controls"))
        await user.keyboard("{Home}")
        expect(basic).toHaveFocus()
        expect(basic).toHaveAttribute("aria-selected", "true")
    })

    it("keeps the detailed guide and advanced rules reachable", async () => {
        const user = userEvent.setup()
        render(<WelcomeModal show onHide={vi.fn()} />)

        await screen.findByText("Listen to a mystery song")
        await user.click(screen.getByText("Detailed guide"))

        expect(screen.getByText("Features")).toBeInTheDocument()
        expect(screen.getByText("How to play the game")).toBeInTheDocument()

        await user.click(screen.getByRole("tab", { name: "Advanced" }))
        expect(
            screen.getByText(/list of advanced features and settings/),
        ).toBeInTheDocument()
    })
})
