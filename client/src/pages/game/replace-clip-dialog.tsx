import { useId, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import Modal from "react-bootstrap/Modal"
import { useTranslation } from "react-i18next"

export default function ReplaceClipDialog({
    onCancel,
    onConfirm,
}: {
    onCancel: () => void
    onConfirm: () => Promise<void>
}) {
    const id = useId()
    const { t } = useTranslation()
    const submitting = useRef(false)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState<string>()

    const confirm = async () => {
        if (submitting.current) return
        submitting.current = true
        setPending(true)
        setError(undefined)
        try {
            await onConfirm()
        } catch (error) {
            const status =
                typeof error === "object" && error !== null && "status" in error
                    ? error.status
                    : undefined
            setError(
                status === 422
                    ? "playbackReplaceUnavailable"
                    : status === 409
                      ? "playbackReplaceStale"
                      : "playbackReplaceError",
            )
            submitting.current = false
            setPending(false)
        }
    }

    return (
        <Modal
            show
            animation={false}
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-body`}
            onHide={() => {
                if (!submitting.current) onCancel()
            }}
        >
            <Modal.Header closeButton={!pending} closeLabel={t("close")}>
                <Modal.Title id={`${id}-title`}>
                    {t("playbackReplace")}
                </Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <p id={`${id}-body`}>{t("playbackReplaceConfirm")}</p>
                {error && <p role="alert">{t(error)}</p>}
            </Modal.Body>
            <Modal.Footer>
                <Button
                    disabled={pending}
                    variant="secondary"
                    onClick={onCancel}
                >
                    {t("cancel")}
                </Button>
                <Button disabled={pending} onClick={confirm}>
                    {t(pending ? "playbackReplacing" : "playbackReplaceSubmit")}
                </Button>
            </Modal.Footer>
        </Modal>
    )
}
