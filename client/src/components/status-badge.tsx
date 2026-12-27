import type { PropsWithChildren } from "react"

export default function StatusBadge({
    children,
    tone = "neutral",
}: PropsWithChildren<{ tone?: "success" | "warm" | "neutral" }>) {
    return (
        <span className={`status-badge status-badge--${tone}`}>{children}</span>
    )
}
