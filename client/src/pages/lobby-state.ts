import type { Game } from "../entities"

export function removeGame(games: Game[], gameId: string): Game[] {
    return games.filter((game) => game.id !== gameId)
}
