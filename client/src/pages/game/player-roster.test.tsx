import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { PlayerState, type Player } from "../../entities"
import PlayerRoster from "./player-roster"

vi.mock("./hits-view", () => ({
    default: ({
        show,
        player,
        onHide,
    }: {
        show: boolean
        player: Player
        onHide: () => void
    }) =>
        show ? (
            <div data-testid={`hits-${player.id}`}>
                Open hits
                <button onClick={onHide}>Hide hits for {player.name}</button>
            </div>
        ) : null,
}))

const hostId = "00000000-0000-4000-8000-000000000001"
const guestId = "00000000-0000-4000-8000-000000000002"

function player(
    id: string,
    name: string,
    overrides: Partial<Player> = {},
): Player {
    return {
        id,
        name,
        state: PlayerState.Waiting,
        creator: false,
        hits: [],
        tokens: 3,
        slots: [],
        turn_player: false,
        guess: null,
        virtual: false,
        ...overrides,
    }
}

const players = [
    player(hostId, "Mina", {
        creator: true,
        turn_player: true,
        hits: [
            {
                id: "00000000-0000-4000-8000-000000000011",
                artist: "Artist",
                title: "Song",
                year: 2000,
                packs: [],
                belongs_to: "",
            },
        ],
    }),
    player(guestId, "Jo", {
        tokens: 1,
        hits: [
            {
                id: "00000000-0000-4000-8000-000000000012",
                artist: "Another artist",
                title: "Another song",
                year: 2001,
                packs: [],
                belongs_to: "",
            },
        ],
    }),
]

function renderRoster(
    overrides: Partial<React.ComponentProps<typeof PlayerRoster>> = {},
) {
    const props: React.ComponentProps<typeof PlayerRoster> = {
        gameId: "party-room",
        players,
        currentUserId: hostId,
        isCreator: true,
        openedHitsPlayerId: null,
        onShowHits: vi.fn(),
        onHideHits: vi.fn(),
        onKick: vi.fn(),
        ...overrides,
    }
    render(<PlayerRoster {...props} />)
    return props
}

describe("PlayerRoster", () => {
    it("renders player identity, host, current turn, hits, and tokens", () => {
        renderRoster()

        expect(
            screen.getByRole("article", { name: "Player Mina" }),
        ).toHaveTextContent("Host")
        expect(
            screen.getByRole("article", { name: "Player Mina" }),
        ).toHaveTextContent("Current turn")
        expect(
            screen.getByRole("article", { name: "Player Mina" }),
        ).toHaveTextContent("1 Hit")
        expect(
            screen.getByRole("article", { name: "Player Jo" }),
        ).toHaveTextContent("1 Token")
    })

    it("uses player IDs for distinct hits and kick actions", async () => {
        const props = renderRoster()
        const user = userEvent.setup()

        await user.click(
            screen.getByRole("button", { name: "View hits for Mina" }),
        )
        await user.click(
            screen.getByRole("button", { name: "View hits for Jo" }),
        )
        await user.click(screen.getByRole("button", { name: "Kick Jo" }))

        expect(props.onShowHits).toHaveBeenNthCalledWith(1, hostId)
        expect(props.onShowHits).toHaveBeenNthCalledWith(2, guestId)
        expect(props.onKick).toHaveBeenCalledWith(guestId)
        expect(screen.getByRole("button", { name: "Kick Mina" })).toBeDisabled()
    })

    it("opens hits by stable player ID and hides creator controls from guests", () => {
        renderRoster({
            currentUserId: guestId,
            isCreator: false,
            openedHitsPlayerId: hostId,
        })

        expect(screen.getByTestId(`hits-${hostId}`)).toBeInTheDocument()
        expect(screen.queryByTestId(`hits-${guestId}`)).not.toBeInTheDocument()
        expect(
            screen.queryByRole("button", { name: /Kick/ }),
        ).not.toBeInTheDocument()
    })

    it("routes the open hits view hide action to onHideHits", async () => {
        const props = renderRoster({ openedHitsPlayerId: hostId })
        const user = userEvent.setup()

        await user.click(
            screen.getByRole("button", { name: "Hide hits for Mina" }),
        )

        expect(props.onHideHits).toHaveBeenCalledOnce()
        expect(props.onShowHits).not.toHaveBeenCalled()
        expect(props.onKick).not.toHaveBeenCalled()
    })
})
