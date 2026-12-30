import { fireEvent, render, screen } from "@testing-library/react"
import { createRef } from "react"
import { describe, expect, it, vi } from "vitest"
import {
    Button,
    Choice,
    Field,
    IconButton,
    Input,
    Select,
    Textarea,
} from "./controls"

describe("Tailwind buttons and form controls", () => {
    it("only submits a surrounding form when requested", () => {
        const submit = vi.fn((event) => event.preventDefault())
        render(
            <form onSubmit={submit}>
                <Button>Cancel</Button>
                <Button type="submit" disabled>
                    Unavailable
                </Button>
                <Button type="submit">Save</Button>
            </form>,
        )
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
        expect(
            screen.getByRole("button", { name: "Unavailable" }),
        ).toBeDisabled()
        fireEvent.click(screen.getByRole("button", { name: "Unavailable" }))
        expect(submit).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole("button", { name: "Save" }))
        expect(submit).toHaveBeenCalledTimes(1)
    })

    it("names icon-only controls and keeps a minimum hit target", () => {
        render(
            <IconButton aria-label="Dismiss">
                <svg aria-hidden="true" />
            </IconButton>,
        )
        expect(screen.getByRole("button", { name: "Dismiss" })).toHaveClass(
            "tw:min-w-target",
            "tw:min-h-target",
            "tw:ui-focus",
        )
    })

    it("associates the label and error with the native input without losing its ref", () => {
        const ref = createRef<HTMLInputElement>()
        render(
            <Field
                label="Room code"
                hint="Ask your host"
                error="Enter four letters"
            >
                {(attributes) => <Input {...attributes} ref={ref} required />}
            </Field>,
        )
        const input = screen.getByRole("textbox", { name: "Room code" })
        expect(ref.current).toBe(input)
        expect(input).toHaveAccessibleDescription(
            "Ask your host Enter four letters",
        )
        expect(input).toBeInvalid()
    })

    it("retains select, textarea and label-driven checkbox semantics", () => {
        const toggle = vi.fn()
        render(
            <>
                <Field label="Mode" id="play-mode">
                    {(attributes) => (
                        <Select {...attributes}>
                            <option>Local</option>
                        </Select>
                    )}
                </Field>
                <Field label="Comment">
                    {(attributes) => <Textarea {...attributes} />}
                </Field>
                <Choice label="Private room" onChange={toggle} />
            </>,
        )
        expect(screen.getByRole("combobox", { name: "Mode" })).toHaveAttribute(
            "id",
            "play-mode",
        )
        expect(
            screen.getByRole("textbox", { name: "Comment" }),
        ).toBeInTheDocument()
        fireEvent.click(screen.getByText("Private room"))
        expect(
            screen.getByRole("checkbox", { name: "Private room" }),
        ).toBeChecked()
        expect(toggle).toHaveBeenCalledTimes(1)
    })
})
