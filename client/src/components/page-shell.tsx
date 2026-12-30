import type { PropsWithChildren } from "react"

export default function PageShell({ children }: PropsWithChildren) {
    return (
        <div className="tw:mx-auto tw:w-full tw:max-w-7xl tw:px-3 tw:pt-4 tw:pb-12 tw:sm:px-6 tw:sm:pt-8">
            {children}
        </div>
    )
}
