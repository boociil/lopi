export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 B";
    }

    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(
        units.length - 1,
        Math.floor(Math.log(bytes) / Math.log(1024)),
    );
    const value = bytes / Math.pow(1024, index);

    return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatPercent(value: number): string {
    if (!Number.isFinite(value)) {
        return "0%";
    }

    const rounded = Math.round(value * 10) / 10;
    return `${rounded}%`;
}

export function reductionPercent(
    originalSize: number,
    resultSize: number,
): number {
    if (originalSize <= 0) {
        return 0;
    }

    return ((originalSize - resultSize) / originalSize) * 100;
}

export function fileBaseName(name: string): string {
    return name.replace(/\.[^.]+$/, "");
}

export function fileExtension(name: string): string {
    const match = name.match(/\.([^.]+)$/);
    return match ? `.${match[1].toLowerCase()}` : "";
}

export function sanitizeFileName(name: string): string {
    const cleaned = name.replace(/[\\/:*?"<>|]+/g, "-").trim();
    return cleaned || "file";
}

export function downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadArrayBuffer(
    data: ArrayBuffer,
    fileName: string,
    type: string,
): void {
    downloadBlob(new Blob([data], { type }), fileName);
}

export type ParsedRange = {
    start: number;
    end: number;
    label: string;
};

export function parseRanges(input: string, pageCount: number): ParsedRange[] {
    const parts = input
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);

    if (parts.length === 0) {
        throw new Error("Masukkan minimal satu halaman atau rentang.");
    }

    const parsed = parts.map((part) => {
        const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);

        if (!match) {
            throw new Error(
                `Format "${part}" tidak valid. Gunakan contoh 1-10 atau 5.`,
            );
        }

        const start = Number(match[1]);
        const end = match[2] ? Number(match[2]) : start;

        if (start < 1 || end < 1) {
            throw new Error("Nomor halaman minimal 1.");
        }

        if (start > pageCount || end > pageCount) {
            throw new Error(
                `Halaman melebihi jumlah halaman PDF (${pageCount} halaman).`,
            );
        }

        if (start > end) {
            throw new Error(`Rentang "${part}" terbalik.`);
        }

        return {
            start,
            end,
            label: start === end ? `hal-${start}` : `hal-${start}-${end}`,
        };
    });

    const labels = new Set<string>();

    for (const range of parsed) {
        if (labels.has(range.label)) {
            throw new Error(
                `Rentang "${range.label}" ditulis lebih dari sekali.`,
            );
        }

        labels.add(range.label);
    }

    return parsed;
}
