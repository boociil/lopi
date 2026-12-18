import { runImageTaskFallback } from "./image-fallback";
import type {
    ImageProgress,
    ImageTask,
    ImageTaskResult,
    ImageWorkerResponse,
} from "./image-types";

let requestCounter = 0;

/**
 * Jalankan kompresi gambar di Web Worker. Jika browser tidak mendukung
 * worker/OffscreenCanvas, proses dijalankan di main thread sebagai fallback.
 */
export function runImageTask(
    task: ImageTask,
    onProgress?: (progress: ImageProgress) => void,
): Promise<ImageTaskResult> {
    return new Promise((resolve, reject) => {
        let worker: Worker;

        try {
            worker = new Worker(new URL("./image.worker.ts", import.meta.url), {
                type: "module",
            });
        } catch {
            runImageTaskFallback(task, onProgress).then(resolve, reject);
            return;
        }

        const id = (requestCounter += 1);
        let settled = false;

        const finishWithFallback = () => {
            if (settled) {
                return;
            }

            settled = true;
            worker.terminate();
            runImageTaskFallback(task, onProgress).then(resolve, reject);
        };

        worker.onmessage = (event: MessageEvent<ImageWorkerResponse>) => {
            const message = event.data;

            if (message.id !== id || settled) {
                return;
            }

            if (message.type === "progress") {
                onProgress?.(message.progress);
                return;
            }

            settled = true;
            worker.terminate();

            if (message.type === "result") {
                resolve(message.result);
            } else {
                // Worker bisa gagal karena fitur browser tidak lengkap
                // (mis. OffscreenCanvas). Coba sekali lagi di main thread.
                runImageTaskFallback(task, onProgress).then(resolve, () =>
                    reject(new Error(message.message)),
                );
            }
        };

        worker.onerror = (event) => {
            event.preventDefault();
            finishWithFallback();
        };

        worker.postMessage({ id, task });
    });
}
