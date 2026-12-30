import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { useModalShown } from "./hooks"

afterEach(() => {
    document.body.replaceChildren()
})

function overlay(kind: "dialog" | "drawer") {
    const panel = document.createElement("div")
    panel.dataset.uiOverlay = kind
    return panel
}

describe("useModalShown", () => {
    it.each(["dialog", "drawer"] as const)(
        "reports a mounted %s before the first effect",
        (kind) => {
            document.body.append(overlay(kind))
            const { result } = renderHook(() => useModalShown())
            expect(result.current).toBe(true)
        },
    )

    it("updates on overlay mount, marker change and unmount", async () => {
        const panel = overlay("drawer")
        const { result } = renderHook(() => useModalShown())
        expect(result.current).toBe(false)
        act(() => document.body.append(panel))
        await waitFor(() => expect(result.current).toBe(true))
        act(() => panel.removeAttribute("data-ui-overlay"))
        await waitFor(() => expect(result.current).toBe(false))
        act(() => panel.setAttribute("data-ui-overlay", "dialog"))
        await waitFor(() => expect(result.current).toBe(true))
        act(() => panel.remove())
        await waitFor(() => expect(result.current).toBe(false))
    })

    it("ignores legacy class names without an overlay marker", () => {
        document.body.innerHTML =
            '<div class="modal show" aria-modal="true"></div><div class="offcanvas hiding"></div>'
        const { result } = renderHook(() => useModalShown())
        expect(result.current).toBe(false)
    })

    it("exempts the owning panel, but still suppresses shortcuts behind another overlay", async () => {
        const owner = overlay("dialog")
        owner.className = "shortcut-owner"
        document.body.append(owner)
        const { result } = renderHook(() => useModalShown(".shortcut-owner"))
        expect(result.current).toBe(false)
        const other = overlay("drawer")
        act(() => document.body.append(other))
        await waitFor(() => expect(result.current).toBe(true))
        act(() => other.remove())
        await waitFor(() => expect(result.current).toBe(false))
    })
})
