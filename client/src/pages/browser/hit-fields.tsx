import { useTranslation } from "react-i18next"
import { Choice, Field, Input } from "../../components/ui/controls"
import type { FullHit, Pack } from "../../entities"
import { RE_YOUTUBE } from "../../utils"
import { byPackName } from "./catalog-ui"

export default function HitFields({
    hit,
    packs,
    url,
    onUrlChange,
    update,
    disabled,
}: {
    hit: FullHit
    packs: Pack[]
    url: string
    onUrlChange: (value: string) => void
    update: (patch: Partial<FullHit>) => void
    disabled: boolean
}) {
    const { t } = useTranslation()

    return (
        <fieldset
            disabled={disabled}
            className="tw:grid tw:min-w-0 tw:gap-4 tw:sm:grid-cols-2"
        >
            {(
                [
                    ["title", "title"],
                    ["artist", "artist"],
                    ["belongs_to", "belongsTo"],
                ] as const
            ).map(([field, label]) => (
                <Field key={field} label={t(label)}>
                    {(attrs) => (
                        <Input
                            {...attrs}
                            name={field}
                            value={hit[field]}
                            onChange={(event) =>
                                update({ [field]: event.currentTarget.value })
                            }
                        />
                    )}
                </Field>
            ))}
            <Field label={t("year")}>
                {(attrs) => (
                    <Input
                        {...attrs}
                        type="number"
                        name="year"
                        required
                        value={Number.isNaN(hit.year) ? "" : hit.year}
                        onChange={(event) =>
                            update({
                                year: Number.parseInt(
                                    event.currentTarget.value,
                                    10,
                                ),
                            })
                        }
                    />
                )}
            </Field>
            <Field
                label={t("youtubeUrl")}
                error={
                    !RE_YOUTUBE.test(url) ? t("youtubeUrlInvalid") : undefined
                }
            >
                {(attrs) => (
                    <Input
                        {...attrs}
                        name="youtubeUrl"
                        inputMode="url"
                        required
                        value={url}
                        onChange={(event) =>
                            onUrlChange(event.currentTarget.value)
                        }
                    />
                )}
            </Field>
            <Field label={t("playbackOffset")}>
                {(attrs) => (
                    <Input
                        {...attrs}
                        type="number"
                        name="playback_offset"
                        min={0}
                        required
                        value={
                            Number.isNaN(hit.playback_offset)
                                ? ""
                                : hit.playback_offset
                        }
                        onChange={(event) =>
                            update({
                                playback_offset: Number.parseInt(
                                    event.currentTarget.value,
                                    10,
                                ),
                            })
                        }
                    />
                )}
            </Field>
            {packs.length > 0 && (
                <fieldset className="tw:min-w-0 tw:sm:col-span-2">
                    <legend className="tw:mb-1! tw:text-sm! tw:font-semibold!">
                        {t("pack", { count: 2 })}
                    </legend>
                    <div className="tw:flex tw:flex-wrap tw:gap-x-5 tw:wrap-anywhere">
                        {[...packs].sort(byPackName).map((pack) => (
                            <Choice
                                key={pack.id}
                                name="packs"
                                value={pack.id}
                                label={pack.name}
                                checked={hit.packs.includes(pack.id)}
                                onChange={(event) =>
                                    update({
                                        packs: event.currentTarget.checked
                                            ? [...hit.packs, pack.id]
                                            : hit.packs.filter(
                                                  (id) => id !== pack.id,
                                              ),
                                    })
                                }
                            />
                        ))}
                    </div>
                </fieldset>
            )}
        </fieldset>
    )
}
