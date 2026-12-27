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
        <div className="page-header">
            <div className="page-header__copy">
                {eyebrow ? (
                    <div className="page-header__eyebrow">{eyebrow}</div>
                ) : null}
                <h1>{title}</h1>
                {description ? <p>{description}</p> : null}
            </div>
            {actions ? (
                <div className="page-header__actions">{actions}</div>
            ) : null}
        </div>
    )
}
