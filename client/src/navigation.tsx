import EventManager from "@lomray/event-manager"
import { useLocalStorage } from "@uidotdev/usehooks"
import { useEffect, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import {
    BsDatabaseCheck,
    BsDatabaseExclamation,
    BsList,
    BsMusicNoteBeamed,
} from "react-icons/bs"
import { NavLink, useNavigate } from "react-router"
import { Button, IconButton } from "./components/ui/controls"
import { Drawer } from "./components/ui/overlays"
import type { User } from "./entities"
import { Events, type HitsProgressUpdateData } from "./events"
import SettingsModal from "./modals/settings"
import ShortcutsModal from "./modals/shortcuts"

const linkClass =
    "tw:ui-focus tw:inline-flex tw:min-h-target tw:items-center tw:rounded-control tw:px-3 tw:py-2 tw:font-semibold tw:text-ink! tw:no-underline! tw:hover:bg-surface-raised tw:[&[aria-current=page]]:bg-surface-raised tw:[&[aria-current=page]]:text-accent!"
const menuButtonClass = "tw:justify-start tw:text-left"
const fork = "https://github.com/albinmedoc/hitster"
type Destination = "settings" | "shortcuts" | "welcome"

export default function Navigation({ user }: { user: User | null }) {
    const navigate = useNavigate()
    const { t } = useTranslation()
    const [showMenu, setShowMenu] = useState(false)
    const [dialog, setDialog] = useState<Exclude<
        Destination,
        "welcome"
    > | null>(null)
    const destination = useRef<Destination | null>(null)
    const [, setWelcome] = useLocalStorage("welcome")
    const [showHitsStatus, setShowHitsStatus] = useState(false)
    const statusDisclosure = useRef<HTMLDivElement>(null)
    const statusButton = useRef<HTMLButtonElement>(null)
    const [hitsStatus, setHitsStatus] = useState<HitsProgressUpdateData>({
        available: 0,
        downloading: 0,
        processing: 0,
    })
    const isProcessing = hitsStatus.downloading > 0 || hitsStatus.processing > 0
    const statusTitle = t(
        isProcessing ? "hitStatusProcessingTitle" : "hitStatusFinishedTitle",
    )
    const administrator =
        user &&
        !user.virtual &&
        (user.permissions.write_hits ||
            user.permissions.write_packs ||
            user.permissions.read_issues ||
            user.permissions.delete_issues)
            ? user
            : null

    useEffect(() => {
        const unsubscribe = EventManager.subscribe(
            Events.hitsProgressUpdate,
            setHitsStatus,
        )
        return () => {
            unsubscribe()
        }
    }, [])

    useEffect(() => {
        if (!showHitsStatus) return
        const outside = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !statusDisclosure.current?.contains(event.target)
            )
                setShowHitsStatus(false)
        }
        const dismissOnEscape = (event: KeyboardEvent) => {
            if (
                event.key !== "Escape" ||
                event.defaultPrevented ||
                document.querySelector("[data-ui-overlay]")
            )
                return

            event.preventDefault()
            if (statusDisclosure.current?.contains(document.activeElement))
                statusButton.current?.focus({ preventScroll: true })
            setShowHitsStatus(false)
        }
        document.addEventListener("pointerdown", outside)
        document.addEventListener("keydown", dismissOnEscape)
        return () => {
            document.removeEventListener("pointerdown", outside)
            document.removeEventListener("keydown", dismissOnEscape)
        }
    }, [showHitsStatus])

    const closeMenu = () => setShowMenu(false)
    const openFromMenu = (next: Destination) => {
        destination.current = next
        closeMenu()
    }
    const onMenuExit = () => {
        // The primitive restores the menu opener before this callback, so the
        // destination captures it instead of the disappearing drawer button.
        const next = destination.current
        destination.current = null
        if (next === "welcome") setWelcome("false")
        else if (next) setDialog(next)
    }
    const logout = async () => {
        const response = await fetch("/api/users/logout", {
            method: "POST",
            credentials: "include",
        })
        if (response.status === 200) navigate("", { replace: true })
    }
    const hitCount = (
        key: "downloading" | "processing" | "downloaded",
        count: number,
    ) => `${count} ${t(key, { count, hits: t("hit", { count }) })}`
    const year = new Date().getFullYear()

    return (
        <>
            <nav
                aria-label={t("navigation")}
                className="tw:border-0 tw:border-b tw:border-solid tw:border-line tw:bg-surface tw:text-ink"
            >
                <div className="tw:relative tw:mx-auto tw:flex tw:min-w-0 tw:max-w-7xl tw:items-center tw:gap-3 tw:px-4 tw:py-2 tw:sm:px-6">
                    <NavLink
                        to="/"
                        className="tw:ui-focus tw:inline-flex tw:min-h-target tw:shrink-0 tw:items-center tw:gap-2 tw:rounded-control tw:text-xl tw:font-bold tw:tracking-tight tw:text-ink! tw:no-underline!"
                    >
                        <span
                            className="tw:grid tw:size-8 tw:place-items-center tw:rounded-control tw:bg-accent tw:text-on-accent"
                            aria-hidden="true"
                        >
                            <BsMusicNoteBeamed />
                        </span>
                        Hitster
                    </NavLink>
                    <div className="tw:hidden tw:items-center tw:gap-1 tw:md:flex">
                        <NavLink className={linkClass} to="/" end>
                            {t("gameLobby")}
                        </NavLink>
                        <NavLink className={linkClass} to="/hits">
                            {t("browseHits")}
                        </NavLink>
                    </div>
                    <div className="tw:ml-auto tw:flex tw:min-w-0 tw:items-center tw:gap-1">
                        {administrator && (
                            <span
                                className="tw:hidden tw:max-w-40 tw:min-w-0 tw:truncate tw:px-2 tw:text-sm tw:md:block"
                                title={administrator.name}
                            >
                                <span className="tw:sr-only">
                                    {t("account")}:{" "}
                                </span>
                                <strong>{administrator.name}</strong>
                            </span>
                        )}
                        <div ref={statusDisclosure} className="tw:shrink-0">
                            <IconButton
                                ref={statusButton}
                                aria-label={statusTitle}
                                aria-controls="hits-status-popover"
                                aria-expanded={showHitsStatus}
                                onClick={() =>
                                    setShowHitsStatus(!showHitsStatus)
                                }
                            >
                                {isProcessing ? (
                                    <BsDatabaseExclamation aria-hidden="true" />
                                ) : (
                                    <BsDatabaseCheck aria-hidden="true" />
                                )}
                            </IconButton>
                            <div
                                id="hits-status-popover"
                                hidden={!showHitsStatus}
                                className="tw:absolute tw:top-full tw:right-4 tw:z-10 tw:mt-2 tw:w-[calc(100%_-_2rem)] tw:max-w-[21rem] tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-4 tw:shadow-panel tw:sm:right-6"
                            >
                                <h2 className="tw:mb-1! tw:text-base! tw:font-semibold">
                                    {statusTitle}
                                </h2>
                                <p
                                    role="status"
                                    className="tw:m-0! tw:text-sm tw:text-muted"
                                >
                                    {isProcessing
                                        ? t("hitStatusProcessingMessage", {
                                              downloading: hitCount(
                                                  "downloading",
                                                  hitsStatus.downloading,
                                              ),
                                              processing: hitCount(
                                                  "processing",
                                                  hitsStatus.processing,
                                              ),
                                              downloaded: hitCount(
                                                  "downloaded",
                                                  hitsStatus.available,
                                              ),
                                          })
                                        : t("hitStatusFinishedMessage", {
                                              count: hitsStatus.available,
                                              hits: `${hitsStatus.available} ${t("hit", { count: hitsStatus.available })}`,
                                          })}
                                </p>
                            </div>
                        </div>
                        <IconButton
                            variant="secondary"
                            aria-label={t("mainMenu")}
                            aria-expanded={showMenu}
                            aria-controls={showMenu ? "app-menu" : undefined}
                            aria-haspopup="dialog"
                            onClick={(event) => {
                                event.currentTarget.focus({
                                    preventScroll: true,
                                })
                                setShowHitsStatus(false)
                                setShowMenu(true)
                            }}
                        >
                            <BsList aria-hidden="true" className="tw:size-5" />
                        </IconButton>
                    </div>
                </div>
            </nav>

            <Drawer
                open={showMenu}
                title={t("mainMenu")}
                closeLabel={t("close")}
                onClose={closeMenu}
                onExit={onMenuExit}
            >
                <div id="app-menu" className="tw:grid tw:gap-5">
                    {administrator && (
                        <div className="tw:grid tw:gap-1 tw:rounded-control tw:bg-surface-raised tw:p-3">
                            <span className="tw:text-sm tw:text-muted">
                                {t("account")}
                            </span>
                            <strong
                                className="tw:truncate"
                                title={administrator.name}
                            >
                                {administrator.name}
                            </strong>
                        </div>
                    )}
                    <nav
                        aria-label={t("navigation")}
                        className="tw:grid tw:gap-1"
                    >
                        <NavLink
                            className={linkClass}
                            to="/"
                            end
                            onClick={closeMenu}
                        >
                            {t("gameLobby")}
                        </NavLink>
                        <NavLink
                            className={linkClass}
                            to="/hits"
                            onClick={closeMenu}
                        >
                            {t("browseHits")}
                        </NavLink>
                        <Button
                            variant="ghost"
                            className={menuButtonClass}
                            onClick={() => openFromMenu("welcome")}
                        >
                            {t("welcome")}
                        </Button>
                        <Button
                            variant="ghost"
                            className={menuButtonClass}
                            onClick={() => openFromMenu("shortcuts")}
                        >
                            {t("keyboardShortcut", { count: 2 })}
                        </Button>
                        <Button
                            variant="ghost"
                            className={menuButtonClass}
                            onClick={() => openFromMenu("settings")}
                        >
                            {t("settings")}
                        </Button>
                    </nav>
                    {administrator && (
                        <Button variant="secondary" onClick={logout}>
                            {t("logout")}
                        </Button>
                    )}
                    <footer className="tw:grid tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:pt-4 tw:text-sm tw:text-muted tw:[&_a]:text-accent! tw:[&_a]:underline! tw:[&_p]:m-0!">
                        <p>
                            &copy; 2024{year > 2024 ? `–${year}` : ""} Toni
                            Barth &amp; Friends. {t("allRightsReserved")}.
                        </p>
                        <p>
                            <Trans
                                i18nKey="sourceCodeAvailableAt"
                                components={[
                                    <a
                                        href={fork}
                                        target="_blank"
                                        rel="noreferrer"
                                    />,
                                ]}
                            />
                        </p>
                        <p>
                            {t("version", { version: "__VERSION__" })} (
                            <a href={`${fork}/blob/main/CHANGELOG.md`}>
                                {t("changelog")}
                            </a>
                            )
                        </p>
                        <p>
                            <Trans
                                i18nKey="ownedBy"
                                components={[
                                    <a
                                        href="https://hitstergame.com/"
                                        target="_blank"
                                        rel="noreferrer"
                                    />,
                                ]}
                            />
                        </p>
                        <p>
                            <a
                                href={`${fork}/pulls`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                {t("pullRequests")}
                            </a>
                        </p>
                    </footer>
                </div>
            </Drawer>
            <SettingsModal
                show={dialog === "settings"}
                onHide={() => setDialog(null)}
            />
            <ShortcutsModal
                show={dialog === "shortcuts"}
                onHide={() => setDialog(null)}
            />
        </>
    )
}
