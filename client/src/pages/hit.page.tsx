import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLoaderData, useNavigate } from "react-router"
import YouTube from "react-youtube"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import { Button } from "../components/ui/controls"
import { useContext } from "../context"
import { FullHit, HitIssueType, Pack } from "../entities"
import { Events, IssueCreatedData, IssueDeletedData } from "../events"
import FA from "../focus-anchor"
import { useRevalidate } from "../hooks"
import ReportHitIssueModal from "../modals/report-hit-issue"
import HitService from "../services/hits.service"
import { getErrorMessage, RE_YOUTUBE } from "../utils"
import {
    adminLink,
    adminPanel,
    adminTable,
    adminTableRegion,
    byPackName,
} from "./browser/catalog-ui"
import DeleteConfirmation from "./browser/delete-confirmation"
import HitFields from "./browser/hit-fields"

type Overlay =
    | { kind: "delete-hit" | "report" }
    | { kind: "delete-issue"; issueId: string }

export default function Hit() {
    const hitService = useMemo(() => new HitService(), [])
    const { t } = useTranslation()
    const [hit, availablePacks] = useLoaderData() as [FullHit, Pack[]]
    const { user, showError } = useContext()
    const [editingHit, setEditingHit] = useState<FullHit>()
    const [youtubeUrl, setYoutubeUrl] = useState("")
    const [saving, setSaving] = useState(false)
    const [overlay, setOverlay] = useState<Overlay>()
    const [deleting, setDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState("")
    const youtubeId = RE_YOUTUBE.exec(youtubeUrl)?.[1]
    const reload = useRevalidate()
    const navigate = useNavigate()
    const canWriteHits = user?.permissions.write_hits === true
    const canDeleteIssues = user?.permissions.delete_issues === true
    const canReadIssues = user?.permissions.read_issues === true
    const issueHeading = t("issuesHeading", { count: hit.issues?.length ?? 0 })
    const heading = useRef<HTMLElement>(null)

    useEffect(() => {
        if (!canReadIssues || !hit.id) return
        const unsubscribeIssueCreated = EventManager.subscribe(
            Events.issueCreated,
            (event: IssueCreatedData) => {
                if (event.issue.hit_id === hit.id) reload()
            },
        )
        const unsubscribeIssueDeleted = EventManager.subscribe(
            Events.issueDeleted,
            (event: IssueDeletedData) => {
                if (event.hitId === hit.id) reload()
            },
        )
        return () => {
            unsubscribeIssueCreated()
            unsubscribeIssueDeleted()
        }
    }, [canReadIssues, hit.id, reload])

    function closeOverlay() {
        setOverlay(undefined)
        setDeleteError("")
    }

    const deleteKind =
        (overlay?.kind === "delete-hit" && canWriteHits) ||
        (overlay?.kind === "delete-issue" && canReadIssues && canDeleteIssues)
            ? overlay.kind
            : undefined
    const deletingHit = deleteKind === "delete-hit"

    return (
        <PageShell>
            <div className="tw:grid tw:w-full tw:min-w-0 tw:gap-5">
                <Helmet>
                    <title>{`${hit.artist}: ${hit.title} - Hitster`}</title>
                </Helmet>
                <FA ref={heading}>
                    <PageHeader title={`${hit.artist}: ${hit.title}`} />
                </FA>
                <div className="tw:flex tw:flex-wrap tw:gap-2 tw:empty:hidden">
                    {!editingHit && canWriteHits && (
                        <>
                            <Button
                                onClick={() => {
                                    setEditingHit(hit)
                                    setYoutubeUrl(
                                        `https://www.youtube.com/watch?v=${hit.yt_id}`,
                                    )
                                }}
                            >
                                {t("edit")}
                            </Button>
                            <Button
                                variant="danger"
                                aria-haspopup="dialog"
                                onClick={() =>
                                    setOverlay({ kind: "delete-hit" })
                                }
                            >
                                {t("delete")}
                            </Button>
                        </>
                    )}
                    {user?.permissions.write_issues && (
                        <Button
                            variant="secondary"
                            aria-haspopup="dialog"
                            onClick={() => setOverlay({ kind: "report" })}
                        >
                            {t("reportIssue")}
                        </Button>
                    )}
                </div>
                {user?.permissions.write_issues && (
                    <ReportHitIssueModal
                        show={overlay?.kind === "report"}
                        hitId={hit.id ?? ""}
                        onHide={closeOverlay}
                    />
                )}
                {deleteKind && (
                    <DeleteConfirmation
                        title={t(deletingHit ? "deleteHit" : "deleteIssue")}
                        question={t(
                            deletingHit
                                ? "deleteHitQuestion"
                                : "deleteIssueQuestion",
                        )}
                        pending={deleting}
                        error={deleteError}
                        onCancel={closeOverlay}
                        onExit={() => {
                            if (document.activeElement === document.body)
                                heading.current?.focus()
                        }}
                        onConfirm={async () => {
                            if (deleting || !hit.id) return
                            setDeleting(true)
                            setDeleteError("")
                            try {
                                if (deleteKind === "delete-hit") {
                                    await hitService.deleteHit(hit.id)
                                    navigate(-1)
                                } else if (overlay?.kind === "delete-issue") {
                                    await hitService.deleteIssue(
                                        hit.id,
                                        overlay.issueId,
                                    )
                                    reload()
                                }
                                closeOverlay()
                            } catch (error) {
                                setDeleteError(getErrorMessage(error))
                            } finally {
                                setDeleting(false)
                            }
                        }}
                    />
                )}
                {editingHit && canWriteHits ? (
                    <form
                        className={`${adminPanel} tw:grid tw:gap-5`}
                        onSubmit={async (event) => {
                            event.preventDefault()
                            if (!youtubeId || saving) return
                            setSaving(true)
                            try {
                                await hitService.updateHit({
                                    ...editingHit,
                                    yt_id: youtubeId,
                                })
                                setEditingHit(undefined)
                                heading.current?.focus()
                                reload()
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
                                setEditingHit(
                                    (current) =>
                                        current && { ...current, ...patch },
                                )
                            }
                            disabled={saving}
                        />
                        <div className="tw:flex tw:flex-wrap tw:gap-2">
                            <Button
                                type="submit"
                                disabled={!youtubeId || saving}
                            >
                                {t("save")}
                            </Button>
                            <Button
                                variant="secondary"
                                disabled={saving}
                                onClick={() => {
                                    setEditingHit(undefined)
                                    heading.current?.focus()
                                }}
                            >
                                {t("cancel")}
                            </Button>
                        </div>
                    </form>
                ) : (
                    <div
                        className={`${adminPanel} tw:grid tw:gap-5 tw:lg:grid-cols-2`}
                    >
                        <div className="tw:grid tw:min-w-0 tw:content-start tw:gap-4">
                            <dl className="tw:m-0! tw:grid tw:grid-cols-2 tw:gap-4 tw:wrap-anywhere">
                                {(
                                    [
                                        ["title", hit.title],
                                        ["artist", hit.artist],
                                        ["year", hit.year],
                                        ["belongsTo", hit.belongs_to || "—"],
                                    ] as const
                                ).map(([label, value]) => (
                                    <div key={label}>
                                        <dt className="tw:text-sm tw:text-muted">
                                            {t(label)}
                                        </dt>
                                        <dd className="tw:m-0! tw:font-semibold">
                                            {value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            <section>
                                <h2 className="tw:mb-1! tw:text-base! tw:font-semibold!">
                                    {t("pack", { count: 2 })}
                                </h2>
                                <ul className="tw:m-0! tw:flex tw:list-none tw:flex-wrap tw:gap-2 tw:p-0!">
                                    {availablePacks
                                        .filter((pack) =>
                                            hit.packs.includes(pack.id),
                                        )
                                        .sort(byPackName)
                                        .map((pack) => (
                                            <li
                                                key={pack.id}
                                                className="tw:min-w-0"
                                            >
                                                <Link
                                                    className={`${adminLink} tw:inline-flex tw:min-h-target tw:items-center tw:rounded-control tw:bg-surface-raised tw:px-3 tw:wrap-anywhere`}
                                                    to={`/hits/?pack=${pack.id}`}
                                                >
                                                    {pack.name}
                                                </Link>
                                            </li>
                                        ))}
                                </ul>
                            </section>
                        </div>
                        <YouTube
                            className="tw:aspect-video tw:min-w-0 tw:overflow-hidden tw:rounded-control tw:bg-canvas"
                            videoId={hit.yt_id}
                            opts={{
                                width: "100%",
                                height: "100%",
                                playerVars: {
                                    start: hit.playback_offset,
                                    autoplay: 0,
                                },
                            }}
                        />
                    </div>
                )}
                {canReadIssues && !editingHit && (
                    <section
                        className="tw:min-w-0 tw:space-y-3"
                        aria-label={issueHeading}
                    >
                        <h2 className="tw:m-0! tw:text-xl! tw:font-semibold!">
                            {issueHeading}
                        </h2>
                        <div
                            className={adminTableRegion}
                            role="region"
                            aria-label={issueHeading}
                            tabIndex={0}
                        >
                            <table
                                className={`${adminTable} tw:min-w-lg`}
                                aria-label={issueHeading}
                            >
                                <thead>
                                    <tr>
                                        <th scope="col">{t("type")}</th>
                                        <th scope="col">{t("message")}</th>
                                        <th scope="col">{t("createdAt")}</th>
                                        <th scope="col">{t("lastModified")}</th>
                                        {canDeleteIssues && (
                                            <th scope="col">{t("action")}</th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody>
                                    {hit.issues?.length ? (
                                        hit.issues.map((issue) => (
                                            <tr key={issue.id}>
                                                <td>
                                                    {t(
                                                        issue.type ===
                                                            HitIssueType.Auto
                                                            ? "automatic"
                                                            : "custom",
                                                    )}
                                                </td>
                                                <td className="tw:min-w-32 tw:wrap-anywhere">
                                                    {issue.message}
                                                </td>
                                                <td>
                                                    {issue.created_at.toLocaleString()}
                                                </td>
                                                <td>
                                                    {issue.last_modified.toLocaleString()}
                                                </td>
                                                {canDeleteIssues && (
                                                    <td>
                                                        <Button
                                                            variant="secondary"
                                                            aria-haspopup="dialog"
                                                            onClick={() =>
                                                                setOverlay({
                                                                    kind: "delete-issue",
                                                                    issueId:
                                                                        issue.id,
                                                                })
                                                            }
                                                        >
                                                            {t("delete")}
                                                        </Button>
                                                    </td>
                                                )}
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td
                                                colSpan={
                                                    canDeleteIssues ? 5 : 4
                                                }
                                            >
                                                {t("noIssues")}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}
            </div>
        </PageShell>
    )
}
