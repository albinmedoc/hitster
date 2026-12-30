import { useId, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { BsFillPencilFill, BsFillTrash3Fill } from "react-icons/bs"
import { Link } from "react-router"
import {
    Button,
    Choice,
    Field,
    IconButton,
    Input,
} from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import { useContext } from "../../context"
import type { Pack } from "../../entities"
import HitService from "../../services/hits.service"
import { getErrorMessage } from "../../utils"
import { adminLink, byPackName } from "./catalog-ui"
import DeleteConfirmation from "./delete-confirmation"

type PackChild = { kind: "create" } | { kind: "edit" | "delete"; pack: Pack }
type Phase =
    | { kind: "list" }
    | { kind: "child"; child: PackChild }
    | { kind: "handoff" }
type PacksProps = {
    packs: Pack[]
    onHide: (selected: string[], available: Pack[]) => void
    show: boolean
    selected?: string[]
}

export default function PacksModal({ show, ...props }: PacksProps) {
    return show ? <PacksSession {...props} /> : null
}

function PacksSession({
    packs: initialPacks,
    onHide,
    selected,
}: Omit<PacksProps, "show">) {
    const { t } = useTranslation()
    const { user } = useContext()
    const service = useMemo(() => new HitService(), [])
    const [packs, setPacks] = useState(initialPacks)
    const [selectedPacks, setSelectedPacks] = useState(selected ?? [])
    const [phase, setPhase] = useState<Phase>({ kind: "list" })
    const afterExit = useRef<Phase>({ kind: "list" })
    const pageOpener = useRef<HTMLElement | null>(null)
    const returnControl = useRef<string | null>(null)
    const canManage = Boolean(selected && user?.permissions.write_packs)
    const allSelected =
        packs.length > 0 && selectedPacks.length === packs.length
    const title = t("pack", { count: 2 })

    function handoff(next: Phase) {
        afterExit.current = next
        setPhase({ kind: "handoff" })
    }

    function enterChild(child: PackChild, target: string) {
        returnControl.current = target
        handoff({ kind: "child", child })
    }

    function enterList() {
        handoff({ kind: "list" })
    }

    function completeHandoff() {
        setPhase(afterExit.current)
    }

    if (phase.kind === "handoff") return null
    if (phase.kind === "child") {
        const { child } = phase
        return (
            <PackMutationDialog
                key={child.kind}
                child={child}
                service={service}
                canManage={canManage}
                onClose={enterList}
                onExit={completeHandoff}
                onSaved={(pack) => {
                    if (child.kind === "delete") {
                        setPacks((current) =>
                            current.filter(({ id }) => id !== child.pack.id),
                        )
                        setSelectedPacks((current) =>
                            current.filter((id) => id !== child.pack.id),
                        )
                    } else if (pack && child.kind === "create") {
                        if (selectedPacks.length === packs.length)
                            setSelectedPacks((current) => [...current, pack.id])
                        setPacks((current) => [...current, pack])
                    } else if (pack) {
                        setPacks((current) =>
                            current.map((item) =>
                                item.id === pack.id ? pack : item,
                            ),
                        )
                    }
                    enterList()
                }}
            />
        )
    }

    return (
        <Dialog
            open
            title={title}
            closeLabel={t("close")}
            restoreFocus={false}
            onClose={() => onHide(selectedPacks, packs)}
            onExit={() => {
                if (afterExit.current.kind === "child") {
                    completeHandoff()
                } else if (
                    document.activeElement === document.body &&
                    pageOpener.current?.isConnected
                ) {
                    pageOpener.current.focus({ preventScroll: true })
                }
            }}
            onOpen={(panel) => {
                if (
                    pageOpener.current === null &&
                    document.activeElement instanceof HTMLElement
                )
                    pageOpener.current = document.activeElement
                if (returnControl.current !== null) {
                    const controls = Array.from(
                        panel.querySelectorAll<HTMLButtonElement>(
                            "[data-pack-control]",
                        ),
                    )
                    const target =
                        controls.find(
                            (button) =>
                                button.dataset.packControl ===
                                returnControl.current,
                        ) ??
                        controls.find(
                            (button) => button.dataset.packControl === "create",
                        )
                    target?.focus()
                    returnControl.current = null
                }
            }}
        >
            {selected && (
                <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:pb-3">
                    <Choice
                        name="selectAllPacks"
                        label={t("selectAll")}
                        checked={allSelected}
                        ref={(input) => {
                            if (input)
                                input.indeterminate =
                                    selectedPacks.length > 0 && !allSelected
                        }}
                        onChange={(event) =>
                            setSelectedPacks(
                                event.currentTarget.checked
                                    ? packs.map(({ id }) => id)
                                    : [],
                            )
                        }
                    />
                    {canManage && (
                        <Button
                            data-pack-control="create"
                            aria-haspopup="dialog"
                            onClick={() =>
                                enterChild({ kind: "create" }, "create")
                            }
                        >
                            {t("createPack")}
                        </Button>
                    )}
                </div>
            )}
            <ul className="tw:m-0! tw:grid tw:list-none tw:gap-2 tw:p-0!">
                {[...packs].sort(byPackName).map((pack) => (
                    <li
                        key={pack.id}
                        className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-control tw:bg-surface-raised tw:px-3 tw:py-1 tw:wrap-anywhere"
                    >
                        {selected ? (
                            <Choice
                                className="tw:min-w-0 tw:flex-1"
                                name="packs"
                                value={pack.id}
                                label={`${pack.name} (${pack.hits} ${t("hit", { count: pack.hits })})`}
                                checked={selectedPacks.includes(pack.id)}
                                onChange={(event) => {
                                    const checked = event.currentTarget.checked
                                    setSelectedPacks((current) =>
                                        checked
                                            ? [...current, pack.id]
                                            : current.filter(
                                                  (id) => id !== pack.id,
                                              ),
                                    )
                                }}
                            />
                        ) : (
                            <Link
                                className={`${adminLink} tw:inline-flex tw:min-h-target tw:items-center`}
                                to={`/hits/?packs=${pack.id}`}
                                onClick={() => onHide([], packs)}
                            >
                                {pack.name}
                            </Link>
                        )}
                        {canManage && (
                            <div className="tw:flex tw:flex-wrap tw:gap-1">
                                <IconButton
                                    data-pack-control={`edit-${pack.id}`}
                                    aria-label={`${t("edit")}: ${pack.name}`}
                                    aria-haspopup="dialog"
                                    onClick={() =>
                                        enterChild(
                                            { kind: "edit", pack },
                                            `edit-${pack.id}`,
                                        )
                                    }
                                >
                                    <BsFillPencilFill aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                    data-pack-control={`delete-${pack.id}`}
                                    aria-label={`${t("delete")}: ${pack.name}`}
                                    aria-haspopup="dialog"
                                    onClick={() =>
                                        enterChild(
                                            { kind: "delete", pack },
                                            `delete-${pack.id}`,
                                        )
                                    }
                                >
                                    <BsFillTrash3Fill aria-hidden="true" />
                                </IconButton>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </Dialog>
    )
}

function PackMutationDialog({
    child,
    service,
    canManage,
    onClose,
    onExit,
    onSaved,
}: {
    child: PackChild
    service: HitService
    canManage: boolean
    onClose: () => void
    onExit: () => void
    onSaved: (pack?: Pack) => void
}) {
    const { t } = useTranslation()
    const formId = useId()
    const nameInput = useRef<HTMLInputElement>(null)
    const [name, setName] = useState(
        child.kind === "edit" ? child.pack.name : "",
    )
    const [pending, setPending] = useState(false)
    const [error, setError] = useState("")

    async function submit() {
        if (pending || !canManage || (child.kind !== "delete" && name === ""))
            return
        setPending(true)
        setError("")
        try {
            if (child.kind === "create") {
                onSaved(await service.createPack(name))
            } else if (child.kind === "edit") {
                await service.updatePack(child.pack.id, name)
                onSaved({ ...child.pack, name })
            } else {
                await service.deletePack(child.pack.id)
                onSaved()
            }
        } catch (error) {
            setError(getErrorMessage(error))
        } finally {
            setPending(false)
        }
    }

    if (child.kind === "delete") {
        return (
            <DeleteConfirmation
                title={t("deletePack")}
                question={t("deletePackQuestion")}
                pending={pending}
                error={error}
                onCancel={onClose}
                onConfirm={submit}
                restoreFocus={false}
                onExit={onExit}
            />
        )
    }

    const title = t(child.kind === "create" ? "createPack" : "editPack")
    return (
        <Dialog
            open
            size="sm"
            title={title}
            onClose={() => {
                if (!pending) onClose()
            }}
            closeLabel={pending ? undefined : t("cancel")}
            dismissOnEscape={!pending}
            dismissOnBackdrop={!pending}
            restoreFocus={false}
            onOpen={() => nameInput.current?.focus()}
            onExit={onExit}
            footer={
                <Button
                    type="submit"
                    form={formId}
                    disabled={!name || pending || !canManage}
                >
                    {child.kind === "create" ? title : t("save")}
                </Button>
            }
        >
            <form
                id={formId}
                onSubmit={(event) => {
                    event.preventDefault()
                    void submit()
                }}
            >
                <Field label={t("pack", { count: 1 })} error={error}>
                    {(attrs) => (
                        <Input
                            {...attrs}
                            name="name"
                            ref={nameInput}
                            required
                            disabled={pending}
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
