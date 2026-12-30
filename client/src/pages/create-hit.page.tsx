import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import { useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useLoaderData } from "react-router"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import { Button } from "../components/ui/controls"
import { useContext } from "../context"
import type { Pack } from "../entities"
import { Events } from "../events"
import FA from "../focus-anchor"
import HitService from "../services/hits.service"
import { getErrorMessage, RE_YOUTUBE } from "../utils"
import { adminPanel, emptyHit } from "./browser/catalog-ui"
import HitFields from "./browser/hit-fields"

export default function CreateHit() {
    const hitService = useMemo(() => new HitService(), [])
    const { t } = useTranslation()
    const availablePacks = useLoaderData() as Pack[]
    const { user, showError } = useContext()
    const [editingHit, setEditingHit] = useState(emptyHit)
    const [youtubeUrl, setYoutubeUrl] = useState("")
    const [saving, setSaving] = useState(false)
    const head = useRef<HTMLElement>(null)
    const youtubeId = RE_YOUTUBE.exec(youtubeUrl)?.[1]

    return !user?.permissions.write_hits ? (
        <Navigate to="/hits" />
    ) : (
        <PageShell>
            <div className="tw:grid tw:w-full tw:min-w-0 tw:gap-5">
                <Helmet>
                    <title>{t("createHit")} - Hitster</title>
                </Helmet>
                <FA ref={head}>
                    <PageHeader title={t("createHit")} />
                </FA>
                <form
                    className={`${adminPanel} tw:grid tw:gap-5`}
                    onSubmit={async (event) => {
                        event.preventDefault()
                        if (!youtubeId || saving) return
                        setSaving(true)
                        try {
                            await hitService.createHit({
                                ...editingHit,
                                yt_id: youtubeId,
                            })
                            setEditingHit({
                                ...emptyHit,
                                packs: editingHit.packs,
                            })
                            setYoutubeUrl("")
                            head.current?.focus()
                            EventManager.publish(Events.hitCreated)
                        } catch (error) {
                            showError(getErrorMessage(error))
                        } finally {
                            setSaving(false)
                        }
                    }}
                >
                    <HitFields
                        hit={editingHit}
                        packs={availablePacks}
                        url={youtubeUrl}
                        onUrlChange={setYoutubeUrl}
                        update={(patch) =>
                            setEditingHit((hit) => ({ ...hit, ...patch }))
                        }
                        disabled={saving}
                    />
                    <Button
                        className="tw:sm:justify-self-start"
                        type="submit"
                        disabled={!youtubeId || saving}
                    >
                        {t("save")}
                    </Button>
                </form>
            </div>
        </PageShell>
    )
}
