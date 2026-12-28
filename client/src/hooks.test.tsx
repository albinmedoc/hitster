import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { useModalShown } from "./hooks"

afterEach(() => {
    document.body.replaceChildren()
})

describe("useModalShown", () => {
    it("reports an initially visible modal", () => {
        const modal = document.createElement("div")
        modal.className = "modal show"
        document.body.append(modal)

        const { result } = renderHook(() => useModalShown())

        expect(result.current).toBe(true)
    })

    it("updates when a modal opens and is removed", async () => {
        const modal = document.createElement("div")
        modal.className = "modal"
        document.body.append(modal)
        const { result } = renderHook(() => useModalShown())

        expect(result.current).toBe(false)

        act(() => modal.classList.add("show"))
        await waitFor(() => expect(result.current).toBe(true))

        act(() => modal.remove())
        await waitFor(() => expect(result.current).toBe(false))
    })

    it("updates when an offcanvas opens and closes", async () => {
        const offcanvas = document.createElement("div")
        offcanvas.className = "offcanvas"
        document.body.append(offcanvas)
        const { result } = renderHook(() => useModalShown())

        expect(result.current).toBe(false)

        act(() => offcanvas.classList.add("show"))
        await waitFor(() => expect(result.current).toBe(true))

        act(() => offcanvas.classList.remove("show"))
        await waitFor(() => expect(result.current).toBe(false))
    })

    it("keeps Bootstrap modal focus ownership through transitions", async () => {
        const modal = document.createElement("div")
        modal.className = "modal fade"
        document.body.append(modal)
        const { result } = renderHook(() => useModalShown())
        expect(result.current).toBe(false)
        act(() => modal.setAttribute("aria-modal", "true"))
        await waitFor(() => expect(result.current).toBe(true))
        act(() => modal.remove())
        await waitFor(() => expect(result.current).toBe(false))
    })
})
