import { useLayoutEffect, useSyncExternalStore } from "react"

export type ThemePreference = "system" | "light" | "dark"
type ResolvedTheme = Exclude<ThemePreference, "system">

const storageKey = "colorScheme"
const systemQuery = "(prefers-color-scheme: dark)"
let transientPreference: ThemePreference | undefined

function getPreference(): ThemePreference {
    if (transientPreference) return transientPreference
    try {
        const value: unknown = JSON.parse(
            localStorage.getItem(storageKey) ?? "null",
        )
        if (value === "light" || value === "dark") return value
    } catch {
        // Missing or inaccessible storage should not prevent rendering.
    }
    return "system"
}

function subscribeToPreference(update: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key === storageKey || event.key === null) update()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
}

function setPreference(preference: ThemePreference) {
    // Keep Settings and previously saved preferences compatible during migration.
    const newValue = JSON.stringify(
        preference === "system" ? "auto" : preference,
    )
    try {
        localStorage.setItem(storageKey, newValue)
        transientPreference = undefined
    } catch {
        transientPreference = preference
    }
    window.dispatchEvent(
        new StorageEvent("storage", { key: storageKey, newValue }),
    )
}

export function useThemePreference() {
    const preference = useSyncExternalStore(
        subscribeToPreference,
        getPreference,
    )
    return [preference, setPreference] as const
}

function subscribeToSystemTheme(update: () => void) {
    const media = window.matchMedia(systemQuery)
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
}

function getSystemTheme(): ResolvedTheme {
    return window.matchMedia(systemQuery).matches ? "dark" : "light"
}

// Mount once in Layout; settings only need useThemePreference().
export function useAppTheme(): ResolvedTheme {
    const [preference] = useThemePreference()
    const systemTheme = useSyncExternalStore(
        subscribeToSystemTheme,
        getSystemTheme,
    )
    const theme = preference === "system" ? systemTheme : preference
    useLayoutEffect(() => {
        document.documentElement.dataset.theme = theme
        // Remove after the final Bootstrap stylesheet and selectors are gone.
        document.documentElement.dataset.bsTheme = theme
    }, [theme])
    return theme
}
