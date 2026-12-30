import type { ReactNode } from "react"

export default function EmptyState({
    action,
    description,
    icon,
    title,
}: {
    action?: ReactNode
    description: ReactNode
    icon?: ReactNode
    title: ReactNode
}) {
    return (
        <div className="tw:grid tw:min-h-64 tw:content-center tw:justify-items-center tw:gap-3 tw:rounded-panel tw:border tw:border-dashed tw:border-control tw:bg-surface tw:p-5 tw:text-center tw:sm:p-8">
            {icon ? (
                <div
                    className="tw:grid tw:size-12 tw:place-items-center tw:rounded-panel tw:bg-accent/10 tw:text-xl tw:text-accent"
                    aria-hidden="true"
                >
                    {icon}
                </div>
            ) : null}
            <h2 className="tw:m-0! tw:text-2xl! tw:font-bold">{title}</h2>
            <p className="tw:m-0! tw:max-w-[52ch] tw:text-muted">
                {description}
            </p>
            {action}
        </div>
    )
}
