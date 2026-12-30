import { useId, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button, Field, Input } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import type { Game } from "../../entities"
import GameService from "../../services/games.service"

export default function AddLocalPlayer({
    game,
    show,
    onHide,
}: {
    game: Game
    show: boolean
    onHide: () => void
}) {
    const gameService = useMemo(() => new GameService(), [])
    const { t } = useTranslation()
    const [name, setName] = useState("")
    const formId = useId()
    const nameInput = useRef<HTMLInputElement>(null)

    return (
        <Dialog
            open={show}
            onClose={onHide}
            title={t("addPlayer")}
            closeLabel={t("close")}
            onOpen={() => nameInput.current?.focus()}
            footer={
                <Button form={formId} type="submit" disabled={name === ""}>
                    {t("addPlayer")}
                </Button>
            }
        >
            <form
                id={formId}
                onSubmit={async (event) => {
                    event.preventDefault()
                    if (name === "") return
                    await gameService.addPlayer(game.id, name)
                    onHide()
                }}
            >
                <Field id="formLocalPlayerName" label={t("name")}>
                    {(attrs) => (
                        <Input
                            {...attrs}
                            ref={nameInput}
                            name="name"
                            type="text"
                            required
                            value={name}
                            onChange={(event) =>
                                setName(event.currentTarget.value)
                            }
                        />
                    )}
                </Field>
            </form>
        </Dialog>
    )
}
