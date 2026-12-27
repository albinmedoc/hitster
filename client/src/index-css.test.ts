import { describe, expect, it } from "vitest"
import stylesheet from "./index.css?raw"

describe("modern button style scope", () => {
    it("does not override Bootstrap buttons globally", () => {
        expect(stylesheet).not.toMatch(
            /^\.btn(?:-primary|-outline-primary)?\s*\{/m,
        )
        expect(stylesheet).toContain(".app-navigation .btn")
        expect(stylesheet).toContain(".page-header__actions .btn")
        expect(stylesheet).toContain(".empty-state .btn-outline-primary")
        expect(stylesheet).toContain(".room-card__action.btn-primary")
        expect(stylesheet).toContain(".game-mode-option.btn-outline-primary")
    })
})
