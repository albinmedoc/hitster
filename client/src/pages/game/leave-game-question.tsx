import EventManager from "@lomray/event-manager"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import { Events } from "../../events"

export default function LeaveGameQuestion({
    show,
    onHide,
}: {
    show: boolean
    onHide: (yes: boolean) => void
}) {
    const { t } = useTranslation()

    useEffect(() => {
        if (show) EventManager.publish(Events.popup)
    }, [show])

    return (
        <Dialog
            open={show}
            onClose={() => {}}
            title={t("leaveGame")}
            description={t("leaveGameQuestion")}
            dismissOnEscape={false}
            dismissOnBackdrop={false}
            bodyClassName="tw:hidden"
            footer={
                <>
                    <Button variant="secondary" onClick={() => onHide(false)}>
                        {t("no")}
                    </Button>
                    <Button variant="danger" onClick={() => onHide(true)}>
                        {t("yes")}
                    </Button>
                </>
            }
        />
    )
}
