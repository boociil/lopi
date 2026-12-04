export type PdfSplitRange = {
    start: number;
    end: number;
    label: string;
};

export type PdfTask =
    | {
          kind: "compress";
          fileName: string;
          data: ArrayBuffer;
      }
    | {
          kind: "count";
          fileName: string;
          data: ArrayBuffer;
      }
    | {
          kind: "merge";
          files: { name: string; data: ArrayBuffer }[];
      }
    | {
          kind: "split";
          fileName: string;
          data: ArrayBuffer;
          ranges: PdfSplitRange[];
      };

export type PdfProgress = {
    value: number;
    message: string;
};

export type PdfOutputFile = {
    name: string;
    data: ArrayBuffer;
    label?: string;
};

export type PdfTaskResult =
    | {
          kind: "count";
          pages: number;
      }
    | {
          kind: "single";
          file: PdfOutputFile;
          originalSize: number;
          resultSize: number;
          pages: number;
          note?: string;
      }
    | {
          kind: "split";
          files: PdfOutputFile[];
          zip: PdfOutputFile;
          originalSize: number;
          totalPages: number;
      };

export type PdfWorkerRequest = {
    id: number;
    task: PdfTask;
};

export type PdfWorkerResponse =
    | { id: number; type: "progress"; progress: PdfProgress }
    | { id: number; type: "result"; result: PdfTaskResult }
    | { id: number; type: "error"; message: string };
