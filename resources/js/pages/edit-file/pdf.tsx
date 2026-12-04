import * as React from "react";
import { Head } from "@inertiajs/react";
import {
    AlertCircle,
    Combine,
    FileText,
    Loader2,
    Scissors,
    Sparkles,
} from "lucide-react";

import AppLayout from "@/layouts/app-layout";
import Heading from "@/components/heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    FileDropzone,
    type DropzoneFile,
} from "@/components/edit-file/file-dropzone";
import {
    ProcessingCard,
    type ProcessingState,
} from "@/components/edit-file/processing-card";
import { ResultFiles } from "@/components/edit-file/result-files";
import { runPdfTask } from "@/lib/edit-file/pdf-client";
import type {
    PdfOutputFile,
    PdfSplitRange,
    PdfTaskResult,
} from "@/lib/edit-file/pdf-types";
import { formatBytes, parseRanges } from "@/lib/edit-file/utils";
import type { BreadcrumbItem } from "@/types";

const breadcrumbs: BreadcrumbItem[] = [
    { title: "Edit File", href: "/lopi/edit-file/pdf" },
    { title: "PDF", href: "/lopi/edit-file/pdf" },
];

type PdfSingleResult = Extract<PdfTaskResult, { kind: "single" }>;
type PdfSplitResult = Extract<PdfTaskResult, { kind: "split" }>;
type SplitMode = "every" | "custom" | "single";

function errorMessage(error: unknown): string {
    return error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat memproses file.";
}

function ErrorBox({ message }: { message: string }) {
    return (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p>{message}</p>
        </div>
    );
}

function singleFileToDownload(result: PdfSingleResult) {
    return {
        name: result.file.name,
        data: result.file.data,
        type: "application/pdf",
        meta: `${result.pages} halaman • ${formatBytes(result.originalSize)} → ${formatBytes(result.resultSize)}`,
        originalSize: result.originalSize,
        resultSize: result.resultSize,
    };
}

