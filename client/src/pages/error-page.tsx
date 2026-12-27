import { isRouteErrorResponse, useRouteError } from "react-router"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"

export default function ErrorPage() {
    const error = useRouteError()
    console.error(error)

    return (
        <PageShell>
            <main className="support-page">
                {isRouteErrorResponse(error) ? (
                    <>
                        <PageHeader title="Oops!" />
                        <div className="form-shell" role="alert">
                            <p>Sorry, an unexpected error has occurred.</p>
                            <p>
                                <i>{error.statusText || error.data?.message}</i>
                            </p>
                        </div>
                    </>
                ) : (
                    <PageHeader title="Oops" />
                )}
            </main>
        </PageShell>
    )
}
