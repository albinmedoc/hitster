import EventManager from "@lomray/event-manager"
import { act, render } from "@testing-library/react"
import { expect, it } from "vitest"
import { PlayerState } from "./entities"
import { Events, type JoinedGameData } from "./events"
import NotificationPlayer from "./notification-player"

it("announces the joined player's name as literal text", () => {
    const { container } = render(<NotificationPlayer user={null} />)

    act(() => {
        EventManager.publish(Events.joinedGame, {
            player: {
                id: "00000000-0000-4000-8000-000000000001",
                name: "<em>Rae</em>",
                state: PlayerState.Waiting,
                creator: false,
                hits: [],
                tokens: 0,
                slots: [],
                turn_player: false,
                guess: null,
                virtual: false,
            },
        } satisfies JoinedGameData)
    })

    const announcement = container.querySelector("p[aria-live]")
    expect(announcement).toHaveTextContent("<em>Rae</em> joined the game")
    expect(announcement?.children).toHaveLength(0)
})
