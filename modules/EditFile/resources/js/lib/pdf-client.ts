import type {
    PdfProgress,
    PdfTask,
    PdfTaskResult,
    PdfWorkerResponse,
} from "./pdf-types";

let requestCounter = 0;

export function runPdfTask(
    task: PdfTask,
    onProgress?: (progress: PdfProgress) => void,
): Promise<PdfTaskResult> {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("./pdf.worker.ts", import.meta.url), {
            type: "module",
        });
        const id = (requestCounter += 1);

        worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
            const message = event.data;

            if (message.id !== id) {
                return;
            }

            if (message.type === "progress") {
                onProgress?.(message.progress);
                return;
            }

            worker.terminate();

            if (message.type === "result") {
                resolve(message.result);
            } else {
                reject(new Error(message.message));
            }
        };

        worker.onerror = (event) => {
            worker.terminate();
            reject(
                new Error(
                    event.message || "Gagal menjalankan proses PDF di browser.",
                ),
            );
        };

        worker.postMessage({ id, task });
    });
}
