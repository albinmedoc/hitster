import {
    useEffect,
    useRef,
    useState,
    type ComponentProps,
    type FocusEvent,
} from "react"
import { useTranslation } from "react-i18next"
import { Dialog } from "../../components/ui/overlays"
import PlayerRoster from "./player-roster"

type PlayersModalProps = Pick<
    ComponentProps<typeof PlayerRoster>,
    | "gameId"
    | "players"
    | "currentUserId"
    | "isCreator"
    | "onKick"
    | "mutationsDisabled"
> & {
    hasActiveTurn: boolean
    onHide: () => void
    onExit: () => void
}

export default function PlayersModal({
    hasActiveTurn,
    onHide,
    onExit,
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
        <Dialog
            open
            restoreFocus={false}
            size="lg"
            className="players-modal"
            title={t("player", { count: 2 })}
            closeLabel={t("close")}
            onClose={onHide}
            onExit={onExit}
            bodyRef={body}
            bodyTabIndex={-1}
            bodyClassName="tw:ui-focus"
            onFocus={(event: FocusEvent<HTMLDivElement>) => {
                lastFocused.current = event.target
            }}
        >
            <PlayerRoster
                {...rosterProps}
                showTurn={hasActiveTurn}
                openedHitsPlayerId={openedHitsPlayerId}
                onShowHits={setOpenedHitsPlayerId}
                onHideHits={() => setOpenedHitsPlayerId(null)}
            />
        </Dialog>
    )
}
