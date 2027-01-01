import {
    closestCenter,
    DndContext,
    DragEndEvent,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core"
import {
    arrayMove,
    SortableContext,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Helmet } from "@dr.pogodin/react-helmet"
import EventManager from "@lomray/event-manager"
import { toCamelCase, toPascalCase } from "js-convert-case"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { BsArrowDown, BsArrowUp } from "react-icons/bs"
import { Link, useLoaderData, useSearchParams } from "react-router"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import { buttonClass } from "../components/ui/button-class"
import {
    Button,
    Choice,
    Field,
    IconButton,
    Input,
} from "../components/ui/controls"
import { useContext } from "../context"
import {
    HitQueryPart,
    HitSearchFilter,
    HitSearchQuery,
    Pack,
    PaginatedHitsResponse,
    SortBy,
    SortDirection,
} from "../entities"
import {
    Events,
    IssueCreatedData,
    IssueDeletedData,
    NotificationData,
} from "../events"
import FA from "../focus-anchor"
import { useRevalidate } from "../hooks"
import HitService from "../services/hits.service"
import { getErrorMessage } from "../utils"
import {
    adminLink,
    adminPanel,
    adminTable,
    adminTableRegion,
} from "./browser/catalog-ui"
import PacksModal from "./browser/packs"
import CatalogPagination from "./browser/pagination"

const PAGE_SIZE = 50
const SEARCH_DELAY = 500
const SORT_BY_INDEX = [
    SortBy.Title,
    SortBy.Artist,
    SortBy.BelongsTo,
    SortBy.Year,
]

function SortableItem({
    id,
    label,
    canMoveUp,
    canMoveDown,
    onMove,
}: {
    id: number
    label: string
    canMoveUp: boolean
    canMoveDown: boolean
    onMove: (offset: -1 | 1) => void
}) {
    const { t } = useTranslation()
    const { listeners, setNodeRef, transform, transition, isDragging } =
        useSortable({ id })

    return (
        <li
            ref={setNodeRef}
            style={{ transform: CSS.Transform.toString(transform), transition }}
            className={`tw:flex tw:min-w-0 tw:items-center tw:gap-1 tw:rounded-control tw:border tw:border-line tw:bg-surface-raised${isDragging ? " tw:relative tw:z-10" : ""}`}
        >
            <span
                {...listeners}
                className="tw:flex tw:min-h-target tw:min-w-0 tw:flex-1 tw:cursor-grab tw:touch-none tw:items-center tw:gap-2 tw:px-2 tw:text-sm tw:font-semibold tw:wrap-anywhere"
            >
                <span aria-hidden="true">⠿</span> <span>{label}</span>
            </span>
            <IconButton
                aria-label={t("moveSortCriterionUp", { label })}
                aria-disabled={!canMoveUp}
                className="tw:shrink-0 tw:aria-disabled:cursor-not-allowed tw:aria-disabled:opacity-50"
                onClick={() => canMoveUp && onMove(-1)}
            >
                <BsArrowUp aria-hidden="true" />
            </IconButton>
            <IconButton
                aria-label={t("moveSortCriterionDown", { label })}
                aria-disabled={!canMoveDown}
                className="tw:shrink-0 tw:aria-disabled:cursor-not-allowed tw:aria-disabled:opacity-50"
                onClick={() => canMoveDown && onMove(1)}
            >
                <BsArrowDown aria-hidden="true" />
            </IconButton>
        </li>
    )
}

export default function Browser() {
    const availablePacks = useLoaderData() as Pack[]
    const hitService = useMemo(() => new HitService(), [])
    const { t } = useTranslation()
    const revalidate = useRevalidate()
    const { user, showError } = useContext()
    const canReadIssues = user?.permissions.read_issues === true
    const canWriteHits = user?.permissions.write_hits === true
    const [searchParams, setSearchParams] = useSearchParams()
    const [draftQuery, setDraftQuery] = useState(searchParams.get("q") ?? "")
    const [searching, setSearching] = useState(true)
    const [searchError, setSearchError] = useState("")
    const [hitResults, setHitResults] = useState<PaginatedHitsResponse>({
        results: [],
        start: 0,
        end: 0,
        total: 0,
    })
    const [dialog, setDialog] = useState<
        { kind: "filter" } | { kind: "hit"; id: string }
    >()
    const sensors = useSensors(useSensor(PointerSensor))
    const updateSearchParams = useCallback(
        (
            update: (params: URLSearchParams) => void,
            options?: { replace?: boolean },
        ) => {
            setSearchParams((current) => {
                const next = new URLSearchParams(current)
                update(next)
                return next
            }, options)
        },
        [setSearchParams],
    )

    const {
        filters,
        packs,
        packsQuery,
        page,
        query,
        sortBy,
        sortDirection,
        sortItems,
    } = useMemo(() => {
        const page = Math.max(
            parseInt(searchParams.get("p") ?? "1", 10) || 1,
            1,
        )
        const query = searchParams.get("q") ?? ""
        const packParams = searchParams.getAll("packs")
        const unpackedOnly =
            packParams.length > 0 && packParams.every((pack) => pack === "")
        const packs = unpackedOnly
            ? []
            : availablePacks
                  .filter(
                      (pack) =>
                          packParams.length === 0 ||
                          packParams.includes(pack.id),
                  )
                  .map((pack) => pack.id)
        const filters = searchParams.getAll("filter").flatMap((key) => {
            const filter =
                HitSearchFilter[
                    toPascalCase(key) as keyof typeof HitSearchFilter
                ]
            return filter &&
                (filter !== HitSearchFilter.HasIssues || canReadIssues)
                ? [filter]
                : []
        })
        const sortDirection =
            SortDirection[
                toPascalCase(
                    searchParams.get("sort_direction") ?? "ascending",
                ) as keyof typeof SortDirection
            ] ?? SortDirection.Ascending
        const criteria = searchParams.getAll("sort_by")
        const sortBy =
            criteria.length === 0
                ? SORT_BY_INDEX
                : criteria.flatMap((key) => {
                      const criterion =
                          SortBy[toPascalCase(key) as keyof typeof SortBy]
                      return criterion ? [criterion] : []
                  })
        return {
            filters,
            packs,
            packsQuery:
                unpackedOnly || packs.length !== availablePacks.length
                    ? packs
                    : undefined,
            page,
            query,
            sortBy,
            sortDirection,
            sortItems: sortBy.map((criterion) =>
                SORT_BY_INDEX.indexOf(criterion),
            ),
        }
    }, [searchParams, availablePacks, canReadIssues])

    useEffect(() => {
        const request: HitSearchQuery = {
            start: (page - 1) * PAGE_SIZE + 1,
            amount: PAGE_SIZE,
            sort_by: sortBy,
            sort_direction: sortDirection,
            query,
            packs: packsQuery,
            filters,
            parts: canReadIssues ? [HitQueryPart.Issues] : undefined,
        }
        let current = true
        setSearching(true)
        setSearchError("")
        void hitService
            .searchHits(request)
            .then((results) => {
                if (!current) return
                EventManager.publish(Events.notification, {
                    toast: false,
                    interruptTts: true,
                    text: t("showResults", {
                        start: results.start,
                        end: results.end,
                        total: results.total,
                    }),
                } satisfies NotificationData)
                setHitResults(results)
                setDialog((overlay) =>
                    overlay?.kind === "hit" &&
                    !results.results.some(({ id }) => id === overlay.id)
                        ? undefined
                        : overlay,
                )
            })
            .catch((error: unknown) => {
                if (current) setSearchError(getErrorMessage(error))
            })
            .finally(() => {
                if (current) setSearching(false)
            })
        return () => {
            current = false
        }
    }, [
        canReadIssues,
        filters,
        hitService,
        packsQuery,
        page,
        query,
        sortBy,
        sortDirection,
        t,
    ])

    useEffect(() => {
        setDraftQuery(query)
    }, [query])
    useEffect(() => {
        if (draftQuery === query) return
        const timer = setTimeout(() => {
            updateSearchParams(
                (params) => {
                    params.set("q", draftQuery)
                    params.set("p", "1")
                },
                { replace: true },
            )
        }, SEARCH_DELAY)
        return () => clearTimeout(timer)
    }, [draftQuery, query, updateSearchParams])

    useEffect(() => {
        if (!canReadIssues) return
        const unsubscribeIssueCreated = EventManager.subscribe(
            Events.issueCreated,
            ({ issue }: IssueCreatedData) => {
                setHitResults((current) => ({
                    ...current,
                    results: current.results.map((hit) => {
                        if (
                            hit.id !== issue.hit_id ||
                            hit.issues?.some(({ id }) => id === issue.id)
                        )
                            return hit
                        return {
                            ...hit,
                            issues: [...(hit.issues ?? []), issue],
                        }
                    }),
                }))
            },
        )
        const unsubscribeIssueDeleted = EventManager.subscribe(
            Events.issueDeleted,
            ({ hitId, issueId }: IssueDeletedData) => {
                setHitResults((current) => ({
                    ...current,
                    results: current.results.map((hit) =>
                        hit.id === hitId &&
                        hit.issues?.some(({ id }) => id === issueId)
                            ? {
                                  ...hit,
                                  issues: hit.issues.filter(
                                      ({ id }) => id !== issueId,
                                  ),
                              }
                            : hit,
                    ),
                }))
            },
        )
        return () => {
            unsubscribeIssueCreated()
            unsubscribeIssueDeleted()
        }
    }, [canReadIssues])

    function moveSortCriterion(from: number, to: number) {
        if (from === to || to < 0 || to >= sortItems.length) return
        const reordered = arrayMove(sortItems, from, to)
        updateSearchParams((params) => {
            params.delete("sort_by")
            reordered.forEach((index) =>
                params.append("sort_by", SORT_BY_INDEX[index]),
            )
            params.set("p", "1")
        })
    }

    function updateSorting({ active, over }: DragEndEvent) {
        if (!over) return
        moveSortCriterion(
            sortItems.indexOf(active.id as number),
            sortItems.indexOf(over.id as number),
        )
    }

    async function exportHits() {
        try {
            const yml = await hitService.exportHits(query, packsQuery)
            const link = document.createElement("a")
            link.href = `data:application/x-yaml;charset=utf-8,${encodeURIComponent(yml)}`
            link.download = "hits.yml"
            link.click()
            EventManager.publish(Events.downloadStarted)
        } catch (error) {
            showError(getErrorMessage(error))
        }
    }

    const criterionLabel = (index: number) =>
        t(toCamelCase(SORT_BY_INDEX[index]))
    const activeHit =
        dialog?.kind === "hit"
            ? hitResults.results.find(({ id }) => id === dialog.id)
            : undefined
    const catalogTitle = t("browseHits")

    return (
        <PageShell>
            <div className="tw:grid tw:w-full tw:min-w-0 tw:gap-5">
                <Helmet>
                    <title>{catalogTitle} - Hitster</title>
                </Helmet>
                <FA>
                    <PageHeader title={catalogTitle} />
                </FA>
                <div className="tw:grid tw:min-w-0 tw:items-start tw:gap-4 tw:lg:grid-cols-[minmax(14rem,1fr)_minmax(0,3fr)]">
                    <form
                        role="search"
                        className={`${adminPanel} tw:grid tw:gap-4`}
                        onSubmit={(event) => event.preventDefault()}
                    >
                        <Field label={t("search")}>
                            {(attrs) => (
                                <Input
                                    {...attrs}
                                    name="q"
                                    type="search"
                                    value={draftQuery}
                                    onChange={(event) =>
                                        setDraftQuery(event.currentTarget.value)
                                    }
                                />
                            )}
                        </Field>
                        <fieldset className="tw:min-w-0">
                            <legend className="tw:mb-1! tw:text-sm! tw:font-semibold!">
                                {t("sortBy")}
                            </legend>
                            <p
                                aria-hidden="true"
                                className="tw:mb-2! tw:text-sm tw:text-muted"
                            >
                                {t("reorderHintVisual")}
                            </p>
                            <DndContext
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                onDragEnd={updateSorting}
                                accessibility={{
                                    announcements: {
                                        onDragStart: ({ active }) =>
                                            t("dragStart", {
                                                draggable: criterionLabel(
                                                    active.id as number,
                                                ),
                                            }),
                                        onDragOver: ({ active, over }) =>
                                            t(
                                                over
                                                    ? "dragOverDroppable"
                                                    : "dragNotOverDroppable",
                                                {
                                                    draggable: criterionLabel(
                                                        active.id as number,
                                                    ),
                                                    ...(over && {
                                                        droppable:
                                                            criterionLabel(
                                                                over.id as number,
                                                            ),
                                                    }),
                                                },
                                            ),
                                        onDragEnd: ({ active, over }) =>
                                            t(
                                                over
                                                    ? "dragEndOverDroppable"
                                                    : "dragEndNotOverDroppable",
                                                {
                                                    draggable: criterionLabel(
                                                        active.id as number,
                                                    ),
                                                    ...(over && {
                                                        droppable:
                                                            criterionLabel(
                                                                over.id as number,
                                                            ),
                                                    }),
                                                },
                                            ),
                                        onDragCancel: ({ active }) =>
                                            t("dragCanceled", {
                                                draggable: criterionLabel(
                                                    active.id as number,
                                                ),
                                            }),
                                    },
                                    screenReaderInstructions: {
                                        draggable: "",
                                    },
                                }}
                            >
                                <SortableContext
                                    items={sortItems}
                                    strategy={verticalListSortingStrategy}
                                >
                                    <ol className="tw:m-0! tw:grid tw:list-none tw:gap-1.5 tw:p-0!">
                                        {sortItems.map((id, index) => (
                                            <SortableItem
                                                key={id}
                                                id={id}
                                                label={criterionLabel(id)}
                                                canMoveUp={index > 0}
                                                canMoveDown={
                                                    index < sortItems.length - 1
                                                }
                                                onMove={(offset) =>
                                                    moveSortCriterion(
                                                        index,
                                                        index + offset,
                                                    )
                                                }
                                            />
                                        ))}
                                    </ol>
                                </SortableContext>
                            </DndContext>
                        </fieldset>
                        <fieldset className="tw:min-w-0">
                            <legend className="tw:mb-0! tw:text-sm! tw:font-semibold!">
                                {t("sortDirection")}
                            </legend>
                            <div className="tw:flex tw:flex-wrap tw:gap-x-4">
                                {(
                                    [
                                        SortDirection.Ascending,
                                        SortDirection.Descending,
                                    ] as const
                                ).map((direction) => (
                                    <Choice
                                        key={direction}
                                        type="radio"
                                        name="sort_direction"
                                        value={direction}
                                        label={t(direction)}
                                        checked={sortDirection === direction}
                                        onChange={() =>
                                            updateSearchParams((params) => {
                                                params.set(
                                                    "sort_direction",
                                                    direction,
                                                )
                                                params.set("p", "1")
                                            })
                                        }
                                    />
                                ))}
                            </div>
                        </fieldset>
                        {canReadIssues && (
                            <Choice
                                name="filter"
                                value={HitSearchFilter.HasIssues}
                                label={t("hasIssues")}
                                checked={filters.includes(
                                    HitSearchFilter.HasIssues,
                                )}
                                onChange={(event) => {
                                    const updated = event.currentTarget.checked
                                        ? [
                                              ...filters,
                                              HitSearchFilter.HasIssues,
                                          ]
                                        : filters.filter(
                                              (filter) =>
                                                  filter !==
                                                  HitSearchFilter.HasIssues,
                                          )
                                    updateSearchParams((params) => {
                                        params.delete("filter")
                                        updated.forEach((filter) =>
                                            params.append("filter", filter),
                                        )
                                        params.set("p", "1")
                                    })
                                }}
                            />
                        )}
                        <Button
                            variant="secondary"
                            aria-haspopup="dialog"
                            onClick={() => setDialog({ kind: "filter" })}
                        >
                            {t("pack", { count: availablePacks.length })}:{" "}
                            {packs.length} / {availablePacks.length}
                        </Button>
                    </form>
                    <section
                        className="tw:grid tw:min-w-0 tw:gap-3"
                        aria-label={catalogTitle}
                    >
                        <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
                            <div
                                role="status"
                                className="tw:py-2 tw:text-sm tw:text-muted"
                            >
                                {searching
                                    ? t("loading")
                                    : !searchError &&
                                      t("showResults", {
                                          start: hitResults.start,
                                          end: hitResults.end,
                                          total: hitResults.total,
                                      })}
                            </div>
                            {canWriteHits && (
                                <div className="tw:flex tw:flex-wrap tw:gap-2">
                                    <Link
                                        className={buttonClass()}
                                        to="/hits/create"
                                    >
                                        {t("createHit")}
                                    </Link>
                                    <Button
                                        variant="secondary"
                                        onClick={exportHits}
                                    >
                                        {t("exportHits")}
                                    </Button>
                                </div>
                            )}
                        </div>
                        {searchError && (
                            <p
                                role="alert"
                                className="tw:m-0! tw:wrap-anywhere tw:text-danger"
                            >
                                {searchError}
                            </p>
                        )}
                        <div
                            className={adminTableRegion}
                            tabIndex={0}
                            role="region"
                            aria-label={catalogTitle}
                            aria-busy={searching}
                        >
                            <table
                                className={`${adminTable} tw:min-w-xl`}
                                aria-label={catalogTitle}
                            >
                                <thead>
                                    <tr>
                                        <th scope="col">{t("title")}</th>
                                        <th scope="col">{t("artist")}</th>
                                        <th scope="col">{t("year")}</th>
                                        <th scope="col">{t("belongsTo")}</th>
                                        {canReadIssues && (
                                            <th scope="col">{t("issues")}</th>
                                        )}
                                        <th scope="col">
                                            {t("pack", { count: 2 })}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {hitResults.results.map((hit) => (
                                        <tr
                                            key={hit.id}
                                            className="tw:hover:bg-surface-raised"
                                        >
                                            <td className="tw:wrap-anywhere">
                                                <Link
                                                    className={`${adminLink} tw:inline-flex tw:min-h-target tw:items-center`}
                                                    to={`/hits/${hit.id}`}
                                                >
                                                    {hit.title}
                                                </Link>
                                            </td>
                                            <td className="tw:wrap-anywhere">
                                                {hit.artist}
                                            </td>
                                            <td className="tw:tabular-nums">
                                                {hit.year}
                                            </td>
                                            <td className="tw:wrap-anywhere">
                                                {hit.belongs_to}
                                            </td>
                                            {canReadIssues && (
                                                <td className="tw:tabular-nums">
                                                    {hit.issues?.length ?? 0}
                                                </td>
                                            )}
                                            <td>
                                                <Button
                                                    variant="ghost"
                                                    aria-haspopup="dialog"
                                                    onClick={() =>
                                                        setDialog({
                                                            kind: "hit",
                                                            id: hit.id,
                                                        })
                                                    }
                                                >
                                                    {t("pack", {
                                                        count: hit.packs.length,
                                                    })}
                                                    : {hit.packs.length}
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <CatalogPagination
                            page={page}
                            count={Math.ceil(hitResults.total / PAGE_SIZE)}
                            params={searchParams}
                        />
                    </section>
                </div>
                <PacksModal
                    show={dialog?.kind === "filter"}
                    packs={availablePacks}
                    selected={packs}
                    onHide={(selected, available) => {
                        setDialog(undefined)
                        revalidate()
                        updateSearchParams((params) => {
                            params.delete("packs")
                            if (selected.length !== available.length) {
                                ;(selected.length > 0
                                    ? selected
                                    : [""]
                                ).forEach((pack) =>
                                    params.append("packs", pack),
                                )
                            }
                            params.set("p", "1")
                        })
                    }}
                />
                {activeHit && (
                    <PacksModal
                        show
                        packs={availablePacks.filter((pack) =>
                            activeHit.packs.includes(pack.id),
                        )}
                        onHide={() => setDialog(undefined)}
                    />
                )}
            </div>
        </PageShell>
    )
}
