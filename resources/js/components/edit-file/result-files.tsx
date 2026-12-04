import { Archive, CheckCircle2, Download, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    downloadArrayBuffer,
    formatBytes,
    formatPercent,
    reductionPercent,
} from "@/lib/edit-file/utils";

export type DownloadFile = {
    name: string;
    data: ArrayBuffer;
    type: string;
    meta?: string;
    originalSize?: number;
    resultSize?: number;
};

export type DownloadZip = {
    name: string;
    data: ArrayBuffer;
};

export function ResultFiles({
    files,
    zip,
    title = "Hasil",
    note,
}: {
    files: DownloadFile[];
    zip?: DownloadZip;
    title?: string;
    note?: string;
}) {
    return (
        <Card className="border-emerald-500/30">
            <CardHeader className="gap-1">
                <CardTitle className="flex items-center gap-2 text-base">
                    <CheckCircle2 className="size-5 text-emerald-600" />
                    {title}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                    Proses selesai. Unduh hasil di bawah ini.
                </p>
            </CardHeader>
            <CardContent className="space-y-3">
                <ul className="space-y-2">
                    {files.map((file) => {
                        const reduction =
                            file.originalSize && file.resultSize
                                ? reductionPercent(
                                      file.originalSize,
                                      file.resultSize,
                                  )
                                : null;

                        return (
                            <li
                                key={file.name}
                                className="flex flex-col gap-3 rounded-lg border bg-background px-3 py-2 sm:flex-row sm:items-center"
                            >
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-medium">
                                            {file.name}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {file.meta ??
                                                formatBytes(
                                                    file.data.byteLength,
                                                )}
                                            {reduction !== null && reduction > 0
                                                ? ` • hemat ${formatPercent(reduction)}`
                                                : ""}
                                        </p>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                        downloadArrayBuffer(
                                            file.data,
                                            file.name,
                                            file.type,
                                        )
                                    }
                                >
                                    <Download className="size-4" />
                                    Unduh
                                </Button>
                            </li>
                        );
                    })}
                </ul>

                {zip && (
                    <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() =>
                            downloadArrayBuffer(
                                zip.data,
                                zip.name,
                                "application/zip",
                            )
                        }
                    >
                        <Archive className="size-4" />
                        Unduh semua ({zip.name})
                    </Button>
                )}

                {note && (
                    <p className="text-xs text-muted-foreground">{note}</p>
                )}
            </CardContent>
        </Card>
    );
}
