import { useTranslation } from "react-i18next"
import { Dialog } from "../components/ui/overlays"

export default function ErrorModal({
    error,
    onHide,
}: {
    error?: string
    onHide: () => void
}) {
    const { t } = useTranslation()

    return (
        <Dialog
            open={error !== undefined}
            onClose={onHide}
            title={t("error")}
            closeLabel={t("close")}
            size="sm"
        >
            <p className="tw:m-0! tw:wrap-anywhere">{error}</p>
        </Dialog>
    )
}
