import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type ComponentProps,
    type FocusEvent,
} from "react"
import Modal from "react-bootstrap/Modal"
import { useTranslation } from "react-i18next"
import PlayerRoster from "./player-roster"

export const playersModalSelector = ".players-modal"

export type PlayerFocusRequest = { playerId: string }

type PlayersModalProps = Pick<
    ComponentProps<typeof PlayerRoster>,
    | "gameId"
    | "players"
    | "currentUserId"
    | "isCreator"
    | "onKick"
    | "mutationsDisabled"
> & {
    focusRequest: PlayerFocusRequest | null
    hasActiveTurn: boolean
    onHide: () => void
}

export default function PlayersModal({
    focusRequest,
    hasActiveTurn,
    onHide,
    ...rosterProps
}: PlayersModalProps) {
    const { t } = useTranslation()
    const body = useRef<HTMLDivElement>(null)
    const lastFocused = useRef<HTMLElement | null>(null)
    const [openedHitsPlayerId, setOpenedHitsPlayerId] = useState<string | null>(
        null,
    )
    const { players } = rosterProps

    if (
        openedHitsPlayerId &&
        !players.some(
            ({ id, hits }) => id === openedHitsPlayerId && hits.length,
        )
    )
        setOpenedHitsPlayerId(null)

    const focusRequestedPlayer = useCallback(() => {
        if (!focusRequest) return
        const row = Array.from(
            body.current?.querySelectorAll<HTMLElement>("[data-player-id]") ??
                [],
        ).find((element) => element.dataset.playerId === focusRequest.playerId)
        row?.focus()
    }, [focusRequest])

    useEffect(focusRequestedPlayer, [focusRequestedPlayer])
    useEffect(() => {
        if (document.activeElement !== document.body || !lastFocused.current)
            return
        // Moving a keyed row can still blur it in the browser. Recover the exact
        // element if it survived, otherwise keep focus within the dialog.
        const target = lastFocused.current.isConnected
            ? lastFocused.current
            : body.current
        target?.focus()
    }, [players])

    return (
        <Modal
            show
            animation={false}
            restoreFocus={false}
            scrollable
            className="players-modal"
            aria-labelledby="players-modal-title"
            onShow={focusRequestedPlayer}
            onHide={onHide}
            onFocus={(event: FocusEvent<HTMLDivElement>) => {
                lastFocused.current = event.target
            }}
        >
            <Modal.Header closeButton closeLabel={t("close")}>
                <Modal.Title id="players-modal-title">
                    {t("player", { count: 2 })}
                </Modal.Title>
            </Modal.Header>
            <Modal.Body ref={body} tabIndex={-1}>
                <PlayerRoster
                    {...rosterProps}
                    showTurn={hasActiveTurn}
                    openedHitsPlayerId={openedHitsPlayerId}
                    onShowHits={setOpenedHitsPlayerId}
                    onHideHits={() => setOpenedHitsPlayerId(null)}
                />
            </Modal.Body>
        </Modal>
    )
}
