import { expect, it } from "vitest"

it("uses no Bootstrap imports or controls in the game room and its owned dialogs", () => {
    const files = import.meta.glob(
        ["../game.page.tsx", "./*.tsx", "./*.css", "!./*.test.tsx"],
        { eager: true, query: "?raw", import: "default" },
    )
    for (const [file, source] of Object.entries(files)) {
        expect(source, file).not.toMatch(
            /react-bootstrap|--bs-|\b(?:btn(?:-close|-group|-primary)?|form-check-input|form-control|visually-hidden|spinner-border)\b/,
        )
    }
})
