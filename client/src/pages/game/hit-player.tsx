import EventManager from "@lomray/event-manager"
import {
    bindKeyCombo,
    BrowserKeyComboEvent,
    unbindKeyCombo,
} from "@rwh/keystrokes"
import { useLocalStorage } from "@uidotdev/usehooks"
import { detect } from "detect-browser"
import { Howl } from "howler"
import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useRef,
    useState,
} from "react"
import Button from "react-bootstrap/Button"
import { useTranslation } from "react-i18next"
import { useEffectEvent } from "use-effect-event"
import type { Hit } from "../../entities"
import { Events, Sfx } from "../../events"
import { useModalShown } from "../../hooks"

const PLAYBACK_START_TIMEOUT = 15_000

type PlaybackStatus = "ready" | "loading" | "playing" | "failed"
const statusLabel = {
    ready: "playbackReady",
    loading: "playbackLoading",
    playing: "playbackPlaying",
    failed: "playbackFailed",
} as const

export type HitPlayerProps = {
    src: string
    duration: number
    onPlay?: () => void
    onReplace?: () => void
    autoplay?: boolean
    playbackBlocked?: boolean
    canStartPlayback?: () => boolean
    shortcut?: string
    hit?: Hit | null
    sampleTitle?: string
}

export type HitPlayerRef = {
    play: () => void
    stop: () => void
}

function withCacheBust(src: string): string {
    const separator = src.includes("?") ? "&" : "?"
    return `${src}${separator}cacheBust=${Math.random()}`
}

