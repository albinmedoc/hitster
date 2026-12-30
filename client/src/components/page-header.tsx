import type { ReactNode } from "react"

export default function PageHeader({
    actions,
    description,
    eyebrow,
    title,
}: {
    actions?: ReactNode
    description?: ReactNode
    eyebrow?: ReactNode
    title: ReactNode
}) {
    return (
        <div className="tw:mb-6 tw:grid tw:items-end tw:gap-5 tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-5 tw:sm:mb-8 tw:sm:p-8 tw:lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="tw:grid tw:min-w-0 tw:gap-3">
                {eyebrow ? (
                    <div className="tw:w-fit tw:rounded-full tw:bg-accent/10 tw:px-2.5 tw:py-1 tw:text-xs tw:font-bold tw:tracking-wider tw:text-accent tw:uppercase">
                        {eyebrow}
                    </div>
                ) : null}
                <h1 className="tw:m-0! tw:max-w-[22ch] tw:text-[clamp(2rem,6vw,4rem)]! tw:leading-none! tw:font-bold tw:tracking-tight tw:wrap-anywhere">
                    {title}
                </h1>
                {description ? (
                    <p className="tw:m-0! tw:max-w-[60ch] tw:text-base tw:text-muted">
                        {description}
                    </p>
                ) : null}
            </div>
            {actions ? <div className="tw:min-w-0">{actions}</div> : null}
        </div>
    )
}
