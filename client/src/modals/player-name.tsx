import { type FormEvent, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Field, Input } from "../components/ui/controls"
import { Dialog } from "../components/ui/overlays"

const MAX_NAME_LENGTH = 32

export default function PlayerNameModal({
    title,
    action,
    onHide,
    onSubmit,
    onExit,
}: {
    title: string
    action: string
    onHide: () => void
    onSubmit: (name: string) => Promise<void>
    onExit?: () => void
}) {
    const { t } = useTranslation()
    const id = useId()
    const nameInput = useRef<HTMLInputElement>(null)
    const [name, setName] = useState("")
    const [pending, setPending] = useState(false)
    const [failed, setFailed] = useState(false)
    const submitting = useRef(false)
    const trimmed = name.trim()
    const valid =
        trimmed.length > 0 &&
        [...trimmed].length <= MAX_NAME_LENGTH &&
        !/\p{Cc}/u.test(name)

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!valid || submitting.current) return

        submitting.current = true
        setPending(true)
        setFailed(false)
        try {
            await onSubmit(trimmed)
            if (nameInput.current) onHide()
        } catch {
            setFailed(true)
            if (document.activeElement === document.body)
                nameInput.current?.focus()
        } finally {
            submitting.current = false
            setPending(false)
        }
    }

    return (
        <Dialog
            open
            title={title}
            className="player-name-modal"
            closeLabel={pending ? undefined : t("close")}
            dismissOnEscape={!pending}
            dismissOnBackdrop={!pending}
            onOpen={() => nameInput.current?.focus()}
            onExit={onExit}
            onClose={() => {
                if (!submitting.current) onHide()
            }}
            footer={
                <Button type="submit" form={id} disabled={!valid || pending}>
                    {action}
                </Button>
            }
        >
            <form id={id} onSubmit={(event) => void submit(event)}>
                <Field
                    label={t("roomPlayerName")}
                    hint={t("roomPlayerNameHint", { max: MAX_NAME_LENGTH })}
                >
                    {(attrs) => (
                        <Input
                            {...attrs}
                            ref={nameInput}
                            type="text"
                            value={name}
                            required
                            readOnly={pending}
                            onChange={(event) => setName(event.target.value)}
                        />
                    )}
                </Field>
                {failed && (
                    <p
                        role="alert"
                        className="tw:mt-3! tw:mb-0! tw:text-danger"
                    >
                        {t("roomPlayerNameSubmitFailed")}
                    </p>
                )}
            </form>
        </Dialog>
    )
}
