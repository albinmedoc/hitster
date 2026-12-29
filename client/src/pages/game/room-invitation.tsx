import { QRCodeSVG } from "qrcode.react"
import { useId, useState } from "react"
import Button from "react-bootstrap/Button"
import Form from "react-bootstrap/Form"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router"
import "./room-invitation.css"

export default function RoomInvitation({ gameId }: { gameId: string }) {
    const { t } = useTranslation()
    const [expanded, setExpanded] = useState(false)
    const panelId = useId()
    const path = useHref(`/game/${encodeURIComponent(gameId)}`)
    const url = new URL(path, window.location.origin).href

    return (
        <div className="room-invitation">
            <Button
                variant="outline-primary"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setExpanded(!expanded)}
            >
                {t("invitePlayers")}
            </Button>
            <div id={panelId} hidden={!expanded}>
                {expanded && <InvitationDetails url={url} />}
            </div>
        </div>
    )
}

function InvitationDetails({ url }: { url: string }) {
    const { t } = useTranslation()
    const linkId = useId()
    const [copyStatus, setCopyStatus] = useState<
        "invitationCopied" | "invitationCopyError" | null
    >(null)

    async function copyInvitation() {
        try {
            await navigator.clipboard.writeText(url)
            setCopyStatus("invitationCopied")
        } catch {
            setCopyStatus("invitationCopyError")
        }
    }

    return (
        <div className="room-invitation__details">
            <div className="room-invitation__link">
                <Form.Label htmlFor={linkId}>{t("invitationLink")}</Form.Label>
                <Form.Control
                    id={linkId}
                    value={url}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                />
                <Button variant="primary" onClick={copyInvitation}>
                    {t("invitationCopy")}
                </Button>
                <p className="room-invitation__status" role="status">
                    {copyStatus && t(copyStatus)}
                </p>
            </div>
            <QRCodeSVG
                className="room-invitation__qr"
                value={url}
                title={t("invitationQrCode")}
                size={160}
                marginSize={4}
            />
        </div>
    )
}
