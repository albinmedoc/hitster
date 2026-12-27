import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import WelcomeModal from "./welcome"

const getAllPacks = vi.fn()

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
