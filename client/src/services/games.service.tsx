import type { GameMode, GameSettings } from "../entities"
import { ClipReplacement, Game, GamesResponse, PackReadiness } from "../entities"
import fetchAuth from "../fetch"

export default class GameService {
    async getAll(): Promise<Game[]> {
        const res = await fetch("/api/games/", {
            method: "GET",
        })
        return GamesResponse.parse(await res.json()).games
    }

    async get(
        game_id: string,
        signal?: AbortSignal,
    ): Promise<Game | undefined> {
        const res = await fetch(`/api/games/${game_id}`, {
            method: "GET",
            cache: "no-store",
            signal,
        })

        if (res.status == 200) return Game.parse(await res.json())
    }

    async create(mode: GameMode, playerName: string): Promise<Game> {
        const res = await fetchAuth("/api/games", {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                mode,
                player_name: playerName,
            }),
        })

        if (res.status === 201) return Game.parse(await res.json())
        throw { message: (await res.json()).message, status: res.status }
    }

    async join(game_id: string, playerName: string) {
        const res = await fetchAuth(`/api/games/${game_id}/join`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ player_name: playerName }),
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async leave(game_id: string) {
        const res = await fetchAuth(`/api/games/${game_id}/leave`, {
            method: "PATCH",
            credentials: "include",
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async start(game_id: string) {
        const res = await fetchAuth(`/api/games/${game_id}/start`, {
            method: "PATCH",
            credentials: "include",
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async stop(game_id: string) {
        const res = await fetchAuth(`/api/games/${game_id}/stop`, {
            method: "PATCH",
            credentials: "include",
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async guess(
        game_id: string,
        slot_id: number | null,
        player_id?: string,
        clip_id?: string,
    ) {
        const res = await fetchAuth(
            `/api/games/${game_id}/guess/${player_id ?? ""}`,
            {
                body: JSON.stringify({
                    id: slot_id,
                    clip_id,
                }),
                headers: {
                    "Content-Type": "application/json",
                },
                method: "POST",
                credentials: "include",
            },
        )

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async confirm(game_id: string, confirmation: boolean) {
        const res = await fetchAuth(`/api/games/${game_id}/confirm`, {
            body: JSON.stringify({
                confirm: confirmation,
            }),
            headers: {
                "Content-Type": "application/json",
            },
            method: "POST",
            credentials: "include",
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async skip(game_id: string, player_id?: string) {
        const res = await fetchAuth(
            `/api/games/${game_id}/skip/${player_id ?? ""}`,
            {
                method: "POST",
                credentials: "include",
            },
        )

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async replaceClip(game_id: string, clip_id: string): Promise<string> {
        const res = await fetchAuth(`/api/games/${game_id}/replace-clip`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clip_id }),
        })
        if (!res.ok) throw { status: res.status }
        return ClipReplacement.parse(await res.json()).clip_id
    }

    async claim(game_id: string, player_id?: string) {
        const res = await fetchAuth(
            `/api/games/${game_id}/claim/${player_id ?? ""}`,
            {
                method: "POST",
                credentials: "include",
            },
        )

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async packReadiness(
        game_id: string,
        settings: Pick<Required<GameSettings>, "packs" | "hit_duration" | "goal">,
        signal: AbortSignal,
    ): Promise<PackReadiness> {
        const res = await fetch(`/api/games/${game_id}/pack-readiness`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(settings),
            signal,
        })
        if (!res.ok) throw { status: res.status }
        return PackReadiness.parse(await res.json())
    }

    async update(game_id: string, settings: GameSettings) {
        const res = await fetchAuth(`/api/games/${game_id}/update`, {
            body: JSON.stringify(settings),
            headers: {
                "Content-Type": "application/json",
            },
            method: "PATCH",
            credentials: "include",
        })

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async addPlayer(game_id: string, player_name: string) {
        const res = await fetchAuth(
            `/api/games/${game_id}/join/${player_name}`,
            {
                method: "PATCH",
                credentials: "include",
            },
        )

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }

    async kickPlayer(game_id: string, player_id: string) {
        const res = await fetchAuth(
            `/api/games/${game_id}/leave/${player_id}`,
            {
                method: "PATCH",
                credentials: "include",
            },
        )

        if (res.status == 200) return
        throw { message: (await res.json()).message, status: res.status }
    }
}
