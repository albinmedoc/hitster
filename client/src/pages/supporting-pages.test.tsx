import { HelmetProvider } from "@dr.pogodin/react-helmet"
import { render, screen } from "@testing-library/react"
import type { FormHTMLAttributes } from "react"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"
import Login from "./login.page"

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    Form: ({ children, ...props }: FormHTMLAttributes<HTMLFormElement>) => (
        <form {...props}>{children}</form>
    ),
    useActionData: () => undefined,
}))

describe("supporting form pages", () => {
    it("places login in the responsive page and form shells", () => {
        const { container } = render(
            <HelmetProvider>
                <MemoryRouter>
                    <Login />
                </MemoryRouter>
            </HelmetProvider>,
        )

        expect(
            screen.getByRole("heading", { name: "Login" }),
        ).toBeInTheDocument()
        expect(container.querySelector(".support-page")).toBeInTheDocument()
        expect(container.querySelector(".form-shell")).toContainElement(
            screen.getByRole("button", { name: "Login" }),
        )
    })
})
