import { useTranslation } from "react-i18next"
import { isRouteErrorResponse, useRouteError } from "react-router"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import { adminPanel } from "./browser/catalog-ui"

export default function ErrorPage() {
    const { t } = useTranslation()
    const error = useRouteError()
    console.error(error)
    const response = isRouteErrorResponse(error) ? error : undefined
    const message = response?.statusText || response?.data?.message

    return (
        <PageShell>
            <div className="tw:min-w-0">
                <div className="tw:mx-auto tw:w-full tw:max-w-xl tw:space-y-4">
                    <PageHeader title={t("error")} />
                    <div
                        className={`${adminPanel} tw:wrap-anywhere`}
                        role="alert"
                    >
                        {response && (
                            <p className="tw:mb-1! tw:text-sm tw:font-semibold tw:text-muted">
                                {response.status}
                            </p>
                        )}
                        <p className="tw:m-0! tw:text-ink">
                            {typeof message === "string" && message
                                ? message
                                : t("error")}
                        </p>
                    </div>
                </div>
            </div>
        </PageShell>
    )
}
