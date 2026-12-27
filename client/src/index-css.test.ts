import { describe, expect, it } from "vitest"
import stylesheet from "./index.css?raw"

function hexToRgb(hex: string) {
    const value = Number.parseInt(hex.slice(1), 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function relativeLuminance(hex: string) {
    const channels = hexToRgb(hex).map((channel) => {
        const normalized = channel / 255
        return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4
    })
    return (
        0.2126 * channels[0] +
        0.7152 * channels[1] +
        0.0722 * channels[2]
    )
}

function contrast(foreground: string, background: string) {
    const lighter = Math.max(
        relativeLuminance(foreground),
        relativeLuminance(background),
    )
    const darker = Math.min(
        relativeLuminance(foreground),
        relativeLuminance(background),
    )
    return (lighter + 0.05) / (darker + 0.05)
}

function lightThemeToken(name: string) {
    const lightTheme = stylesheet.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? ""
    return lightTheme.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1]
}

describe("light theme accessibility tokens", () => {
    it("keeps coral text and focus indicators at WCAG contrast", () => {
        const canvas = lightThemeToken("--hitster-canvas")!
        const surface = lightThemeToken("--hitster-surface")!
        const coral = lightThemeToken("--hitster-coral")!
        const focus = lightThemeToken("--hitster-gold")!

        expect(contrast(coral, surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(coral, canvas)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(focus, surface)).toBeGreaterThanOrEqual(3)
        expect(contrast(focus, canvas)).toBeGreaterThanOrEqual(3)
        expect(stylesheet).toContain("color: var(--hitster-coral)")
        expect(stylesheet).toContain(
            "outline: 3px solid var(--hitster-gold)",
        )
    })
})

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
