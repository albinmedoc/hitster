import type { PropsWithChildren } from "react"

export default function PageShell({ children }: PropsWithChildren) {
    return <div className="page-shell">{children}</div>
}
