import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";

import type {
    PdfOutputFile,
    PdfSplitRange,
    PdfTask,
    PdfTaskResult,
    PdfWorkerRequest,
    PdfWorkerResponse,
} from "./pdf-types";

const scope = self as unknown as {
    postMessage: (
        message: PdfWorkerResponse,
        transfer?: Transferable[],
    ) => void;
    onmessage: ((event: MessageEvent<PdfWorkerRequest>) => void) | null;
};

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy.buffer;
}

function sanitize(name: string): string {
    return name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "file";
}

function baseName(name: string): string {
    return sanitize(name.replace(/\.[^.]+$/, ""));
}

function friendlyError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);

    if (/encrypted|password/i.test(message)) {
        return "PDF terenkripsi atau membutuhkan password tidak dapat diproses. Hapus proteksi terlebih dahulu.";
    }

    if (/invalid pdf|no pdf header|cannot parse/i.test(message)) {
        return "File PDF tidak valid atau rusak.";
    }

    return message || "Gagal memproses PDF.";
}

function progress(id: number, value: number, message: string): void {
    scope.postMessage({
        id,
        type: "progress",
        progress: { value: Math.min(1, Math.max(0, value)), message },
    });
}

async function loadPdf(data: ArrayBuffer): Promise<PDFDocument> {
    return PDFDocument.load(data, { updateMetadata: false });
}

function clearMetadata(document: PDFDocument): void {
    document.setTitle("");
    document.setAuthor("");
    document.setSubject("");
    document.setKeywords([]);
    document.setCreator("");
    document.setProducer("LOPI Edit File");
}

async function saveDocument(document: PDFDocument): Promise<ArrayBuffer> {
    const bytes = await document.save({
        useObjectStreams: true,
        addDefaultPage: false,
    });

    return toArrayBuffer(bytes);
}

async function compressPdf(
    id: number,
    fileName: string,
    data: ArrayBuffer,
): Promise<PdfTaskResult> {
    const source = await loadPdf(data);
    const totalPages = source.getPageCount();

    progress(id, 0.05, `Membaca ${totalPages} halaman...`);

    let result: ArrayBuffer | null = null;

    try {
        const output = await PDFDocument.create();

        for (let index = 0; index < totalPages; index += 1) {
            const [page] = await output.copyPages(source, [index]);
            output.addPage(page);

            if (index === totalPages - 1 || index % 3 === 0) {
                progress(
                    id,
                    0.1 + (0.75 * (index + 1)) / Math.max(1, totalPages),
                    `Menyalin halaman ${index + 1} dari ${totalPages}...`,
                );
            }
        }

        clearMetadata(output);
        progress(id, 0.9, "Menyimpan PDF hasil kompresi...");
        result = await saveDocument(output);
    } catch {
        // Beberapa PDF tidak bisa disalin halaman per halaman. Fallback ke
        // load + save agar teks tetap dipertahankan.
        progress(id, 0.85, "Mengoptimalkan ulang PDF...");
        const fallback = await loadPdf(data);
        clearMetadata(fallback);
        result = await saveDocument(fallback);
    }

    const originalSize = data.byteLength;
    const resultSize = result.byteLength;
    const useOriginal = resultSize >= originalSize;
    const finalData = useOriginal ? data : result;

    return {
        kind: "single",
        file: {
            name: `${baseName(fileName)}-compressed.pdf`,
            data: finalData,
        },
        originalSize,
        resultSize: finalData.byteLength,
        pages: totalPages,
        note: useOriginal
            ? "PDF ini sudah cukup optimal. File asli lebih kecil, jadi file asli yang disediakan."
            : "Teks tetap dapat dicari. Bookmark, form interaktif, dan lampiran mungkin tidak dipertahankan.",
    };
}

async function countPdf(data: ArrayBuffer): Promise<PdfTaskResult> {
    const document = await loadPdf(data);
    return { kind: "count", pages: document.getPageCount() };
}

