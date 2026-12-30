import { describe, expect, it } from "vitest"
import compiled from "./foundation.css?inline"
import source from "./foundation.css?raw"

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
    const values = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (values[0] + 0.05) / (values[1] + 0.05)
}

describe("Tailwind migration CSS", () => {
    it("compiles Tailwind Preflight into the base layer", () => {
        expect(compiled).toContain("tailwindcss v4.3.5")
        expect(compiled).not.toContain("@theme")
        expect(compiled).toMatch(
            /@layer base\s*\{[\s\S]*?::file-selector-button\s*\{\s*box-sizing: border-box/,
        )
        expect(compiled).not.toContain('@import "tailwindcss/')
    })

    it.each([":root", ':root[data-theme="dark"]'])(
        "keeps contrast on %s",
        (selector) => {
            const block = source.split(`${selector} {`)[1].split("}")[0]
            const pairs = Object.fromEntries(
                [...block.matchAll(/--ui-([\w-]+):\s*(#[\da-f]{6});/g)].map(
                    ([, name, hex]) => [name, hex],
                ),
            )
            for (const surface of ["canvas", "surface", "surface-raised"]) {
                for (const color of ["ink", "muted", "danger"]) {
                    expect(
                        contrast(pairs[color], pairs[surface]),
                        `${color} on ${surface}`,
                    ).toBeGreaterThanOrEqual(4.5)
                }
                for (const color of ["control", "focus"]) {
                    expect(
                        contrast(pairs[color], pairs[surface]),
                        `${color} on ${surface}`,
                    ).toBeGreaterThanOrEqual(3)
                }
            }
            for (const color of [
                "accent",
                "accent-hover",
                "danger-solid",
                "danger-hover",
            ]) {
                const ink = color.startsWith("accent")
                    ? "on-accent"
                    : "on-danger"
                expect(
                    contrast(pairs[ink], pairs[color]),
                    `${ink} on ${color}`,
                ).toBeGreaterThanOrEqual(4.5)
            }
        },
    )
})
