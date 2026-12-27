import EventManager from "@lomray/event-manager"
import { useCallback, useEffect, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import Modal from "react-bootstrap/Modal"
import Spinner from "react-bootstrap/Spinner"
import Tab from "react-bootstrap/Tab"
import Tabs from "react-bootstrap/Tabs"
import { Trans, useTranslation } from "react-i18next"
import { Pack } from "../entities"
import { Events } from "../events"
import HitService from "../services/hits.service"

const STEP_KEYS = [
    ["welcomeListenTitle", "welcomeListenText"],
    ["welcomeTimelineTitle", "welcomeTimelineText"],
    ["welcomeWinTitle", "welcomeWinText"],
] as const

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
        <Modal
            show={show}
            onHide={close}
            fullscreen="sm-down"
            centered
            dialogClassName="welcome-modal"
            contentClassName="modal-scroll-safe"
        >
            <Modal.Header closeButton closeLabel={t("close")}>
                <Modal.Title>{t("welcome")}</Modal.Title>
            </Modal.Header>
            <Modal.Body className="welcome-modal__body">
                <section
                    className="welcome-quick"
                    aria-labelledby="welcome-step-title"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                >
                    <p className="welcome-progress">
                        {t("welcomeStep", {
                            current: step + 1,
                            total: STEP_KEYS.length,
                        })}
                    </p>
                    <div className="welcome-progress__track" aria-hidden="true">
                        {STEP_KEYS.map((_, index) => (
                            <span
                                className={index <= step ? "is-active" : ""}
                                key={index}
                            />
                        ))}
                    </div>
                    <h2 id="welcome-step-title">{t(titleKey)}</h2>
                    <p>{t(textKey)}</p>
                </section>

                <details className="welcome-details">
                    <summary>{t("welcomeDetailedGuide")}</summary>
                    <div className="welcome-details__content">
                        {packStatus === "loading" ? (
                            <Spinner animation="border" role="status">
                                <span className="visually-hidden">
                                    {t("loading")}
                                </span>
                            </Spinner>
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
                                <ul>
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
                                <Tabs
                                    defaultActiveKey="beginner"
                                    className="mb-3"
                                >
                                    <Tab
                                        eventKey="beginner"
                                        title={t("manualBasicTitle")}
                                    >
                                        <Trans
                                            i18nKey="manualBasic"
                                            components={{
                                                ol: <ol />,
                                                li: <li />,
                                            }}
                                        />
                                    </Tab>
                                    <Tab
                                        eventKey="advanced"
                                        title={t("manualAdvancedTitle")}
                                    >
                                        <Trans
                                            i18nKey="manualAdvanced"
                                            components={{
                                                ul: <ul />,
                                                li: <li />,
                                            }}
                                        />
                                    </Tab>
                                </Tabs>
                            </>
                        )}
                    </div>
                </details>
            </Modal.Body>
            <Modal.Footer className="welcome-actions">
                <Button variant="link" onClick={close}>
                    {t("skip")}
                </Button>
                <div className="welcome-actions__steps">
                    {step > 0 ? (
                        <Button
                            variant="outline-primary"
                            onClick={() => setStep(step - 1)}
                        >
                            {t("back")}
                        </Button>
                    ) : null}
                    <Button
                        onClick={() => {
                            if (isLastStep) close()
                            else setStep(step + 1)
                        }}
                    >
                        {isLastStep ? t("startPlaying") : t("next")}
                    </Button>
                </div>
            </Modal.Footer>
        </Modal>
    )
}