export default function EditFilePdf() {
    const [activeTab, setActiveTab] = React.useState("compress");
    const [processing, setProcessing] = React.useState<ProcessingState | null>(
        null,
    );
    const [error, setError] = React.useState<string | null>(null);

    const [compressFiles, setCompressFiles] = React.useState<DropzoneFile[]>(
        [],
    );
    const [compressResult, setCompressResult] =
        React.useState<PdfSingleResult | null>(null);

    const [splitFiles, setSplitFiles] = React.useState<DropzoneFile[]>([]);
    const [pageCount, setPageCount] = React.useState<number | null>(null);
    const [counting, setCounting] = React.useState(false);
    const [splitMode, setSplitMode] = React.useState<SplitMode>("every");
    const [rangeInput, setRangeInput] = React.useState("");
    const [singlePageInput, setSinglePageInput] = React.useState("1");
    const [splitResult, setSplitResult] = React.useState<PdfSplitResult | null>(
        null,
    );

    const [mergeFiles, setMergeFiles] = React.useState<DropzoneFile[]>([]);
    const [mergeResult, setMergeResult] =
        React.useState<PdfSingleResult | null>(null);

    const busy = processing !== null;
    const splitFile = splitFiles[0]?.file;

    React.useEffect(() => {
        if (activeTab !== "split" || !splitFile) {
            return;
        }

        let cancelled = false;
        setCounting(true);
        setPageCount(null);

        void splitFile
            .arrayBuffer()
            .then((data) =>
                runPdfTask({ kind: "count", fileName: splitFile.name, data }),
            )
            .then((result) => {
                if (!cancelled && result.kind === "count") {
                    setPageCount(result.pages);
                }
            })
            .catch((countError: unknown) => {
                if (!cancelled) {
                    setError(errorMessage(countError));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setCounting(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [activeTab, splitFile]);

    const compress = async () => {
        const file = compressFiles[0]?.file;

        if (!file) {
            setError("Pilih satu file PDF yang ingin dikompres.");
            return;
        }

        setError(null);
        setCompressResult(null);
        setProcessing({ value: 0, message: "Menyiapkan file..." });

        try {
            const data = await file.arrayBuffer();
            const result = await runPdfTask(
                { kind: "compress", fileName: file.name, data },
                setProcessing,
            );

            if (result.kind === "single") {
                setCompressResult(result);
            }
        } catch (compressError) {
            setError(errorMessage(compressError));
        } finally {
            setProcessing(null);
        }
    };

    const buildRanges = (): PdfSplitRange[] => {
        if (!pageCount) {
            throw new Error("Jumlah halaman PDF belum terbaca.");
        }

        if (splitMode === "every") {
            return Array.from({ length: pageCount }, (_, index) => ({
                start: index + 1,
                end: index + 1,
                label: `hal-${index + 1}`,
            }));
        }

        if (splitMode === "single") {
            return parseRanges(singlePageInput, pageCount);
        }

        return parseRanges(rangeInput, pageCount);
    };

    const split = async () => {
        const file = splitFiles[0]?.file;

        if (!file) {
            setError("Pilih satu file PDF yang ingin di-split.");
            return;
        }

        if (!pageCount) {
            setError(
                counting
                    ? "Tunggu sebentar, jumlah halaman sedang dibaca."
                    : "Jumlah halaman PDF belum terbaca.",
            );
            return;
        }

        let ranges: PdfSplitRange[];

        try {
            ranges = buildRanges();
        } catch (rangeError) {
            setError(errorMessage(rangeError));
            return;
        }

        setError(null);
        setSplitResult(null);
        setProcessing({ value: 0, message: "Menyiapkan file..." });

        try {
            const data = await file.arrayBuffer();
            const result = await runPdfTask(
                { kind: "split", fileName: file.name, data, ranges },
                setProcessing,
            );

            if (result.kind === "split") {
                setSplitResult(result);
            }
        } catch (splitError) {
            setError(errorMessage(splitError));
        } finally {
            setProcessing(null);
        }
    };

    const merge = async () => {
        if (mergeFiles.length < 2) {
            setError("Pilih minimal dua file PDF untuk digabungkan.");
            return;
        }

        setError(null);
        setMergeResult(null);
        setProcessing({ value: 0, message: "Menyiapkan file..." });

        try {
            const files = await Promise.all(
                mergeFiles.map(async (item) => ({
                    name: item.file.name,
                    data: await item.file.arrayBuffer(),
                })),
            );
            const result = await runPdfTask(
                { kind: "merge", files },
                setProcessing,
            );

            if (result.kind === "single") {
                setMergeResult(result);
            }
        } catch (mergeError) {
            setError(errorMessage(mergeError));
        } finally {
            setProcessing(null);
        }
    };

    const splitDownloads = splitResult
        ? splitResult.files.map((file: PdfOutputFile) => ({
              name: file.name,
              data: file.data,
              type: "application/pdf",
              meta: `${file.label?.replace("hal-", "Halaman ") ?? "Potongan PDF"} • ${formatBytes(file.data.byteLength)}`,
          }))
        : [];

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Edit File PDF" />

            <div className="flex h-full flex-1 flex-col gap-6 p-4">
                <div>
                    <Heading
                        title="Edit File PDF"
                        description="Kompres, split, dan gabungkan PDF langsung di browser. File tidak diunggah ke server."
                    />
                </div>

                <Tabs
                    value={activeTab}
                    onValueChange={(value) => {
                        setActiveTab(value);
                        setError(null);
                    }}
                >
                    <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
                        <TabsTrigger
                            value="compress"
                            className="gap-2 px-4 py-2"
                        >
                            <Sparkles className="size-4" />
                            Kompres
                        </TabsTrigger>
                        <TabsTrigger value="split" className="gap-2 px-4 py-2">
                            <Scissors className="size-4" />
                            Split
                        </TabsTrigger>
                        <TabsTrigger value="merge" className="gap-2 px-4 py-2">
                            <Combine className="size-4" />
                            Merge
                        </TabsTrigger>
                    </TabsList>

                    {error && (
                        <div className="mt-4">
                            <ErrorBox message={error} />
                        </div>
                    )}

                    {processing && (
                        <div className="mt-4">
                            <ProcessingCard
                                state={processing}
                                title="Memproses PDF..."
                            />
                        </div>
                    )}

                    <TabsContent value="compress" className="mt-4 space-y-4">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <FileText className="size-5" />
                                    Kompres PDF
                                </CardTitle>
                                <p className="text-sm text-muted-foreground">
                                    Menghapus metadata dan objek yang tidak
                                    terpakai. Teks tetap bisa diselect dan
                                    dicari.
                                </p>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <FileDropzone
                                    accept=".pdf,application/pdf"
                                    files={compressFiles}
                                    onFilesChange={(files) => {
                                        setCompressFiles(files);
                                        setCompressResult(null);
                                        setError(null);
                                    }}
                                    hint="Pilih satu file PDF"
                                    disabled={busy}
                                />
                                <Button
                                    type="button"
                                    onClick={compress}
                                    disabled={
                                        busy || compressFiles.length === 0
                                    }
                                >
                                    {busy ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Sparkles className="size-4" />
                                    )}
                                    Kompres PDF
                                </Button>
                            </CardContent>
                        </Card>

                        {compressResult && (
                            <ResultFiles
                                title="PDF berhasil dikompres"
                                files={[singleFileToDownload(compressResult)]}
                                note={compressResult.note}
                            />
                        )}
                    </TabsContent>

                    <TabsContent value="split" className="mt-4 space-y-4">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <Scissors className="size-5" />
                                    Split PDF
                                </CardTitle>
                                <p className="text-sm text-muted-foreground">
                                    Pecah PDF menjadi beberapa file. Hasil dapat
                                    diunduh satu per satu atau sekaligus dalam
                                    ZIP.
                                </p>
                            </CardHeader>
                            <CardContent className="space-y-5">
                                <FileDropzone
                                    accept=".pdf,application/pdf"
                                    files={splitFiles}
                                    onFilesChange={(files) => {
                                        setSplitFiles(files);
                                        setSplitResult(null);
                                        setError(null);
                                    }}
                                    hint="Pilih satu file PDF"
                                    disabled={busy}
                                />

                                {splitFile && (
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        {counting ? (
                                            <>
                                                <Loader2 className="size-4 animate-spin" />
                                                Membaca jumlah halaman...
                                            </>
                                        ) : pageCount ? (
                                            <>
                                                <FileText className="size-4" />
                                                Total {pageCount} halaman
                                            </>
                                        ) : (
                                            "Jumlah halaman belum terbaca."
                                        )}
                                    </div>
                                )}

                                <RadioGroup
                                    value={splitMode}
                                    onValueChange={(value) => {
                                        setSplitMode(value as SplitMode);
                                        setSplitResult(null);
                                        setError(null);
                                    }}
                                    disabled={busy}
                                    className="gap-2"
                                >
                                    <Label
                                        htmlFor="split-every"
                                        className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
                                    >
                                        <RadioGroupItem
                                            value="every"
                                            id="split-every"
                                            className="mt-0.5"
                                        />
                                        <span className="space-y-0.5">
                                            <span className="block text-sm font-medium">
                                                Setiap halaman
                                            </span>
                                            <span className="block text-xs text-muted-foreground">
                                                Setiap halaman menjadi file PDF
                                                tersendiri.
                                            </span>
                                        </span>
                                    </Label>

                                    <Label
                                        htmlFor="split-custom"
                                        className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
                                    >
                                        <RadioGroupItem
                                            value="custom"
                                            id="split-custom"
                                            className="mt-0.5"
                                        />
                                        <span className="w-full space-y-2">
                                            <span className="block text-sm font-medium">
                                                Rentang kustom
                                            </span>
                                            <span className="block text-xs text-muted-foreground">
                                                Pisahkan dengan koma, contoh:
                                                1-10, 11-20
                                            </span>
                                            {splitMode === "custom" && (
                                                <Input
                                                    value={rangeInput}
                                                    onChange={(event) => {
                                                        setRangeInput(
                                                            event.target.value,
                                                        );
                                                        setSplitResult(null);
                                                    }}
                                                    placeholder="1-10, 11-20"
                                                    disabled={busy}
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                />
                                            )}
                                        </span>
                                    </Label>

                                    <Label
                                        htmlFor="split-single"
                                        className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal"
                                    >
                                        <RadioGroupItem
                                            value="single"
                                            id="split-single"
                                            className="mt-0.5"
                                        />
                                        <span className="w-full space-y-2">
                                            <span className="block text-sm font-medium">
                                                Satu halaman
                                            </span>
                                            <span className="block text-xs text-muted-foreground">
                                                Ambil satu halaman tertentu
                                                sebagai PDF baru.
                                            </span>
                                            {splitMode === "single" && (
                                                <Input
                                                    type="number"
                                                    min={1}
                                                    max={pageCount ?? undefined}
                                                    value={singlePageInput}
                                                    onChange={(event) => {
                                                        setSinglePageInput(
                                                            event.target.value,
                                                        );
                                                        setSplitResult(null);
                                                    }}
                                                    disabled={busy}
                                                    onClick={(event) =>
                                                        event.stopPropagation()
                                                    }
                                                />
                                            )}
                                        </span>
                                    </Label>
                                </RadioGroup>

                                <Button
                                    type="button"
                                    onClick={split}
                                    disabled={
                                        busy ||
                                        !splitFile ||
                                        counting ||
                                        !pageCount
                                    }
                                >
                                    {busy ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Scissors className="size-4" />
                                    )}
                                    Split PDF
                                </Button>
                            </CardContent>
                        </Card>

                        {splitResult && (
                            <ResultFiles
                                title={`PDF berhasil di-split (${splitResult.files.length} file)`}
                                files={splitDownloads}
                                zip={{
                                    name: splitResult.zip.name,
                                    data: splitResult.zip.data,
                                }}
                                note={`Total ${splitResult.totalPages} halaman diproses dari file ${formatBytes(splitResult.originalSize)}.`}
                            />
                        )}
                    </TabsContent>

                    <TabsContent value="merge" className="mt-4 space-y-4">
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <Combine className="size-5" />
                                    Merge PDF
                                </CardTitle>
                                <p className="text-sm text-muted-foreground">
                                    Gabungkan beberapa PDF menjadi satu file.
                                    Urutan file bisa diatur dengan tombol naik
                                    dan turun.
                                </p>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <FileDropzone
                                    accept=".pdf,application/pdf"
                                    files={mergeFiles}
                                    onFilesChange={(files) => {
                                        setMergeFiles(files);
                                        setMergeResult(null);
                                        setError(null);
                                    }}
                                    multiple
                                    reorderable
                                    hint="Pilih dua file PDF atau lebih"
                                    disabled={busy}
                                />
                                <Button
                                    type="button"
                                    onClick={merge}
                                    disabled={busy || mergeFiles.length < 2}
                                >
                                    {busy ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <Combine className="size-4" />
                                    )}
                                    Gabungkan PDF
                                </Button>
                            </CardContent>
                        </Card>

                        {mergeResult && (
                            <ResultFiles
                                title="PDF berhasil digabungkan"
                                files={[singleFileToDownload(mergeResult)]}
                                note={mergeResult.note}
                            />
                        )}
                    </TabsContent>
                </Tabs>
            </div>
        </AppLayout>
    );
}
