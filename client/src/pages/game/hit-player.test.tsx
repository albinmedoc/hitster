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
        preload: boolean
        html5: boolean
        volume: number
    }>,
    failOnLoad: false,
    instances: [] as Array<{
        load: ReturnType<typeof vi.fn>
        play: ReturnType<typeof vi.fn>
        pause: ReturnType<typeof vi.fn>
        stop: ReturnType<typeof vi.fn>
        once: ReturnType<typeof vi.fn>
        unload: ReturnType<typeof vi.fn>
        volume: ReturnType<typeof vi.fn>
    }>,
}))

vi.mock("howler", () => ({
    Howl: class MockHowl {
        play = vi.fn()
        pause = vi.fn()
        stop = vi.fn()
        once = vi.fn()
        load = vi.fn(() => {
            if (audio.failOnLoad)
                this.once.mock.calls.find(
                    ([event]) => event === "loaderror",
                )?.[1]()
        })
        unload = vi.fn()
        volume = vi.fn()

        constructor(options: (typeof audio.options)[number]) {
            audio.options.push(options)
            audio.instances.push(this)
            if (options.preload !== false) this.load()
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
    audio.failOnLoad = false
    audio.options.length = 0
    audio.instances.length = 0
    Object.defineProperty(navigator, "userActivation", {
        configurable: true,
        value: { hasBeenActive: false },
    })
})

describe("HitPlayer", () => {
    function emit(index: number, event: string) {
        const callback = audio.instances[index].once.mock.calls.find(
            ([name]) => name === event,
        )?.[1]
        if (callback) act(() => callback())
    }

    it("uses Howler's MP3 format and handles a failure as soon as loading starts", () => {
        audio.failOnLoad = true
        render(
            <HitPlayer
                src="/api/games/party/hit?clip_id=opaque"
                duration={20}
            />,
        )

        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        expect(audio.options[0]).toMatchObject({
            format: "mp3",
            preload: false,
        })
        expect(
            screen.getByRole("button", { name: "Retry playback" }),
        ).toBeVisible()
        expect(audio.instances[0].play).not.toHaveBeenCalled()
    })

    it("requests manual retry playback in the gesture even when the start sound is enabled", () => {
        vi.useFakeTimers()
        audio.sfxVolume = "1.0"
        render(<HitPlayer src="/hit-a" duration={20} />)
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        emit(0, "playerror")

        act(() =>
            screen.getByRole("button", { name: "Retry playback" }).click(),
        )
        expect(audio.instances[1].play).toHaveBeenCalledOnce()
    })

    it("only announces playback after the player starts and times the clip from that callback", () => {
        vi.useFakeTimers()
        const { getByRole } = render(<HitPlayer src="/hit-a" duration={2} />)
        act(() => getByRole("button", { name: "Play hit" }).click())
        expect(screen.getByText("Loading audio…")).toBeInTheDocument()
        act(() => vi.advanceTimersByTime(3000))
        expect(screen.getByText("Loading audio…")).toBeInTheDocument()
        emit(0, "play")
        expect(screen.getByText("Playing now")).toBeInTheDocument()
        act(() => vi.advanceTimersByTime(2000))
        expect(screen.getByText("Ready to play")).toBeInTheDocument()
        expect(audio.instances[0].pause).toHaveBeenCalledOnce()
    })

    it("retries the same source locally and offers recovery only after a retry fails", () => {
        vi.useFakeTimers()
        const recover = vi.fn()
        render(
            <HitPlayer
                src="/hit-a?clip=original"
                duration={20}
                onReplace={recover}
            />,
        )
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        emit(0, "loaderror")
        expect(screen.getByText("Audio playback failed")).toBeInTheDocument()
        expect(
            screen.queryByRole("button", { name: "Replace clip" }),
        ).toBeNull()
        act(() =>
            screen.getByRole("button", { name: "Retry playback" }).click(),
        )
        expect(
            audio.options.map(({ src }) => src[0].split("&cacheBust=")[0]),
        ).toEqual(["/hit-a?clip=original", "/hit-a?clip=original"])
        emit(0, "play")
        expect(screen.getByText("Loading audio…")).toBeInTheDocument()
        emit(1, "playerror")
        act(() => screen.getByRole("button", { name: "Replace clip" }).click())
        expect(recover).toHaveBeenCalledOnce()
    })

    it("ignores callbacks after cancellation and times out a stalled attempt", () => {
        vi.useFakeTimers()
        const { rerender, unmount } = render(
            <HitPlayer src="/hit-a" duration={20} />,
        )
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        act(() => screen.getByRole("button", { name: "Stop hit" }).click())
        emit(0, "playerror")
        expect(screen.getByText("Ready to play")).toBeInTheDocument()
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        act(() => vi.advanceTimersByTime(15000))
        expect(screen.getByText("Audio playback failed")).toBeInTheDocument()
        rerender(<HitPlayer src="/hit-b" duration={20} />)
        emit(1, "play")
        expect(screen.getByText("Ready to play")).toBeInTheDocument()
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        unmount()
        emit(2, "play")
        expect(vi.getTimerCount()).toBe(0)
    })
    it("does not start a clip whose queued play reaches the reconnect window", () => {
        vi.useFakeTimers()
        audio.sfxVolume = "1.0"
        const canStartPlayback = vi.fn(() => true)
        render(
            <HitPlayer
                src="/hit-a"
                duration={20}
                canStartPlayback={canStartPlayback}
            />,
        )
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        canStartPlayback.mockReturnValue(false)
        act(() => vi.advanceTimersByTime(250))
        expect(audio.instances[0].play).not.toHaveBeenCalled()
        expect(audio.instances[0].unload).toHaveBeenCalledOnce()
        expect(vi.getTimerCount()).toBe(0)
    })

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
            format: "mp3",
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

    it("keeps Stop usable while playback starts are blocked", () => {
        const { rerender } = render(<HitPlayer src="/hit-a" duration={20} />)
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        emit(0, "play")

        rerender(<HitPlayer src="/hit-a" duration={20} playbackBlocked />)
        const stop = screen.getByRole("button", { name: "Stop hit" })
        expect(audio.instances[0].pause).not.toHaveBeenCalled()
        expect(stop).toBeEnabled()
        act(() => stop.click())
        expect(audio.instances[0].pause).toHaveBeenCalledOnce()
        expect(screen.getByRole("button", { name: "Play hit" })).toBeDisabled()
    })

    it("blocks retries until playback starts are allowed again", () => {
        const { rerender } = render(<HitPlayer src="/hit-a" duration={20} />)
        act(() => screen.getByRole("button", { name: "Play hit" }).click())
        emit(0, "playerror")

        rerender(<HitPlayer src="/hit-a" duration={20} playbackBlocked />)
        const retry = screen.getByRole("button", { name: "Retry playback" })
        act(() => retry.click())
        expect(audio.instances).toHaveLength(1)
        expect(retry).toBeDisabled()

        rerender(<HitPlayer src="/hit-a" duration={20} />)
        act(() => retry.click())
        expect(audio.instances[1].play).toHaveBeenCalledOnce()
    })

    it("autoplays only the final source after synchronization without replaying an unchanged clip", () => {
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: { hasBeenActive: true },
        })
        const { rerender } = render(<HitPlayer src="/hit-a" duration={20} />)
        expect(audio.instances[0].play).toHaveBeenCalledOnce()

        rerender(<HitPlayer src="/hit-a" duration={20} playbackBlocked />)
        rerender(<HitPlayer src="/hit-a" duration={20} />)
        expect(audio.instances).toHaveLength(1)
        expect(audio.instances[0].pause).not.toHaveBeenCalled()

        rerender(
            <HitPlayer
                src="/stale-intermediate"
                duration={20}
                playbackBlocked
            />,
        )
        expect(audio.instances).toHaveLength(1)
        expect(audio.instances[0].pause).toHaveBeenCalledOnce()

        rerender(<HitPlayer src="/hit-b" duration={20} />)
        expect(audio.options.map(({ src }) => src[0].split("?")[0])).toEqual([
            "/hit-a",
            "/hit-b",
        ])
        expect(audio.instances[1].play).toHaveBeenCalledOnce()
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
