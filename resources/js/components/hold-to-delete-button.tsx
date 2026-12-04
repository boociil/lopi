import * as React from "react"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type HoldToDeleteButtonProps = Omit<
    React.ComponentProps<typeof Button>,
    "onClick" | "children"
> & {
    onConfirm: () => void | Promise<void>
    /** Label saat tombol belum ditekan. */
    children?: React.ReactNode
    /** Label saat tombol sedang ditahan/diproses. */
    activeLabel?: React.ReactNode
    /** Lama tombol harus ditahan, dalam milidetik. */
    duration?: number
    /** Status proses dari parent, mis. saat request hapus sedang berjalan. */
    busy?: boolean
    /** Warna isian yang bergerak dari kiri ke kanan. */
    fillClassName?: string
}

const labelLayerClassName =
    "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"

const isTextNode = (node: React.ReactNode): node is string | number =>
    (typeof node === "string" && node.trim() !== "") || typeof node === "number"

/** Apakah isi tombol mengandung teks (bukan hanya ikon). */
function hasTextLabel(children: React.ReactNode) {
    return React.Children.toArray(children).some(isTextNode)
}

/**
 * Ganti teks pertama pada isi tombol dengan `label`, buang teks lainnya,
 * dan pertahankan elemen non-teks seperti ikon.
 */
function replaceTextLabel(
    children: React.ReactNode,
    label: React.ReactNode,
): React.ReactNode[] {
    let replaced = false
    const result: React.ReactNode[] = []

    for (const node of React.Children.toArray(children)) {
        if (!isTextNode(node)) {
            result.push(node)
        } else if (!replaced) {
            replaced = true
            result.push(
                <React.Fragment key="hold-active-label">{label}</React.Fragment>,
            )
        }
    }

    return result
}

/**
 * Tombol hapus dengan validasi tahan (hold to delete).
 *
 * Pengguna harus menahan tombol selama `duration` (default 1,2 detik).
 * Label awal (mis. "Hapus") berganti menjadi "Tahan" dengan animasi geser
 * halus saat tombol mulai ditahan, dan isian berwarna memenuhi tombol dari
 * kiri ke kanan sebagai indikator. Ikon tetap dipertahankan; tombol yang
 * hanya berisi ikon tidak mengganti labelnya.
 * Aksi baru dijalankan setelah isian penuh.
 */
export function HoldToDeleteButton({
    onConfirm,
    children = "Hapus",
    activeLabel = "Tahan",
    duration = 1200,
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
    const [holding, setHolding] = React.useState(false)
    const fillRef = React.useRef<HTMLSpanElement>(null)
    const frameRef = React.useRef<number | null>(null)
    const startRef = React.useRef<number | null>(null)
    const completedRef = React.useRef(false)
    const mountedRef = React.useRef(true)
    const resetTimeoutRef = React.useRef<number | null>(null)

    const isDisabled = Boolean(disabled || busy || internalBusy)
    const showActive = holding || internalBusy
    const canSwapLabel = hasTextLabel(children)
    const activeChildren = React.useMemo(
        () => replaceTextLabel(children, activeLabel),
        [children, activeLabel],
    )
    const spinner =
        busy || internalBusy ? <Loader2 className="size-4 animate-spin" /> : null
    const durationSeconds = duration / 1000
    const durationLabel = Number.isInteger(durationSeconds)
        ? String(durationSeconds)
        : durationSeconds.toFixed(1).replace(".", ",")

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
        setHolding(false)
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
                        setHolding(false)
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
        setHolding(true)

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
            title={title ?? `Tahan ${durationLabel} detik untuk menghapus`}
            aria-label={ariaLabel ?? `Tahan ${durationLabel} detik untuk menghapus`}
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
            {canSwapLabel ? (
                // Kedua label ditumpuk di sel grid yang sama, sehingga lebar
                // tombol tidak melompat saat label berganti.
                <span className="relative z-10 inline-grid">
                    <span
                        aria-hidden={showActive}
                        className={cn(
                            labelLayerClassName,
                            showActive
                                ? "-translate-y-2 opacity-0"
                                : "translate-y-0 opacity-100",
                        )}
                    >
                        {spinner}
                        {children}
                    </span>
                    <span
                        aria-hidden={!showActive}
                        className={cn(
                            labelLayerClassName,
                            showActive
                                ? "translate-y-0 opacity-100"
                                : "translate-y-2 opacity-0",
                        )}
                    >
                        {spinner}
                        {activeChildren}
                    </span>
                </span>
            ) : (
                <span className="relative z-10 inline-flex items-center gap-2">
                    {spinner}
                    {children}
                </span>
            )}
        </Button>
    )
}
