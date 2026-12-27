import { GameMode, GameState, type Game } from "../../entities"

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
    const hasEnoughPlayers = game.players.length >= 2

    return {
        currentPlayerId: currentPlayer?.id ?? null,
        isParticipant,
        isCreator,
        canEdit: isCreator && isOpen,
        canJoin: currentUserId != null && isOpen && !isParticipant,
        canLeave: isParticipant,
        canStart: isCreator && isOpen && hasEnoughPlayers,
        canStop: isCreator && !isOpen && hasEnoughPlayers,
        leaveRequiresConfirmation: isParticipant && !isOpen,
        canAddLocalPlayer: isCreator && isOpen && game.mode === GameMode.Local,
    }
}
