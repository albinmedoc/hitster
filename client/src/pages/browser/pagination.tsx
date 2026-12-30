import { Fragment } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { buttonClass } from "../../components/ui/button-class"

const PAGE_RANGE = 4
const PAGE_SKIPS = [10, 50, 100, 500, 1000]

export default function CatalogPagination({
    page,
    count,
    params,
}: {
    page: number
    count: number
    params: URLSearchParams
}) {
    const { t } = useTranslation()
    if (count < 1) return null

    const nearby = Array.from(
        { length: PAGE_RANGE * 2 + 1 },
        (_, index) => page + index - PAGE_RANGE,
    )
    const jumps = PAGE_SKIPS.flatMap((step) => [page - step, page + step])
    const pages = Array.from(new Set([...nearby, ...jumps]))
        .filter((index) => index > 0 && index <= count)
        .sort((a, b) => a - b)

    function pageLink(
        target: number,
        label: string | number,
        disabled = false,
        current = false,
    ) {
        const next = new URLSearchParams(params)
        next.set("p", String(target))
        return (
            <li>
                {disabled ? (
                    <span
                        aria-disabled="true"
                        className="tw:inline-flex tw:min-h-target tw:items-center tw:px-3 tw:text-sm tw:text-muted"
                    >
                        {label}
                    </span>
                ) : (
                    <Link
                        to={`?${next.toString()}`}
                        className={buttonClass(
                            current ? "primary" : "secondary",
                        )}
                        aria-current={current ? "page" : undefined}
                    >
                        {label}
                    </Link>
                )}
            </li>
        )
    }

    return (
        <nav aria-label={t("browseHits")}>
            <ul className="tw:m-0! tw:flex tw:list-none tw:flex-wrap tw:items-center tw:gap-1.5 tw:p-0!">
                {pageLink(1, t("first"), page === 1)}
                {pageLink(Math.min(page - 1, count), t("previous"), page === 1)}
                {pages.map((index, i) => (
                    <Fragment key={index}>
                        {i > 0 && index - pages[i - 1] > 1 && (
                            <li
                                aria-hidden="true"
                                className="tw:px-1 tw:text-muted"
                            >
                                …
                            </li>
                        )}
                        {pageLink(index, index, false, page === index)}
                    </Fragment>
                ))}
                {pageLink(page + 1, t("next"), page >= count)}
                {pageLink(count, t("last"), page >= count)}
            </ul>
        </nav>
    )
}
