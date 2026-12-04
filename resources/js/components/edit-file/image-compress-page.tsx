import * as React from "react";
import { Head } from "@inertiajs/react";
import {
    AlertCircle,
    Gauge,
    ImageIcon,
    Loader2,
    Maximize2,
    Sparkles,
} from "lucide-react";

import AppLayout from "@/layouts/app-layout";
import Heading from "@/components/heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    FileDropzone,
    type DropzoneFile,
} from "@/components/edit-file/file-dropzone";
import {
    ProcessingCard,
    type ProcessingState,
} from "@/components/edit-file/processing-card";
import { ResultFiles } from "@/components/edit-file/result-files";
import { runImageTask } from "@/lib/edit-file/image-client";
import type { ImageTaskResult } from "@/lib/edit-file/image-types";
import { formatBytes } from "@/lib/edit-file/utils";
import type { BreadcrumbItem } from "@/types";

type ImageFormat = "jpg" | "png";

const formatInfo: Record<
    ImageFormat,
    { title: string; mime: string; accept: string; description: string }
> = {
    jpg: {
        title: "JPG",
        mime: "image/jpeg",
        accept: ".jpg,.jpeg,image/jpeg",
        description:
            "Kompres foto JPG/JPEG dengan pengaturan kualitas dan ukuran maksimum.",
    },
    png: {
        title: "PNG",
        mime: "image/png",
        accept: ".png,image/png",
        description:
            "Kompres gambar PNG dengan mengurangi jumlah warna dan ukuran maksimum.",
    },
};

function errorMessage(error: unknown): string {
    return error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat mengompres gambar.";
}

