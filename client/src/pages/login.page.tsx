import { Helmet } from "@dr.pogodin/react-helmet"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Form, useActionData } from "react-router"
import PageHeader from "../components/page-header"
import PageShell from "../components/page-shell"
import { Button, Field, Input } from "../components/ui/controls"

export default function Login() {
    const response = useActionData() as
        | { success: boolean; message: string }
        | undefined
    const [username, setUsername] = useState("")
    const [password, setPassword] = useState("")
    const { t } = useTranslation()
    let error = ""
    if (response?.success === false) {
        try {
            error = JSON.parse(response.message)?.message || t("error")
        } catch {
            error = t("error")
        }
    }

    return (
        <PageShell>
            <div className="tw:min-w-0">
                <Helmet>
                    <title>{t("login")} - Hitster</title>
                </Helmet>
                <div className="tw:mx-auto tw:w-full tw:max-w-md tw:min-w-0 tw:space-y-4">
                    <PageHeader title={t("login")} />
                    <Form
                        method="post"
                        className="tw:grid tw:gap-4 tw:rounded-panel tw:border tw:border-solid tw:border-line tw:bg-surface tw:p-4 tw:sm:p-6"
                    >
                        <div
                            aria-live="polite"
                            className="tw:wrap-anywhere tw:text-danger tw:empty:hidden"
                        >
                            {error}
                        </div>
                        <Field label={t("username")}>
                            {(attrs) => (
                                <Input
                                    {...attrs}
                                    name="username"
                                    autoComplete="username"
                                    required
                                    value={username}
                                    onChange={(event) =>
                                        setUsername(event.currentTarget.value)
                                    }
                                />
                            )}
                        </Field>
                        <Field label={t("password")}>
                            {(attrs) => (
                                <Input
                                    {...attrs}
                                    name="password"
                                    type="password"
                                    autoComplete="current-password"
                                    required
                                    value={password}
                                    onChange={(event) =>
                                        setPassword(event.currentTarget.value)
                                    }
                                />
                            )}
                        </Field>
                        <Button type="submit" disabled={!username || !password}>
                            {t("login")}
                        </Button>
                    </Form>
                </div>
            </div>
        </PageShell>
    )
}
