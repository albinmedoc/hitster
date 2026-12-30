import { HelmetProvider } from "@dr.pogodin/react-helmet"
import { render, screen } from "@testing-library/react"
import type { FormHTMLAttributes } from "react"
import { MemoryRouter } from "react-router"
import { afterEach, describe, expect, it, vi } from "vitest"
import browserSource from "./browser.page.tsx?raw"
import createHitSource from "./create-hit.page.tsx?raw"
import ErrorPage from "./error-page"
import errorPageSource from "./error-page.tsx?raw"
import hitSource from "./hit.page.tsx?raw"
import Login from "./login.page"
import loginSource from "./login.page.tsx?raw"

const routeError = vi.hoisted(() => ({
    current: undefined as unknown,
}))

vi.mock("react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react-router")>()),
    Form: ({ children, ...props }: FormHTMLAttributes<HTMLFormElement>) => (
        <form {...props}>{children}</form>
    ),
    useActionData: () => undefined,
    useRouteError: () => routeError.current,
}))

afterEach(() => {
    vi.restoreAllMocks()
})

describe("supporting page semantic wrappers", () => {
    const supportingRoutes = {
        Browser: browserSource,
        Hit: hitSource,
        CreateHit: createHitSource,
        Login: loginSource,
        ErrorPage: errorPageSource,
    }

    it.each(Object.entries(supportingRoutes))(
        "%s leaves the main landmark to the layout",
        (_, source) => {
            expect(source).not.toMatch(/<main\b/)
        },
    )

    it("keeps Login inside the layout main without nesting another main", () => {
        const { container } = render(
            <HelmetProvider>
                <MemoryRouter>
                    <main id="main-content">
                        <Login />
                    </main>
                </MemoryRouter>
            </HelmetProvider>,
        )

        expect(
            screen.getByRole("heading", { name: "Administrator login" }),
        ).toBeInTheDocument()

        const submit = screen.getByRole("button", {
            name: "Administrator login",
        })
        expect(submit).toBeDisabled()
        const username = screen.getByRole("textbox", { name: "Username" })
        const password = screen.getByLabelText("Password")
        expect(username).toHaveAttribute("autocomplete", "username")
        expect(password).toHaveAttribute("autocomplete", "current-password")
        expect(username).toHaveAttribute("name", "username")
        expect(password).toHaveAttribute("name", "password")
        expect(submit.closest("form")).toHaveAttribute("method", "post")
        expect(container.querySelectorAll("main")).toHaveLength(1)
    })

    it("keeps ErrorPage valid when rendered inside the layout main", () => {
        routeError.current = {
            status: 500,
            statusText: "Server failure",
            data: null,
            internal: false,
        }
        vi.spyOn(console, "error").mockImplementation(() => undefined)

        const { container } = render(
            <main id="main-content">
                <ErrorPage />
            </main>,
        )

        expect(
            screen.getByRole("heading", { name: "Error" }),
        ).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent("Server failure")
        expect(container.querySelectorAll("main")).toHaveLength(1)
    })

    it("keeps ErrorPage meaningful as a standalone route error element", () => {
        routeError.current = {
            status: 404,
            statusText: "Not found",
            data: null,
            internal: false,
        }
        vi.spyOn(console, "error").mockImplementation(() => undefined)

        const { container } = render(<ErrorPage />)

        expect(
            screen.getByRole("heading", { name: "Error" }),
        ).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent("Not found")
        expect(container.querySelectorAll("main")).toHaveLength(0)
    })

    it("announces a generic error without leaking non-route exception details", () => {
        routeError.current = new Error("private fixture")
        vi.spyOn(console, "error").mockImplementation(() => undefined)
        render(<ErrorPage />)
        expect(
            screen.getByRole("heading", { name: "Error" }),
        ).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent("Error")
        expect(screen.queryByText("private fixture")).not.toBeInTheDocument()
    })
})
