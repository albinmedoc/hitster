import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import i18n from "i18next"
import { afterEach, describe, expect, it } from "vitest"
import "./i18n"
import SettingsModal from "./modals/settings"

afterEach(async () => {
    await i18n.changeLanguage("en")
    localStorage.removeItem("i18nextLng")
})

describe("Swedish localization", () => {
    it("switches to Swedish from settings and remembers the selection", async () => {
        await i18n.changeLanguage("en")
        render(<SettingsModal show onHide={() => undefined} />)

        fireEvent.click(screen.getByRole("radio", { name: /svenska/i }))

        await screen.findByText("Inställningar")
        expect(screen.getByRole("button", { name: "Stäng" })).toBeVisible()
        expect(localStorage.getItem("i18nextLng")).toBe("sv")
    })

    it("uses Swedish for a Swedish regional browser locale", async () => {
        await i18n.changeLanguage("sv-SE")

        await waitFor(() => expect(i18n.resolvedLanguage).toBe("sv"))
        expect(i18n.t("roundStatusGuessing", { player: "Albin" })).toBe(
            "Albin placerar den hemliga låten",
        )
        expect(i18n.t("hit", { count: 1 })).toBe("Låt")
        expect(i18n.t("hit", { count: 2 })).toBe("Låtar")
    })

    it("preserves every translation key, interpolation value, and rich-text tag", () => {
        const english = i18n.getResourceBundle("en", "translation")
        const german = i18n.getResourceBundle("de", "translation")
        const swedish = i18n.getResourceBundle("sv", "translation")
        const keys = Object.keys(english).sort()

        expect(Object.keys(german).sort()).toEqual(keys)
        expect(swedish).toBeDefined()
        expect(Object.keys(swedish).sort()).toEqual(keys)

        const markers = (text: string) =>
            (text.match(/{{[^}]+}}|<\/?(?:\d+|ul|ol|li)>/g) ?? []).sort()
        for (const key of keys) {
            expect(swedish[key], key).toEqual(expect.any(String))
            expect(swedish[key].trim(), key).not.toBe("")
            expect(markers(swedish[key]), key).toEqual(markers(english[key]))
        }
    })
})
