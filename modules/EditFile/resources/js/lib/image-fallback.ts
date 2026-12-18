import JSZip from "jszip";
import UPNG from "upng-js";

import type {
    ImageOutputFile,
    ImageProgress,
    ImageTask,
    ImageTaskFile,
    ImageTaskResult,
} from "./image-types";

function normalizeType(type: string): "image/jpeg" | "image/png" {
    return type === "image/jpeg" || type === "image/jpg"
        ? "image/jpeg"
        : "image/png";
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
    return quality >= 1
        ? 0
        : Math.max(2, Math.min(256, Math.round(256 * quality)));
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

function canvasToBlob(
    canvas: HTMLCanvasElement,
    type: string,
    quality?: number,
): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("Gagal mengubah canvas menjadi gambar."));
                }
            },
            type,
            quality,
        );
    });
}

async function compressImage(
    file: ImageTaskFile,
    quality: number,
    maxWidth?: number,
    maxHeight?: number,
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
        const canvas = document.createElement("canvas");
        canvas.width = size.width;
        canvas.height = size.height;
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
            const blob = await canvasToBlob(
                canvas,
                "image/jpeg",
                Math.min(1, Math.max(0.1, quality)),
            );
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

export async function runImageTaskFallback(
    task: ImageTask,
    onProgress?: (progress: ImageProgress) => void,
): Promise<ImageTaskResult> {
    const output: ImageOutputFile[] = [];

    for (let index = 0; index < task.files.length; index += 1) {
        const file = task.files[index];

        onProgress?.({
            value: index / Math.max(1, task.files.length),
            message: `Memproses ${file.name} (${index + 1}/${task.files.length})...`,
        });

        output.push(
            await compressImage(
                file,
                task.quality,
                task.maxWidth,
                task.maxHeight,
            ),
        );

        onProgress?.({
            value: (index + 1) / Math.max(1, task.files.length),
            message: `${file.name} selesai (${index + 1}/${task.files.length}).`,
        });
    }

    onProgress?.({ value: 0.92, message: "Membuat file ZIP..." });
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
