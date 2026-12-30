import natsort from "natsort"
import pickRandom from "pick-random"
import { useEffect, useId, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Choice, Field, Input } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import {
    GameSettings as GameSettingsEntity,
    GameState,
    type Game,
    type Pack,
} from "../../entities"
import GameService from "../../services/games.service"
import HitService from "../../services/hits.service"

export default function GameSettings({
    game,
    editable,
    show,
    onHide,
}: {
    game: Game
    editable: boolean
    show: boolean
    onHide: () => void
}) {
    const [randomPacks, setRandomPacks] = useState(5)
    return show ? (
        <SettingsSession
            {...{ game, editable, onHide, randomPacks, setRandomPacks }}
        />
    ) : null
}

function SettingsSession({
    game,
    editable,
    onHide,
    randomPacks,
    setRandomPacks,
}: {
    game: Game
    editable: boolean
    onHide: () => void
    randomPacks: number
    setRandomPacks: (count: number) => void
}) {
    const id = useId()
    const sorter = useMemo(() => natsort(), [])
    const { t } = useTranslation()
    const [saveError, setSaveError] = useState<string>()
    const [goal, setGoal] = useState(String(game.goal))
    const [startTokens, setStartTokens] = useState(String(game.start_tokens))
    const [hitDuration, setHitDuration] = useState(String(game.hit_duration))
    const [availablePacks, setAvailablePacks] = useState<Pack[]>([])
    const [packs, setPacks] = useState(game.packs)
    const selectAllPacks = useRef<HTMLInputElement>(null)
    const packIds = availablePacks.map(({ id }) => id)
    const allSelected =
        packIds.length > 0 && packIds.every((id) => packs.includes(id))
    const someSelected = packIds.some((id) => packs.includes(id))

    useEffect(() => {
        let closed = false
        void new HitService().getAllPacks().then((available) => {
            if (closed) return
            setAvailablePacks(available)
            setPacks((selected) =>
                selected.length ? selected : available.map(({ id }) => id),
            )
        })
        return () => {
            closed = true
        }
    }, [])

    useEffect(() => {
        if (selectAllPacks.current)
            selectAllPacks.current.indeterminate = someSelected && !allSelected
    }, [someSelected, allSelected])

    const numberFields = [
        {
            key: "goal",
            hint: "gameSettingsHitGoal",
            min: 1,
            value: goal,
            set: setGoal,
        },
        {
            key: "startTokens",
            hint: "gameSettingsStartTokens",
            min: 0,
            value: startTokens,
            set: setStartTokens,
        },
        {
            key: "hitDuration",
            hint: "gameSettingsHitDuration",
            min: 1,
            value: hitDuration,
            set: setHitDuration,
        },
    ] as const

    return (
        <Dialog
            open
            onClose={onHide}
            title={t("gameSettings")}
            closeLabel={t("cancel")}
            size="lg"
            footer={
                availablePacks.length > 0 ? (
                    <>
                        {saveError && (
                            <p
                                role="alert"
                                className="tw:m-0! tw:w-full tw:text-sm tw:wrap-anywhere tw:text-danger"
                            >
                                {saveError}
                            </p>
                        )}
                        <Button form={id} type="submit" disabled={!editable}>
                            {game.state !== GameState.Open
                                ? t("gameAlreadyRunning")
                                : !editable
                                  ? t("gameSettingsNotCreator")
                                  : t("save")}
                        </Button>
                    </>
                ) : undefined
            }
        >
            {availablePacks.length === 0 ? (
                <p role="status" className="tw:m-0! tw:text-muted">
                    {t("loading")}
                </p>
            ) : (
                <div className="tw:grid tw:gap-5">
                    <form
                        id={id}
                        className="tw:grid tw:gap-4"
                        onSubmit={async (event) => {
                            event.preventDefault()
                            if (!editable) return
                            setSaveError(undefined)
                            try {
                                await new GameService().update(
                                    game.id,
                                    GameSettingsEntity.parse({
                                        goal: Number(goal),
                                        hit_duration: Number(hitDuration),
                                        start_tokens: Number(startTokens),
                                        packs,
                                    }),
                                )
                                onHide()
                            } catch (error) {
                                setSaveError(
                                    (error as { message?: string } | null)
                                        ?.message || t("error"),
                                )
                            }
                        }}
                    >
                        {numberFields.map(({ key, hint, min, value, set }) => (
                            <Field key={key} label={t(key)} hint={t(hint)}>
                                {(attrs) => (
                                    <Input
                                        {...attrs}
                                        name={key}
                                        type="number"
                                        min={min}
                                        required
                                        disabled={!editable}
                                        value={value}
                                        onChange={(event) =>
                                            set(event.currentTarget.value)
                                        }
                                    />
                                )}
                            </Field>
                        ))}
                    </form>
                    <fieldset className="tw:m-0 tw:grid tw:min-w-0 tw:gap-3 tw:border-0 tw:p-0">
                        <legend className="tw:float-none! tw:mb-1! tw:text-lg! tw:font-semibold">
                            {t("pack", { count: 2 })}
                        </legend>
                        <p className="tw:m-0! tw:text-sm tw:text-muted">
                            {t("gameSettingsPacks")}
                        </p>
                        <Choice
                            ref={selectAllPacks}
                            label={t("selectAll")}
                            disabled={!editable}
                            checked={allSelected}
                            onChange={(event) =>
                                setPacks(
                                    event.currentTarget.checked ? packIds : [],
                                )
                            }
                        />
                        <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-2">
                            <Field
                                label={t("randomPacksLabel")}
                                className="tw:flex-1 tw:basis-40"
                            >
                                {(attrs) => (
                                    <Input
                                        {...attrs}
                                        type="number"
                                        min={1}
                                        max={packIds.length}
                                        value={
                                            Math.min(
                                                randomPacks,
                                                packIds.length,
                                            ) || ""
                                        }
                                        disabled={!editable}
                                        onChange={(event) =>
                                            setRandomPacks(
                                                Number(
                                                    event.currentTarget.value,
                                                ),
                                            )
                                        }
                                    />
                                )}
                            </Field>
                            <Button
                                variant="secondary"
                                disabled={
                                    !editable ||
                                    !Number.isInteger(randomPacks) ||
                                    randomPacks < 1
                                }
                                onClick={() => {
                                    setPacks(
                                        pickRandom(availablePacks, {
                                            count: Math.min(
                                                randomPacks,
                                                packIds.length,
                                            ),
                                        }).map(({ id }) => id),
                                    )
                                }}
                            >
                                {t("select")}
                            </Button>
                        </div>
                        <div className="tw:grid tw:gap-2 tw:sm:grid-cols-2">
                            {availablePacks
                                .toSorted((a, b) => sorter(a.name, b.name))
                                .map((pack) => (
                                    <Choice
                                        key={pack.id}
                                        name="packs"
                                        value={pack.id}
                                        form={id}
                                        className="tw:rounded-control tw:border tw:border-solid tw:border-line tw:px-3 tw:wrap-anywhere tw:has-checked:bg-surface-raised"
                                        disabled={!editable}
                                        checked={packs.includes(pack.id)}
                                        label={`${pack.name} (${pack.hits} ${t("hit", { count: 2 })})`}
                                        onChange={(event) => {
                                            const checked =
                                                event.currentTarget.checked
                                            setPacks((selected) =>
                                                checked
                                                    ? [...selected, pack.id]
                                                    : selected.filter(
                                                          (id) =>
                                                              id !== pack.id,
                                                      ),
                                            )
                                        }}
                                    />
                                ))}
                        </div>
                    </fieldset>
                </div>
            )}
        </Dialog>
    )
}
