import Button from "react-bootstrap/Button"
import Modal from "react-bootstrap/Modal"
import Table from "react-bootstrap/Table"
import { useTranslation } from "react-i18next"
import { useContext } from "../../context"
import type { Game, Player } from "../../entities"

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
        <Modal
            show={show}
            onHide={onHide}
            className="game-end-screen"
            aria-labelledby="game-end-title"
        >
            <Modal.Header closeButton closeLabel={t("close")}>
                <Modal.Title id="game-end-title">{t("gameEnded")}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <h2 className="h4">
                    {winner?.id === user?.id
                        ? t("youWin")
                        : winner !== null
                          ? t("otherWins", { player: winner.name })
                          : t("nooneWins")}
                </h2>
                <p>{t("finalScore")}</p>
                <Table responsive>
                    <thead>
                        <tr>
                            <th>{t("player", { count: 1 })}</th>
                            <th>{t("token", { count: 2 })}</th>
                            <th>{t("hit", { count: 2 })}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {game.players.map((p) => (
                            <tr key={`player-${p.id}`}>
                                <td>{p.name}</td>
                                <td>{p.tokens}</td>
                                <td>{p.hits.length}</td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
                {rematchError && (
                    <p role="alert" className="text-danger text-break mb-0">
                        {rematchError}
                    </p>
                )}
            </Modal.Body>
            {(onPlayAgain || rematchPending || reconnecting) && (
                <Modal.Footer>
                    <span role="status" className="me-auto">
                        {reconnecting
                            ? t("gameReconnecting")
                            : rematchPending
                              ? t("startingGame")
                              : ""}
                    </span>
                    {onPlayAgain && (
                        <Button
                            type="button"
                            onClick={onPlayAgain}
                            disabled={rematchPending || reconnecting}
                        >
                            {t("playAgain")}
                        </Button>
                    )}
                </Modal.Footer>
            )}
        </Modal>
    )
}
