import { act, cleanup, render } from "@testing-library/react"
import { useLocalStorage } from "@uidotdev/usehooks"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useAppTheme, useThemePreference } from "./theme"

function LayoutTheme() {
    useAppTheme()
    return null
}

function SettingsTheme() {
    const [theme, setTheme] = useThemePreference()
    return <button onClick={() => setTheme("system")}>{theme}</button>
}

function LegacySettingsTheme() {
    const [, setTheme] = useLocalStorage("colorScheme", "auto")
    return <button onClick={() => setTheme("dark")}>Prefer dark</button>
}

function mockSystemTheme(dark: boolean) {
    const media = new EventTarget()
    const add = vi.spyOn(media, "addEventListener")
    const remove = vi.spyOn(media, "removeEventListener")
    const query = Object.assign(media, {
        matches: dark,
    }) as unknown as MediaQueryList
    window.matchMedia = vi.fn(() => query)
    return {
        add,
        remove,
        change(matches: boolean) {
            Object.assign(media, { matches })
            act(() => media.dispatchEvent(new Event("change")))
        },
    }
}

const originalMatchMedia = window.matchMedia

afterEach(() => {
    cleanup()
    localStorage.clear()
    window.matchMedia = originalMatchMedia
    delete document.documentElement.dataset.theme
    delete document.documentElement.dataset.bsTheme
})

describe("application theme", () => {
    it("follows live changes to the system appearance", () => {
        const media = mockSystemTheme(true)
        render(<LayoutTheme />)
        expect(document.documentElement).toHaveAttribute("data-theme", "dark")
        expect(document.documentElement).toHaveAttribute(
            "data-bs-theme",
            "dark",
        )
        media.change(false)
        expect(document.documentElement).toHaveAttribute("data-theme", "light")
    })

    it("retains explicit preferences and shares the legacy preference with settings", () => {
        const media = mockSystemTheme(false)
        localStorage.setItem("colorScheme", JSON.stringify("dark"))
        const view = render(
            <>
                <LayoutTheme />
                <SettingsTheme />
            </>,
        )
        media.change(false)
        expect(document.documentElement).toHaveAttribute("data-theme", "dark")
        act(() => view.getByRole("button", { name: "dark" }).click())
        expect(localStorage.getItem("colorScheme")).toBe(JSON.stringify("auto"))
        expect(document.documentElement).toHaveAttribute("data-theme", "light")
    })

    it("defaults invalid persisted values to system and cleans up the media listener", () => {
        localStorage.setItem("colorScheme", JSON.stringify("unknown"))
        const media = mockSystemTheme(true)
        const view = render(<LayoutTheme />)
        expect(document.documentElement).toHaveAttribute("data-theme", "dark")
        const listener = media.add.mock.calls[0][1]
        view.unmount()
        expect(media.remove).toHaveBeenCalledWith("change", listener)
    })

    it("ignores malformed JSON without preventing rendering", () => {
        localStorage.setItem("colorScheme", "not JSON")
        mockSystemTheme(false)
        render(<LayoutTheme />)
        expect(document.documentElement).toHaveAttribute("data-theme", "light")
    })

    it("reflects updates from the existing settings dialog's storage hook", () => {
        mockSystemTheme(false)
        const view = render(
            <>
                <LayoutTheme />
                <LegacySettingsTheme />
            </>,
        )
        act(() => view.getByRole("button", { name: "Prefer dark" }).click())
        expect(document.documentElement).toHaveAttribute("data-theme", "dark")
    })
})