async function mergePdf(
    id: number,
    files: { name: string; data: ArrayBuffer }[],
): Promise<PdfTaskResult> {
    const output = await PDFDocument.create();
    let totalPages = 0;
    let originalSize = 0;

    for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const file = files[fileIndex];
        originalSize += file.data.byteLength;

        progress(
            id,
            (0.1 * (fileIndex + 1)) / Math.max(1, files.length),
            `Membaca ${file.name} (${fileIndex + 1}/${files.length})...`,
        );

        const source = await loadPdf(file.data);
        const pages = await output.copyPages(source, source.getPageIndices());
        pages.forEach((page) => output.addPage(page));
        totalPages += pages.length;

        progress(
            id,
            0.1 + (0.75 * (fileIndex + 1)) / Math.max(1, files.length),
            `Menggabungkan ${file.name} (${fileIndex + 1}/${files.length})...`,
        );
    }

    clearMetadata(output);
    progress(id, 0.9, "Menyimpan PDF hasil penggabungan...");
    const result = await saveDocument(output);

    return {
        kind: "single",
        file: {
            name: `gabungan-${new Date().toISOString().slice(0, 10)}.pdf`,
            data: result,
        },
        originalSize,
        resultSize: result.byteLength,
        pages: totalPages,
        note: "Semua halaman digabungkan sesuai urutan file. Bookmark dan form interaktif mungkin tidak dipertahankan.",
    };
}

async function splitPdf(
    id: number,
    fileName: string,
    data: ArrayBuffer,
    ranges: PdfSplitRange[],
): Promise<PdfTaskResult> {
    const source = await loadPdf(data);
    const totalPages = source.getPageCount();
    const zip = new JSZip();
    const files: PdfOutputFile[] = [];
    const base = baseName(fileName);

    for (let rangeIndex = 0; rangeIndex < ranges.length; rangeIndex += 1) {
        const range = ranges[rangeIndex];
        const output = await PDFDocument.create();
        const indices: number[] = [];

        for (let page = range.start; page <= range.end; page += 1) {
            indices.push(page - 1);
        }

        const pages = await output.copyPages(source, indices);
        pages.forEach((page) => output.addPage(page));
        clearMetadata(output);

        const bytes = await output.save({
            useObjectStreams: true,
            addDefaultPage: false,
        });
        const outputData = toArrayBuffer(bytes);
        const name = `${base}_${range.label}.pdf`;

        files.push({ name, data: outputData, label: range.label });
        zip.file(name, outputData);

        progress(
            id,
            0.1 + (0.75 * (rangeIndex + 1)) / Math.max(1, ranges.length),
            `Membuat ${name} (${rangeIndex + 1}/${ranges.length})...`,
        );
    }

    progress(id, 0.88, "Membuat file ZIP...");
    const zipData = await zip.generateAsync({
        type: "arraybuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
    });

    return {
        kind: "split",
        files,
        zip: {
            name: `${base}_split.zip`,
            data: zipData,
        },
        originalSize: data.byteLength,
        totalPages,
    };
}

async function handleTask(id: number, task: PdfTask): Promise<PdfTaskResult> {
    switch (task.kind) {
        case "count":
            return countPdf(task.data);
        case "compress":
            return compressPdf(id, task.fileName, task.data);
        case "merge":
            return mergePdf(id, task.files);
        case "split":
            return splitPdf(id, task.fileName, task.data, task.ranges);
        default:
            throw new Error("Tugas PDF tidak dikenal.");
    }
}

scope.onmessage = (event) => {
    const { id, task } = event.data;

    void handleTask(id, task)
        .then((result) => {
            const transfer: Transferable[] = [];

            if (result.kind === "single") {
                transfer.push(result.file.data);
            } else if (result.kind === "split") {
                result.files.forEach((file) => transfer.push(file.data));
                transfer.push(result.zip.data);
            }

            scope.postMessage({ id, type: "result", result }, transfer);
        })
        .catch((error: unknown) => {
            scope.postMessage({
                id,
                type: "error",
                message: friendlyError(error),
            });
        });
};
