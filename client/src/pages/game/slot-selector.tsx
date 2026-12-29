import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import { detect } from "detect-browser"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import OverlayTrigger from "react-bootstrap/OverlayTrigger"
import Tooltip from "react-bootstrap/Tooltip"
import { Trans, useTranslation } from "react-i18next"
import type { Game, Slot } from "../../entities"
import { GameMode, GameState, PlayerState } from "../../entities"
import { Events, NotificationData, SlotSelectedData } from "../../events"
import { useModalShown } from "../../hooks"
import GameService from "../../services/games.service"
import type { GameRoundState } from "./game-state"
import { playersModalSelector } from "./players-modal"

export default function SlotSelector({
    game,
    round,
    backgroundBlocked = false,
    mutationsDisabled = false,
    mutationsAllowed,
    trackMutation,
    playersModalOpen = false,
    onReadPlayerStats,
    onActionError,
}: {
    game: Game
    round: GameRoundState
    backgroundBlocked?: boolean
    mutationsDisabled?: boolean
    mutationsAllowed?: () => boolean
    trackMutation?: (request: () => Promise<void>) => Promise<void>
    playersModalOpen?: boolean
    onReadPlayerStats?: (playerId: string) => void
    onActionError?: (error: unknown) => void
}) {
    const { action, actionPlayer, turnPlayer, canUseTimeline } = round
    const modalShown = useModalShown()
    const otherModalShown = useModalShown(playersModalSelector)
    const canUseShortcuts = !backgroundBlocked && !modalShown
    const canMakeMove = canUseShortcuts && !mutationsDisabled
    const canReadPlayerStats =
        game.state !== GameState.Open &&
        (canUseShortcuts || (playersModalOpen && !otherModalShown))
    const [selectedKeySlot, setSelectedKeySlot] = useState("0")
    const { t } = useTranslation()
    const guessSent = useRef(false)
    const [guessSubmitted, setGuessSubmitted] = useState(false)
    const guessedSlotIds = useMemo(
        () =>
            new Set(
                game.players.flatMap((player) =>
                    player.guess ? [player.guess.id.toString()] : [],
                ),
            ),
        [game.players],
    )
    const selectedSlot =
        selectedKeySlot !== "0" && !guessedSlotIds.has(selectedKeySlot)
            ? selectedKeySlot
            : "0"

    const confirm = useCallback(
        async (confirm: boolean) => {
            if (
                !canMakeMove ||
                mutationsAllowed?.() === false ||
                action !== PlayerState.Confirming
            )
                return
            try {
                const gs = new GameService()
                const request = () => gs.confirm(game.id, confirm)
                await (trackMutation ? trackMutation(request) : request())
            } catch (error) {
                onActionError?.(error)
            }
        },
        [
            action,
            canMakeMove,
            game.id,
            mutationsAllowed,
            onActionError,
            trackMutation,
        ],
    )

    const guess = useCallback(async () => {
        if (
            !canMakeMove ||
            mutationsAllowed?.() === false ||
            !canUseTimeline ||
            guessSent.current
        )
            return

        let slot: number | null =
            selectedSlot !== "0" ? parseInt(selectedSlot, 10) : null

        if (game.players.some((p) => p.guess?.id === slot)) slot = null

        if (action === PlayerState.Guessing && slot === null) return

        guessSent.current = true
        setGuessSubmitted(true)
        try {
            const gs = new GameService()
            const request = () =>
                gs.guess(
                    game.id,
                    slot,
                    game.mode === GameMode.Local ? actionPlayer?.id : undefined,
                    game.clip_id ?? undefined,
                )
            await (trackMutation ? trackMutation(request) : request())
            setSelectedKeySlot("0")
        } catch (error) {
            guessSent.current = false
            setGuessSubmitted(false)
            onActionError?.(error)
        }
    }, [
        actionPlayer,
        canUseTimeline,
        canMakeMove,
        action,
        game.id,
        game.clip_id,
        game.mode,
        game.players,
        onActionError,
        selectedSlot,
        mutationsAllowed,
        trackMutation,
    ])

    useEffect(() => {
        const handlePreviousSlot = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (!canUseTimeline) return

                let slot = "0"
                const p = turnPlayer
                if (!p || p.slots.length === 0) return

                if (selectedKeySlot === "0" || selectedKeySlot === "1")
                    slot = p.slots.length.toString()
                else slot = (parseInt(selectedKeySlot, 10) - 1).toString()

                const s = p.slots.find((s) => s.id === parseInt(slot, 10))
                if (!s) return
                const u = game.players.some((p) => p.guess?.id === s.id)

                let text = ""

                if (s.from_year === 0)
                    text = t("beforeYear", {
                        year: s.to_year,
                    })
                else if (s.to_year === 0)
                    text = t("afterYear", {
                        year: s.from_year,
                    })
                else
                    text = t("betweenYears", {
                        year1: s.from_year,
                        year2: s.to_year,
                    })

                EventManager.publish(Events.notification, {
                    toast: false,
                    interruptTts: true,
                    text: text,
                } satisfies NotificationData)

                EventManager.publish(Events.slotSelected, {
                    unavailable: u,
                    slot: s,
                    from_year: p.slots[0].to_year,
                    to_year: p.slots[p.slots.length - 1].from_year,
                    slot_count: p.slots.length,
                } satisfies SlotSelectedData)

                setSelectedKeySlot(slot)
            },
        }

        const handleNextSlot = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (!canUseTimeline) return

                let slot = "0"
                const p = turnPlayer
                if (!p || p.slots.length === 0) return

                if (
                    selectedKeySlot === "0" ||
                    selectedKeySlot === p.slots.length.toString()
                )
                    slot = "1"
                else slot = (parseInt(selectedKeySlot, 10) + 1).toString()

                const s = p.slots.find((s) => s.id === parseInt(slot, 10))
                if (!s) return
                const u = game.players.some((p) => p.guess?.id === s.id)

                let text = ""

                if (s.from_year === 0)
                    text = t("beforeYear", {
                        year: s.to_year,
                    })
                else if (s.to_year === 0)
                    text = t("afterYear", {
                        year: s.from_year,
                    })
                else
                    text = t("betweenYears", {
                        year1: s.from_year,
                        year2: s.to_year,
                    })

                EventManager.publish(Events.notification, {
                    toast: false,
                    interruptTts: true,
                    text: text,
                } satisfies NotificationData)

                EventManager.publish(Events.slotSelected, {
                    unavailable: u,
                    slot: s,
                    from_year: p.slots[0].to_year,
                    to_year: p.slots[p.slots.length - 1].from_year,
                    slot_count: p.slots.length,
                } satisfies SlotSelectedData)

                setSelectedKeySlot(slot)
            },
        }

        const handleResetSlot = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (!canUseTimeline) return

                if (selectedKeySlot !== "0") {
                    setSelectedKeySlot("0")

                    const p = turnPlayer
                    if (!p || p.slots.length === 0) return

                    EventManager.publish(Events.slotSelected, {
                        unavailable: true,
                        slot: null,
                        from_year: p.slots[0].to_year,
                        to_year: p.slots[p.slots.length - 1].from_year,
                        slot_count: p.slots.length,
                    } satisfies SlotSelectedData)
                }
            },
        }

        const handleGuess = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                guess()
            },
        }

        const handleConfirmYes = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()

                if (action !== PlayerState.Confirming) return

                confirm(true)
            },
        }

        const handleConfirmNo = {
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()

                if (action !== PlayerState.Confirming) return

                confirm(false)
            },
        }

        const handleReadPlayerStats = Array.from({ length: 10 }, (_, i) => ({
            onPressed: (e: BrowserKeyComboEvent) => {
                e.finalKeyEvent.preventDefault()
                if (!game.players[i]) {
                    return
                }

                EventManager.publish(Events.notification, {
                    toast: false,
                    interruptTts: true,
                    text: t("playerStatsNotification", {
                        player: game.players[i].name,
                        hits: game.players[i].hits.length,
                        tokens: game.players[i].tokens,
                    }),
                } satisfies NotificationData)
                onReadPlayerStats?.(game.players[i].id)
            },
        }))

        if (canReadPlayerStats) {
            for (let i = 0; i < 10; i++) {
                bindKeyCombo(
                    "alt + shift + @Digit" + (i !== 9 ? i + 1 : 0).toString(),
                    handleReadPlayerStats[i],
                )
            }
        }

        if (canMakeMove) {
            if (canUseTimeline) {
                bindKeyCombo("alt + shift + ArrowUp", handlePreviousSlot)
                bindKeyCombo("alt + shift + ArrowDown", handleNextSlot)
                bindKeyCombo("alt + shift + Backspace", handleResetSlot)
                bindKeyCombo("alt + shift + Enter", handleGuess)
            }
            if (action === PlayerState.Confirming) {
                bindKeyCombo("alt + shift + y", handleConfirmYes)
                bindKeyCombo("alt + shift + n", handleConfirmNo)
            }
        }

        return () => {
            unbindKeyCombo("alt + shift + ArrowUp", handlePreviousSlot)
            unbindKeyCombo("alt + shift + ArrowDown", handleNextSlot)
            unbindKeyCombo("alt + shift + Backspace", handleResetSlot)
            unbindKeyCombo("alt + shift + Enter", handleGuess)
            unbindKeyCombo("alt + shift + y", handleConfirmYes)
            unbindKeyCombo("alt + shift + n", handleConfirmNo)

            for (let i = 0; i < 10; i++) {
                unbindKeyCombo(
                    "alt + shift + @Digit" + (i !== 9 ? i + 1 : 0).toString(),
                    handleReadPlayerStats[i],
                )
            }
        }
    }, [
        canReadPlayerStats,
        canMakeMove,
        canUseTimeline,
        action,
        confirm,
        game.players,
        guess,
        onReadPlayerStats,
        selectedKeySlot,
        t,
        turnPlayer,
    ])

    if (action === PlayerState.Waiting) return null

    const canSubmitGuess =
        canUseTimeline &&
        (action === PlayerState.Intercepting || selectedSlot !== "0")

    return (
        <div className="round-panel__timeline timeline-panel">
            <h3 className="timeline-panel__title">
                {action === PlayerState.Guessing ? (
                    game.mode !== GameMode.Local ? (
                        t("youGuessHeading")
                    ) : (
                        <Trans
                            i18nKey="otherGuessHeading"
                            values={{
                                player: actionPlayer?.name,
                            }}
                            components={[<b />]}
                        />
                    )
                ) : action === PlayerState.Intercepting ? (
                    game.mode !== GameMode.Local ? (
                        t("youInterceptHeading")
                    ) : (
                        <Trans
                            i18nKey="otherInterceptHeading"
                            values={{
                                player: actionPlayer?.name,
                            }}
                            components={[<b />]}
                        />
                    )
                ) : (
                    <Trans
                        i18nKey="confirmHeading"
                        values={{
                            player: turnPlayer?.name,
                        }}
                        components={[<b />]}
                    />
                )}
            </h3>
            {action === PlayerState.Confirming ? (
                <div className="round-action-bar round-action-bar--confirm">
                    <p className="timeline-panel__hint">
                        <Trans
                            i18nKey="confirmText"
                            values={{
                                player: turnPlayer?.name,
                            }}
                            components={[<b />]}
                        />
                    </p>
                    <Button
                        className="me-2"
                        disabled={mutationsDisabled}
                        onClick={async () => await confirm(false)}
                        aria-keyshortcuts={t("noShortcut")}
                        aria-label={
                            detect()?.name === "firefox"
                                ? `${t("noShortcut")} ${t("no")}`
                                : ""
                        }
                    >
                        {t("no")}
                    </Button>
                    <Button
                        className="me-2"
                        disabled={mutationsDisabled}
                        onClick={async () => await confirm(true)}
                        aria-keyshortcuts={t("yesShortcut")}
                        aria-label={
                            detect()?.name === "firefox"
                                ? `${t("yesShortcut")} ${t("yes")}`
                                : ""
                        }
                    >
                        {t("yes")}
                    </Button>
                </div>
            ) : (
                <>
                    <p className="timeline-panel__hint">{t("guessText")}</p>
                    <div
                        className="timeline-choices"
                        role="radiogroup"
                        aria-label={t("timeline")}
                    >
                        {action === PlayerState.Intercepting ? (
                            <label className="timeline-opt-out">
                                <input
                                    className="form-check-input"
                                    id="slot-0"
                                    key="slot-0"
                                    name="timeline-slot"
                                    value="0"
                                    type="radio"
                                    disabled={mutationsDisabled}
                                    checked={selectedSlot === "0"}
                                    onChange={(e) => {
                                        setSelectedKeySlot(e.target.value)

                                        const p = turnPlayer
                                        if (!p || p.slots.length === 0) return

                                        EventManager.publish(
                                            Events.slotSelected,
                                            {
                                                unavailable: true,
                                                slot: null,
                                                from_year: p.slots[0].to_year,
                                                to_year:
                                                    p.slots[p.slots.length - 1]
                                                        .from_year,
                                                slot_count: p.slots.length,
                                            } satisfies SlotSelectedData,
                                        )
                                    }}
                                />
                                <span>{t("dontIntercept")}</span>
                            </label>
                        ) : (
                            ""
                        )}
                        <div className="timeline-scroll" tabIndex={0}>
                            {turnPlayer?.slots.map((slot) => {
                                const occupiedBy = game.players.find(
                                    (p) => p.guess?.id === slot.id,
                                )
                                const disabled = occupiedBy !== undefined
                                const isSelected =
                                    selectedSlot === slot.id.toString()

                                let text = ""

                                if (slot.from_year === 0)
                                    text = t("beforeYear", {
                                        year: slot.to_year,
                                    })
                                else if (slot.to_year === 0)
                                    text = t("afterYear", {
                                        year: slot.from_year,
                                    })
                                else
                                    text = t("betweenYears", {
                                        year1: slot.from_year,
                                        year2: slot.to_year,
                                    })

                                return (
                                    <React.Fragment key={`slot-${slot.id}`}>
                                        <OverlayTrigger
                                            overlay={(props) =>
                                                disabled ? (
                                                    <Tooltip
                                                        id={`slot-tooltip-${slot.id}`}
                                                        {...props}
                                                        className="opacity-100"
                                                    >
                                                        {" "}
                                                        <div>
                                                            {game.players.find(
                                                                (p) =>
                                                                    p.guess
                                                                        ?.id ===
                                                                    slot.id,
                                                            )?.name ?? <div />}
                                                        </div>
                                                    </Tooltip>
                                                ) : (
                                                    <div />
                                                )
                                            }
                                        >
                                            <div
                                                className={`timeline-slot${
                                                    isSelected
                                                        ? " timeline-slot--selected"
                                                        : ""
                                                }${
                                                    occupiedBy
                                                        ? " timeline-slot--occupied"
                                                        : ""
                                                }`}
                                            >
                                                <input
                                                    className="timeline-slot__input"
                                                    value={slot.id.toString()}
                                                    key={`slot-${slot.id.toString()}`}
                                                    id={`slot-${slot.id.toString()}`}
                                                    name="timeline-slot"
                                                    type="radio"
                                                    disabled={
                                                        mutationsDisabled ||
                                                        disabled
                                                    }
                                                    checked={isSelected}
                                                    onChange={(e) => {
                                                        const p = turnPlayer
                                                        if (
                                                            !p ||
                                                            p.slots.length === 0
                                                        )
                                                            return
                                                        const s = p.slots.find(
                                                            (s) =>
                                                                s.id ===
                                                                parseInt(
                                                                    e.target
                                                                        .value,
                                                                    10,
                                                                ),
                                                        ) as Slot

                                                        EventManager.publish(
                                                            Events.slotSelected,
                                                            {
                                                                unavailable: false,
                                                                slot: s,
                                                                from_year:
                                                                    p.slots[0]
                                                                        .to_year,
                                                                to_year:
                                                                    p.slots[
                                                                        p.slots
                                                                            .length -
                                                                            1
                                                                    ].from_year,
                                                                slot_count:
                                                                    p.slots
                                                                        .length,
                                                            } satisfies SlotSelectedData,
                                                        )
                                                        setSelectedKeySlot(
                                                            e.target.value,
                                                        )
                                                    }}
                                                    aria-label={`${text}. ${
                                                        occupiedBy
                                                            ? t("occupiedBy", {
                                                                  player: occupiedBy.name,
                                                              })
                                                            : isSelected
                                                              ? t("selected")
                                                              : t("available")
                                                    }`}
                                                    style={
                                                        disabled
                                                            ? {
                                                                  pointerEvents:
                                                                      "none",
                                                              }
                                                            : {}
                                                    }
                                                />
                                                <label
                                                    className="timeline-slot__target"
                                                    htmlFor={`slot-${slot.id.toString()}`}
                                                >
                                                    <span
                                                        className="timeline-slot__marker"
                                                        aria-hidden="true"
                                                    >
                                                        {isSelected ? "✓" : "♪"}
                                                    </span>
                                                    <span className="timeline-slot__range">
                                                        {text}
                                                    </span>
                                                    <span className="timeline-slot__state">
                                                        {occupiedBy
                                                            ? t("occupiedBy", {
                                                                  player: occupiedBy.name,
                                                              })
                                                            : isSelected
                                                              ? t("selected")
                                                              : t("available")}
                                                    </span>
                                                </label>
                                            </div>
                                        </OverlayTrigger>
                                        {slot.to_year !== 0 ? (
                                            <div
                                                className="timeline-year"
                                                aria-hidden={true}
                                            >
                                                {slot.to_year}
                                            </div>
                                        ) : (
                                            ""
                                        )}
                                    </React.Fragment>
                                )
                            })}
                        </div>
                    </div>
                    {!turnPlayer?.slots.length ? (
                        <p className="timeline-empty">
                            {t("timelineUnavailable")}
                        </p>
                    ) : null}
                    <div className="round-action-bar">
                        <Button
                            disabled={
                                mutationsDisabled ||
                                guessSubmitted ||
                                !canSubmitGuess
                            }
                            onClick={guess}
                            aria-keyshortcuts={
                                canSubmitGuess &&
                                !mutationsDisabled &&
                                !guessSubmitted
                                    ? t("submitGuessShortcut")
                                    : ""
                            }
                            aria-label={
                                detect()?.name === "firefox" &&
                                canSubmitGuess &&
                                !mutationsDisabled &&
                                !guessSubmitted
                                    ? `${t("submitGuessShortcut")} ${t("submitGuess")}`
                                    : ""
                            }
                        >
                            {canSubmitGuess || guessSubmitted
                                ? t("submitGuess")
                                : t("selectSlotFirst")}
                        </Button>
                    </div>
                </>
            )}
        </div>
    )
}
