import EventManager from "@lomray/event-manager"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { Button } from "../components/ui/controls"
import { Dialog } from "../components/ui/overlays"
import { Pack } from "../entities"
import { Events } from "../events"
import HitService from "../services/hits.service"

const STEP_KEYS = [
    ["welcomeListenTitle", "welcomeListenText"],
    ["welcomeTimelineTitle", "welcomeTimelineText"],
    ["welcomeWinTitle", "welcomeWinText"],
] as const

const GUIDE_TABS = [
    ["manualBasicTitle", "manualBasic"],
    ["manualAdvancedTitle", "manualAdvanced"],
] as const

function GuideTabs() {
    const { t } = useTranslation()
    const id = useId()
    const tabs = useRef<(HTMLButtonElement | null)[]>([])
    const [active, setActive] = useState(0)
    return (
        <>
            <div
                role="tablist"
                aria-label={t("howToPlay")}
                className="tw:flex tw:flex-wrap tw:gap-2"
            >
                {GUIDE_TABS.map(([title], index) => (
                    <Button
                        key={title}
                        ref={(tab) => {
                            tabs.current[index] = tab
                        }}
                        variant={active === index ? "primary" : "secondary"}
                        id={`${id}-tab-${index}`}
                        role="tab"
                        aria-selected={active === index}
                        aria-controls={`${id}-panel-${index}`}
                        tabIndex={active === index ? 0 : -1}
                        onClick={() => setActive(index)}
                        onKeyDown={(event) => {
                            const last = GUIDE_TABS.length - 1
                            let next: number
                            switch (event.key) {
                                case "ArrowLeft":
                                    next = index === 0 ? last : index - 1
                                    break
                                case "ArrowRight":
                                    next = index === last ? 0 : index + 1
                                    break
                                case "Home":
                                    next = 0
                                    break
                                case "End":
                                    next = last
                                    break
                                default:
                                    return
                            }
                            event.preventDefault()
                            setActive(next)
                            tabs.current[next]?.focus()
                        }}
                    >
                        {t(title)}
                    </Button>
                ))}
            </div>
            {GUIDE_TABS.map(([, content], index) => (
                <div
                    key={content}
                    role="tabpanel"
                    id={`${id}-panel-${index}`}
                    aria-labelledby={`${id}-tab-${index}`}
                    hidden={active !== index}
                    tabIndex={0}
                    className="tw:ui-focus tw:mt-3 tw:rounded-control"
                >
                    <Trans
                        i18nKey={content}
                        components={{
                            ol: <ol className="tw:list-decimal tw:pl-6" />,
                            ul: <ul className="tw:list-disc tw:pl-6" />,
                            li: <li />,
                        }}
                    />
                </div>
            ))}
        </>
    )
}

export default function WelcomeModal({
    show,
    onHide,
}: {
    show: boolean
    onHide: () => void
}) {
    const { t } = useTranslation()
    const [packs, setPacks] = useState<Pack[]>([])
    const [packStatus, setPackStatus] = useState<
        "loading" | "success" | "error"
    >("loading")
    const [step, setStep] = useState(0)
    const packRequestGeneration = useRef(0)

    const loadPacks = useCallback(async () => {
        const requestGeneration = ++packRequestGeneration.current
        setPacks([])
        setPackStatus("loading")
        try {
            const hs = new HitService()
            const availablePacks = await hs.getAllPacks()
            if (requestGeneration !== packRequestGeneration.current) return
            setPacks(availablePacks)
            setPackStatus("success")
        } catch {
            if (requestGeneration !== packRequestGeneration.current) return
            setPackStatus("error")
        }
    }, [])

    useEffect(() => {
        if (!show) {
            packRequestGeneration.current += 1
            return
        }

        const openingGeneration = ++packRequestGeneration.current
        queueMicrotask(() => {
            if (openingGeneration === packRequestGeneration.current) {
                void loadPacks()
            }
        })
        EventManager.publish(Events.popup)

        return () => {
            packRequestGeneration.current += 1
        }
    }, [loadPacks, show])

    const [titleKey, textKey] = STEP_KEYS[step]
    const isLastStep = step === STEP_KEYS.length - 1
    const close = () => {
        packRequestGeneration.current += 1
        setStep(0)
        onHide()
    }

    return (
        <Dialog
            open={show}
            onClose={close}
            title={t("welcome")}
            closeLabel={t("close")}
            size="lg"
            className="tw:max-w-[46rem]"
            footer={
                <>
                    <Button
                        variant="ghost"
                        className="tw:mr-auto"
                        onClick={close}
                    >
                        {t("skip")}
                    </Button>
                    {step > 0 && (
                        <Button
                            variant="secondary"
                            onClick={() => setStep(step - 1)}
                        >
                            {t("back")}
                        </Button>
                    )}
                    <Button
                        onClick={() =>
                            isLastStep ? close() : setStep(step + 1)
                        }
                    >
                        {isLastStep ? t("startPlaying") : t("next")}
                    </Button>
                </>
            }
        >
            <section
                className="tw:grid tw:gap-3 tw:rounded-panel tw:bg-surface-raised tw:p-4 tw:sm:p-6"
                aria-labelledby="welcome-step-title"
                role="status"
                aria-live="polite"
                aria-atomic="true"
            >
                <p className="tw:m-0! tw:text-xs tw:font-semibold tw:tracking-wider tw:text-accent tw:uppercase">
                    {t("welcomeStep", {
                        current: step + 1,
                        total: STEP_KEYS.length,
                    })}
                </p>
                <div className="tw:flex tw:gap-2" aria-hidden="true">
                    {STEP_KEYS.map((_, index) => (
                        <span
                            className={`tw:h-1.5 tw:flex-1 tw:rounded-full ${index <= step ? "tw:bg-accent" : "tw:bg-line"}`}
                            key={index}
                        />
                    ))}
                </div>
                <h2
                    id="welcome-step-title"
                    className="tw:m-0! tw:text-xl! tw:font-bold"
                >
                    {t(titleKey)}
                </h2>
                <p className="tw:m-0! tw:text-muted">{t(textKey)}</p>
            </section>

            <details className="tw:mt-4 tw:rounded-control tw:border tw:border-solid tw:border-line">
                <summary className="tw:ui-focus tw:min-h-target tw:cursor-pointer tw:rounded-control tw:px-3 tw:py-2.5 tw:font-semibold">
                    {t("welcomeDetailedGuide")}
                </summary>
                <div className="tw:p-3 tw:[&_h3]:text-lg! tw:[&_h3]:font-semibold">
                    {packStatus === "loading" ? (
                        <p role="status" className="tw:m-0! tw:text-muted">
                            {t("loading")}
                        </p>
                    ) : packStatus === "error" ? (
                        <div role="alert">
                            <p>{t("welcomePacksError")}</p>
                            <Button onClick={loadPacks}>
                                {t("welcomePacksRetry")}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <p>{t("welcomeText")}</p>
                            <h3>{t("features")}</h3>
                            <ul className="tw:list-disc tw:pl-6">
                                <Trans
                                    components={[<li />]}
                                    values={{
                                        hits: packs.reduce(
                                            (acc: number, pack: Pack) =>
                                                acc + pack.hits,
                                            0,
                                        ),
                                        packs: packs.length,
                                    }}
                                    i18nKey="featuresList"
                                />
                            </ul>
                            <h3>{t("howToPlay")}</h3>
                            <GuideTabs />
                        </>
                    )}
                </div>
            </details>
        </Dialog>
    )
}
