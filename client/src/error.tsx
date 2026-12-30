import { useTranslation } from "react-i18next"

export default function Error({ text }: { text: string | undefined }) {
    const { t } = useTranslation()
    return (
        <div aria-live="polite">
            {text !== undefined && (
                <p className="tw:rounded-control tw:border tw:border-solid tw:border-danger tw:bg-danger/10 tw:p-3 tw:wrap-anywhere tw:text-danger">
                    <strong>{t("error")}:</strong> {text}
                </p>
            )}
        </div>
    )
}
