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
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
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

function composite(foreground: string, background: string, alpha: number) {
    const channels = hexToRgb(foreground).map((channel, index) =>
        Math.round(channel * alpha + hexToRgb(background)[index] * (1 - alpha)),
    )
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
}

function lightThemeToken(name: string) {
    const lightTheme = stylesheet.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? ""
    return lightTheme.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1]
}

function rule(selector: string) {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return (
        stylesheet.match(
            new RegExp(`${escapedSelector}\\s*\\{([\\s\\S]*?)\\}`),
        )?.[1] ?? ""
    )
}

describe("light theme accessibility tokens", () => {
    it("keeps warm badge text readable over its composited tint", () => {
        const warmBadgeRule = rule(".status-badge--warm")
        const textToken = warmBadgeRule.match(/color:\s*var\((--[\w-]+)\)/)?.[1]
        const tint = warmBadgeRule.match(
            /background:\s*color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, transparent\)/,
        )
        const text = lightThemeToken(textToken!)!
        const tintColor = lightThemeToken(tint?.[1] ?? "")!
        const tintAlpha = Number(tint?.[2]) / 100

        expect(textToken).toBeDefined()
        expect(tint).toBeDefined()
        for (const base of [
            lightThemeToken("--hitster-surface")!,
            lightThemeToken("--hitster-canvas")!,
        ]) {
            expect(
                contrast(text, composite(tintColor, base, tintAlpha)),
            ).toBeGreaterThanOrEqual(4.5)
        }
    })

    it("keeps a two-tone focus indicator visible on surfaces and navigation", () => {
        const focusRule = rule(":focus-visible")
        const outlineToken = focusRule.match(
            /outline:\s*\d+px solid var\((--[\w-]+)\)/,
        )?.[1]
        const outerRingToken = focusRule.match(
            /box-shadow:\s*0 0 0 \d+px var\((--[\w-]+)\)/,
        )?.[1]
        const ringTokens = [outlineToken, outerRingToken].filter(
            (token): token is string => token !== undefined,
        )
        const navigationColors = rule(".app-navigation")
            .match(/background:\s*linear-gradient\([^;]+\)/)?.[0]
            .match(/#[0-9a-f]{6}/gi)
        const backgrounds = [
            lightThemeToken("--hitster-surface")!,
            lightThemeToken("--hitster-canvas")!,
            ...(navigationColors ?? []),
        ]

        for (const background of backgrounds) {
            const strongestRingContrast = Math.max(
                ...ringTokens.map((token) =>
                    contrast(lightThemeToken(token)!, background),
                ),
            )
            expect(strongestRingContrast).toBeGreaterThanOrEqual(3)
        }
        expect(navigationColors).toHaveLength(3)
        expect(new Set(ringTokens).size).toBe(2)
    })
})

describe("game room responsive scope", () => {
    it("keeps game room layout and touch targets scoped to the game page", () => {
        expect(stylesheet).toContain(".game-page__overview")
        expect(stylesheet).toContain(".game-actions__buttons .btn")
        expect(stylesheet).toContain(".player-card__actions .btn")
        expect(rule(".game-actions__buttons .btn")).toContain(
            "min-height: 44px",
        )
        expect(rule(".player-card__actions .btn")).toContain("min-height: 44px")
        expect(rule(".game-actions__buttons")).toContain("flex-wrap: wrap")
        expect(rule(".players-modal .btn-close")).toContain("width: 44px")
        expect(rule(".players-modal .btn-close")).toContain("height: 44px")
    })

    it("keeps the active round intrinsically mobile-safe with touch-sized controls", () => {
        expect(stylesheet).toContain(".round-panel")
        expect(stylesheet).toContain(".now-playing")
        expect(stylesheet).toContain(".timeline-scroll")
        expect(stylesheet).toContain(".timeline-slot__target")
        expect(stylesheet).toContain(".round-action-bar")
        expect(rule(".round-panel")).toContain("min-width: 0")
        expect(rule(".now-playing")).toContain("min-width: 0")
        expect(rule(".timeline-scroll")).toContain("overflow-x: auto")
        expect(rule(".timeline-scroll")).toContain("max-width: 100%")
        expect(rule(".timeline-slot")).toContain("position: relative")
        expect(rule(".timeline-slot__target")).toContain("min-height: 48px")
        expect(rule(".round-action-bar .btn")).toContain("min-height: 48px")
    })
})

describe("supporting screen responsive scope", () => {
    it("keeps forms, tables, media, and modal content intrinsically contained", () => {
        expect(rule(".support-page")).toContain("min-width: 0")
        expect(rule(".form-shell")).toContain("max-width: 42rem")
        expect(rule(".responsive-table")).toContain("overflow-x: auto")
        expect(rule(".support-page__media")).toContain("aspect-ratio: 16 / 9")
        expect(rule(".modal-scroll-safe")).toContain("max-height:")
        expect(rule(".welcome-actions .btn")).toContain("min-height: 44px")
        expect(stylesheet).toMatch(
            /@media \(max-width: 35\.999rem\)[\s\S]*?\.modal-scroll-safe/,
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
