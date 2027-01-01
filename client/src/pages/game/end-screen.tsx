import { useTranslation } from "react-i18next"
import { Button } from "../../components/ui/controls"
import { Dialog } from "../../components/ui/overlays"
import { useContext } from "../../context"
import { GameMode, type Game, type Player } from "../../entities"

export default function GameEndScreen({
    game,
    show,
    onHide,
    onPlayAgain,
    rematchPending,
    rematchError,
    reconnecting,
    winner,
}: {
    game: Game
    show: boolean
    onHide: () => void
    onPlayAgain?: () => void
    rematchPending: boolean
    rematchError: string | null
    reconnecting: boolean
    winner: Player | null
}) {
    const { t } = useTranslation()
    const { user } = useContext()

    return (
        <Dialog
            open={show}
            onClose={onHide}
            className="game-end-screen"
            title={t("gameEnded")}
            closeLabel={t("close")}
            footer={
                onPlayAgain || rematchPending || reconnecting ? (
                    <>
                        <span
                            role="status"
                            className="tw:me-auto tw:self-center tw:text-sm tw:text-muted"
                        >
                            {reconnecting
                                ? t("gameReconnecting")
                                : rematchPending
                                  ? t("startingGame")
                                  : ""}
                        </span>
                        {onPlayAgain && (
                            <Button
                                onClick={onPlayAgain}
                                disabled={rematchPending || reconnecting}
                            >
                                {t("playAgain")}
                            </Button>
                        )}
                    </>
                ) : undefined
            }
        >
            <h3 className="tw:mb-3! tw:text-lg! tw:font-semibold tw:wrap-anywhere">
                {winner?.id === user?.id
                    ? t("youWin")
                    : winner !== null
                      ? t("otherWins", { player: winner.name })
                      : t("nooneWins")}
            </h3>
            {game.mode === GameMode.Solo && game.hit && (
                <p className="tw:wrap-anywhere">
                    {t("soloFinalTrack", {
                        title: game.hit.title,
                        artist: game.hit.artist,
                        year: game.hit.year,
                    })}
                </p>
            )}
            <div className="tw:overflow-x-auto tw:rounded-control tw:border tw:border-solid tw:border-line">
                <table className="tw:w-full tw:text-start tw:text-sm tw:[&_th]:px-3 tw:[&_td]:px-3 tw:[&_th]:py-2 tw:[&_td]:py-2 tw:[&_th]:wrap-anywhere">
                    <caption className="tw:caption-top! tw:px-3 tw:py-2! tw:font-semibold tw:text-muted!">
                        {t("finalScore")}
                    </caption>
                    <thead className="tw:bg-surface-raised">
                        <tr>
                            <th scope="col">{t("player", { count: 1 })}</th>
                            <th scope="col">{t("token", { count: 2 })}</th>
                            <th scope="col">{t("hit", { count: 2 })}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {game.players.map((p) => (
                            <tr
                                key={p.id}
                                className="tw:border-0 tw:border-t tw:border-solid tw:border-line"
                            >
                                <td className="tw:wrap-anywhere">{p.name}</td>
                                <td className="tw:tabular-nums">{p.tokens}</td>
                                <td className="tw:tabular-nums">
                                    {p.hits.length}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {rematchError && (
                <p
                    role="alert"
                    className="tw:mt-3! tw:mb-0! tw:wrap-anywhere tw:text-danger"
                >
                    {rematchError}
                </p>
            )}
        </Dialog>
    )
}
