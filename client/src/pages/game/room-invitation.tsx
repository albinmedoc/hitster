import { QRCodeSVG } from "qrcode.react"
import { useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { useHref } from "react-router"
import { Button, Field, Input } from "../../components/ui/controls"

export default function RoomInvitation({ gameId }: { gameId: string }) {
    const { t } = useTranslation()
    const [expanded, setExpanded] = useState(false)
    const panelId = useId()
    const path = useHref(`/game/${encodeURIComponent(gameId)}`)
    const url = new URL(path, window.location.origin).href

    return (
        <div className="room-invitation tw:col-span-full tw:min-w-0">
            <Button
                variant="secondary"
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
        <div className="room-invitation__details tw:mt-3 tw:grid tw:max-w-2xl tw:gap-4 tw:rounded-control tw:border tw:border-solid tw:border-line tw:bg-surface-raised tw:p-3 tw:sm:grid-cols-[minmax(0,1fr)_auto] tw:sm:items-start">
            <div className="room-invitation__link tw:grid tw:min-w-0 tw:justify-items-start tw:gap-2">
                <Field label={t("invitationLink")} className="tw:w-full">
                    {(attrs) => (
                        <Input
                            {...attrs}
                            value={url}
                            readOnly
                            onFocus={(event) => event.currentTarget.select()}
                        />
                    )}
                </Field>
                <Button onClick={copyInvitation}>{t("invitationCopy")}</Button>
                <p
                    className="room-invitation__status tw:m-0! tw:min-h-6 tw:text-sm tw:wrap-anywhere tw:text-muted!"
                    role="status"
                >
                    {copyStatus && t(copyStatus)}
                </p>
            </div>
            <QRCodeSVG
                className="room-invitation__qr tw:block tw:h-auto tw:max-w-full tw:justify-self-center"
                value={url}
                title={t("invitationQrCode")}
                size={160}
                marginSize={4}
            />
        </div>
    )
}
