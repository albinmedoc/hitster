import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RoundPanel from "./round-panel"

describe("RoundPanel", () => {
    it("announces only the changing round status as a polite atomic update", () => {
        render(
            <RoundPanel
                status="Bea is intercepting"
                hasTurn={true}
                playback={<button>Play mystery song</button>}
                move={<div>Timeline choices</div>}
                actions={<button>Skip song</button>}
            />,
        )

        const panel = screen.getByRole("region", { name: "Active round" })
        const status = screen.getByRole("status")

        expect(status).toHaveTextContent("Bea is intercepting")
        expect(status).toHaveAttribute("aria-live", "polite")
        expect(status).toHaveAttribute("aria-atomic", "true")
        expect(panel).not.toHaveAttribute("aria-live")
        expect(status).not.toContainElement(
            screen.getByRole("button", { name: "Play mystery song" }),
        )
    })

    it("organizes the active turn into status, playback, timeline, and action areas", () => {
        render(
            <RoundPanel
                status="Alex is choosing a place on the timeline"
                hasTurn={true}
                playback={<button>Play mystery song</button>}
                move={<div>Timeline choices</div>}
                actions={<button>Skip song</button>}
            />,
        )

        const panel = screen.getByRole("region", { name: "Active round" })
        expect(within(panel).getByText("Current turn")).toBeInTheDocument()
        expect(
            within(panel).getByText("Alex is choosing a place on the timeline"),
        ).toBeInTheDocument()
        expect(
            within(panel).getByRole("group", { name: "Now playing" }),
        ).toContainElement(
            screen.getByRole("button", { name: "Play mystery song" }),
        )
        expect(within(panel).getByText("Timeline choices")).toBeInTheDocument()
        expect(
            within(panel).getByRole("group", { name: "Round actions" }),
        ).toContainElement(screen.getByRole("button", { name: "Skip song" }))
    })
})
