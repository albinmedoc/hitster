import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PlayerState, type Hit, type Player } from "../../entities"
import { HitPlayer } from "./hit-player"
import HitsView from "./hits-view"

const audio = vi.hoisted(() => ({
    sfxVolume: "0",
    options: [] as Array<{
        src: string[]
        format: string
        html5: boolean
        volume: number
    }>,
    instances: [] as Array<{
        play: ReturnType<typeof vi.fn>
        pause: ReturnType<typeof vi.fn>
        stop: ReturnType<typeof vi.fn>
        once: ReturnType<typeof vi.fn>
        volume: ReturnType<typeof vi.fn>
    }>,
}))

vi.mock("howler", () => ({
    Howl: class MockHowl {
        play = vi.fn()
        pause = vi.fn()
        stop = vi.fn()
        once = vi.fn()
        volume = vi.fn()

        constructor(options: {
            src: string[]
            format: string
            html5: boolean
            volume: number
        }) {
            audio.options.push(options)
            audio.instances.push(this)
        }
    },
}))

vi.mock("@uidotdev/usehooks", () => ({
    useLocalStorage: (key: string) => [
        key === "sfxVolume" ? audio.sfxVolume : "1.0",
    ],
}))
vi.mock("@lomray/event-manager", () => ({
    default: { publish: vi.fn() },
}))
vi.mock("../../hooks", () => ({ useModalShown: () => false }))
vi.mock("detect-browser", () => ({ detect: () => ({ name: "chrome" }) }))

const revealedHit: Hit = {
    id: "00000000-0000-4000-8000-000000000010",
    title: "Heroes",
    artist: "David Bowie",
    year: 1977,
    belongs_to: "",
    packs: [],
}

beforeEach(() => {
    vi.useRealTimers()
    audio.sfxVolume = "0"
    audio.options.length = 0
    audio.instances.length = 0
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: { hasBeenActive: false },
    })
})

describe("HitPlayer", () => {
    it("never plays a replaced source when its delayed start becomes stale", () => {
        vi.useFakeTimers()
        audio.sfxVolume = "1.0"
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: { hasBeenActive: true },
        })
        const { rerender } = render(<HitPlayer src="/hit-a" duration={20} />)

        expect(audio.instances).toHaveLength(1)

        rerender(<HitPlayer src="/hit-b" duration={20} />)
        expect(audio.instances).toHaveLength(2)

        act(() => vi.advanceTimersByTime(250))

        expect(audio.instances[0].play).not.toHaveBeenCalled()
        expect(audio.instances[1].play).toHaveBeenCalledOnce()
    })

    it("plays and stops through the large playback control while preserving the play callback", async () => {
        const onPlay = vi.fn()
        const user = userEvent.setup()
        render(
            <HitPlayer
                src="/api/games/party/hit?key=original"
                duration={20}
                autoplay={false}
                onPlay={onPlay}
            />,
        )

        const control = screen.getByRole("button", { name: "Play hit" })
        await user.click(control)

        await waitFor(() => expect(audio.instances).toHaveLength(1))
        expect(audio.options[0]).toMatchObject({
            format: "audio/mpeg",
            html5: true,
            volume: 1,
        })
        expect(audio.options[0].src[0]).toMatch(
            /^\/api\/games\/party\/hit\?key=original&cacheBust=/,
        )
        expect(audio.instances[0].play).toHaveBeenCalledOnce()
        expect(onPlay).toHaveBeenCalledOnce()
        expect(
            screen.getByRole("button", { name: "Stop hit" }),
        ).toBeInTheDocument()

        await user.click(screen.getByRole("button", { name: "Stop hit" }))

        expect(audio.instances[0].pause).toHaveBeenCalledOnce()
        expect(
            screen.getByRole("button", { name: "Play hit" }),
        ).toBeInTheDocument()
    })

    it("keeps mystery metadata hidden until a hit is revealed", () => {
        const { rerender } = render(
            <HitPlayer src="/hit" duration={20} autoplay={false} hit={null} />,
        )

        expect(screen.getByText("Mystery song")).toBeInTheDocument()
        expect(
            screen.getByText("Listen closely and place it on the timeline."),
        ).toBeInTheDocument()
        expect(screen.queryByText("Heroes")).toBeNull()

        rerender(
            <HitPlayer
                src="/hit"
                duration={0}
                autoplay={false}
                hit={revealedHit}
            />,
        )

        expect(screen.getByText("Heroes")).toBeInTheDocument()
        expect(screen.getByText("David Bowie")).toBeInTheDocument()
        expect(screen.getByText("1977")).toBeInTheDocument()
        expect(screen.queryByText("Mystery song")).toBeNull()
    })

    it("only loads won-hit samples on demand, stops peers after an update, and pauses on removal", async () => {
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: { hasBeenActive: true },
        })
        const player: Player = {
            id: "00000000-0000-4000-8000-000000000001",
            name: "Alex",
            state: PlayerState.Waiting,
            creator: true,
            hits: [
                { ...revealedHit, title: "First sample" },
                {
                    ...revealedHit,
                    id: "00000000-0000-4000-8000-000000000011",
                    title: "Second sample",
                },
            ],
            tokens: 2,
            turn_player: false,
            guess: null,
            slots: [],
            virtual: false,
        }
        const actions = userEvent.setup()
        const { rerender, unmount } = render(
            <HitsView player={player} gameId="party" />,
            { wrapper: MemoryRouter },
        )
        expect(audio.instances).toHaveLength(0)
        await actions.click(
            screen.getByRole("button", { name: "Play hit: First sample" }),
        )
        expect(audio.instances).toHaveLength(1)
        expect(audio.instances[0].play).toHaveBeenCalledOnce()

        rerender(
            <HitsView
                player={{
                    ...player,
                    tokens: 3,
                    hits: [...player.hits].reverse(),
                }}
                gameId="party"
            />,
        )
        await actions.click(
            screen.getByRole("button", { name: "Play hit: Second sample" }),
        )
        expect(audio.instances).toHaveLength(2)
        expect(audio.instances[0].pause).toHaveBeenCalledOnce()
        expect(audio.instances[1].play).toHaveBeenCalledOnce()
        unmount()
        expect(audio.instances[1].pause).toHaveBeenCalledOnce()
    })
})
