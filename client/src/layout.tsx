import EventManager from "@lomray/event-manager"
import { useLocalStorage } from "@uidotdev/usehooks"
import boolifyString from "boolify-string"
import { useEffect, useMemo, useRef, useState } from "react"
import { useCookies } from "react-cookie"
import { useTranslation } from "react-i18next"
import { Outlet } from "react-router"

import AppShell from "./components/app-shell"
import type { Context } from "./context"
import {
    CreateGameEvent,
    CreateHitIssueEvent,
    DeleteHitIssueEvent,
    ProcessHitsEvent,
    RemoveGameEvent,
    User,
} from "./entities"
import {
    Events,
    GameCreatedData,
    GameRemovedData,
    IssueCreatedData,
    IssueDeletedData,
} from "./events"
import ErrorModal from "./modals/error"
import WelcomeModal from "./modals/welcome"
import Navigation from "./navigation"
import NotificationPlayer from "./notification-player"
import SfxPlayer from "./sfx-player"
import { useAppTheme } from "./theme"
import { refreshUserAuth } from "./user-auth"

function parseCookieUser(cookieUser: unknown): User | null {
    if (cookieUser === undefined) return null

    try {
        return User.parse({
            name: (cookieUser as User).name,
            id: (cookieUser as User).id,
            virtual: (cookieUser as User).virtual,
            valid_until: (cookieUser as User).valid_until,
            permissions: (cookieUser as User).permissions,
        })
    } catch {
        return null
    }
}

export default function Layout() {
    const {
        t,
        i18n: { language },
    } = useTranslation()
    const [cookies] = useCookies(["user"])
    const cookieUser = cookies.user
    const user = useMemo(() => parseCookieUser(cookieUser), [cookieUser])
    const userId = user?.id
    const userValidUntil = user?.valid_until.getTime() ?? null
    useAppTheme()
    const [welcome, setWelcome] = useLocalStorage("welcome")

    const [error, setError] = useState<string | undefined>(undefined)
    const hasValidatedStartupAuth = useRef(false)

    useEffect(() => {
        if (hasValidatedStartupAuth.current || cookieUser === undefined) return

        hasValidatedStartupAuth.current = true
        void refreshUserAuth()
    }, [cookieUser])

    useEffect(() => {
        if (cookieUser === undefined || user === null) {
            void refreshUserAuth()
        }
    }, [cookieUser, user])

    useEffect(() => {
        if (userValidUntil === null) return

        const timer = setTimeout(
            () => {
                void refreshUserAuth()
            },
            Math.max(userValidUntil - Date.now(), 0),
        )

        return () => clearTimeout(timer)
    }, [userValidUntil])

    useEffect(() => {
        let eventSource: EventSource | undefined

        if (userId !== undefined) {
            eventSource = new EventSource("/api/events")

            eventSource.addEventListener("create_game", (event) => {
                EventManager.publish(Events.gameCreated, {
                    game: CreateGameEvent.parse(JSON.parse(event.data))
                        .create_game,
                } satisfies GameCreatedData)
            })

            eventSource.addEventListener("remove_game", (event) => {
                EventManager.publish(Events.gameRemoved, {
                    game: RemoveGameEvent.parse(JSON.parse(event.data))
                        .remove_game,
                } satisfies GameRemovedData)
            })

            eventSource.addEventListener("process_hits", (event) => {
                EventManager.publish(
                    Events.hitsProgressUpdate,
                    ProcessHitsEvent.parse(JSON.parse(event.data)).process_hits,
                )
            })

            eventSource.addEventListener("create_hit_issue", (event) => {
                EventManager.publish(Events.issueCreated, {
                    issue: CreateHitIssueEvent.parse(JSON.parse(event.data))
                        .create_hit_issue,
                } satisfies IssueCreatedData)
            })

            eventSource.addEventListener("delete_hit_issue", (event) => {
                const data = DeleteHitIssueEvent.parse(
                    JSON.parse(event.data),
                ).delete_hit_issue
                EventManager.publish(Events.issueDeleted, {
                    hitId: data.hit_id,
                    issueId: data.issue_id,
                } satisfies IssueDeletedData)
            })
        }

        return () => eventSource?.close()
    }, [userId])

    useEffect(() => {
        document.documentElement.lang = language
    }, [language])

    if (user === null) {
        return (
            <div
                className="tw:grid tw:min-h-dvh tw:place-content-center tw:justify-items-center tw:gap-3 tw:bg-canvas tw:text-muted"
                role="status"
            >
                <span
                    className="tw:size-8 tw:rounded-full tw:border-2 tw:border-solid tw:border-accent tw:border-r-transparent tw:motion-safe:animate-spin"
                    aria-hidden="true"
                />
                <span>{t("loading")}</span>
            </div>
        )
    }

    return (
        <AppShell
            navigation={
                <header className="tw:sticky tw:top-0 tw:z-30">
                    <Navigation user={user} />
                </header>
            }
        >
            <NotificationPlayer user={user} />
            <main id="main-content" className="tw:min-w-0 tw:flex-1">
                <SfxPlayer user={user} />
                <WelcomeModal
                    show={!boolifyString(welcome)}
                    onHide={() => setWelcome("true")}
                />
                <ErrorModal error={error} onHide={() => setError(undefined)} />
                <Outlet
                    context={
                        {
                            user,
                            showError: (message) => setError(message),
                        } satisfies Context
                    }
                />
            </main>
        </AppShell>
    )
}
