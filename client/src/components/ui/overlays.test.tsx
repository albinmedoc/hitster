import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { StrictMode, useRef, useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { useModalShown } from "../../hooks"
import { Dialog, Drawer } from "./overlays"

function OverlayStatus() {
    const shown = useModalShown()
    const blocking = useModalShown(".shortcut-owner")
    return <output data-testid="status">{`${shown}/${blocking}`}</output>
}

describe("Tailwind overlays", () => {
    it("focuses the requested field once and restores the opener before onExit", async () => {
        const onOpen = vi.fn()
        const onExit = vi.fn(() =>
            expect(screen.getByText("Open room")).toHaveFocus(),
        )
        function Example() {
            const [open, setOpen] = useState(false)
            const field = useRef<HTMLInputElement>(null)
            return (
                <>
                    <button onClick={() => setOpen(true)}>Open room</button>
                    <Dialog
                        open={open}
                        title="Create room"
                        closeLabel="Close"
                        onClose={() => setOpen(false)}
                        onOpen={() => {
                            onOpen()
                            field.current?.focus()
                        }}
                        onExit={onExit}
                    >
                        <input ref={field} aria-label="Display name" />
                    </Dialog>
                </>
            )
        }
        const user = userEvent.setup()
        render(
            <StrictMode>
                <Example />
            </StrictMode>,
        )
        await user.click(screen.getByRole("button", { name: "Open room" }))
        expect(
            screen.getByRole("dialog", { name: "Create room" }),
        ).toHaveAttribute("aria-modal", "true")
        expect(
            screen.getByRole("textbox", { name: "Display name" }),
        ).toHaveFocus()
        expect(onOpen).toHaveBeenCalledTimes(1)
        await user.keyboard("{Escape}")
        await waitFor(() => expect(onExit).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("contains Tab navigation and registers shortcut ownership", async () => {
        render(
            <>
                <OverlayStatus />
                <button>Outside</button>
                <Drawer
                    open
                    title="App menu"
                    description="Navigation links"
                    side="left"
                    onClose={vi.fn()}
                    className="shortcut-owner"
                >
                    <button>First</button>
                    <button>Last</button>
                </Drawer>
            </>,
        )
        expect(
            screen.getByRole("dialog", { name: "App menu" }),
        ).toHaveAccessibleDescription("Navigation links")
        const user = userEvent.setup()
        expect(screen.getByRole("button", { name: "First" })).toHaveFocus()
        await user.tab({ shift: true })
        expect(screen.getByRole("button", { name: "Last" })).toHaveFocus()
        await user.tab()
        expect(screen.getByRole("button", { name: "First" })).toHaveFocus()
        expect(screen.getByTestId("status")).toHaveTextContent("true/false")
    })

    it("requests dismissal from its backdrop but can independently disable it and Escape", async () => {
        const close = vi.fn()
        const props = {
            open: true,
            title: "Edit hit",
            closeLabel: "Dismiss",
            onClose: close,
        }
        const view = render(<Dialog {...props} />)
        const backdrop = document.querySelector("[data-ui-backdrop]")!
        const user = userEvent.setup()
        await user.click(backdrop)
        expect(close).toHaveBeenCalledTimes(1)
        view.rerender(
            <Dialog
                {...props}
                dismissOnBackdrop={false}
                dismissOnEscape={false}
            />,
        )
        await user.click(backdrop)
        fireEvent.keyDown(document.activeElement!, { key: "Escape" })
        expect(close).toHaveBeenCalledTimes(1)
        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
        expect(close).toHaveBeenCalledTimes(2)
    })

    it("supports caller-owned restoration when conditionally unmounted", async () => {
        const exit = vi.fn()
        const user = userEvent.setup()
        function Example() {
            const [open, setOpen] = useState(false)
            const fallback = useRef<HTMLButtonElement>(null)
            return (
                <>
                    <button onClick={() => setOpen(true)}>Players</button>
                    <button ref={fallback}>Fallback</button>
                    {open && (
                        <Dialog
                            open
                            title="Roster"
                            closeLabel="Close"
                            onClose={() => setOpen(false)}
                            restoreFocus={false}
                            onExit={() => {
                                expect(document.activeElement).toBe(
                                    document.body,
                                )
                                fallback.current?.focus()
                                exit()
                            }}
                        />
                    )}
                </>
            )
        }
        render(<Example />)
        await user.click(screen.getByRole("button", { name: "Players" }))
        await user.keyboard("{Escape}")
        await waitFor(() => expect(exit).toHaveBeenCalledTimes(1))
        expect(screen.getByRole("button", { name: "Fallback" })).toHaveFocus()
    })
})
