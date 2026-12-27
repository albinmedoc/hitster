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
        <div className="empty-state">
            {icon ? (
                <div className="empty-state__icon" aria-hidden="true">
                    {icon}
                </div>
            ) : null}
            <h2>{title}</h2>
            <p>{description}</p>
            {action}
        </div>
    )
}
