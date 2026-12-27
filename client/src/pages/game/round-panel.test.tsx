import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RoundPanel from "./round-panel"

describe("RoundPanel", () => {
    it("organizes the active turn into status, playback, timeline, and action areas", () => {
        render(
            <RoundPanel
                status="Alex is choosing a place on the timeline"
                playback={<button>Play mystery song</button>}
                timeline={<div>Timeline choices</div>}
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
        expect(
            within(panel).getByRole("group", { name: "Timeline" }),
        ).toHaveTextContent("Timeline choices")
        expect(
            within(panel).getByRole("group", { name: "Round actions" }),
        ).toContainElement(screen.getByRole("button", { name: "Skip song" }))
    })
})
