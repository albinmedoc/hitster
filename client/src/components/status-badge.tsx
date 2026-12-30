import type { PropsWithChildren } from "react"

const tones = {
    success: "tw:bg-success/10 tw:text-success",
    warm: "tw:bg-warning/10 tw:text-warning",
    neutral: "tw:bg-surface-raised tw:text-muted",
}

export default function StatusBadge({
    children,
    tone = "neutral",
}: PropsWithChildren<{ tone?: "success" | "warm" | "neutral" }>) {
    return (
        <span
            className={`tw:inline-flex tw:min-h-7 tw:items-center tw:rounded-full tw:px-2.5 tw:text-xs tw:font-bold ${tones[tone]}`}
        >
            {children}
        </span>
    )
}
