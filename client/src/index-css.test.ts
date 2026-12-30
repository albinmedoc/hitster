import { describe, expect, it } from "vitest"
import foundation from "./foundation.css?raw"
import stylesheet from "./index.css?raw"

function luminance(hex: string) {
    const [red, green, blue] = hex
        .slice(1)
        .match(/.{2}/g)!
        .map((pair) => {
            const channel = Number.parseInt(pair, 16) / 255
            return channel <= 0.04045
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4
        })
    return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrast(a: string, b: string) {
    const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (lighter + 0.05) / (darker + 0.05)
}

describe("application base styles", () => {
    it.each([":root", ':root[data-theme="dark"]'])(
        "uses accessible theme roles for the canvas and fallback focus on %s",
        (selector) => {
            expect(stylesheet).toMatch(
                /body\s*\{[^}]*background: var\(--ui-canvas\);[^}]*color: var\(--ui-ink\);/,
            )
            const focus =
                stylesheet.match(/:focus-visible\s*\{([^}]+)\}/)?.[1] ?? ""
            const rings = [...focus.matchAll(/var\((--ui-[\w-]+)\)/g)].map(
                ([, name]) => name,
            )
            const block = foundation.split(`${selector} {`)[1].split("}")[0]
            const hex = (name: string) =>
                block.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))![1]
            expect(new Set(rings).size).toBeGreaterThanOrEqual(2)
            for (const surface of [
                "--ui-canvas",
                "--ui-surface",
                "--ui-surface-raised",
            ]) {
                expect(
                    Math.max(
                        ...rings.map((ring) =>
                            contrast(hex(ring), hex(surface)),
                        ),
                    ),
                ).toBeGreaterThanOrEqual(3)
            }
        },
    )

    it("does not force a global width or mask page overflow", () => {
        expect(stylesheet).not.toMatch(
            /min-width:\s*320px|overflow(?:-x)?:\s*(?:hidden|clip)/,
        )
    })

    it("lowers notifications behind active overlays and keeps narrow toasts between the insets", () => {
        expect(stylesheet).toMatch(
            /body:has\(\[data-ui-overlay\]\) \.Toastify__toast-container\s*\{\s*z-index: 1049;/,
        )
        expect(stylesheet).toMatch(
            /@media \(max-width: 480px\)\s*\{[\s\S]*?\.Toastify__toast-container--top-right\s*\{[^}]*right: env\(safe-area-inset-right, 0px\);[^}]*width: auto;/,
        )
    })
})
