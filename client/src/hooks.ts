import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router"

export const useRevalidate = () => {
    const navigate = useNavigate()
    return useCallback(
        function revalidate() {
            navigate(".", { replace: true })
        },
        [navigate],
    )
}

interface IntervalOptions {
    enabled?: boolean
    interval?: number
}

export const useRevalidateOnInterval = ({
    enabled = false,
    interval = 1000,
}: IntervalOptions) => {
    const revalidate = useRevalidate()
    useEffect(
        function revalidateOnInterval() {
            if (!enabled) return
            const intervalId = setInterval(revalidate, interval)
            return () => clearInterval(intervalId)
        },
        [enabled, interval, revalidate],
    )
}

const visibleOverlaySelector =
    '[data-ui-overlay], .modal[aria-modal="true"], .modal.show, .modal.showing, .offcanvas.show, .offcanvas.showing, .offcanvas.hiding'

const hasVisibleOverlay = (ignoredSelector?: string): boolean =>
    Array.from(
        document.querySelectorAll<HTMLElement>(visibleOverlaySelector),
    ).some(
        (overlay) =>
            !ignoredSelector ||
            (!overlay.matches(ignoredSelector) &&
                overlay.querySelector(ignoredSelector) === null),
    )

export const useModalShown = (ignoredSelector?: string): boolean => {
    const [shown, setShown] = useState(() => hasVisibleOverlay(ignoredSelector))

    useEffect(() => {
        const update = () => setShown(hasVisibleOverlay(ignoredSelector))
        const observer = new MutationObserver(update)

        update()
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class", "aria-modal"],
            childList: true,
            subtree: true,
        })

        return () => observer.disconnect()
    }, [ignoredSelector])

    return shown
}
