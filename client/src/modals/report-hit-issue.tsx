import EventManager from "@lomray/event-manager"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Field, Textarea } from "../components/ui/controls"
import { Dialog } from "../components/ui/overlays"
import { useContext } from "../context"
import { Events } from "../events"
import HitService from "../services/hits.service"
import { getErrorMessage } from "../utils"

type ReportProps = {
    show: boolean
    hitId: string
    onHide: () => void
    onSubmitted?: () => void
}

export default function ReportHitIssueModal({ show, ...props }: ReportProps) {
    return show ? <ReportIssue key={props.hitId} {...props} /> : null
}

function ReportIssue({
    hitId,
    onHide,
    onSubmitted,
}: Omit<ReportProps, "show">) {
    const { t } = useTranslation()
    const { user } = useContext()
    const hitService = useMemo(() => new HitService(), [])
    const formId = useId()
    const messageInput = useRef<HTMLTextAreaElement>(null)
    const [message, setMessage] = useState("")
    const [submissionError, setSubmissionError] = useState("")
    const [submitting, setSubmitting] = useState(false)
    const [altchaVerified, setAltchaVerified] = useState(false)

    useEffect(() => {
        void import("altcha")
        EventManager.publish(Events.popup)
    }, [])

    const bindAltcha = useCallback((container: HTMLDivElement | null) => {
        const widget = container?.querySelector("altcha-widget")
        if (!widget) return
        const update = (event: Event) => {
            setAltchaVerified(
                (event as CustomEvent<{ state: string }>).detail.state ===
                    "verified",
            )
        }
        widget.addEventListener("statechange", update)
        return () => widget.removeEventListener("statechange", update)
    }, [])

    const canSubmit =
        user?.permissions.write_issues === true &&
        message.trim().length > 0 &&
        altchaVerified &&
        !submitting

    return (
        <Dialog
            open
            title={t("reportIssue")}
            onClose={() => {
                if (!submitting) onHide()
            }}
            closeLabel={submitting ? undefined : t("close")}
            dismissOnEscape={!submitting}
            dismissOnBackdrop={!submitting}
            onOpen={() => messageInput.current?.focus()}
            footer={
                <Button form={formId} type="submit" disabled={!canSubmit}>
                    {submitting ? t("submitting") : t("submitIssue")}
                </Button>
            }
        >
            <form
                id={formId}
                className="tw:grid tw:min-w-0 tw:gap-4"
                onSubmit={async (event) => {
                    event.preventDefault()
                    if (!canSubmit) return
                    const token = new FormData(event.currentTarget).get(
                        "altchaToken",
                    )
                    if (typeof token !== "string" || token === "") return
                    setSubmitting(true)
                    setSubmissionError("")
                    try {
                        await hitService.createIssue(
                            hitId,
                            message.trim(),
                            token,
                        )
                        onSubmitted?.()
                        onHide()
                    } catch (error) {
                        setSubmissionError(getErrorMessage(error))
                    } finally {
                        setSubmitting(false)
                    }
                }}
            >
                {submissionError && (
                    <p
                        role="alert"
                        className="tw:m-0! tw:wrap-anywhere tw:text-danger"
                    >
                        {submissionError}
                    </p>
                )}
                <Field label={t("issueMessageLabel")}>
                    {(attrs) => (
                        <Textarea
                            {...attrs}
                            name="message"
                            required
                            ref={messageInput}
                            rows={4}
                            value={message}
                            placeholder={t("issueMessagePlaceholder")}
                            onChange={(event) =>
                                setMessage(event.currentTarget.value)
                            }
                        />
                    )}
                </Field>
                <div
                    ref={bindAltcha}
                    className="tw:min-w-0 tw:[&>altcha-widget]:block tw:[&>altcha-widget]:max-w-full"
                >
                    <altcha-widget
                        challengeurl="/api/altcha"
                        name="altchaToken"
                        auto="onfocus"
                    />
                </div>
            </form>
        </Dialog>
    )
}
