import type { PropsWithChildren, ReactNode } from "react"

export default function AppShell({
    children,
    navigation,
}: PropsWithChildren<{ navigation: ReactNode }>) {
    return (
        <div className="app-shell">
            {navigation}
            {children}
        </div>
    )
}
