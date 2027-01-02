import { HelmetProvider } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import i18n from "i18next"
import { MemoryRouter } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
    GameMode,
    GameState,
    PlayerState,
    type Game as GameEntity,
    type Player,
    type User,
} from "../entities"
import { Events } from "../events"
import Game from "./game.page"

const testState = vi.hoisted(() => ({
    game: null as GameEntity | null,
    user: null as User | null,
    bindings: new Map<string, { onPressed: (event: unknown) => void }>(),
    get: vi.fn(),
    join: vi.fn<(gameId: string, playerName: string) => Promise<void>>(),
    guess: vi.fn(),
    confirm: vi.fn(),
    skip: vi.fn(),
    replaceClip: vi.fn(),
    claim: vi.fn(),
    kick: vi.fn(),
    leave: vi.fn(),
    start: vi.fn<(gameId: string) => Promise<void>>(),
    stop: vi.fn<(gameId: string) => Promise<void>>(),
    navigate: vi.fn(),
    showError: vi.fn(),
    hitPlayerProps: null as import("./game/hit-player").HitPlayerProps | null,
    realHitPlayer: false,
    audioRequests: vi.fn(),
}))

vi.mock("@rwh/keystrokes", () => ({
    bindKeyCombo: (
        combo: string,
        handler: { onPressed: (event: unknown) => void },
    ) => testState.bindings.set(combo, handler),
    unbindKeyCombo: (combo: string) => testState.bindings.delete(combo),
}))

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    useLoaderData: () => testState.game,
    useNavigate: () => testState.navigate,
}))

vi.mock("../context", () => ({
    useContext: () => ({
        user: testState.user,
        showError: testState.showError,
    }),
}))

vi.mock("../services/games.service", () => ({
    default: class MockGameService {
        get = testState.get
        join = testState.join
        guess = testState.guess
        confirm = testState.confirm
        leave = testState.leave
        start = testState.start
        stop = testState.stop
        skip = testState.skip
        replaceClip = testState.replaceClip
        claim = testState.claim
        kickPlayer = testState.kick
    },
}))

vi.mock("../components/page-shell", () => ({
    default: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock("../focus-anchor", () => ({
    default: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock("./game/add-local-player", () => ({ default: () => null }))

vi.mock("./game/game-header", () => ({ default: () => null }))
vi.mock("howler", () => ({
    Howl: class {
        constructor(options: { src: string[] }) {
            testState.audioRequests(options.src[0])
        }
        once = vi.fn()
        load = vi.fn()
        play = vi.fn()
        pause = vi.fn()
        unload = vi.fn()
    },
}))
vi.mock("./game/hit-player", async (importOriginal) => {
    const { HitPlayer } =
        await importOriginal<typeof import("./game/hit-player")>()
    return {
        HitPlayer: (props: React.ComponentProps<typeof HitPlayer>) => {
            if (testState.realHitPlayer) return <HitPlayer {...props} />
            if (props.autoplay === false)
                return <button data-source={props.src}>Play sample</button>
            testState.hitPlayerProps = props
            return (
                <div>
                    Playback card
                    {typeof props.onReplace === "function" && (
                        <button onClick={props.onReplace}>Replace clip</button>
                    )}
                </div>
            )
        },
    }
})

vi.mock("./game/settings", () => ({ default: () => null }))

vi.mock("../modals/report-hit-issue", () => ({ default: () => null }))

class MockEventSource extends EventTarget {
    static instances: MockEventSource[] = []
    close = vi.fn()

    constructor(readonly url: string) {
        super()
        MockEventSource.instances.push(this)
    }

    changeState(state: GameState, players: Player[]) {
        this.emit("change_state", { state, players })
    }

    emit(type: string, data: object) {
        act(() => {
            this.dispatchEvent(
                new MessageEvent(type, { data: JSON.stringify(data) }),
            )
        })
    }
}

const hostId = "00000000-0000-4000-8000-000000000001"
const outsiderId = "00000000-0000-4000-8000-000000000002"

function player(id: string): Player {
    return {
        id,
        name: "Host",
        state: PlayerState.Waiting,
        creator: true,
        hits: [],
        tokens: 3,
        slots: [],
        turn_player: true,
        guess: null,
        virtual: false,
    }
}

function game(state: GameState): GameEntity {
    return {
        id: "party-room",
        players: [player(hostId)],
        state,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
    }
}

function user(): User {
    return {
        id: outsiderId,
        name: "Guest",
        virtual: false,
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

function renderGame() {
    return render(
        <HelmetProvider>
            <MemoryRouter>
                <Game />
            </MemoryRouter>
        </HelmetProvider>,
    )
}

function pressJoinShortcut() {
    pressShortcut("alt + shift + j")
}

function pressShortcut(combo: string) {
    const binding = testState.bindings.get(combo)
    if (!binding) return

    act(() => {
        binding.onPressed({
            finalKeyEvent: { preventDefault: vi.fn() },
        })
    })
}

beforeEach(() => {
    testState.bindings.clear()
    testState.realHitPlayer = false
    testState.audioRequests.mockClear()
    testState.get.mockReset()
    testState.join.mockReset().mockResolvedValue(undefined)
    testState.guess.mockReset().mockResolvedValue(undefined)
    testState.confirm.mockReset().mockResolvedValue(undefined)
    testState.skip.mockReset().mockResolvedValue(undefined)
    testState.replaceClip.mockReset()
    testState.claim.mockReset().mockResolvedValue(undefined)
    testState.start.mockReset().mockResolvedValue(undefined)
    testState.stop.mockReset().mockResolvedValue(undefined)
    testState.showError.mockClear()
    testState.user = user()
    testState.game = game(GameState.Open)
    testState.hitPlayerProps = null
    MockEventSource.instances = []
    vi.stubGlobal("EventSource", MockEventSource)
})

describe("Game stream recovery", () => {
    it("rereads a snapshot that raced an SSE handoff to a local interceptor", async () => {
        const running = game(GameState.Guessing)
        running.mode = GameMode.Local
        running.players[0].state = PlayerState.Guessing
        const slot = { id: 1, from_year: 0, to_year: 1980 }
        running.players[0].slots = [slot]
        const interceptor = {
            ...player(outsiderId),
            name: "Local interceptor",
            creator: false,
            turn_player: false,
            virtual: true,
            state: PlayerState.Intercepting,
        }
        const current = {
            ...running,
            state: GameState.Intercepting,
            players: [
                {
                    ...running.players[0],
                    state: PlayerState.Waiting,
                    guess: slot,
                },
                interceptor,
            ],
        }
        testState.game = running
        testState.user = { ...user(), id: hostId }
        let completeOld!: (snapshot: GameEntity) => void
        let completeNew!: (snapshot: GameEntity) => void
        testState.get
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    completeOld = resolve
                }),
            )
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    completeNew = resolve
                }),
            )
        renderGame()

        const stream = MockEventSource.instances[0]
        stream.emit("error", {})
        stream.emit("open", {})
        stream.changeState(current.state, current.players)
        await act(async () => completeOld(running))
        expect(testState.get).toHaveBeenCalledTimes(2)
        expect(screen.getByRole("status")).toHaveTextContent("Reconnecting…")
        expect(
            screen.getByRole("button", { name: "Submit guess" }),
        ).toBeDisabled()
        await act(async () => completeNew(current))

        expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
            "Next move: Local interceptor",
        )
        expect(testState.hitPlayerProps).toMatchObject({ hit: null })
        pressShortcut("alt + shift + Enter")
        expect(testState.guess).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            null,
            outsiderId,
            undefined,
        )
        expect(MockEventSource.instances).toEqual([stream])
    })

    it("does not submit a second interception before the room acknowledges the first", async () => {
        const running = game(GameState.Intercepting)
        running.players.push({
            ...player(outsiderId),
            creator: false,
            turn_player: false,
            state: PlayerState.Intercepting,
        })
        testState.game = running
        let finish!: () => void
        testState.guess.mockReturnValueOnce(
            new Promise<void>((resolve) => {
                finish = resolve
            }),
        )
        renderGame()
        const submit = screen.getByRole("button", { name: "Submit guess" })

        pressShortcut("alt + shift + Enter")
        await userEvent.click(submit)
        expect(testState.guess).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            null,
            undefined,
            undefined,
        )
        await act(async () => finish())
        pressShortcut("alt + shift + Enter")
        expect(testState.guess).toHaveBeenCalledOnce()
    })

    it("waits for a pre-disconnect guess before taking the recovery snapshot", async () => {
        const running = game(GameState.Intercepting)
        const interceptor = {
            ...player(outsiderId),
            name: "Guest",
            creator: false,
            turn_player: false,
            state: PlayerState.Intercepting,
        }
        running.players.push(interceptor)
        testState.game = running
        let finish!: () => void
        testState.guess.mockReturnValueOnce(
            new Promise<void>((resolve) => {
                finish = resolve
            }),
        )
        testState.get.mockResolvedValue({
            ...running,
            players: [
                running.players[0],
                { ...interceptor, state: PlayerState.Waiting },
            ],
        })
        renderGame()
        pressShortcut("alt + shift + Enter")

        const stream = MockEventSource.instances[0]
        stream.emit("error", {})
        stream.emit("open", {})
        expect(testState.get).not.toHaveBeenCalled()
        await act(async () => finish())
        expect(testState.get).toHaveBeenCalledOnce()
        expect(
            screen.queryByRole("button", { name: "Submit guess" }),
        ).not.toBeInTheDocument()
        pressShortcut("alt + shift + Enter")
        expect(testState.guess).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            null,
            undefined,
            undefined,
        )
    })

    it.each([undefined, "00000000-0000-4000-8000-000000000010"])(
        "keeps controls paused until reconnect recovery without restarting unchanged playback (clip: %s)",
        async (clipId) => {
            const running = game(GameState.Guessing)
            running.clip_id = clipId
            running.players[0].state = PlayerState.Guessing
            running.players[0].slots = [{ id: 1, from_year: 0, to_year: 1980 }]
            const refreshed = {
                ...running,
                players: [
                    ...running.players,
                    { ...player(outsiderId), turn_player: false },
                ],
            }
            testState.game = running
            testState.user = { ...user(), id: hostId }
            let complete!: (snapshot: GameEntity) => void
            testState.get.mockReturnValueOnce(
                new Promise((resolve) => {
                    complete = resolve
                }),
            )
            const actions = userEvent.setup()
            const { unmount } = renderGame()
            const stream = MockEventSource.instances[0]
            const initialSource = testState.hitPlayerProps?.src
            stream.emit("open", {})
            expect(testState.get).not.toHaveBeenCalled()
            expect(testState.hitPlayerProps?.src).toBe(initialSource)
            await actions.click(
                screen.getByRole("radio", { name: /before 1980/ }),
            )

            act(() => {
                stream.dispatchEvent(new Event("error"))
                pressShortcut("alt + shift + Enter")
                pressShortcut("alt + shift + i")
            })
            expect(screen.getByRole("status")).toHaveTextContent(
                "Reconnecting…",
            )
            expect(
                screen.getByRole("radio", { name: /before 1980/ }),
            ).toBeDisabled()
            await actions.click(
                screen.getByRole("button", { name: "Submit guess" }),
            )
            pressShortcut("alt + shift + Enter")
            pressShortcut("alt + shift + i")
            expect(testState.guess).not.toHaveBeenCalled()
            expect(testState.skip).not.toHaveBeenCalled()
            expect(
                screen.getByRole("button", { name: /Claim a hit/ }),
            ).toBeDisabled()
            expect(
                screen.getByRole("button", { name: /Players/ }),
            ).toBeEnabled()
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

            stream.emit("open", {})
            expect(testState.get).toHaveBeenCalledOnce()
            expect(screen.getByRole("status")).toHaveTextContent(
                "Reconnecting…",
            )
            await act(async () => complete(refreshed))
            expect(screen.getByRole("status")).not.toHaveTextContent(
                "Reconnecting…",
            )
            expect(
                screen.getByRole("button", { name: "Players (2)" }),
            ).toBeVisible()
            expect(
                screen.getByRole("button", { name: /Stop game/ }),
            ).toBeEnabled()
            expect(testState.hitPlayerProps?.src).toBe(initialSource)
            const slot = screen.getByRole("radio", { name: /before 1980/ })
            expect(slot).not.toBeChecked()
            await actions.click(slot)
            pressShortcut("alt + shift + Enter")
            expect(testState.guess).toHaveBeenCalledExactlyOnceWith(
                "party-room",
                1,
                undefined,
                clipId,
            )
            expect(MockEventSource.instances).toEqual([stream])
            unmount()
            expect(stream.close).toHaveBeenCalledOnce()
        },
    )
})

