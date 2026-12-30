import { describe, expect, it } from "vitest"
import template from "../index.html?raw"
import lock from "../package-lock.json?raw"
import manifest from "../package.json?raw"

const production = import.meta.glob<string>(
    [
        "./**/*.{ts,tsx,js,jsx,css,scss}",
        "../*.{js,cjs,mjs,ts,css}",
        "!./**/*.test.*",
        "!./test/**",
    ],
    { eager: true, query: "?raw", import: "default" },
)

const packageName = "(?:@types/)?(?:react-router-|react-)?bootstrap"
const packageEntry = new RegExp(
    `(?:"${packageName}"\\s*:|node_modules/${packageName}(?:"|/)|/${packageName}/-/|npm:${packageName}@)`,
    "g",
)
const moduleReference = new RegExp(
    `(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)["']${packageName}(?:/|["'])`,
)
const assetName = "\\bbootstrap(?:@|/|(?:\\.min)?\\.(?:css|js)\\b)"
const stylesheetImport = new RegExp(`@import\\s+[^;]*${assetName}`)
const linkedBootstrap = new RegExp(
    `(?:href|src)\\s*=\\s*["'][^"']*${assetName}`,
)
const themeCoupling = /\bdata-bs-[\w-]+|\bdataset\.bs[A-Z]\w*|--bs-[\w-]+/
const legacyClass = [
    "btn(?:-[\\w-]+)?",
    "form-(?:check|control|label|select)(?:-[\\w-]+)?",
    "(?:offcanvas|nav-link|modal(?:-body|-backdrop|-content|-dialog|-header|-footer|-open)?|spinner-border|visually-hidden)",
    "(?:container(?:-fluid)?|row|col(?:-(?:(?:sm|md|lg|xl|xxl)(?:-\\d+)?|\\d+))?)",
    "(?:d-(?:(?:sm|md|lg|xl|xxl)-)?(?:none|block|inline(?:-block|-flex)?|flex|grid)|[mp][tbsexy]?-(?:[0-5]|auto)|gap-[0-5])",
].join("|")
const legacySelector = new RegExp(`\\.(?:${legacyClass})(?![\\w-])`)
const legacyTransition =
    /\.(?:modal|offcanvas)(?:\[(?:aria-modal|data-bs-)|\.(?:show\b|showing\b|hiding\b))/
const legacyMarkup = new RegExp(
    `(?:class(?:Name)?\\s*=|classNames?\\()\\s*(?:\\{\\s*)?["'\x60][^"'\x60]*?(?<![^\\s"'\x60])(?:${legacyClass})(?=[\\s"'\x60])`,
)

function liveSource(source: string) {
    return source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm, "")
}

function legacyUsage(path: string, text: string) {
    const source = liveSource(text)
    return [
        (moduleReference.test(source) ||
            stylesheetImport.test(source) ||
            linkedBootstrap.test(source)) &&
            "module or asset import",
        themeCoupling.test(source) && "Bootstrap data attribute or property",
        ((/\.(?:s?css)$/.test(path) && legacySelector.test(source)) ||
            legacyTransition.test(source)) &&
            "legacy selector",
        legacyMarkup.test(source) && "legacy class",
    ].filter(Boolean)
}

describe("Bootstrap removal", () => {
    it("keeps Bootstrap packages out of the manifest and lockfile", () => {
        expect(manifest.match(packageEntry)).toBeNull()
        expect(lock.match(packageEntry)).toBeNull()
    })

    it("keeps Bootstrap imports, theme hooks and class consumers out of production", () => {
        const offenders = Object.entries({
            ...production,
            "../index.html": template,
        }).flatMap(([path, text]) => {
            const reasons = legacyUsage(path, text)
            return reasons.length ? [`${path}: ${reasons.join(", ")}`] : []
        })
        expect(offenders).toEqual([])
    })

    it.each([
        ["fixture.tsx", `import "bootstrap/dist/css/bootstrap.min.css"`],
        ["fixture.tsx", `const module = await import('react-bootstrap')`],
        ["fixture.tsx", `<button className="btn btn-primary" />`],
        ["fixture.tsx", `<div className="tw:flex mb-3" />`],
        ["fixture.ts", `root.dataset.bsTheme = 'dark'`],
        ["fixture.ts", `document.querySelector('.offcanvas.hiding')`],
        ["fixture.css", `.players-modal .btn-close { padding: 0 }`],
        [
            "fixture.css",
            `@import url('https://cdn.example/bootstrap@5/dist/css/bootstrap.min.css')`,
        ],
    ])("detects a live Bootstrap reference in %s: %s", (path, source) => {
        expect(legacyUsage(path, source)).not.toEqual([])
    })

    it("allows local overlay markers and migration history", () => {
        expect(
            legacyUsage(
                "fixture.css",
                `/* Removed .offcanvas and --bs-primary. */\n.players-modal[data-ui-overlay] .form-shell { color: var(--ui-ink) }`,
            ),
        ).toEqual([])
        expect(
            legacyUsage(
                "fixture.tsx",
                `// import 'bootstrap/dist/css/bootstrap.min.css'\n<Panel data-ui-overlay="drawer" className="form-shell tw:mb-3" />`,
            ),
        ).toEqual([])
    })
})
