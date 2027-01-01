import EventManager from "@lomray/event-manager"
import React, { useCallback, useMemo, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { Button, Choice } from "../../components/ui/controls"
import type { Game, Slot } from "../../entities"
import { GameMode, PlayerState } from "../../entities"
import { Events, SlotSelectedData } from "../../events"
import GameService from "../../services/games.service"
import type { GameRoundState } from "./game-state"
import TimelineSlotCard from "./timeline-slot-card"

export default function SlotSelector({
    game,
    round,
    backgroundBlocked = false,
    mutationsDisabled = false,
    mutationsAllowed,
    trackMutation,
    onActionError,
}: {
    game: Game
    round: GameRoundState
    backgroundBlocked?: boolean
    mutationsDisabled?: boolean
    mutationsAllowed?: () => boolean
    trackMutation?: (request: () => Promise<void>) => Promise<void>
    onActionError?: (error: unknown) => void
}) {
    const { action, actionPlayer, turnPlayer, canUseTimeline } = round
    const solo = game.mode === GameMode.Solo
    const canMakeMove = !backgroundBlocked && !mutationsDisabled
    const [selectedSlotId, setSelectedSlotId] = useState("0")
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
        selectedSlotId !== "0" && !guessedSlotIds.has(selectedSlotId)
            ? selectedSlotId
            : "0"

    const confirm = useCallback(
        async (confirm: boolean) => {
            if (
                !canMakeMove ||
                mutationsAllowed?.() === false ||
                action !== PlayerState.Confirming ||
                (solo && confirm)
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
            solo,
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
            setSelectedSlotId("0")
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
                ) : solo ? (
                    t("soloTrackRevealed")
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
            {action === PlayerState.Confirming && solo ? (
                <Button
                    className="tw:min-h-12 tw:w-full tw:wrap-anywhere"
                    disabled={mutationsDisabled}
                    onClick={() => void confirm(false)}
                >
                    {t("soloNextTrack")}
                </Button>
            ) : action === PlayerState.Confirming ? (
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
                        variant="secondary"
                        className="tw:min-h-12 tw:wrap-anywhere"
                        disabled={mutationsDisabled}
                        onClick={async () => await confirm(false)}
                    >
                        {t("no")}
                    </Button>
                    <Button
                        className="tw:min-h-12 tw:wrap-anywhere"
                        disabled={mutationsDisabled}
                        onClick={async () => await confirm(true)}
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
                            <Choice
                                className="timeline-opt-out tw:mb-3 tw:min-h-12 tw:cursor-pointer tw:rounded-control tw:border tw:border-solid tw:border-control tw:bg-surface-raised tw:px-3 tw:py-2 tw:wrap-anywhere"
                                label={t("dontIntercept")}
                                id="slot-0"
                                key="slot-0"
                                name="timeline-slot"
                                value="0"
                                type="radio"
                                disabled={mutationsDisabled}
                                checked={selectedSlot === "0"}
                                onChange={(e) => {
                                    setSelectedSlotId(e.target.value)

                                    const p = turnPlayer
                                    if (!p || p.slots.length === 0) return

                                    EventManager.publish(Events.slotSelected, {
                                        unavailable: true,
                                        slot: null,
                                        from_year: p.slots[0].to_year,
                                        to_year:
                                            p.slots[p.slots.length - 1]
                                                .from_year,
                                        slot_count: p.slots.length,
                                    } satisfies SlotSelectedData)
                                }}
                            />
                        ) : (
                            ""
                        )}
                        <div
                            className="timeline-scroll tw:ui-focus"
                            tabIndex={0}
                        >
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

                                const description = occupiedBy
                                    ? t("occupiedBy", {
                                          player: occupiedBy.name,
                                      })
                                    : isSelected
                                      ? t("selected")
                                      : t("available")
                                const accessibleName = `${text}. ${description}`
                                return (
                                    <React.Fragment key={`slot-${slot.id}`}>
                                        <TimelineSlotCard
                                            label={accessibleName}
                                            occupant={occupiedBy?.name}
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
                                                                e.target.value,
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
                                                                p.slots.length,
                                                        } satisfies SlotSelectedData,
                                                    )
                                                    setSelectedSlotId(
                                                        e.target.value,
                                                    )
                                                }}
                                                aria-label={accessibleName}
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
                                                    {description}
                                                </span>
                                            </label>
                                        </TimelineSlotCard>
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
                            className="tw:min-h-12 tw:wrap-anywhere"
                            disabled={
                                mutationsDisabled ||
                                guessSubmitted ||
                                !canSubmitGuess
                            }
                            onClick={guess}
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