export default function ImageCompressPage({ format }: { format: ImageFormat }) {
    const info = formatInfo[format];
    const breadcrumbs = React.useMemo<BreadcrumbItem[]>(
        () => [
            { title: "Edit File", href: `/lopi/edit-file/${format}` },
            { title: info.title, href: `/lopi/edit-file/${format}` },
        ],
        [format, info.title],
    );

    const [files, setFiles] = React.useState<DropzoneFile[]>([]);
    const [quality, setQuality] = React.useState(80);
    const [resizeEnabled, setResizeEnabled] = React.useState(false);
    const [maxWidth, setMaxWidth] = React.useState("1920");
    const [maxHeight, setMaxHeight] = React.useState("1920");
    const [processing, setProcessing] = React.useState<ProcessingState | null>(
        null,
    );
    const [result, setResult] = React.useState<ImageTaskResult | null>(null);
    const [error, setError] = React.useState<string | null>(null);

    const busy = processing !== null;

    const compress = async () => {
        if (files.length === 0) {
            setError("Pilih minimal satu gambar yang ingin dikompres.");
            return;
        }

        const width = Number(maxWidth);
        const height = Number(maxHeight);

        if (
            resizeEnabled &&
            (!Number.isFinite(width) || !Number.isFinite(height))
        ) {
            setError("Ukuran maksimum harus berupa angka.");
            return;
        }

        if (resizeEnabled && width <= 0 && height <= 0) {
            setError("Isi minimal salah satu ukuran maksimum.");
            return;
        }

        setError(null);
        setResult(null);
        setProcessing({ value: 0, message: "Menyiapkan gambar..." });

        try {
            const taskFiles = await Promise.all(
                files.map(async (item) => ({
                    name: item.file.name,
                    type: item.file.type || info.mime,
                    data: await item.file.arrayBuffer(),
                })),
            );

            const output = await runImageTask(
                {
                    files: taskFiles,
                    quality: quality / 100,
                    maxWidth: resizeEnabled && width > 0 ? width : undefined,
                    maxHeight: resizeEnabled && height > 0 ? height : undefined,
                    zipName: `${format}-compressed.zip`,
                },
                setProcessing,
            );

            setResult(output);
        } catch (compressError) {
            setError(errorMessage(compressError));
        } finally {
            setProcessing(null);
        }
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`Edit File ${info.title}`} />

            <div className="flex h-full flex-1 flex-col gap-6 p-4">
                <Heading
                    title={`Kompres ${info.title}`}
                    description={`${info.description} Semua proses berjalan di browser, file tidak diunggah ke server.`}
                />

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base">
                                <ImageIcon className="size-5" />
                                Pilih gambar {info.title}
                            </CardTitle>
                            <p className="text-sm text-muted-foreground">
                                Anda bisa memilih beberapa gambar sekaligus.
                            </p>
                        </CardHeader>
                        <CardContent>
                            <FileDropzone
                                accept={info.accept}
                                files={files}
                                onFilesChange={(next) => {
                                    setFiles(next);
                                    setResult(null);
                                    setError(null);
                                }}
                                multiple
                                hint={`Pilih satu atau beberapa gambar ${info.title}`}
                                disabled={busy}
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Gauge className="size-5" />
                                Pengaturan
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="image-quality">
                                        Kualitas
                                    </Label>
                                    <span className="text-sm font-semibold tabular-nums text-primary">
                                        {quality}%
                                    </span>
                                </div>
                                <input
                                    id="image-quality"
                                    type="range"
                                    min={10}
                                    max={100}
                                    step={5}
                                    value={quality}
                                    disabled={busy}
                                    onChange={(event) => {
                                        setQuality(Number(event.target.value));
                                        setResult(null);
                                    }}
                                    className="w-full cursor-pointer accent-primary disabled:opacity-50"
                                />
                                <p className="text-xs text-muted-foreground">
                                    {format === "jpg"
                                        ? "Nilai lebih rendah menghasilkan file lebih kecil."
                                        : "Nilai lebih rendah mengurangi jumlah warna sehingga file lebih kecil."}
                                </p>
                            </div>

                            <div className="space-y-3 rounded-lg border p-3">
                                <label
                                    htmlFor="resize-enabled"
                                    className="flex cursor-pointer items-center gap-3"
                                >
                                    <Checkbox
                                        id="resize-enabled"
                                        checked={resizeEnabled}
                                        disabled={busy}
                                        onCheckedChange={(value) => {
                                            setResizeEnabled(value === true);
                                            setResult(null);
                                        }}
                                    />
                                    <span className="text-sm font-medium">
                                        Batasi ukuran (opsional)
                                    </span>
                                </label>

                                {resizeEnabled && (
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1.5">
                                            <Label
                                                htmlFor="max-width"
                                                className="text-xs text-muted-foreground"
                                            >
                                                Lebar maks. (px)
                                            </Label>
                                            <Input
                                                id="max-width"
                                                type="number"
                                                min={1}
                                                inputMode="numeric"
                                                value={maxWidth}
                                                disabled={busy}
                                                onChange={(event) => {
                                                    setMaxWidth(
                                                        event.target.value,
                                                    );
                                                    setResult(null);
                                                }}
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label
                                                htmlFor="max-height"
                                                className="text-xs text-muted-foreground"
                                            >
                                                Tinggi maks. (px)
                                            </Label>
                                            <Input
                                                id="max-height"
                                                type="number"
                                                min={1}
                                                inputMode="numeric"
                                                value={maxHeight}
                                                disabled={busy}
                                                onChange={(event) => {
                                                    setMaxHeight(
                                                        event.target.value,
                                                    );
                                                    setResult(null);
                                                }}
                                            />
                                        </div>
                                    </div>
                                )}

                                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                                    <Maximize2 className="mt-0.5 size-3.5 shrink-0" />
                                    Gambar yang lebih kecil dari batas tidak
                                    diperbesar.
                                </p>
                            </div>

                            <Button
                                type="button"
                                className="w-full"
                                onClick={compress}
                                disabled={busy || files.length === 0}
                            >
                                {busy ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : (
                                    <Sparkles className="size-4" />
                                )}
                                Kompres {info.title}
                            </Button>
                        </CardContent>
                    </Card>
                </div>

                {error && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                        <AlertCircle className="mt-0.5 size-4 shrink-0" />
                        <p>{error}</p>
                    </div>
                )}

                {processing && (
                    <ProcessingCard
                        state={processing}
                        title={`Mengompres ${info.title}...`}
                    />
                )}

                {result && (
                    <ResultFiles
                        title={`${info.title} berhasil dikompres`}
                        files={result.files.map((file) => ({
                            name: file.name,
                            data: file.data,
                            type: file.type,
                            meta: `${file.width}x${file.height} • ${formatBytes(file.originalSize)} → ${formatBytes(file.resultSize)}`,
                            originalSize: file.originalSize,
                            resultSize: file.resultSize,
                        }))}
                        zip={{
                            name: result.zip.name,
                            data: result.zip.data,
                        }}
                        note="Jika hasil kompresi lebih besar dari file asli, gunakan file asli. Kualitas gambar dapat turun setelah dikompres."
                    />
                )}
            </div>
        </AppLayout>
    );
}
