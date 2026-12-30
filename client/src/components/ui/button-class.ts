import classNames from "classnames"

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger"

const variants: Record<ButtonVariant, string> = {
    primary:
        "tw:border-transparent tw:bg-accent tw:text-on-accent tw:hover:bg-accent-hover",
    secondary:
        "tw:border-control tw:bg-surface tw:text-ink tw:hover:bg-surface-raised",
    ghost: "tw:border-transparent tw:bg-transparent tw:text-ink tw:hover:bg-surface-raised",
    danger: "tw:border-transparent tw:bg-danger-solid tw:text-on-danger tw:hover:bg-danger-hover",
}

// Use on real links when the action is navigation rather than submission.
export function buttonClass(
    variant: ButtonVariant = "primary",
    iconOnly = false,
) {
    return classNames(
        "tw:ui-focus tw:inline-flex tw:min-h-target tw:min-w-target tw:cursor-pointer tw:items-center tw:justify-center tw:gap-2 tw:rounded-control tw:border tw:border-solid tw:py-2 tw:text-center tw:text-sm tw:leading-snug tw:font-semibold tw:no-underline tw:transition-colors tw:motion-reduce:transition-none tw:disabled:cursor-not-allowed tw:disabled:opacity-50",
        iconOnly ? "tw:px-2" : "tw:px-4",
        variants[variant],
    )
}
