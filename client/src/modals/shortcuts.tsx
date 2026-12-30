import { useTranslation } from "react-i18next"
import { Dialog } from "../components/ui/overlays"

const LOBBY_SHORTCUTS = [
    ["publicGame", "publicGameShortcut"],
    ["privateGame", "privateGameShortcut"],
    ["localGame", "localGameShortcut"],
] as const

const GAME_SHORTCUTS = [
    ["joinGame", "joinGameShortcut"],
    ["leaveGame", "leaveGameShortcut"],
    ["startGame", "startGameShortcut"],
    ["stopGame", "stopGameShortcut"],
    ["gameSettings", "gameSettingsShortcut"],
    ["confirmYes", "yesShortcut"],
    ["confirmNo", "noShortcut"],
    ["selectPreviousSlot", "selectPreviousSlotShortcut"],
    ["selectNextSlot", "selectNextSlotShortcut"],
    ["selectNoSlot", "selectNoSlotShortcut"],
    ["submitGuess", "submitGuessShortcut"],
    ["skipHit", "skipHitShortcut"],
    ["playOrStopHit", "playOrStopHitShortcut"],
] as const

export default function ShortcutsModal({
    show,
    onHide,
}: {
    show: boolean
    onHide: () => void
}) {
    const { t } = useTranslation()
    const title = t("keyboardShortcut", { count: 2 })
    return (
        <Dialog
            open={show}
            onClose={onHide}
            title={title}
            closeLabel={t("close")}
            size="lg"
        >
            {show && (
                <div
                    className="tw:ui-focus tw:overflow-x-auto"
                    role="region"
                    aria-label={title}
                    tabIndex={0}
                >
                    <table
                        aria-label={title}
                        className="tw:w-full tw:border-collapse! tw:text-left tw:text-sm tw:[&_td]:px-2 tw:[&_td]:py-2 tw:[&_th]:px-2 tw:[&_th]:py-2 tw:[&_tr]:border-0 tw:[&_tr]:border-b tw:[&_tr]:border-solid tw:[&_tr]:border-line"
                    >
                        <thead className="tw:bg-surface-raised">
                            <tr>
                                <th scope="col">{t("action")}</th>
                                <th scope="col">
                                    {t("keyboardShortcut", { count: 1 })}
                                </th>
                            </tr>
                        </thead>
                        {(
                            [
                                ["gameLobby", LOBBY_SHORTCUTS],
                                ["game", GAME_SHORTCUTS],
                            ] as const
                        ).map(([section, rows]) => (
                            <tbody key={section}>
                                <tr>
                                    <th
                                        scope="rowgroup"
                                        colSpan={2}
                                        className="tw:bg-surface-raised tw:text-accent"
                                    >
                                        {t(section)}
                                    </th>
                                </tr>
                                {rows.map(([action, shortcut]) => (
                                    <tr key={action}>
                                        <th
                                            scope="row"
                                            className="tw:font-medium"
                                        >
                                            {t(action)}
                                        </th>
                                        <td>
                                            <kbd className="tw:rounded-control! tw:bg-surface-raised! tw:text-ink!">
                                                {t(shortcut)}
                                            </kbd>
                                        </td>
                                    </tr>
                                ))}
                                {section === "game" &&
                                    Array.from({ length: 10 }, (_, index) => (
                                        <tr key={index}>
                                            <th
                                                scope="row"
                                                className="tw:font-medium"
                                            >
                                                {t("speakPlayerInfo", {
                                                    player: index + 1,
                                                })}
                                            </th>
                                            <td>
                                                <kbd className="tw:rounded-control! tw:bg-surface-raised! tw:text-ink!">
                                                    {t(
                                                        "speakPlayerInfoShortcut",
                                                        {
                                                            player:
                                                                (index + 1) %
                                                                10,
                                                        },
                                                    )}
                                                </kbd>
                                            </td>
                                        </tr>
                                    ))}
                            </tbody>
                        ))}
                    </table>
                </div>
            )}
        </Dialog>
    )
}
