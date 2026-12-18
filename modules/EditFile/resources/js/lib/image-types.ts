export type ImageTaskFile = {
    name: string;
    type: string;
    data: ArrayBuffer;
};

export type ImageTask = {
    files: ImageTaskFile[];
    quality: number;
    maxWidth?: number;
    maxHeight?: number;
    zipName: string;
};

export type ImageProgress = {
    value: number;
    message: string;
};

export type ImageOutputFile = {
    name: string;
    type: string;
    data: ArrayBuffer;
    originalSize: number;
    resultSize: number;
    width: number;
    height: number;
};

export type ImageTaskResult = {
    files: ImageOutputFile[];
    zip: {
        name: string;
        data: ArrayBuffer;
    };
};

export type ImageWorkerRequest = {
    id: number;
    task: ImageTask;
};

export type ImageWorkerResponse =
    | { id: number; type: "progress"; progress: ImageProgress }
    | { id: number; type: "result"; result: ImageTaskResult }
    | { id: number; type: "error"; message: string };
