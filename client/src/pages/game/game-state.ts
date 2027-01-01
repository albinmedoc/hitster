import { GameMode, GameState, PlayerState, type Game } from "../../entities"

export type GameRoundState = ReturnType<typeof deriveGameRoundState>

export function deriveGameRoundState(
    game: Game,
    currentUserId: string | null | undefined,
) {
    const turnIndex = game.players.findIndex((player) => player.turn_player)
    const turnPlayer = turnIndex === -1 ? undefined : game.players[turnIndex]
    const viewer = game.players.find((player) => player.id === currentUserId)
    let actionPlayer = game.state === GameState.Open ? undefined : viewer

    // The local room is accessible only to its creator, who acts for the
    // players on the shared device. Intercepts advance from the turn player.
    if (game.mode === GameMode.Local && actionPlayer?.creator) {
        if (game.state === GameState.Guessing) actionPlayer = turnPlayer
        else if (game.state === GameState.Intercepting) {
            const next = turnIndex + 1
            actionPlayer = game.players
                .slice(next)
                .concat(game.players.slice(0, next))
                .find((player) => player.state === PlayerState.Intercepting)
        }
    } else if (game.mode === GameMode.Local) {
        actionPlayer = undefined
    }

    const action = actionPlayer?.state ?? PlayerState.Waiting
    return {
        turnPlayer,
        actionPlayer: action === PlayerState.Waiting ? undefined : actionPlayer,
        action,
        canUseTimeline:
            action === PlayerState.Guessing ||
            action === PlayerState.Intercepting,
    }
}

export interface GameRoomState {
    currentPlayerId: string | null
    isParticipant: boolean
    isCreator: boolean
    canEdit: boolean
    canJoin: boolean
    canLeave: boolean
    canStart: boolean
    canStop: boolean
    leaveRequiresConfirmation: boolean
    canAddLocalPlayer: boolean
}

export function deriveGameRoomState(
    game: Game,
    currentUserId: string | null | undefined,
): GameRoomState {
    const currentPlayer = game.players.find(
        (player) => player.id === currentUserId,
    )
    const isParticipant = currentPlayer !== undefined
    const isCreator = currentPlayer?.creator === true
    const isOpen = game.state === GameState.Open
    const solo = game.mode === GameMode.Solo
    const hasEnoughPlayers = game.players.length >= (solo ? 1 : 2)

    return {
        currentPlayerId: currentPlayer?.id ?? null,
        isParticipant,
        isCreator,
        canEdit: isCreator && isOpen,
        canJoin: !solo && currentUserId != null && isOpen && !isParticipant,
        canLeave: isParticipant,
        canStart: isCreator && isOpen && hasEnoughPlayers,
        canStop: isCreator && !isOpen && hasEnoughPlayers,
        leaveRequiresConfirmation: isParticipant && !isOpen,
        canAddLocalPlayer: isOpen && game.mode === GameMode.Local,
    }
}
