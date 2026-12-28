import { type FormEvent, useId, useRef, useState } from "react"
import Button from "react-bootstrap/Button"
import Form from "react-bootstrap/Form"
import Modal from "react-bootstrap/Modal"
import { useTranslation } from "react-i18next"

const MAX_NAME_LENGTH = 32

export default function PlayerNameModal({
    title,
    action,
    onHide,
    onSubmit,
}: {
    title: string
    action: string
    onHide: () => void
    onSubmit: (name: string) => Promise<void>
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
        } finally {
            submitting.current = false
            setPending(false)
        }
    }

    return (
        <Modal
            show
            centered
            contentClassName="modal-support player-name-modal"
            aria-labelledby={`${id}-title`}
            onShow={() => nameInput.current?.focus()}
            onHide={() => {
                if (!submitting.current) onHide()
            }}
        >
            <Form onSubmit={(event) => void submit(event)}>
                <Modal.Header closeButton={!pending} closeLabel={t("close")}>
                    <Modal.Title id={`${id}-title`}>{title}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form.Group controlId={`${id}-name`}>
                        <Form.Label>{t("roomPlayerName")}</Form.Label>
                        <Form.Control
                            ref={nameInput}
                            type="text"
                            value={name}
                            required
                            aria-describedby={`${id}-hint`}
                            readOnly={pending}
                            onChange={(event) => setName(event.target.value)}
                        />
                        <Form.Text id={`${id}-hint`}>
                            {t("roomPlayerNameHint", { max: MAX_NAME_LENGTH })}
                        </Form.Text>
                    </Form.Group>
                    {failed && (
                        <p role="alert" className="text-danger mt-3 mb-0">
                            {t("roomPlayerNameSubmitFailed")}
                        </p>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button
                        type="submit"
                        size="lg"
                        disabled={!valid || pending}
                    >
                        {action}
                    </Button>
                </Modal.Footer>
            </Form>
        </Modal>
    )
}