export const HitPlayer = forwardRef<HitPlayerRef, HitPlayerProps>(
    function HitPlayer(
        {
            src,
            duration,
            onPlay,
            onReplace,
            autoplay,
            playbackBlocked = false,
            canStartPlayback,
            shortcut,
            hit,
            sampleTitle,
        }: HitPlayerProps,
        ref,
    ) {
        const player = useRef<Howl | null>(null)
        const [status, setStatus] = useState<PlaybackStatus>("ready")
        const [failures, setFailures] = useState(0)
        const [lastSource, setLastSource] = useState({ src, autoplay })
        if (lastSource.src !== src || lastSource.autoplay !== autoplay) {
            setLastSource({ src, autoplay })
            setStatus("ready")
            setFailures(0)
        }
        const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
        const playbackGeneration = useRef(0)
        const autoplayConsidered = useRef(false)
        const { t } = useTranslation()
        const [volume] = useLocalStorage("musicVolume", "1.0")
        const [sfxVolume] = useLocalStorage("sfxVolume", "1.0")
        const modalShown = useModalShown()

        const release = useCallback((playStopSfx = false) => {
            playbackGeneration.current += 1
            timers.current.forEach((timer) => clearTimeout(timer))
            timers.current.clear()
            const previous = player.current
            player.current = null
            if (previous) {
                previous.pause()
                previous.unload()
                if (playStopSfx)
                    EventManager.publish(Events.playSfx, { sfx: Sfx.stopHit })
            }
        }, [])

        const stop = useCallback(() => {
            release(true)
            setStatus("ready")
        }, [release])

        const startAllowed = useEffectEvent(
            () => !playbackBlocked && canStartPlayback?.() !== false,
        )
        const play = useEffectEvent((retry = false) => {
            if (src === "" || !startAllowed()) return
            release()
            setStatus("loading")
            const generation = playbackGeneration.current
            const plr = new Howl({
                src: [withCacheBust(src)],
                format: "mp3",
                preload: false,
                html5: true,
                volume: parseFloat(volume),
            })
            player.current = plr
            const isCurrent = () =>
                playbackGeneration.current === generation &&
                player.current === plr
            const later = (callback: () => void, delay: number) => {
                const timer = setTimeout(() => {
                    if (!isCurrent()) return
                    timers.current.delete(timer)
                    callback()
                }, delay)
                timers.current.add(timer)
                return timer
            }
            const fail = () => {
                if (!isCurrent()) return
                release()
                setFailures((count) => count + 1)
                setStatus("failed")
            }
            const startTimeout = later(fail, PLAYBACK_START_TIMEOUT)
            plr.once("loaderror", fail)
            plr.once("playerror", fail)
            plr.once("end", () => {
                if (isCurrent()) stop()
            })
            plr.once("play", () => {
                if (!isCurrent()) return
                clearTimeout(startTimeout)
                timers.current.delete(startTimeout)
                setStatus("playing")
                setFailures(0)
                if (duration > 0) later(stop, duration * 1000)
            })
            plr.load()
            if (!isCurrent()) return
            const playStartSfx = parseFloat(sfxVolume) > 0
            // A manual retry should request playback in the user gesture.
            if (playStartSfx && !retry)
                later(() => {
                    if (startAllowed()) plr.play()
                    else {
                        release()
                        setStatus("ready")
                    }
                }, 250)
            else plr.play()
            if (playStartSfx)
                EventManager.publish(Events.playSfx, { sfx: Sfx.playHit })
            onPlay?.()
        })

        useImperativeHandle(ref, () => ({ play, stop }))

        // A new source invalidates playback; a change in sync status alone
        // must not stop (or restart) playback of the same source.
        useLayoutEffect(
            () => () => {
                autoplayConsidered.current = false
                release()
            },
            [autoplay, release, src],
        )
        useEffect(() => {
            if (autoplayConsidered.current || playbackBlocked) return
            autoplayConsidered.current = true
            if (navigator.userActivation?.hasBeenActive && autoplay !== false)
                play()
        }, [autoplay, playbackBlocked, src])

        const toggle = useEffectEvent(() => {
            if (player.current) stop()
            else play(status === "failed")
        })

        const controlDisabled =
            src === "" ||
            (playbackBlocked && status !== "loading" && status !== "playing")
        useEffect(() => {
            const handlePlayOrStopHit = {
                onPressed: (e: BrowserKeyComboEvent) => {
                    e.finalKeyEvent.preventDefault()
                    toggle()
                },
            }
            if (shortcut === undefined || controlDisabled || modalShown) return
            bindKeyCombo("alt + shift + h", handlePlayOrStopHit)
            return () => unbindKeyCombo("alt + shift + h", handlePlayOrStopHit)
        }, [controlDisabled, shortcut, modalShown])

        useEffect(() => {
            player.current?.volume(parseFloat(volume))
        }, [volume])

        const controlLabel = t(
            src === ""
                ? "noHitAvailable"
                : status === "loading" || status === "playing"
                  ? "stopHit"
                  : status === "failed"
                    ? "playbackRetry"
                    : "playHit",
        )

        if (sampleTitle !== undefined) {
            const label = src === "" ? t("playHit") : controlLabel
            return (
                <Button
                    variant="outline-primary"
                    className="won-hit__play"
                    disabled={controlDisabled}
                    aria-label={`${label}: ${sampleTitle}`}
                    onClick={toggle}
                >
                    {label}
                </Button>
            )
        }

        return (
            <article className="now-playing">
                <div className="now-playing__art" aria-hidden="true">
                    {hit ? "♪" : "?"}
                </div>
                <div className="now-playing__copy">
                    <span className="now-playing__eyebrow">
                        {hit ? t("nowPlayingRevealed") : t("nowPlayingMystery")}
                    </span>
                    {hit ? (
                        <>
                            <h3>{hit.title}</h3>
                            <p className="now-playing__artist">{hit.artist}</p>
                            <p className="now-playing__year">{hit.year}</p>
                        </>
                    ) : (
                        <>
                            <h3>{t("mysterySong")}</h3>
                            <p>{t("mysterySongHint")}</p>
                        </>
                    )}
                    <p className="now-playing__state" aria-live="polite">
                        {src === ""
                            ? t("playbackUnavailable")
                            : t(statusLabel[status])}
                    </p>
                </div>
                <Button
                    className="now-playing__control"
                    disabled={controlDisabled}
                    aria-keyshortcuts={!controlDisabled ? shortcut : undefined}
                    aria-label={
                        detect()?.name === "firefox" &&
                        shortcut !== undefined &&
                        !controlDisabled
                            ? `${shortcut} ${controlLabel}`
                            : ""
                    }
                    onClick={toggle}
                >
                    {controlLabel}
                </Button>
                {onReplace && status === "failed" && failures >= 2 && (
                    <Button
                        className="now-playing__control"
                        variant="outline-secondary"
                        onClick={onReplace}
                    >
                        {t("playbackReplace")}
                    </Button>
                )}
            </article>
        )
    },
)
