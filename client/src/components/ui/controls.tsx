import classNames from "classnames"
import { useId, type ComponentPropsWithRef, type ReactNode } from "react"
import { buttonClass, type ButtonVariant } from "./button-class"

export type ButtonProps = ComponentPropsWithRef<"button"> & {
    variant?: ButtonVariant
}

export function Button({
    variant,
    className,
    type = "button",
    ...props
}: ButtonProps) {
    return (
        <button
            {...props}
            type={type}
            className={classNames(buttonClass(variant), className)}
        />
    )
}

export function IconButton({
    variant = "ghost",
    className,
    type = "button",
    ...props
}: ButtonProps & { "aria-label": string }) {
    return (
        <button
            {...props}
            type={type}
            className={classNames(buttonClass(variant, true), className)}
        />
    )
}

const controlClass =
    "tw:ui-focus tw:block tw:min-h-target tw:w-full tw:min-w-0 tw:rounded-control tw:border tw:border-solid tw:border-control tw:bg-surface tw:px-3 tw:py-2 tw:text-base tw:leading-normal tw:text-ink tw:placeholder:text-muted tw:aria-invalid:border-danger tw:disabled:cursor-not-allowed tw:disabled:opacity-60"

export function Input({ className, ...props }: ComponentPropsWithRef<"input">) {
    return <input {...props} className={classNames(controlClass, className)} />
}

export function Select({
    className,
    ...props
}: ComponentPropsWithRef<"select">) {
    return <select {...props} className={classNames(controlClass, className)} />
}

export function Textarea({
    className,
    ...props
}: ComponentPropsWithRef<"textarea">) {
    return (
        <textarea
            {...props}
            className={classNames(controlClass, "tw:resize-y", className)}
        />
    )
}

type FieldAttributes = {
    id: string
    "aria-describedby": string | undefined
    "aria-invalid": true | undefined
}

type FieldProps = {
    id?: string
    label: ReactNode
    hint?: ReactNode
    error?: ReactNode
    className?: string
    children: (attributes: FieldAttributes) => ReactNode
}

export function Field({
    id,
    label,
    hint,
    error,
    className,
    children,
}: FieldProps) {
    const generatedId = useId()
    const fieldId = id ?? generatedId
    const hintId = hint ? `${fieldId}-hint` : undefined
    const errorId = error ? `${fieldId}-error` : undefined
    const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined
    return (
        <div className={classNames("tw:grid tw:min-w-0 tw:gap-1.5", className)}>
            <label
                htmlFor={fieldId}
                className="tw:text-sm tw:font-semibold tw:text-ink"
            >
                {label}
            </label>
            {children({
                id: fieldId,
                "aria-describedby": describedBy,
                "aria-invalid": errorId ? true : undefined,
            })}
            {hintId && (
                <div id={hintId} className="tw:text-sm tw:text-muted">
                    {hint}
                </div>
            )}
            {errorId && (
                <div
                    id={errorId}
                    className="tw:text-sm tw:font-medium tw:text-danger"
                >
                    {error}
                </div>
            )}
        </div>
    )
}

type ChoiceProps = Omit<ComponentPropsWithRef<"input">, "type" | "children"> & {
    label: ReactNode
    type?: "checkbox" | "radio"
}

export function Choice({
    className,
    label,
    type = "checkbox",
    ...props
}: ChoiceProps) {
    return (
        <label
            className={classNames(
                "tw:inline-flex tw:min-h-target tw:min-w-target tw:items-center tw:gap-2.5 tw:py-2 tw:text-ink",
                className,
            )}
        >
            <input
                {...props}
                type={type}
                className="tw:ui-focus tw:size-5 tw:shrink-0 tw:accent-accent"
            />
            <span>{label}</span>
        </label>
    )
}
