import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"

export default function ReplaceClipDialog({
    onCancel,
    onConfirm,
}: {
    onCancel: () => void
    onConfirm: () => Promise<void>
}) {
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
        <Dialog
            open
            title={t("playbackReplace")}
            description={t("playbackReplaceConfirm")}
            closeLabel={pending ? undefined : t("close")}
            dismissOnEscape={!pending}
            dismissOnBackdrop={!pending}
            onClose={() => {
                if (!submitting.current) onCancel()
            }}
            bodyClassName={error ? undefined : "tw:hidden"}
            footer={
                <>
                    <Button
                        disabled={pending}
                        variant="secondary"
                        onClick={onCancel}
                    >
                        {t("cancel")}
                    </Button>
                    <Button disabled={pending} onClick={confirm}>
                        {t(
                            pending
                                ? "playbackReplacing"
                                : "playbackReplaceSubmit",
                        )}
                    </Button>
                </>
            }
        >
            {error && (
                <p role="alert" className="tw:m-0! tw:text-danger">
                    {t(error)}
                </p>
            )}
        </Dialog>
    )
}
