import EventManager from "@lomray/event-manager"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import { Events } from "../../events"

export default function DeleteConfirmation({
    title,
    question,
    onCancel,
    onConfirm,
    pending,
    error,
    onExit,
    restoreFocus,
}: {
    title: string
    question: string
    onCancel: () => void
    onConfirm: () => void
    pending: boolean
    error?: string
    onExit?: () => void
    restoreFocus?: boolean
}) {
    const { t } = useTranslation()
    const cancel = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        EventManager.publish(Events.popup)
    }, [])

    return (
        <Dialog
            open
            size="sm"
            title={title}
            description={question}
            onClose={onCancel}
            dismissOnEscape={false}
            dismissOnBackdrop={false}
            restoreFocus={restoreFocus}
            onExit={onExit}
            onOpen={() => cancel.current?.focus()}
            footer={
                <>
                    <Button
                        ref={cancel}
                        variant="secondary"
                        onClick={onCancel}
                        disabled={pending}
                    >
                        {t("no")}
                    </Button>
                    <Button
                        variant="danger"
                        onClick={onConfirm}
                        disabled={pending}
                    >
                        {t("yes")}
                    </Button>
                </>
            }
        >
            {pending && (
                <p className="tw:m-0! tw:text-muted" role="status">
                    {t("loading")}
                </p>
            )}
            {error && (
                <p
                    className="tw:m-0! tw:wrap-anywhere tw:text-danger"
                    role="alert"
                >
                    {error}
                </p>
            )}
        </Dialog>
    )
}
