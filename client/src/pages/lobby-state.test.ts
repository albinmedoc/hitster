import { describe, expect, it } from "vitest"
import { GameMode, GameState, type Game } from "../entities"
import { removeGame } from "./lobby-state"

function game(id: string): Game {
    return {
        id,
        players: [],
        state: GameState.Open,
        hit_duration: 20,
        start_tokens: 3,
        goal: 10,
        hit: null,
        packs: [],
        mode: GameMode.Public,
        last_scored: null,
    }
}

describe("removeGame", () => {
    it("removes only the matching game and leaves the other rooms intact", () => {
        const games = [game("alpha"), game("bravo"), game("charlie")]

        expect(removeGame(games, "bravo").map(({ id }) => id)).toEqual([
            "alpha",
            "charlie",
        ])
    })
})
