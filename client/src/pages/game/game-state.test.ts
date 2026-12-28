import { describe, expect, it } from "vitest"
import {
    GameMode,
    GameState,
    PlayerState,
    type Game,
    type Player,
} from "../../entities"
import { deriveGameRoomState, deriveGameRoundState } from "./game-state"

const creatorId = "00000000-0000-4000-8000-000000000001"
const guestId = "00000000-0000-4000-8000-000000000002"
const outsiderId = "00000000-0000-4000-8000-000000000003"

function player(id: string, creator = false): Player {
    return {
        id,
        name: creator ? "Host" : "Guest",
        state: PlayerState.Waiting,
        creator,
        hits: [],
        tokens: 3,
        slots: [],
        turn_player: creator,
        guess: null,
        virtual: false,
    }
}

function game(overrides: Partial<Game> = {}): Game {
    return {
        id: "party-room",
        players: [player(creatorId, true), player(guestId)],
        state: GameState.Open,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
        ...overrides,
    }
}

describe("deriveGameRoomState", () => {
    it.each([
        [creatorId, true, true, true, false],
        [guestId, false, false, false, false],
        [outsiderId, false, false, false, true],
        [null, false, false, false, false],
    ])(
        "derives open-room rights for user %s",
        (userId, isCreator, canEdit, canStart, canJoin) => {
            expect(deriveGameRoomState(game(), userId)).toMatchObject({
                isCreator,
                canEdit,
                canStart,
                canStop: false,
                canJoin,
            })
        },
    )

    it("requires an open game with at least two players to start", () => {
        expect(
            deriveGameRoomState(
                game({ players: [player(creatorId, true)] }),
                creatorId,
            ).canStart,
        ).toBe(false)
        expect(
            deriveGameRoomState(game({ state: GameState.Guessing }), creatorId)
                .canStart,
        ).toBe(false)
    })

    it("only lets the creator stop a running game with at least two players", () => {
        const running = game({ state: GameState.Guessing })

        expect(deriveGameRoomState(running, creatorId).canStop).toBe(true)
        expect(deriveGameRoomState(running, guestId).canStop).toBe(false)
        expect(
            deriveGameRoomState(
                { ...running, players: [player(creatorId, true)] },
                creatorId,
            ).canStop,
        ).toBe(false)
    })

    it("requires confirmation only when a participant leaves a running game", () => {
        expect(
            deriveGameRoomState(game({ state: GameState.Guessing }), guestId)
                .leaveRequiresConfirmation,
        ).toBe(true)
        expect(
            deriveGameRoomState(game(), guestId).leaveRequiresConfirmation,
        ).toBe(false)
        expect(
            deriveGameRoomState(game({ state: GameState.Guessing }), outsiderId)
                .leaveRequiresConfirmation,
        ).toBe(false)
    })

    it.each([
        [GameMode.Local, GameState.Open, creatorId, true],
        [GameMode.Local, GameState.Open, guestId, true],
        [GameMode.Local, GameState.Open, outsiderId, true],
        [GameMode.Local, GameState.Open, null, true],
        [GameMode.Public, GameState.Open, creatorId, false],
        [GameMode.Local, GameState.Guessing, creatorId, false],
    ])(
        "derives local-player addition for %s %s games",
        (mode, state, userId, canAddLocalPlayer) => {
            expect(
                deriveGameRoomState(game({ mode, state }), userId)
                    .canAddLocalPlayer,
            ).toBe(canAddLocalPlayer)
        },
    )
})

describe("deriveGameRoundState", () => {
    it("keeps turn owner and action player separate during an intercept", () => {
        const [turnPlayer, interceptor] = game().players
        interceptor.state = PlayerState.Intercepting
        const intercepting = game({
            state: GameState.Intercepting,
            players: [turnPlayer, interceptor],
        })
        expect(deriveGameRoundState(intercepting, guestId)).toMatchObject({
            turnPlayer,
            actionPlayer: interceptor,
            action: PlayerState.Intercepting,
            canUseTimeline: true,
        })
        expect(
            deriveGameRoundState(intercepting, creatorId).actionPlayer,
        ).toBeUndefined()
    })

    it("lets the local creator guess on a virtual turn", () => {
        const [creator, guest] = game().players
        const turnPlayer = {
            ...guest,
            state: PlayerState.Guessing,
            turn_player: true,
            virtual: true,
        }
        const guessing = game({
            mode: GameMode.Local,
            state: GameState.Guessing,
            players: [{ ...creator, turn_player: false }, turnPlayer],
        })
        expect(deriveGameRoundState(guessing, creatorId)).toMatchObject({
            turnPlayer,
            actionPlayer: turnPlayer,
            action: PlayerState.Guessing,
            canUseTimeline: true,
        })
    })

    it.each([null, outsiderId, guestId])(
        "does not give a shared-device move to non-host viewer %s",
        (viewerId) => {
            const [creator, guest] = game().players
            const guessing = game({
                mode: GameMode.Local,
                state: GameState.Guessing,
                players: [creator, { ...guest, state: PlayerState.Guessing }],
            })
            expect(deriveGameRoundState(guessing, viewerId)).toMatchObject({
                action: PlayerState.Waiting,
                canUseTimeline: false,
            })
        },
    )

    it("gives local confirmation to the creator, not the player on turn", () => {
        const [creator, guest] = game().players
        const confirming = game({
            mode: GameMode.Local,
            state: GameState.Confirming,
            players: [
                {
                    ...creator,
                    state: PlayerState.Confirming,
                    turn_player: false,
                },
                { ...guest, turn_player: true, virtual: true },
            ],
        })
        expect(deriveGameRoundState(confirming, creatorId)).toMatchObject({
            turnPlayer: confirming.players[1],
            actionPlayer: confirming.players[0],
            action: PlayerState.Confirming,
            canUseTimeline: false,
        })
    })
})
