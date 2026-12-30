import type { PropsWithChildren, ReactNode } from "react"

export default function AppShell({
    children,
    navigation,
}: PropsWithChildren<{ navigation: ReactNode }>) {
    return (
        <div className="tw:flex tw:min-h-dvh tw:min-w-0 tw:flex-col tw:bg-canvas tw:text-ink">
            {navigation}
            {children}
        </div>
    )
}
