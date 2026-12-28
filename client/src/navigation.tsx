import EventManager from "@lomray/event-manager"
import { useLocalStorage } from "@uidotdev/usehooks"
import { type MouseEvent, useEffect, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import Container from "react-bootstrap/Container"
import Nav from "react-bootstrap/Nav"
import Navbar from "react-bootstrap/Navbar"
import Offcanvas from "react-bootstrap/Offcanvas"
import Overlay from "react-bootstrap/Overlay"
import Popover from "react-bootstrap/Popover"
import { Trans, useTranslation } from "react-i18next"
import {
    BsDatabaseCheck,
    BsDatabaseExclamation,
    BsList,
    BsMusicNoteBeamed,
} from "react-icons/bs"
import { NavLink, useNavigate } from "react-router"
import { User } from "./entities"
import { Events, HitsProgressUpdateData } from "./events"
import SettingsModal from "./modals/settings"
import ShortcutsModal from "./modals/shortcuts"

export default function Navigation({ user }: { user: User | null }) {
    const navigate = useNavigate()
    const { t } = useTranslation()
    const [showMenu, setShowMenu] = useState(false)
    const [showSettings, setShowSettings] = useState(false)
    const [showShortcuts, setShowShortcuts] = useState(false)
    const [showHitsStatus, setShowHitsStatus] = useState(false)
    const [hitsStatus, setHitsStatus] = useState<HitsProgressUpdateData>({
        available: 0,
        downloading: 0,
        processing: 0,
    })
    const [, setWelcome] = useLocalStorage("welcome")
    const [popoverTarget, setPopoverTarget] = useState<HTMLElement | null>(null)
    const popoverRef = useRef<HTMLDivElement | null>(null)
    const isProcessing = hitsStatus.downloading > 0 || hitsStatus.processing > 0

    useEffect(() => {
        const unsubscribe = EventManager.subscribe(
            Events.hitsProgressUpdate,
            (event: HitsProgressUpdateData) => setHitsStatus(event),
        )
        return () => {
            unsubscribe()
        }
    }, [])

    const closeMenu = () => setShowMenu(false)
    const openSettings = () => {
        closeMenu()
        setShowSettings(true)
    }
    const openShortcuts = () => {
        closeMenu()
        setShowShortcuts(true)
    }
    const openWelcome = () => {
        closeMenu()
        setWelcome("false")
    }
    const logout = async () => {
        const response = await fetch("/api/users/logout", {
            method: "POST",
            credentials: "include",
        })

        if (response.status === 200) navigate("", { replace: true })
    }

    return (
        <>
            <Navbar
                aria-label={t("navigation")}
                className="app-navigation"
                data-bs-theme="dark"
                sticky="top"
            >
                <Container className="app-navigation__inner">
                    <Navbar.Brand as={NavLink} to="/" className="app-brand">
                        <span className="app-brand__mark" aria-hidden="true">
                            <BsMusicNoteBeamed />
                        </span>
                        <span>Hitster</span>
                    </Navbar.Brand>

                    <Nav className="app-navigation__links d-none d-md-flex">
                        <Nav.Link as={NavLink} to="/" end>
                            {t("gameLobby")}
                        </Nav.Link>
                        <Nav.Link as={NavLink} to="/hits">
                            {t("browseHits")}
                        </Nav.Link>
                    </Nav>

                    <div className="app-navigation__actions" ref={popoverRef}>
                        <span
                            className="app-navigation__identity"
                            title={user?.name}
                        >
                            <span className="app-navigation__identity-label">
                                {user?.virtual ? t("playingAs") : t("account")}
                            </span>
                            <strong>{user?.name}</strong>
                        </span>
                        <Button
                            type="button"
                            variant="link"
                            className="app-navigation__icon-button"
                            aria-label={
                                isProcessing
                                    ? t("hitStatusProcessingTitle")
                                    : t("hitStatusFinishedTitle")
                            }
                            aria-expanded={showHitsStatus}
                            onClick={(event: MouseEvent<HTMLButtonElement>) => {
                                setPopoverTarget(event.currentTarget)
                                setShowHitsStatus((shown) => !shown)
                            }}
                        >
                            {isProcessing ? (
                                <BsDatabaseExclamation aria-hidden="true" />
                            ) : (
                                <BsDatabaseCheck aria-hidden="true" />
                            )}
                        </Button>
                        <Button
                            type="button"
                            variant="link"
                            className="app-navigation__menu-button"
                            aria-label={t("mainMenu")}
                            aria-expanded={showMenu}
                            aria-controls="app-menu"
                            onClick={() => setShowMenu(true)}
                        >
                            <BsList aria-hidden="true" />
                        </Button>
                    </div>
                </Container>
            </Navbar>

            <Overlay
                show={showHitsStatus}
                target={popoverTarget}
                placement="bottom"
                container={popoverRef}
                containerPadding={12}
                rootClose
                onHide={() => setShowHitsStatus(false)}
            >
                <Popover id="hits-status-popover">
                    <Popover.Header as="h2">
                        {isProcessing
                            ? t("hitStatusProcessingTitle")
                            : t("hitStatusFinishedTitle")}
                    </Popover.Header>
                    <Popover.Body>
                        {isProcessing
                            ? t("hitStatusProcessingMessage", {
                                  downloading: `${hitsStatus.downloading} ${t(
                                      "downloading",
                                      {
                                          count: hitsStatus.downloading,
                                          hits: t("hit", {
                                              count: hitsStatus.downloading,
                                          }),
                                      },
                                  )}`,
                                  processing: `${hitsStatus.processing} ${t(
                                      "processing",
                                      {
                                          count: hitsStatus.processing,
                                          hits: t("hit", {
                                              count: hitsStatus.processing,
                                          }),
                                      },
                                  )}`,
                                  downloaded: `${hitsStatus.available} ${t(
                                      "downloaded",
                                      {
                                          count: hitsStatus.available,
                                          hits: t("hit", {
                                              count: hitsStatus.available,
                                          }),
                                      },
                                  )}`,
                              })
                            : t("hitStatusFinishedMessage", {
                                  count: hitsStatus.available,
                                  hits: `${hitsStatus.available} ${t("hit", {
                                      count: hitsStatus.available,
                                  })}`,
                              })}
                    </Popover.Body>
                </Popover>
            </Overlay>

            <Offcanvas
                id="app-menu"
                show={showMenu}
                onHide={closeMenu}
                placement="end"
                className="app-menu"
                aria-labelledby="app-menu-title"
            >
                <Offcanvas.Header closeButton closeLabel={t("close")}>
                    <Offcanvas.Title id="app-menu-title">
                        {t("mainMenu")}
                    </Offcanvas.Title>
                </Offcanvas.Header>
                <Offcanvas.Body>
                    <div className="app-menu__identity">
                        <span>
                            {user?.virtual ? t("playingAs") : t("account")}
                        </span>
                        <strong title={user?.name}>{user?.name}</strong>
                    </div>

                    <Nav className="app-menu__nav">
                        <Nav.Link as={NavLink} to="/" onClick={closeMenu}>
                            {t("gameLobby")}
                        </Nav.Link>
                        <Nav.Link as={NavLink} to="/hits" onClick={closeMenu}>
                            {t("browseHits")}
                        </Nav.Link>
                        <Button variant="link" onClick={openWelcome}>
                            {t("welcome")}
                        </Button>
                        <Button variant="link" onClick={openShortcuts}>
                            {t("keyboardShortcut", { count: 2 })}
                        </Button>
                        <Button variant="link" onClick={openSettings}>
                            {t("settings")}
                        </Button>
                    </Nav>

                    <div className="app-menu__account">
                        {user?.virtual === false ? (
                            <>
                                <Button
                                    variant="outline-primary"
                                    onClick={logout}
                                >
                                    {t("logout")}
                                </Button>
                                <span className="text-body-secondary">
                                    {t("deleteAccount")}
                                </span>
                            </>
                        ) : (
                            <>
                                <NavLink
                                    to="/login"
                                    className="btn btn-primary"
                                    onClick={closeMenu}
                                >
                                    {t("login")}
                                </NavLink>
                                <NavLink
                                    to="/register"
                                    className="btn btn-outline-primary"
                                    onClick={closeMenu}
                                >
                                    {t("register")}
                                </NavLink>
                            </>
                        )}
                    </div>

                    <footer className="app-menu__footer">
                        <p>
                            &copy; 2024
                            {new Date().getFullYear() > 2024
                                ? `–${new Date().getFullYear()}`
                                : ""}{" "}
                            Toni Barth &amp; Friends. {t("allRightsReserved")}.
                        </p>
                        <p>
                            <Trans
                                i18nKey="sourceCodeAvailableAt"
                                components={[
                                    <a
                                        href="https://github.com/Timtam/hitster"
                                        target="_blank"
                                        rel="noreferrer"
                                    />,
                                ]}
                            />
                        </p>
                        <p>
                            {t("version", { version: "__VERSION__" })} ({" "}
                            <a href="https://github.com/Timtam/hitster/blob/__BRANCH__/CHANGELOG.md">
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
                            <Trans
                                i18nKey="issue"
                                components={[
                                    <a
                                        href="https://github.com/Timtam/hitster/issues/new"
                                        target="_blank"
                                        rel="noreferrer"
                                    />,
                                ]}
                            />
                        </p>
                    </footer>
                </Offcanvas.Body>
            </Offcanvas>

            <SettingsModal
                show={showSettings}
                onHide={() => setShowSettings(false)}
            />
            <ShortcutsModal
                show={showShortcuts}
                onHide={() => setShowShortcuts(false)}
            />
        </>
    )
}
