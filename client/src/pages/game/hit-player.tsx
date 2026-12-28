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
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
} from "react"
import Button from "react-bootstrap/Button"
import { useTranslation } from "react-i18next"
import { useEffectEvent } from "use-effect-event"
import type { Hit } from "../../entities"
import { Events, Sfx } from "../../events"
import { useModalShown } from "../../hooks"

interface HitPlayerTimers {
    sfxTimer: ReturnType<typeof setTimeout> | null
    stopTimer: ReturnType<typeof setTimeout> | null
}

export type HitPlayerProps = {
    src: string
    duration: number
    onPlay?: () => void
    autoplay?: boolean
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
            autoplay,
            shortcut,
            hit,
            sampleTitle,
        }: HitPlayerProps,
        ref,
    ) {
        const player = useRef<Howl | null>(null)
        const [playing, setPlaying] = useState(false)
        const timers = useRef<HitPlayerTimers>({
            sfxTimer: null,
            stopTimer: null,
        } satisfies HitPlayerTimers)
        const playbackGeneration = useRef(0)
        const { t } = useTranslation()
        const [volume] = useLocalStorage("musicVolume", "1.0")
        const [sfxVolume] = useLocalStorage("sfxVolume", "1.0")
        const modalShown = useModalShown()

        const play = useEffectEvent(() => {
            if (timers.current.stopTimer) {
                clearTimeout(timers.current.stopTimer)
                timers.current.stopTimer = null
            }
            if (timers.current.sfxTimer) {
                clearTimeout(timers.current.sfxTimer)
                timers.current.sfxTimer = null
            }
            player.current?.stop()
            const generation = ++playbackGeneration.current
            const plr = new Howl({
                src: [withCacheBust(src)],
                format: "audio/mpeg",
                html5: true,
                volume: parseFloat(volume),
            })
            plr.once("end", () => {
                if (
                    playbackGeneration.current !== generation ||
                    player.current !== plr
                )
                    return
                setPlaying(false)
            })
            player.current = plr
            if (parseFloat(sfxVolume) > 0) {
                const sfxTimer = setTimeout(() => {
                    if (
                        playbackGeneration.current !== generation ||
                        player.current !== plr
                    )
                        return
                    plr.play()
                    if (timers.current.sfxTimer === sfxTimer)
                        timers.current.sfxTimer = null
                }, 250)
                timers.current.sfxTimer = sfxTimer
                EventManager.publish(Events.playSfx, { sfx: Sfx.playHit })
            } else {
                plr.play()
            }
            if (duration > 0) {
                const stopTimer = setTimeout(() => {
                    if (
                        playbackGeneration.current !== generation ||
                        player.current !== plr
                    )
                        return
                    if (timers.current.stopTimer === stopTimer)
                        timers.current.stopTimer = null
                    setPlaying(false)
                }, duration * 1000)
                timers.current.stopTimer = stopTimer
            }
            if (onPlay !== undefined) onPlay()
        })

        const stop = () => {
            playbackGeneration.current += 1
            setPlaying(false)
        }

        useImperativeHandle(
            ref,
            () =>
                ({
                    play: play,
                    stop: stop,
                }) satisfies HitPlayerRef,
        )

        useEffect(() => {
            playbackGeneration.current += 1
        }, [src])

        useEffect(() => {
            if (
                src !== "" &&
                navigator.userActivation.hasBeenActive &&
                autoplay !== false
            ) {
                setPlaying(true)
            } else {
                setPlaying(false)
            }
        }, [autoplay, setPlaying, src])

        useEffect(() => {
            if (playing === true) {
                play()
            } else {
                playbackGeneration.current += 1
                if (timers.current.stopTimer) {
                    clearTimeout(timers.current.stopTimer)
                    timers.current.stopTimer = null
                }
                if (timers.current.sfxTimer) {
                    clearTimeout(timers.current.sfxTimer)
                    timers.current.sfxTimer = null
                }
                player.current?.pause()
                if (src !== "" && player.current !== null) {
                    EventManager.publish(Events.playSfx, { sfx: Sfx.stopHit })
                }
                player.current = null
            }
        }, [src, playing])

        useEffect(() => {
            const handlePlayOrStopHit = {
                onPressed: (e: BrowserKeyComboEvent) => {
                    e.finalKeyEvent.preventDefault()
                    if (playing) stop()
                    else setPlaying(true)
                },
            }

            if (shortcut !== undefined && src !== "" && !modalShown) {
                bindKeyCombo("alt + shift + h", handlePlayOrStopHit)
            }

            return () => {
                unbindKeyCombo("alt + shift + h", handlePlayOrStopHit)
            }
        }, [playing, src, shortcut, modalShown])

        useEffect(() => {
            player.current?.volume(parseFloat(volume))
        }, [volume])

        /* eslint-disable react-hooks/exhaustive-deps */
        // eslint warns about timers.current most likely being reset already
        // we however are using timers not for linking a node, but for storing timer ids

        useEffect(() => {
            return () => {
                playbackGeneration.current += 1
                if (timers.current.stopTimer) {
                    clearTimeout(timers.current.stopTimer)
                    timers.current.stopTimer = null
                }
                if (timers.current.sfxTimer) {
                    clearTimeout(timers.current.sfxTimer)
                    timers.current.sfxTimer = null
                }
                player.current?.pause()
                player.current = null
            }
        }, [])

        /* eslint-enable react-hooks/exhaustive-deps */

        const toggle = () => {
            if (playing) stop()
            else setPlaying(true)
        }

        if (sampleTitle !== undefined) {
            const label = playing ? t("stopHit") : t("playHit")
            return (
                <Button
                    variant="outline-primary"
                    className="won-hit__play"
                    disabled={src === ""}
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
                            : playing
                              ? t("playbackPlaying")
                              : t("playbackReady")}
                    </p>
                </div>
                <Button
                    className="now-playing__control"
                    disabled={src === ""}
                    aria-keyshortcuts={shortcut !== undefined ? shortcut : ""}
                    aria-label={
                        detect()?.name === "firefox" &&
                        shortcut !== undefined &&
                        src !== ""
                            ? `${shortcut} ${playing ? t("stopHit") : t("playHit")}`
                            : ""
                    }
                    onClick={toggle}
                >
                    {src === ""
                        ? t("noHitAvailable")
                        : playing
                          ? t("stopHit")
                          : t("playHit")}
                </Button>
            </article>
        )
    },
)
