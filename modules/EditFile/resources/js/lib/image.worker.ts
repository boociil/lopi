import JSZip from "jszip";
import UPNG from "upng-js";

import type {
    ImageOutputFile,
    ImageTask,
    ImageTaskFile,
    ImageTaskResult,
    ImageWorkerRequest,
    ImageWorkerResponse,
} from "./image-types";

const scope = self as unknown as {
    postMessage: (
        message: ImageWorkerResponse,
        transfer?: Transferable[],
    ) => void;
    onmessage: ((event: MessageEvent<ImageWorkerRequest>) => void) | null;
};

function progress(id: number, value: number, message: string): void {
    scope.postMessage({
        id,
        type: "progress",
        progress: { value: Math.min(1, Math.max(0, value)), message },
    });
}

function normalizeType(type: string): "image/jpeg" | "image/png" {
    if (type === "image/jpeg" || type === "image/jpg") {
        return "image/jpeg";
    }

    return "image/png";
}

function sanitize(name: string): string {
    return name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "file";
}

function outputName(name: string, type: "image/jpeg" | "image/png"): string {
    const base = sanitize(name.replace(/\.[^.]+$/, ""));
    const extension = type === "image/jpeg" ? "jpg" : "png";
    return `${base}-compressed.${extension}`;
}

function pngColorCount(quality: number): number {
    if (quality >= 1) {
        return 0;
    }

    return Math.max(2, Math.min(256, Math.round(256 * quality)));
}

function targetSize(
    width: number,
    height: number,
    maxWidth?: number,
    maxHeight?: number,
): { width: number; height: number } {
    const widthScale =
        maxWidth && maxWidth > 0 ? Math.min(1, maxWidth / width) : 1;
    const heightScale =
        maxHeight && maxHeight > 0 ? Math.min(1, maxHeight / height) : 1;
    const scale = Math.min(widthScale, heightScale);

    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
}

async function compressImage(
    file: ImageTaskFile,
    quality: number,
    maxWidth: number | undefined,
    maxHeight: number | undefined,
): Promise<ImageOutputFile> {
    const type = normalizeType(file.type);
    const bitmap = await createImageBitmap(
        new Blob([file.data], { type: file.type || type }),
    );

    try {
        const size = targetSize(
            bitmap.width,
            bitmap.height,
            maxWidth,
            maxHeight,
        );
        const canvas = new OffscreenCanvas(size.width, size.height);
        const context = canvas.getContext("2d");

        if (!context) {
            throw new Error("Canvas tidak tersedia di browser ini.");
        }

        if (type === "image/jpeg") {
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, size.width, size.height);
        }

        context.drawImage(bitmap, 0, 0, size.width, size.height);

        let data: ArrayBuffer;

        if (type === "image/jpeg") {
            const blob = await canvas.convertToBlob({
                type: "image/jpeg",
                quality: Math.min(1, Math.max(0.1, quality)),
            });
            data = await blob.arrayBuffer();
        } else {
            const imageData = context.getImageData(
                0,
                0,
                size.width,
                size.height,
            );
            data = UPNG.encode(
                [imageData.data.buffer as ArrayBuffer],
                size.width,
                size.height,
                pngColorCount(quality),
            );
        }

        return {
            name: outputName(file.name, type),
            type,
            data,
            originalSize: file.data.byteLength,
            resultSize: data.byteLength,
            width: size.width,
            height: size.height,
        };
    } finally {
        bitmap.close();
    }
}

async function handleTask(
    id: number,
    task: ImageTask,
): Promise<ImageTaskResult> {
    const output: ImageOutputFile[] = [];

    for (let index = 0; index < task.files.length; index += 1) {
        const file = task.files[index];

        progress(
            id,
            index / Math.max(1, task.files.length),
            `Memproses ${file.name} (${index + 1}/${task.files.length})...`,
        );

        const result = await compressImage(
            file,
            task.quality,
            task.maxWidth,
            task.maxHeight,
        );
        output.push(result);

        progress(
            id,
            (index + 1) / Math.max(1, task.files.length),
            `${file.name} selesai (${index + 1}/${task.files.length}).`,
        );
    }

    progress(id, 0.92, "Membuat file ZIP...");
    const zip = new JSZip();
    output.forEach((file) => zip.file(file.name, file.data));
    const zipData = await zip.generateAsync({
        type: "arraybuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
    });

    return {
        files: output,
        zip: {
            name: task.zipName,
            data: zipData,
        },
    };
}

scope.onmessage = (event) => {
    const { id, task } = event.data;

    void handleTask(id, task)
        .then((result) => {
            const transfer: Transferable[] = result.files.map(
                (file) => file.data,
            );
            transfer.push(result.zip.data);
            scope.postMessage({ id, type: "result", result }, transfer);
        })
        .catch((error: unknown) => {
            scope.postMessage({
                id,
                type: "error",
                message:
                    error instanceof Error
                        ? error.message
                        : "Gagal mengompres gambar.",
            });
        });
};
