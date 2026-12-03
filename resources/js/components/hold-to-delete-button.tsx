import * as React from "react"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type HoldToDeleteButtonProps = Omit<
    React.ComponentProps<typeof Button>,
    "onClick" | "children"
> & {
    onConfirm: () => void | Promise<void>
    children?: React.ReactNode
    /** Lama tombol harus ditahan, dalam milidetik. */
    duration?: number
    /** Status proses dari parent, mis. saat request hapus sedang berjalan. */
    busy?: boolean
    /** Warna isian yang bergerak dari kiri ke kanan. */
    fillClassName?: string
}

/**
 * Tombol hapus dengan validasi tahan (hold to delete).
 *
 * Pengguna harus menahan tombol selama `duration` (default 3 detik).
 * Isian berwarna akan memenuhi tombol dari kiri ke kanan sebagai indikator.
 * Aksi baru dijalankan setelah isian penuh.
 */
export function HoldToDeleteButton({
    onConfirm,
    children = "Tahan",
    duration = 3000,
    busy = false,
    fillClassName = "bg-red-700/80",
    className,
    disabled,
    variant = "destructive",
    type = "button",
    title,
    "aria-label": ariaLabel,
    ...props
}: HoldToDeleteButtonProps) {
    const [internalBusy, setInternalBusy] = React.useState(false)
    const fillRef = React.useRef<HTMLSpanElement>(null)
    const frameRef = React.useRef<number | null>(null)
    const startRef = React.useRef<number | null>(null)
    const completedRef = React.useRef(false)
    const mountedRef = React.useRef(true)
    const resetTimeoutRef = React.useRef<number | null>(null)

    const isDisabled = Boolean(disabled || busy || internalBusy)
    const seconds = Math.max(1, Math.round(duration / 1000))

    const setFill = React.useCallback((value: number) => {
        if (fillRef.current) {
            fillRef.current.style.width = `${Math.min(100, Math.max(0, value * 100))}%`
        }
    }, [])

    const clearFrame = React.useCallback(() => {
        if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current)
            frameRef.current = null
        }
    }, [])

    const reset = React.useCallback(() => {
        clearFrame()
        startRef.current = null
        setFill(0)
    }, [clearFrame, setFill])

    React.useEffect(() => {
        mountedRef.current = true

        return () => {
            mountedRef.current = false
            clearFrame()
            if (resetTimeoutRef.current !== null) {
                window.clearTimeout(resetTimeoutRef.current)
            }
        }
    }, [clearFrame])

    const finish = React.useCallback(async () => {
        if (completedRef.current) {
            return
        }

        completedRef.current = true
        clearFrame()
        setFill(1)
        setInternalBusy(true)

        try {
            await onConfirm()
        } catch (error) {
            // Biarkan parent menampilkan pesan; di sini cukup pastikan
            // state tombol tidak tertahan dalam kondisi sibuk.
            console.error(error)
        } finally {
            if (mountedRef.current) {
                setInternalBusy(false)
                // Beri jeda singkat agar isian penuh tetap terlihat.
                resetTimeoutRef.current = window.setTimeout(() => {
                    if (mountedRef.current) {
                        completedRef.current = false
                        setFill(0)
                    }
                }, 400)
            }
        }
    }, [clearFrame, onConfirm, setFill])

    const start = (event?: React.PointerEvent<HTMLButtonElement>) => {
        if (isDisabled || completedRef.current) {
            return
        }

        if (event && event.button !== 0) {
            return
        }

        clearFrame()
        startRef.current = performance.now()

        const tick = (now: number) => {
            if (startRef.current === null) {
                return
            }

            const progress = Math.min(1, (now - startRef.current) / duration)
            setFill(progress)

            if (progress >= 1) {
                void finish()
            } else {
                frameRef.current = requestAnimationFrame(tick)
            }
        }

        frameRef.current = requestAnimationFrame(tick)
    }

    const cancel = () => {
        if (completedRef.current) {
            return
        }

        reset()
    }

    const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (event.key !== " " && event.key !== "Enter") {
            return
        }

        event.preventDefault()

        if (!event.repeat) {
            start()
        }
    }

    const handleKeyUp = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (event.key !== " " && event.key !== "Enter") {
            return
        }

        event.preventDefault()
        cancel()
    }

    return (
        <Button
            {...props}
            type={type}
            variant={variant}
            disabled={isDisabled}
            title={title ?? `Tahan ${seconds} detik untuk menghapus`}
            aria-label={ariaLabel ?? `Tahan ${seconds} detik untuk menghapus`}
            className={cn(
                "relative isolate select-none overflow-hidden touch-none",
                className,
            )}
            onPointerDown={start}
            onPointerUp={cancel}
            onPointerLeave={cancel}
            onPointerCancel={cancel}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onBlur={cancel}
            onContextMenu={(event) => event.preventDefault()}
        >
            <span
                ref={fillRef}
                aria-hidden="true"
                className={cn(
                    "pointer-events-none absolute inset-y-0 left-0 z-0 w-0 transition-[width] duration-75 ease-linear",
                    fillClassName,
                )}
            />
            <span className="relative z-10 inline-flex items-center gap-2">
                {busy || internalBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                ) : null}
                {children}
            </span>
        </Button>
    )
}