describe("Recovery of unacknowledged moves", () => {
    it("keeps Stop game guarded after a provisional active snapshot and handles its late error", async () => {
        vi.useFakeTimers()
        const running = game(GameState.Guessing)
        running.players.push({ ...player(outsiderId), creator: false })
        testState.game = running
        testState.user = { ...user(), id: hostId }
        let rejectStop!: (error: Error) => void
        testState.stop.mockReturnValueOnce(
            new Promise((_, reject) => (rejectStop = reject)),
        )
        testState.get.mockResolvedValue(running)
        try {
            renderGame()
            const [stream] = MockEventSource.instances
            const stop = screen.getByRole("button", { name: "Stop game" })
            act(() => stop.click())
            stream.emit("error", {})
            stream.emit("open", {})
            await act(async () => vi.advanceTimersByTimeAsync(2000))
            expect(testState.get).toHaveBeenCalledOnce()
            expect(stop).toBeDisabled()
            act(() => stop.click())
            pressShortcut("alt + shift + s")
            expect(testState.stop).toHaveBeenCalledOnce()

            await act(async () => rejectStop(new Error("Stop failed")))
            expect(testState.get).toHaveBeenCalledTimes(2)
            expect(testState.showError).toHaveBeenCalledWith("Stop failed")
            expect(stop).toBeEnabled()
        } finally {
            vi.useRealTimers()
        }
    })

    it("cancels the pending-move wait on successive errors and unmount", async () => {
        vi.useFakeTimers()
        const running = game(GameState.Guessing)
        running.players.push({ ...player(outsiderId), creator: false })
        testState.game = running
        testState.user = { ...user(), id: hostId }
        let settleStop!: () => void
        testState.stop.mockReturnValueOnce(
            new Promise((resolve) => (settleStop = resolve)),
        )
        try {
            const { unmount } = renderGame()
            const [stream] = MockEventSource.instances
            act(() => screen.getByRole("button", { name: "Stop game" }).click())
            stream.emit("error", {})
            stream.emit("open", {})
            stream.emit("error", {})
            await act(async () => vi.advanceTimersByTimeAsync(2000))
            expect(testState.get).not.toHaveBeenCalled()
            stream.emit("open", {})
            unmount()
            await act(async () => {
                settleStop()
                await vi.advanceTimersByTimeAsync(2000)
            })
            expect(testState.get).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })
})

describe("Playback recovery", () => {
    const clip = "00000000-0000-4000-8000-000000000010"
    const newClip = "00000000-0000-4000-8000-000000000011"

    it.each(["en", "de", "sv"])(
        "blocks stale playback by button and shortcut during a held snapshot (%s)",
        async (locale) => {
            await i18n.changeLanguage(locale)
            try {
                const running: GameEntity = {
                    ...game(GameState.Guessing),
                    clip_id: clip,
                }
                testState.game = running
                testState.realHitPlayer = true
                let recover!: (snapshot: GameEntity) => void
                testState.get.mockReturnValueOnce(
                    new Promise((resolve) => (recover = resolve)),
                )
                renderGame()
                const [stream] = MockEventSource.instances
                const play = screen.getByRole("button", {
                    name: i18n.t("playHit"),
                })

                act(() => {
                    stream.dispatchEvent(new Event("error"))
                    play.click()
                    pressShortcut("alt + shift + h")
                })
                stream.emit("open", {})
                act(() => play.click())
                pressShortcut("alt + shift + h")
                expect(testState.audioRequests).not.toHaveBeenCalled()
                expect(play).toBeDisabled()

                await act(async () => recover({ ...running, clip_id: newClip }))
                expect(play).toBeEnabled()
                pressShortcut("alt + shift + h")
                expect(testState.audioRequests).toHaveBeenCalledExactlyOnceWith(
                    expect.stringContaining(`clip_id=${newClip}&cacheBust=`),
                )
            } finally {
                await act(async () => i18n.changeLanguage("en"))
            }
        },
    )

    function setup(host: boolean) {
        testState.game = {
            ...game(GameState.Guessing),
            clip_id: clip,
            players: [
                { ...player(hostId), turn_player: false },
                {
                    ...player(outsiderId),
                    creator: false,
                    state: PlayerState.Guessing,
                    slots: [{ id: 1, from_year: 0, to_year: 2000 }],
                },
            ],
        } as GameEntity
        if (host) testState.user = { ...user(), id: hostId }
        renderGame()
        return userEvent.setup()
    }

    it("only lets the host explicitly confirm replacement of the failed clip", async () => {
        const actions = setup(true)
        testState.replaceClip.mockResolvedValue(newClip)
        const open = () =>
            actions.click(screen.getByRole("button", { name: "Replace clip" }))
        await open()
        expect(testState.replaceClip).not.toHaveBeenCalled()
        await actions.keyboard("{Escape}")
        expect(testState.replaceClip).not.toHaveBeenCalled()
        await open()
        const confirm = screen.getByRole("button", {
            name: "Replace without using a token",
        })
        await actions.dblClick(confirm)
        expect(testState.replaceClip).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            clip,
        )
        expect(testState.skip).not.toHaveBeenCalled()
        expect(testState.hitPlayerProps).toMatchObject({
            src: `/api/games/party-room/hit?clip_id=${newClip}`,
            hit: null,
        })
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("updates non-host playback from SSE without exposing recovery or hidden metadata", () => {
        setup(false)
        expect(
            screen.queryByRole("button", { name: "Replace clip" }),
        ).not.toBeInTheDocument()
        MockEventSource.instances[0].emit("replace_clip", { clip_id: newClip })
        expect(testState.hitPlayerProps).toMatchObject({
            src: `/api/games/party-room/hit?clip_id=${newClip}`,
            hit: null,
        })
        expect(testState.replaceClip).not.toHaveBeenCalled()
    })

    it("waits for replacement to settle before recovering a missed clip event", async () => {
        const actions = setup(true)
        let loseResponse!: (error: Error) => void
        testState.replaceClip.mockReturnValueOnce(
            new Promise<string>((_, reject) => {
                loseResponse = reject
            }),
        )
        testState.get.mockResolvedValue({ ...testState.game, clip_id: newClip })
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        await actions.click(
            screen.getByRole("button", {
                name: "Replace without using a token",
            }),
        )

        const stream = MockEventSource.instances[0]
        stream.emit("error", {})
        stream.emit("open", {})
        expect(testState.get).not.toHaveBeenCalled()
        await act(async () => loseResponse(new Error("Connection lost")))

        expect(testState.get).toHaveBeenCalledOnce()
        expect(testState.replaceClip).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            clip,
        )
        expect(testState.skip).not.toHaveBeenCalled()
        expect(testState.hitPlayerProps).toMatchObject({
            src: `/api/games/party-room/hit?clip_id=${newClip}`,
            hit: null,
        })
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("waits for the reconnect snapshot before applying a replacement response", async () => {
        const actions = setup(true)
        let accept!: (id: string) => void
        let recover!: (room: GameEntity) => void
        testState.replaceClip.mockReturnValueOnce(
            new Promise<string>((resolve) => {
                accept = resolve
            }),
        )
        testState.get.mockReturnValueOnce(
            new Promise<GameEntity>((resolve) => {
                recover = resolve
            }),
        )
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        await actions.click(
            screen.getByRole("button", {
                name: "Replace without using a token",
            }),
        )

        const stream = MockEventSource.instances[0]
        stream.emit("error", {})
        stream.emit("open", {})
        await act(async () => accept(newClip))

        expect(testState.get).toHaveBeenCalledOnce()
        expect(testState.hitPlayerProps?.src).toBe(
            `/api/games/party-room/hit?clip_id=${clip}`,
        )
        await act(async () => recover({ ...testState.game!, clip_id: newClip }))
        expect(testState.hitPlayerProps?.src).toBe(
            `/api/games/party-room/hit?clip_id=${newClip}`,
        )
        expect(testState.replaceClip).toHaveBeenCalledOnce()
    })

    it("rereads a reconnect snapshot that raced a replacement event", async () => {
        setup(false)
        let finishStaleRead!: (room: GameEntity) => void
        testState.get
            .mockReturnValueOnce(
                new Promise<GameEntity>((resolve) => {
                    finishStaleRead = resolve
                }),
            )
            .mockResolvedValueOnce({ ...testState.game, clip_id: newClip })

        const stream = MockEventSource.instances[0]
        stream.emit("error", {})
        stream.emit("open", {})
        stream.emit("replace_clip", { clip_id: newClip })
        await act(async () => finishStaleRead(testState.game!))

        expect(testState.get).toHaveBeenCalledTimes(2)
        expect(testState.hitPlayerProps?.src).toBe(
            `/api/games/party-room/hit?clip_id=${newClip}`,
        )
        expect(testState.replaceClip).not.toHaveBeenCalled()
    })

    it("discards stale replacement confirmation and blocks its submit during reconnect", async () => {
        const actions = setup(true)
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        const confirm = screen.getByRole("button", {
            name: "Replace without using a token",
        })

        act(() => {
            MockEventSource.instances[0].dispatchEvent(new Event("error"))
            confirm.click()
        })

        expect(testState.replaceClip).not.toHaveBeenCalled()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(
            screen.queryByRole("button", { name: "Replace clip" }),
        ).not.toBeInTheDocument()
    })

    it("invalidates an open confirmation when a guess arrives", async () => {
        const actions = setup(true)
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        const guest = testState.game!.players[1]
        MockEventSource.instances[0].emit("guess", {
            players: [
                { ...guest, guess: { id: 1, from_year: 0, to_year: 2000 } },
            ],
        })
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(
            screen.queryByRole("button", { name: "Replace clip" }),
        ).not.toBeInTheDocument()
        expect(testState.replaceClip).not.toHaveBeenCalled()
    })

    it("ignores a delayed response after SSE advances playback again", async () => {
        const actions = setup(true)
        let resolveResponse!: (clip: string) => void
        testState.replaceClip.mockReturnValue(
            new Promise<string>((resolve) => {
                resolveResponse = resolve
            }),
        )
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        await actions.click(
            screen.getByRole("button", {
                name: "Replace without using a token",
            }),
        )
        expect(
            screen.getByRole("button", { name: "Replacing clip…" }),
        ).toBeDisabled()
        const stream = MockEventSource.instances[0]
        const latestClip = "00000000-0000-4000-8000-000000000012"
        stream.emit("replace_clip", { clip_id: newClip })
        stream.emit("replace_clip", { clip_id: latestClip })
        await act(async () => resolveResponse(newClip))
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(testState.hitPlayerProps).toMatchObject({
            src: `/api/games/party-room/hit?clip_id=${latestClip}`,
        })
    })

    it("clears the draft on clip change and pins the guess to the new clip", async () => {
        const actions = setup(false)
        await actions.click(screen.getByRole("radio"))
        expect(screen.getByRole("radio")).toBeChecked()
        MockEventSource.instances[0].emit("replace_clip", { clip_id: newClip })
        expect(screen.getByRole("radio")).not.toBeChecked()
        await actions.click(screen.getByRole("radio"))
        pressShortcut("alt + shift + Enter")
        expect(testState.guess).toHaveBeenCalledExactlyOnceWith(
            "party-room",
            1,
            undefined,
            newClip,
        )
    })

    it("keeps an unavailable replacement in the dialog and does not change the clip", async () => {
        const actions = setup(true)
        testState.replaceClip.mockRejectedValue({ status: 422 })
        await actions.click(
            screen.getByRole("button", { name: "Replace clip" }),
        )
        await actions.click(
            screen.getByRole("button", {
                name: "Replace without using a token",
            }),
        )
        expect(screen.getByRole("alert")).toHaveTextContent(
            "No other playable clip is available.",
        )
        expect(testState.hitPlayerProps).toMatchObject({
            src: `/api/games/party-room/hit?clip_id=${clip}`,
            hit: null,
        })
    })
})

describe("Playable audio error messages", () => {
    it.each([
        ["skip", "Skip this hit by paying one token"],
        ["claim", "Claim a hit by paying 3 tokens"],
        ["confirm", "Yes"],
    ] as const)("shows a rejected %s message", async (action, label) => {
        const confirming = action === "confirm"
        const room = game(
            confirming ? GameState.Confirming : GameState.Guessing,
        )
        room.players[0].state = confirming
            ? PlayerState.Confirming
            : PlayerState.Guessing
        testState.user = { ...user(), id: hostId }
        testState.game = room
        const message =
            "There is no other hit with at least 20 seconds of playable local audio"
        testState[action].mockRejectedValueOnce({ message, status: 409 })
        renderGame()

        await userEvent.click(screen.getByRole("button", { name: label }))

        await waitFor(() =>
            expect(testState.showError).toHaveBeenCalledWith(message),
        )
    })
})

describe("Game join keyboard shortcut", () => {
    it("does not join when a nonparticipant views a running game", () => {
        testState.game = game(GameState.Guessing)
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })

    it("asks for a name before joining an open room with the shortcut", async () => {
        const user = userEvent.setup()
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        const name = screen.getByRole("textbox", { name: "Your name" })
        await waitFor(() => expect(name).toHaveFocus())
        await user.type(name, "  Astrid  ")
        await user.keyboard("{Enter}")
        expect(testState.join).toHaveBeenCalledOnce()
        expect(testState.join).toHaveBeenCalledWith("party-room", "Astrid")
    })

    it("opens the name dialog with the room's join button and cancels without joining", async () => {
        const user = userEvent.setup()
        renderGame()

        await user.click(screen.getByRole("button", { name: "Join game" }))
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        await user.click(screen.getByRole("button", { name: "Close" }))
        expect(testState.join).not.toHaveBeenCalled()
    })

    it("suppresses and restores the join shortcut with a drawer overlay", async () => {
        renderGame()

        const drawer = document.createElement("div")
        drawer.dataset.uiOverlay = "drawer"
        document.body.append(drawer)
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + j")).toBe(false),
        )

        pressJoinShortcut()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

        drawer.remove()
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + j")).toBe(true),
        )
        pressJoinShortcut()
        expect(screen.getByRole("dialog", { name: "Join game" })).toBeVisible()
        expect(testState.join).not.toHaveBeenCalled()
    })

    it("does not join when the viewer is unauthenticated", () => {
        testState.user = null
        renderGame()

        pressJoinShortcut()

        expect(testState.join).not.toHaveBeenCalled()
    })
})

describe("Game active round composition", () => {
    it("leads with your turn and the next step before the playback card", () => {
        const runningGame = game(GameState.Guessing)
        runningGame.players[0].state = PlayerState.Guessing
        testState.user = { ...user(), id: hostId }
        testState.game = runningGame

        renderGame()

        expect(
            screen.getByRole("region", { name: "Active round" }),
        ).toBeInTheDocument()
        expect(
            screen.getByRole("heading", {
                name: "Your turn",
            }),
        ).toBeInTheDocument()
        const nextStep = screen.getByText(
            "Choose a spot on the timeline, then submit your guess.",
        )
        const playback = screen.getByText("Playback card")
        expect(
            nextStep.compareDocumentPosition(playback) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy()
        expect(
            screen.getByRole("radiogroup", { name: "Timeline" }),
        ).toBeVisible()
        expect(testState.hitPlayerProps).toMatchObject({ hit: null })
    })

    it.each([
        "waiting participant",
        "signed-in spectator",
        "anonymous spectator",
    ])("shows the turn without an inactive timeline for a %s", (viewer) => {
        const runningGame = game(GameState.Guessing)
        runningGame.players[0].state = PlayerState.Guessing
        runningGame.players[0].slots = [{ id: 1, from_year: 0, to_year: 1980 }]
        if (viewer === "waiting participant") {
            runningGame.players.push({
                ...player(outsiderId),
                name: "Guest",
                creator: false,
                turn_player: false,
            })
        }
        if (viewer === "anonymous spectator") testState.user = null
        testState.game = runningGame
        renderGame()

        expect(screen.getByRole("status")).toHaveTextContent(
            "Host is placing the mystery song",
        )
        expect(screen.queryByRole("radio")).not.toBeInTheDocument()
        expect(
            screen.queryByRole("group", { name: "Timeline" }),
        ).not.toBeInTheDocument()
        expect(testState.bindings.has("alt + shift + Enter")).toBe(false)
        expect(testState.bindings.has("alt + shift + @Digit1")).toBe(true)
        expect(screen.getByText("Playback card")).toBeVisible()
        expect(testState.hitPlayerProps).toMatchObject({ hit: null })
    })

    it("names the confirmer and preserves the reveal for a waiting player", async () => {
        const confirming = game(GameState.Confirming)
        confirming.players.push({
            ...player(outsiderId),
            name: "Guest",
            state: PlayerState.Confirming,
            creator: false,
            turn_player: false,
        })
        confirming.hit = {
            id: "00000000-0000-4000-8000-000000000003",
            title: "Synthetic song",
            artist: "Synthetic artist",
            year: 2000,
            belongs_to: "",
            packs: [],
        }
        testState.user = { ...user(), id: hostId }
        testState.game = confirming
        renderGame()

        expect(screen.getByRole("status")).toHaveTextContent(
            "Guest is confirming whether Host knew the song",
        )
        expect(
            screen.getByRole("link", { name: "Synthetic song" }),
        ).toBeVisible()
        expect(testState.hitPlayerProps).toMatchObject({
            hit: confirming.hit,
            duration: 0,
        })
        expect(
            screen.queryByRole("button", { name: "Yes" }),
        ).not.toBeInTheDocument()
        expect(
            screen.queryByRole("radiogroup", { name: "Timeline" }),
        ).not.toBeInTheDocument()
        expect(
            screen.queryByRole("button", { name: "Report issue" }),
        ).not.toBeInTheDocument()
        await userEvent.click(
            screen.getByRole("button", {
                name: "Claim a hit by paying 3 tokens",
            }),
        )
        expect(testState.claim).toHaveBeenCalledWith("party-room", undefined)
    })

    it("shows a plain waiting status when the round has no turn player", () => {
        const runningGame = game(GameState.Guessing)
        runningGame.players[0].turn_player = false
        testState.game = runningGame
        renderGame()

        expect(screen.getByRole("status")).toHaveTextContent(
            "Waiting for the next move",
        )
        expect(screen.queryByText("Current turn")).not.toBeInTheDocument()
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
    })

    it("keeps the turn owner named while the last action has settled but the next phase has not arrived", () => {
        const guessing = game(GameState.Guessing)
        guessing.players[0].state = PlayerState.Guessing
        testState.game = guessing
        renderGame()

        MockEventSource.instances[0].emit("guess", {
            players: [{ ...guessing.players[0], state: PlayerState.Waiting }],
        })

        expect(screen.getByRole("status")).toHaveTextContent(
            "Waiting for the next move on Host's turn",
        )
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
    })

    it("does not announce a current turn before the game starts", () => {
        renderGame()

        expect(screen.getByRole("status")).toHaveTextContent(
            "The game hasn't started yet.",
        )
        expect(screen.queryByText("Current turn")).not.toBeInTheDocument()
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
    })

    it("keeps playback and the SSE connection through a phase change that removes focused controls", () => {
        const guessing = game(GameState.Guessing)
        guessing.players[0].state = PlayerState.Guessing
        guessing.players[0].slots = [{ id: 1, from_year: 0, to_year: 1980 }]
        testState.user = { ...user(), id: hostId }
        testState.game = guessing
        const { unmount } = renderGame()
        const stream = MockEventSource.instances[0]
        expect(stream.url).toBe("/api/games/party-room/events")
        const playback = screen.getByText("Playback card")
        const choice = screen.getByRole("radio", { name: /before 1980/ })
        act(() => choice.focus())
        expect(choice).toHaveFocus()

        stream.changeState(GameState.Confirming, [
            { ...guessing.players[0], state: PlayerState.Waiting },
            {
                ...player(outsiderId),
                name: "Guest",
                state: PlayerState.Confirming,
                creator: false,
                turn_player: false,
            },
        ])

        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
        expect(
            screen.getByRole("heading", { name: /Guest is confirming/ }),
        ).toHaveFocus()
        expect(screen.getByText("Playback card")).toBe(playback)
        expect(MockEventSource.instances).toEqual([stream])
        expect(stream.close).not.toHaveBeenCalled()
        unmount()
        expect(stream.close).toHaveBeenCalledOnce()
    })

    it("does not carry a selected slot over to the next local interceptor", async () => {
        const sharedRoom = game(GameState.Intercepting)
        const host = { ...sharedRoom.players[0], turn_player: false }
        const first = {
            ...player(outsiderId),
            name: "First interceptor",
            state: PlayerState.Intercepting,
            creator: false,
            turn_player: false,
            virtual: true,
        }
        const second = {
            ...first,
            name: "Second interceptor",
            id: "00000000-0000-4000-8000-000000000003",
        }
        const guessedSlot = { id: 2, from_year: 1980, to_year: 0 }
        const turn = {
            ...first,
            name: "Turn player",
            id: "00000000-0000-4000-8000-000000000004",
            state: PlayerState.Waiting,
            turn_player: true,
            guess: guessedSlot,
            slots: [{ id: 1, from_year: 0, to_year: 1980 }, guessedSlot],
        }
        testState.game = {
            ...sharedRoom,
            mode: GameMode.Local,
            players: [second, host, turn, first],
        }
        testState.user = { ...user(), id: hostId }
        const actions = userEvent.setup()
        renderGame()

        expect(
            screen.getByRole("heading", {
                level: 2,
                name: "Next move: First interceptor",
            }),
        ).toBeVisible()
        await actions.click(screen.getByRole("radio", { name: /before 1980/ }))
        expect(screen.getByRole("radio", { name: /before 1980/ })).toBeChecked()

        MockEventSource.instances[0].emit("guess", {
            players: [{ ...first, state: PlayerState.Waiting }],
        })

        expect(
            screen.getByRole("heading", {
                level: 2,
                name: "Next move: Second interceptor",
            }),
        ).toBeVisible()
        expect(
            screen.getByRole("radio", { name: "Don't intercept" }),
        ).toBeChecked()
        await actions.click(
            screen.getByRole("button", { name: "Submit guess" }),
        )
        expect(testState.guess).toHaveBeenCalledWith(
            "party-room",
            null,
            second.id,
            undefined,
        )
    })

    it("keeps local skip attached to the guessing virtual player on button and shortcut", async () => {
        const sharedRoom = game(GameState.Guessing)
        const virtualPlayer = {
            ...player(outsiderId),
            state: PlayerState.Guessing,
            name: "Virtual player",
            creator: false,
            virtual: true,
        }
        testState.game = {
            ...sharedRoom,
            mode: GameMode.Local,
            players: [
                { ...sharedRoom.players[0], turn_player: false },
                virtualPlayer,
            ],
        }
        testState.user = { ...user(), id: hostId }
        renderGame()

        await userEvent.click(
            screen.getByRole("button", { name: /Skip this hit/ }),
        )
        act(() => {
            testState.bindings.get("alt + shift + i")?.onPressed({
                finalKeyEvent: { preventDefault: vi.fn() },
            })
        })
        expect(testState.skip).toHaveBeenCalledTimes(2)
        expect(testState.skip).toHaveBeenNthCalledWith(
            1,
            "party-room",
            virtualPlayer.id,
        )
        expect(testState.skip).toHaveBeenNthCalledWith(
            2,
            "party-room",
            virtualPlayer.id,
        )
    })
})

it("navigates eligible local claim choices with arrows without wrapping", async () => {
    const room = game(GameState.Guessing)
    room.mode = GameMode.Local
    room.players[0].tokens = 2
    const localPlayer = (id: string, name: string) => ({
        ...player(id),
        name,
        creator: false,
        virtual: true,
    })
    const lastId = "00000000-0000-4000-8000-000000000004"
    room.players.push(
        localPlayer(outsiderId, "First eligible"),
        {
            ...localPlayer(
                "00000000-0000-4000-8000-000000000003",
                "Ineligible",
            ),
            tokens: 2,
        },
        localPlayer(lastId, "Last eligible"),
    )
    testState.game = room
    testState.user = user()
    const actions = userEvent.setup()
    renderGame()
    const trigger = screen.getByRole("button", { name: /claim/i })
    trigger.focus()
    await actions.keyboard("{ArrowDown}")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(trigger).toHaveFocus()

    const first = screen.getByRole("button", { name: "First eligible" })
    const last = screen.getByRole("button", { name: "Last eligible" })
    expect(screen.getByRole("button", { name: "Ineligible" })).toBeDisabled()
    await actions.keyboard("{ArrowDown}")
    expect(first).toHaveFocus()
    await actions.keyboard("{ArrowUp}")
    expect(first).toHaveFocus()
    await actions.keyboard("{ArrowDown}")
    expect(last).toHaveFocus()
    await actions.keyboard("{ArrowDown}")
    expect(last).toHaveFocus()
    await actions.keyboard("{ArrowUp}")
    expect(first).toHaveFocus()
    await actions.keyboard("{ArrowDown}{Enter}")
    expect(testState.claim).toHaveBeenCalledExactlyOnceWith(room.id, lastId)
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()
})

it("keeps local claim choices keyboard reachable and sends only the eligible player's ID", async () => {
    const room = game(GameState.Guessing)
    room.mode = GameMode.Local
    room.players[0].tokens = 2
    room.players.push({
        ...player(outsiderId),
        name: "Table guest",
        creator: false,
        virtual: true,
    })
    testState.game = room
    testState.user = user()
    const actions = userEvent.setup()
    renderGame()
    const trigger = screen.getByRole("button", { name: /claim/i })
    trigger.focus()
    await actions.keyboard("{Enter}")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const choices = document.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
    )!
    expect(choices).toBeVisible()
    expect(within(choices).getByRole("button", { name: "Host" })).toBeDisabled()
    await actions.tab()
    expect(
        within(choices).getByRole("button", { name: "Table guest" }),
    ).toHaveFocus()
    await actions.keyboard("{Escape}")
    expect(trigger).toHaveFocus()
    expect(testState.claim).not.toHaveBeenCalled()
    await actions.keyboard("{Enter}{Tab}{Enter}")
    expect(testState.claim).toHaveBeenCalledExactlyOnceWith(room.id, outsiderId)
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveFocus()
})

describe("Players dialog", () => {
    function runningRoom() {
        const room = game(GameState.Guessing)
        room.players[0].state = PlayerState.Guessing
        room.players[0].slots = [{ id: 1, from_year: 0, to_year: 1980 }]
        const hit = (n: number, title: string, year: number) => ({
            id: `00000000-0000-4000-8000-00000000001${n}`,
            title,
            year,
            artist: "Synthetic artist",
            packs: [],
            belongs_to: "Synthetic collection",
        })
        room.players.push({
            ...player(outsiderId),
            name: "Guest",
            creator: false,
            turn_player: false,
            hits: [hit(1, "Newer song", 2000), hit(2, "Older song", 1980)],
        })
        testState.game = room
        testState.user = { ...user(), id: hostId }
        return room
    }

    it("shows won hits inline, keeps the expanded ID through SSE, and restores focus on Escape", async () => {
        const room = runningRoom()
        const actions = userEvent.setup()
        renderGame()
        const trigger = screen.getByRole("button", { name: "Players (2)" })
        expect(
            screen.queryByRole("article", { name: "Player Guest" }),
        ).toBeNull()
        await actions.click(trigger)
        const dialog = within(screen.getByRole("dialog", { name: "Players" }))
        const host = dialog.getByRole("article", { name: "Player Host" })
        expect(host).toHaveTextContent("Current turn")
        expect(
            within(host).getByRole("button", { name: "Kick Host" }),
        ).toBeDisabled()
        expect(
            dialog.getByRole("article", { name: "Player Guest" }),
        ).toHaveTextContent("2 Hits")
        expect(dialog.queryByRole("link")).toBeNull()
        await actions.click(
            dialog.getByRole("button", { name: "View hits for Guest" }),
        )
        expect(screen.getAllByRole("dialog")).toHaveLength(1)
        expect(
            dialog.getAllByRole("link").map((link) => link.textContent),
        ).toEqual(["Older song", "Newer song"])
        expect(
            dialog.getByRole("link", { name: "Older song" }),
        ).toHaveAttribute("href", `/hits/${room.players[1].hits[1].id}`)
        expect(
            dialog.getAllByRole("button", { name: "Play sample" })[0],
        ).toHaveAttribute(
            "data-source",
            `/api/games/party-room/hit/${room.players[1].hits[1].id}`,
        )
        await actions.click(dialog.getByRole("button", { name: "Kick Guest" }))
        expect(testState.kick).toHaveBeenCalledWith("party-room", outsiderId)

        const stream = MockEventSource.instances[0]
        stream.changeState(GameState.Guessing, [...room.players].reverse())
        expect(dialog.getByRole("link", { name: "Older song" })).toBeVisible()
        stream.emit("leave", { players: [room.players[1]] })
        expect(
            dialog.queryByRole("article", { name: "Player Guest" }),
        ).toBeNull()
        expect(dialog.queryByRole("button", { name: "Play sample" })).toBeNull()
        stream.emit("join", { players: [room.players[1]] })
        expect(
            dialog.getByRole("button", { name: "View hits for Guest" }),
        ).toHaveAttribute("aria-expanded", "false")
        expect(
            screen.getAllByText("Playback card", { exact: true }),
        ).toHaveLength(1)
        await actions.keyboard("{Escape}")
        await waitFor(() => expect(trigger).toHaveFocus())
        expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("keeps digit stats scoped to Players, focuses the matching row, and suspends the round shortcuts", async () => {
        runningRoom()
        const announce = vi.spyOn(EventManager, "publish")
        const actions = userEvent.setup()
        renderGame()
        const trigger = screen.getByRole("button", { name: "Players (2)" })
        const claim = screen.getByRole("button", {
            name: "Claim a hit by paying 3 tokens",
        })
        trigger.focus()
        pressShortcut("alt + shift + @Digit2")
        const dialog = within(screen.getByRole("dialog", { name: "Players" }))
        await waitFor(() =>
            expect(
                dialog.getByRole("article", { name: "Player Guest" }),
            ).toHaveFocus(),
        )
        expect(announce).toHaveBeenCalledWith(
            Events.notification,
            expect.objectContaining({ text: "Guest: 2 hits, 3 tokens" }),
        )
        for (const combo of ["Enter", "s", "q", "e", "i"])
            expect(testState.bindings.has(`alt + shift + ${combo}`)).toBe(false)
        // The modal already blocks real outside pointers. Also exercise the
        // page's capture guard against a directly dispatched click.
        fireEvent.click(claim)
        expect(testState.claim).not.toHaveBeenCalled()
        pressShortcut("alt + shift + @Digit1")
        expect(
            dialog.getByRole("article", { name: "Player Host" }),
        ).toHaveFocus()

        const drawer = document.createElement("div")
        drawer.dataset.uiOverlay = "drawer"
        document.body.append(drawer)
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + @Digit2")).toBe(false),
        )
        pressShortcut("alt + shift + @Digit2")
        expect(
            dialog.getByRole("article", { name: "Player Host" }),
        ).toHaveFocus()
        drawer.remove()
        await actions.click(dialog.getByRole("button", { name: "Close" }))
        await waitFor(() => expect(trigger).toHaveFocus())
        expect(testState.bindings.has("alt + shift + Enter")).toBe(true)
        announce.mockRestore()
    })

    it.each(["kept", "removed"])(
        "restores focus on Escape when the shortcut's timeline opener is %s by SSE",
        async (opener) => {
            const room = runningRoom()
            const actions = userEvent.setup()
            renderGame()
            const radio = screen.getByRole("radio", { name: /before 1980/ })
            const playersButton = screen.getByRole("button", {
                name: "Players (2)",
            })
            radio.focus()
            pressShortcut("alt + shift + @Digit2")
            const dialog = within(
                screen.getByRole("dialog", { name: "Players" }),
            )
            await waitFor(() =>
                expect(
                    dialog.getByRole("article", { name: "Player Guest" }),
                ).toHaveFocus(),
            )

            const stream = MockEventSource.instances[0]
            if (opener === "removed") {
                stream.changeState(GameState.Confirming, [
                    { ...room.players[0], state: PlayerState.Waiting },
                    { ...room.players[1], state: PlayerState.Confirming },
                ])
                expect(radio).not.toBeInTheDocument()
            } else {
                stream.changeState(GameState.Guessing, room.players)
                expect(radio).toBeInTheDocument()
            }
            pressShortcut("alt + shift + @Digit1")
            expect(
                dialog.getByRole("article", { name: "Player Host" }),
            ).toHaveFocus()

            await actions.keyboard("{Escape}")
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
            expect(opener === "kept" ? radio : playersButton).toHaveFocus()
        },
    )

    it("does not replace focus another control acquires during dismissal", async () => {
        runningRoom()
        const actions = userEvent.setup()
        renderGame()
        const radio = screen.getByRole("radio", { name: /before 1980/ })
        const settings = screen.getByRole("button", { name: "Game settings" })
        radio.focus()
        pressShortcut("alt + shift + @Digit2")
        expect(screen.getByRole("dialog", { name: "Players" })).toBeVisible()

        const dialog = screen.getByRole("dialog", { name: "Players" })
        const observer = new MutationObserver(() => {
            if (dialog.isConnected) return
            observer.disconnect()
            settings.focus()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        await actions.keyboard("{Escape}")

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(settings).toHaveFocus()
    })

    it("does not remove an unrelated expanded player on a repeated leave event", async () => {
        const room = runningRoom()
        const departed = {
            ...room.players[1],
            id: "00000000-0000-4000-8000-000000000033",
            name: "Third player",
        }
        room.players.splice(1, 0, departed)
        const actions = userEvent.setup()
        renderGame()
        await actions.click(screen.getByRole("button", { name: "Players (3)" }))
        const dialog = within(screen.getByRole("dialog", { name: "Players" }))
        await actions.click(
            dialog.getByRole("button", { name: "View hits for Guest" }),
        )
        const stream = MockEventSource.instances[0]
        stream.emit("leave", { players: [departed] })
        stream.emit("leave", { players: [departed] })
        expect(dialog.getByRole("link", { name: "Older song" })).toBeVisible()
    })

    it("queues the end screen behind Players without stacking dialogs", async () => {
        const room = runningRoom()
        const actions = userEvent.setup()
        renderGame()
        await actions.click(screen.getByRole("button", { name: "Players (2)" }))
        MockEventSource.instances[0].changeState(GameState.Open, room.players)
        const roster = screen.getByRole("dialog", { name: "Players" })
        const dialog = within(roster)
        expect(roster).toHaveClass("players-modal")
        expect(roster).toHaveAttribute("data-ui-overlay", "dialog")
        expect(dialog.queryByText("Current turn")).not.toBeInTheDocument()
        expect(screen.getAllByRole("dialog")).toHaveLength(1)
        await actions.click(dialog.getByRole("button", { name: "Close" }))
        const result = await screen.findByRole("dialog", {
            name: "The game ended!",
        })
        expect(result).toHaveClass("game-end-screen")
        expect(result).toHaveAttribute("data-ui-overlay", "dialog")
        expect(within(result).getByRole("table")).toHaveAccessibleName()
        expect(screen.getAllByRole("dialog")).toEqual([result])
    })

    it("keeps the first final scores and winner through an Open roster refresh", async () => {
        const room = runningRoom()
        const actions = userEvent.setup()
        renderGame()
        await actions.click(screen.getByRole("button", { name: "Players (2)" }))

        const stream = MockEventSource.instances[0]
        const lobbyPlayers = room.players.map((p) => ({
            ...p,
            state: PlayerState.Waiting,
            tokens: 0,
            hits: [],
            turn_player: false,
        }))
        stream.emit("change_state", {
            state: GameState.Open,
            players: lobbyPlayers,
            winner: { ...room.players[1], tokens: 6 },
        })
        stream.changeState(GameState.Open, [lobbyPlayers[0]])

        const players = screen.getByRole("dialog", { name: "Players" })
        expect(
            within(players).queryByRole("article", { name: "Player Guest" }),
        ).toBeNull()
        expect(screen.getAllByRole("dialog")).toEqual([players])
        await actions.keyboard("{Escape}")
        const result = within(
            await screen.findByRole("dialog", { name: "The game ended!" }),
        )
        expect(
            result.getByRole("heading", {
                name: "Guest is the winner of this game!",
            }),
        ).toBeVisible()
        expect(
            within(result.getByRole("row", { name: /^Guest/ }))
                .getAllByRole("cell")
                .map((cell) => cell.textContent),
        ).toEqual(["Guest", "6", "2"])
    })

    it("does not show results for a roster refresh in an already open room", () => {
        const room = game(GameState.Open)
        testState.game = room
        renderGame()

        MockEventSource.instances[0].changeState(GameState.Open, room.players)

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
})

describe("Start game from the lobby", () => {
    const clip = "00000000-0000-4000-8000-000000000020"

    function openLobby() {
        const room = game(GameState.Open)
        room.players.push(
            { ...player(outsiderId), creator: false, name: "Guest" },
            {
                ...player("00000000-0000-4000-8000-000000000003"),
                creator: false,
                name: "Third player",
            },
        )
        testState.game = room
        testState.user = { ...user(), id: hostId }
        renderGame()
        return room
    }

    it("blocks concurrent click and shortcut starts while waiting for the room to start", async () => {
        const room = openLobby()
        let accept!: () => void
        testState.start.mockReturnValueOnce(
            new Promise((resolve) => (accept = resolve)),
        )
        const start = screen.getByRole("button", { name: "Start game" })
        const shortcut = testState.bindings.get("alt + shift + s")!
        act(() => {
            start.click()
            shortcut.onPressed({ finalKeyEvent: { preventDefault: vi.fn() } })
        })
        expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
        const actions = screen.getByRole("region", { name: "Room actions" })
        expect(within(actions).getByText("Starting game…")).toHaveAttribute(
            "aria-live",
            "polite",
        )
        expect(start).toBeDisabled()
        await act(async () => accept())
        expect(start).toBeDisabled()
        MockEventSource.instances[0].changeState(
            GameState.Guessing,
            room.players,
        )
        expect(screen.getByRole("button", { name: "Stop game" })).toBeEnabled()
        expect(screen.queryByText("Starting game…")).not.toBeInTheDocument()
    })

    it("recovers a successful start when the open stream misses Guessing", async () => {
        vi.useFakeTimers()
        try {
            const room = openLobby()
            const [stream] = MockEventSource.instances
            stream.emit("open", {})
            const start = screen.getByRole("button", { name: "Start game" })
            let reply!: (game: GameEntity) => void
            testState.get.mockReturnValueOnce(
                new Promise((resolve) => (reply = resolve)),
            )
            await act(async () => start.click())
            expect(testState.get).not.toHaveBeenCalled()
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledExactlyOnceWith(
                room.id,
                expect.any(AbortSignal),
            )
            expect(start).toBeDisabled()
            pressShortcut("alt + shift + s")
            expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
            const running = {
                ...room,
                state: GameState.Guessing,
                clip_id: clip,
            }
            await act(async () => reply(running))
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
            expect(screen.queryByText("Starting game…")).not.toBeInTheDocument()
            expect(testState.hitPlayerProps?.src).toBe(
                `/api/games/${room.id}/hit?clip_id=${clip}`,
            )

            // A delayed copy of the transition must not replace the newer roster.
            stream.emit("change_state", {
                state: GameState.Guessing,
                clip_id: clip,
                players: room.players.slice(0, 2),
            })
            expect(
                screen.getByRole("button", { name: "Players (3)" }),
            ).toBeVisible()
            expect(testState.hitPlayerProps?.src).toBe(
                `/api/games/${room.id}/hit?clip_id=${clip}`,
            )
            expect(MockEventSource.instances).toEqual([stream])
            expect(stream.close).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })

    it.each(["before", "during"])(
        "keeps the SSE transition received %s the fallback read",
        async (timing) => {
            vi.useFakeTimers()
            try {
                const room = openLobby()
                const [stream] = MockEventSource.instances
                let reply!: (game: GameEntity) => void
                testState.get.mockReturnValueOnce(
                    new Promise((resolve) => (reply = resolve)),
                )
                await act(async () =>
                    screen.getByRole("button", { name: "Start game" }).click(),
                )
                if (timing === "during") {
                    await act(async () => vi.advanceTimersByTimeAsync(1000))
                    expect(testState.get).toHaveBeenCalledOnce()
                }
                stream.emit("change_state", {
                    state: GameState.Guessing,
                    clip_id: clip,
                    players: room.players,
                })
                if (timing === "during") {
                    expect(testState.get.mock.calls[0][1].aborted).toBe(true)
                    await act(async () =>
                        reply({ ...room, state: GameState.Open }),
                    )
                }
                await act(async () => vi.advanceTimersByTimeAsync(7000))
                expect(testState.get).toHaveBeenCalledTimes(
                    timing === "during" ? 1 : 0,
                )
                expect(
                    screen.getByRole("button", { name: "Stop game" }),
                ).toBeEnabled()
                expect(testState.hitPlayerProps?.src).toBe(
                    `/api/games/${room.id}/hit?clip_id=${clip}`,
                )
            } finally {
                vi.useRealTimers()
            }
        },
    )

    it("does not overwrite a roster event that arrives during the fallback read", async () => {
        vi.useFakeTimers()
        try {
            const room = openLobby()
            let reply!: (game: GameEntity) => void
            const guest = {
                ...player("00000000-0000-4000-8000-000000000004"),
                creator: false,
            }
            const running = {
                ...room,
                state: GameState.Guessing,
                clip_id: clip,
            }
            testState.get
                .mockReturnValueOnce(
                    new Promise((resolve) => (reply = resolve)),
                )
                .mockResolvedValueOnce({
                    ...running,
                    players: [...room.players, guest],
                })
            await act(async () =>
                screen.getByRole("button", { name: "Start game" }).click(),
            )
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledOnce()
            MockEventSource.instances[0].emit("join", { players: [guest] })
            await act(async () => reply(running))
            expect(
                screen.getByRole("button", { name: "Players (4)" }),
            ).toBeVisible()
            expect(
                screen.getByRole("button", { name: "Start game" }),
            ).toBeDisabled()
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledTimes(2)
            expect(
                screen.getByRole("button", { name: "Players (4)" }),
            ).toBeVisible()
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
        } finally {
            vi.useRealTimers()
        }
    })

    it("keeps Start guarded through stalled, failed, and wrong-room reads until a fresh Open snapshot", async () => {
        vi.useFakeTimers()
        try {
            const room = openLobby()
            testState.get
                .mockReturnValueOnce(new Promise(() => {}))
                .mockRejectedValueOnce(new Error("offline"))
                .mockResolvedValueOnce({ ...room, id: "another-room" })
                .mockResolvedValueOnce(room)
            const start = screen.getByRole("button", { name: "Start game" })
            await act(async () => start.click())
            await act(async () => vi.advanceTimersByTimeAsync(7000))
            expect(testState.get).toHaveBeenCalledTimes(2)
            expect(testState.get.mock.calls[0][1].aborted).toBe(true)
            expect(start).toBeDisabled()
            pressShortcut("alt + shift + s")
            expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledTimes(3)
            expect(start).toBeDisabled()
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledTimes(4)
            expect(start).toBeEnabled()
        } finally {
            vi.useRealTimers()
        }
    })

    it("hands a pending start to reconnect without keeping a second read alive", async () => {
        vi.useFakeTimers()
        try {
            const room = openLobby()
            const [stream] = MockEventSource.instances
            let reply!: (game: GameEntity) => void
            testState.get
                .mockReturnValueOnce(
                    new Promise((resolve) => (reply = resolve)),
                )
                .mockResolvedValueOnce({
                    ...room,
                    state: GameState.Guessing,
                    clip_id: clip,
                })
            await act(async () =>
                screen.getByRole("button", { name: "Start game" }).click(),
            )
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledOnce()
            stream.emit("error", {})
            expect(testState.get.mock.calls[0][1].aborted).toBe(true)
            stream.emit("open", {})
            await act(async () => reply(room))
            await act(async () => vi.advanceTimersByTimeAsync(7000))
            expect(testState.get).toHaveBeenCalledTimes(2)
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
            expect(MockEventSource.instances).toEqual([stream])
        } finally {
            vi.useRealTimers()
        }
    })

    it("re-enables Start and reports the server error when verification fails", async () => {
        const room = openLobby()
        let reject!: (error: unknown) => void
        testState.start.mockReturnValueOnce(
            new Promise((_, fail) => (reject = fail)),
        )
        const start = screen.getByRole("button", { name: "Start game" })
        await userEvent.click(start)
        expect(start).toBeDisabled()
        await act(async () => reject({ message: "Not enough playable hits" }))
        expect(testState.showError).toHaveBeenCalledWith(
            "Not enough playable hits",
        )
        expect(start).toBeEnabled()
        await userEvent.click(start)
        expect(testState.start).toHaveBeenNthCalledWith(2, room.id)
    })
})

describe("Play again", () => {
    function finishGame(mode: GameMode, asHost = true) {
        const room = game(GameState.Guessing)
        room.mode = mode
        room.players.push({
            ...player(outsiderId),
            creator: false,
            name: "Guest",
            virtual: mode === GameMode.Local,
        })
        testState.game = room
        if (asHost) testState.user = { ...user(), id: hostId }
        renderGame()
        const [stream] = MockEventSource.instances
        stream.changeState(GameState.Open, room.players)
        const results = within(
            screen.getByRole("dialog", { name: "The game ended!" }),
        )
        return { room, stream, results }
    }

    it.each([GameMode.Public, GameMode.Private, GameMode.Local])(
        "starts a rematch in the existing %s room",
        async (mode) => {
            const { results } = finishGame(mode)
            await userEvent.click(
                results.getByRole("button", { name: "Play again" }),
            )
            expect(testState.start).toHaveBeenCalledExactlyOnceWith(
                "party-room",
            )
        },
    )

    it("does not offer a remote guest a rematch or start shortcut", () => {
        const { results } = finishGame(GameMode.Public, false)
        expect(results.queryByRole("button", { name: "Play again" })).toBeNull()
        pressShortcut("alt + shift + s")
        expect(testState.start).not.toHaveBeenCalled()
    })

    it("uses the live roster, not the final scoreboard, to allow a rematch", () => {
        const { room, stream, results } = finishGame(GameMode.Public)
        stream.emit("leave", { players: [room.players[1]] })
        expect(results.getByRole("row", { name: /^Guest/ })).toBeVisible()
        expect(results.queryByRole("button", { name: "Play again" })).toBeNull()
        stream.emit("join", { players: [room.players[1]] })
        expect(
            results.getByRole("button", { name: "Play again" }),
        ).toBeEnabled()
    })

    it("blocks duplicate starts until SSE, even if the host dismisses the results", async () => {
        const { room, stream, results } = finishGame(GameMode.Public)
        let accept!: () => void
        testState.start.mockReturnValueOnce(
            new Promise((resolve) => (accept = resolve)),
        )
        const actions = userEvent.setup()
        const button = results.getByRole("button", { name: "Play again" })
        await actions.dblClick(button)
        expect(results.getByRole("status")).toHaveTextContent("Starting game…")
        expect(button).toBeDisabled()
        await act(async () => accept())
        expect(button).toBeDisabled()

        await actions.click(results.getByRole("button", { name: "Close" }))
        expect(
            screen.getByRole("button", { name: "Start game" }),
        ).toBeDisabled()
        pressShortcut("alt + shift + s")
        expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
        stream.changeState(GameState.Guessing, room.players)
        expect(screen.getByRole("button", { name: "Stop game" })).toBeEnabled()
        expect(MockEventSource.instances).toEqual([stream])
    })

    it("keeps results visible and allows a retry after a failed start", async () => {
        const { results } = finishGame(GameMode.Local)
        testState.start.mockRejectedValueOnce({
            message: "Not enough playable hits",
        })
        const button = results.getByRole("button", { name: "Play again" })
        await userEvent.click(button)
        expect(results.getByRole("alert")).toHaveTextContent(
            "Not enough playable hits",
        )
        expect(button).toBeEnabled()
        expect(testState.showError).not.toHaveBeenCalled()
        await userEvent.click(button)
        expect(results.queryByRole("alert")).toBeNull()
        expect(testState.start).toHaveBeenCalledTimes(2)
    })

    it("closes pending results when a successful rematch's start event is missing on the open stream", async () => {
        vi.useFakeTimers()
        try {
            const { room, stream, results } = finishGame(GameMode.Public)
            const clip = "00000000-0000-4000-8000-000000000020"
            testState.get.mockResolvedValueOnce({
                ...room,
                state: GameState.Confirming,
                clip_id: clip,
            })
            const button = results.getByRole("button", { name: "Play again" })
            await act(async () => button.click())
            expect(button).toBeDisabled()
            await act(async () => vi.advanceTimersByTimeAsync(1000))
            expect(testState.get).toHaveBeenCalledExactlyOnceWith(
                room.id,
                expect.any(AbortSignal),
            )
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
            expect(testState.hitPlayerProps?.src).toBe(
                `/api/games/${room.id}/hit?clip_id=${clip}`,
            )
            expect(MockEventSource.instances).toEqual([stream])
        } finally {
            vi.useRealTimers()
        }
    })

    it("closes pending results when reconnect recovers a rematch without its start event", async () => {
        const { room, stream, results } = finishGame(GameMode.Public)
        let accept!: () => void
        testState.start.mockReturnValueOnce(
            new Promise<void>((resolve) => (accept = resolve)),
        )
        const rematchClip = "00000000-0000-4000-8000-000000000020"
        testState.get.mockResolvedValue({
            ...room,
            state: GameState.Confirming,
            clip_id: rematchClip,
        })
        await userEvent.click(
            results.getByRole("button", { name: "Play again" }),
        )

        stream.emit("error", {})
        stream.emit("open", {})
        expect(testState.get).not.toHaveBeenCalled()
        await act(async () => accept())

        expect(testState.get).toHaveBeenCalledOnce()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(screen.getByRole("button", { name: "Stop game" })).toBeEnabled()
        expect(testState.hitPlayerProps?.src).toBe(
            `/api/games/${room.id}/hit?clip_id=${rematchClip}`,
        )
        expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
        expect(MockEventSource.instances).toEqual([stream])

        stream.changeState(GameState.Open, room.players)
        const nextResults = within(
            screen.getByRole("dialog", { name: "The game ended!" }),
        )
        expect(
            nextResults.getByRole("button", { name: "Play again" }),
        ).toBeEnabled()
    })

    it("recovers a committed rematch while its start response is still stalled", async () => {
        vi.useFakeTimers()
        const { room, stream, results } = finishGame(GameMode.Public)
        let rejectStart!: (error: Error) => void
        testState.start.mockReturnValueOnce(
            new Promise<void>((_, reject) => (rejectStart = reject)),
        )
        const clip = "00000000-0000-4000-8000-000000000020"
        testState.get.mockResolvedValue({
            ...room,
            state: GameState.Guessing,
            clip_id: clip,
        })
        try {
            act(() =>
                results.getByRole("button", { name: "Play again" }).click(),
            )
            stream.emit("error", {})
            stream.emit("open", {})
            expect(testState.get).not.toHaveBeenCalled()
            await act(async () => vi.advanceTimersByTimeAsync(2000))

            expect(testState.get).toHaveBeenCalledOnce()
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
            expect(testState.hitPlayerProps?.src).toBe(
                `/api/games/${room.id}/hit?clip_id=${clip}`,
            )
            expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)

            stream.changeState(GameState.Open, room.players)
            await act(async () => rejectStart(new Error("Late start error")))
            expect(
                screen.getByRole("button", { name: "Play again" }),
            ).toBeEnabled()
            expect(testState.showError).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })

    it.each(["HTTP settlement", "SSE"])(
        "keeps start guarded after an open snapshot until %s",
        async (acknowledgment) => {
            vi.useFakeTimers()
            const { room, stream, results } = finishGame(GameMode.Public)
            let settleStart!: () => void
            testState.start.mockReturnValueOnce(
                new Promise<void>((resolve) => (settleStart = resolve)),
            )
            const active = { ...room, state: GameState.Guessing }
            testState.get.mockResolvedValueOnce({
                ...room,
                state: GameState.Open,
            })
            testState.get.mockResolvedValueOnce(active)
            try {
                const again = results.getByRole("button", {
                    name: "Play again",
                })
                act(() => again.click())
                stream.emit("error", {})
                stream.emit("open", {})
                await act(async () => vi.advanceTimersByTimeAsync(2000))

                expect(testState.get).toHaveBeenCalledOnce()
                expect(again).toBeDisabled()
                act(() => again.click())
                act(() =>
                    results.getByRole("button", { name: "Close" }).click(),
                )
                const start = screen.getByRole("button", { name: "Start game" })
                expect(start).toBeDisabled()
                act(() => start.click())
                pressShortcut("alt + shift + s")
                expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)

                if (acknowledgment === "SSE") {
                    await act(async () =>
                        stream.changeState(GameState.Guessing, room.players),
                    )
                } else {
                    await act(async () => settleStart())
                }
                expect(testState.get).toHaveBeenCalledTimes(2)
                expect(
                    screen.getByRole("button", { name: "Stop game" }),
                ).toBeEnabled()
            } finally {
                vi.useRealTimers()
            }
        },
    )

    it("blocks Play again as soon as the connection errors, until recovery completes", async () => {
        const { room, stream, results } = finishGame(GameMode.Public)
        let recover!: (snapshot: GameEntity) => void
        testState.get.mockReturnValueOnce(
            new Promise<GameEntity>((resolve) => (recover = resolve)),
        )
        const button = results.getByRole("button", { name: "Play again" })

        act(() => {
            stream.dispatchEvent(new Event("error"))
            button.click()
        })
        expect(testState.start).not.toHaveBeenCalled()
        expect(button).toBeDisabled()
        expect(results.getByRole("status")).toHaveTextContent("Reconnecting…")

        stream.emit("open", {})
        expect(button).toBeDisabled()
        await act(async () => recover({ ...room, state: GameState.Open }))

        expect(button).toBeEnabled()
        await userEvent.click(button)
        expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
    })

    it("releases a pending start when recovery finds the room already open again", async () => {
        const { room, stream, results } = finishGame(GameMode.Public)
        const button = results.getByRole("button", { name: "Play again" })
        await userEvent.click(button)
        expect(button).toBeDisabled()

        testState.get.mockResolvedValue({ ...room, state: GameState.Open })
        stream.emit("error", {})
        stream.emit("open", {})

        await waitFor(() => expect(button).toBeEnabled())
        await userEvent.click(button)
        expect(testState.start).toHaveBeenCalledTimes(2)
    })

    it.each([true, false])(
        "dismisses stale results when the game restarts (host: %s)",
        async (asHost) => {
            const { room, stream, results } = finishGame(
                GameMode.Public,
                asHost,
            )
            let reject!: (error: Error) => void
            if (asHost) {
                testState.start.mockReturnValueOnce(
                    new Promise((_, fail) => (reject = fail)),
                )
                await userEvent.click(
                    results.getByRole("button", { name: "Play again" }),
                )
            }
            stream.changeState(GameState.Guessing, room.players)
            expect(screen.queryByRole("dialog")).toBeNull()
            stream.changeState(GameState.Open, room.players)
            const nextResults = within(
                screen.getByRole("dialog", { name: "The game ended!" }),
            )
            if (asHost) {
                await act(async () => reject(new Error("Old request failed")))
                expect(
                    nextResults.getByRole("button", { name: "Play again" }),
                ).toBeEnabled()
            }
            expect(nextResults.queryByRole("alert")).toBeNull()
        },
    )

    it("reports a failed start in the lobby if the host closed the results", async () => {
        const { results } = finishGame(GameMode.Public)
        let reject!: (error: Error) => void
        testState.start.mockReturnValueOnce(
            new Promise((_, fail) => (reject = fail)),
        )
        const actions = userEvent.setup()
        await actions.click(results.getByRole("button", { name: "Play again" }))
        await actions.keyboard("{Escape}")
        expect(screen.queryByRole("dialog")).toBeNull()
        await act(async () => reject(new Error("Could not start")))
        expect(testState.showError).toHaveBeenCalledExactlyOnceWith(
            "Could not start",
        )
        expect(screen.getByRole("button", { name: "Start game" })).toBeEnabled()
    })
})

describe("Compact room controls", () => {
    it.each(["button", "shortcut"])(
        "still starts a lobby game via the %s",
        async (control) => {
            const room = game(GameState.Open)
            room.players.push({ ...player(outsiderId), creator: false })
            testState.game = room
            testState.user = { ...user(), id: hostId }
            renderGame()
            const [stream] = MockEventSource.instances

            if (control === "button")
                await userEvent.click(
                    screen.getByRole("button", { name: "Start game" }),
                )
            else pressShortcut("alt + shift + s")

            expect(testState.start).toHaveBeenCalledExactlyOnceWith(room.id)
            stream.changeState(GameState.Guessing, room.players)
            expect(
                screen.getByRole("button", { name: "Stop game" }),
            ).toBeEnabled()
            expect(screen.queryByRole("dialog")).toBeNull()
        },
    )

    it("does not bind the creator settings shortcut for a signed-in noncreator", () => {
        testState.user = {
            ...user(),
            permissions: { ...user().permissions, write_hits: true },
        }
        renderGame()
        expect(testState.bindings.has("alt + shift + e")).toBe(false)
        expect(
            screen.queryByRole("button", { name: "Game settings" }),
        ).toBeNull()
    })

    it("keeps running-room leave confirmation on both the button and shortcut", async () => {
        testState.leave.mockClear()
        testState.game = game(GameState.Guessing)
        testState.user = { ...user(), id: hostId }
        const actions = userEvent.setup()
        renderGame()
        await actions.click(screen.getByRole("button", { name: "Leave game" }))
        const confirmation = within(screen.getByRole("dialog"))
        expect(testState.leave).not.toHaveBeenCalled()
        await actions.click(confirmation.getByRole("button", { name: "No" }))
        await waitFor(() =>
            expect(testState.bindings.has("alt + shift + q")).toBe(true),
        )
        pressShortcut("alt + shift + q")
        expect(testState.leave).not.toHaveBeenCalled()
        await actions.click(
            within(screen.getByRole("dialog")).getByRole("button", {
                name: "Yes",
            }),
        )
        expect(testState.leave).toHaveBeenCalledExactlyOnceWith("party-room")
    })
})
