import { useLocalStorage } from "@uidotdev/usehooks"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Choice, Field } from "../components/ui/controls"
import { Dialog } from "../components/ui/overlays"
import { useThemePreference } from "../theme"

const preferences = [
    ["system", "automatic"],
    ["light", "light"],
    ["dark", "dark"],
] as const
const groupClass =
    "tw:m-0! tw:grid tw:min-w-0 tw:gap-2 tw:rounded-control tw:border tw:border-solid tw:border-line tw:px-3 tw:pb-3"
const legendClass =
    "tw:float-none! tw:mb-0! tw:w-auto! tw:px-1 tw:text-sm! tw:font-semibold"

export default function SettingsModal({
    show,
    onHide,
}: {
    show: boolean
    onHide: () => void
}) {
    const {
        t,
        i18n: { changeLanguage, language, services },
    } = useTranslation()
    const [theme, setTheme] = useThemePreference()
    const [musicVolume, setMusicVolume] = useLocalStorage("musicVolume", "1.0")
    const [sfxVolume, setSfxVolume] = useLocalStorage("sfxVolume", "1.0")

    useEffect(() => {
        if (!Object.keys(services.resourceStore.data).includes(language)) {
            const base = Object.keys(services.resourceStore.data).find((code) =>
                language.startsWith(code),
            )
            if (base !== undefined) void changeLanguage(base)
        }
    }, [changeLanguage, language, services])

    return (
        <Dialog
            open={show}
            onClose={onHide}
            title={t("settings")}
            closeLabel={t("close")}
        >
            <div className="tw:grid tw:gap-5">
                <fieldset className={groupClass}>
                    <legend className={legendClass}>{t("volume")}</legend>
                    {(
                        [
                            ["musicVolume", musicVolume, setMusicVolume],
                            ["sfxVolume", sfxVolume, setSfxVolume],
                        ] as const
                    ).map(([key, volume, setVolume]) => (
                        <Field key={key} label={t(key)}>
                            {(attrs) => (
                                <input
                                    {...attrs}
                                    type="range"
                                    min={0}
                                    max={100}
                                    value={parseFloat(volume) * 100}
                                    onChange={(event) =>
                                        setVolume(
                                            (
                                                event.currentTarget
                                                    .valueAsNumber / 100
                                            ).toString(),
                                        )
                                    }
                                    className="tw:ui-focus tw:min-h-target tw:w-full tw:accent-accent"
                                />
                            )}
                        </Field>
                    ))}
                </fieldset>
                <fieldset className={groupClass}>
                    <legend className={legendClass}>{t("language")}</legend>
                    <div className="tw:flex tw:flex-wrap tw:gap-x-5">
                        {Object.keys(services.resourceStore.data).map(
                            (code) => (
                                <Choice
                                    key={code}
                                    type="radio"
                                    name="language"
                                    value={code}
                                    checked={language === code}
                                    onChange={() => void changeLanguage(code)}
                                    label={new Intl.DisplayNames(code, {
                                        type: "language",
                                    }).of(code)}
                                />
                            ),
                        )}
                    </div>
                </fieldset>
                <fieldset className={groupClass}>
                    <legend className={legendClass}>{t("colorScheme")}</legend>
                    <div className="tw:flex tw:flex-wrap tw:gap-x-5">
                        {preferences.map(([value, key]) => (
                            <Choice
                                key={value}
                                type="radio"
                                name="colorScheme"
                                value={value}
                                checked={theme === value}
                                onChange={() => setTheme(value)}
                                label={t(key)}
                            />
                        ))}
                    </div>
                </fieldset>
            </div>
        </Dialog>
    )
}
