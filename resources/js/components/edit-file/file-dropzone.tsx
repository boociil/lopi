import * as React from "react";
import {
    ChevronDown,
    ChevronUp,
    FileUp,
    Trash2,
    UploadCloud,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/edit-file/utils";

export type DropzoneFile = {
    id: string;
    file: File;
};

type FileDropzoneProps = {
    accept: string;
    files: DropzoneFile[];
    onFilesChange: (files: DropzoneFile[]) => void;
    multiple?: boolean;
    reorderable?: boolean;
    hint?: string;
    disabled?: boolean;
};

function acceptsFile(file: File, accept: string): boolean {
    if (!accept.trim()) {
        return true;
    }

    const rules = accept
        .split(",")
        .map((rule) => rule.trim().toLowerCase())
        .filter(Boolean);

    const name = file.name.toLowerCase();
    const type = file.type.toLowerCase();

    return rules.some((rule) => {
        if (rule.startsWith(".")) {
            return name.endsWith(rule);
        }

        if (rule.endsWith("/*")) {
            return type.startsWith(rule.slice(0, -1));
        }

        return type === rule;
    });
}

function createId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function FileDropzone({
    accept,
    files,
    onFilesChange,
    multiple = false,
    reorderable = false,
    hint,
    disabled = false,
}: FileDropzoneProps) {
    const inputRef = React.useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = React.useState(false);

    const addFiles = React.useCallback(
        (incoming: FileList | File[]) => {
            const accepted = Array.from(incoming).filter((file) =>
                acceptsFile(file, accept),
            );

            if (accepted.length === 0) {
                return;
            }

            const mapped = accepted.map((file) => ({
                id: createId(),
                file,
            }));

            if (!multiple) {
                onFilesChange(mapped.slice(0, 1));
                return;
            }

            const existing = new Set(
                files.map(
                    (item) =>
                        `${item.file.name}:${item.file.size}:${item.file.lastModified}`,
                ),
            );
            const unique = mapped.filter(
                (item) =>
                    !existing.has(
                        `${item.file.name}:${item.file.size}:${item.file.lastModified}`,
                    ),
            );

            if (unique.length > 0) {
                onFilesChange([...files, ...unique]);
            }
        },
        [accept, files, multiple, onFilesChange],
    );

    const move = (index: number, direction: -1 | 1) => {
        const target = index + direction;

        if (target < 0 || target >= files.length) {
            return;
        }

        const next = [...files];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        onFilesChange(next);
    };

    const remove = (id: string) => {
        onFilesChange(files.filter((item) => item.id !== id));
    };

    return (
        <div className="space-y-3">
            <div
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-disabled={disabled}
                onClick={() => !disabled && inputRef.current?.click()}
                onKeyDown={(event) => {
                    if (disabled) {
                        return;
                    }

                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        inputRef.current?.click();
                    }
                }}
                onDragOver={(event) => {
                    if (disabled) {
                        return;
                    }

                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                    if (disabled) {
                        return;
                    }

                    event.preventDefault();
                    setDragging(false);
                    addFiles(event.dataTransfer.files);
                }}
                className={cn(
                    "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                    dragging
                        ? "border-primary bg-primary/5"
                        : "border-muted-foreground/25 hover:border-primary/60 hover:bg-muted/40",
                    disabled && "pointer-events-none opacity-60",
                )}
            >
                <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform group-hover:scale-105">
                    <UploadCloud className="size-6" />
                </div>
                <div className="space-y-1">
                    <p className="text-sm font-medium">
                        {dragging
                            ? "Lepaskan file di sini"
                            : "Klik atau tarik file ke sini"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {hint ?? accept.toUpperCase()}
                    </p>
                </div>
                <input
                    ref={inputRef}
                    type="file"
                    accept={accept}
                    multiple={multiple}
                    hidden
                    onChange={(event) => {
                        if (event.target.files) {
                            addFiles(event.target.files);
                        }

                        event.target.value = "";
                    }}
                />
            </div>

            {files.length > 0 && (
                <ul className="space-y-2">
                    {files.map((item, index) => (
                        <li
                            key={item.id}
                            className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2"
                        >
                            {reorderable ? (
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                    {index + 1}
                                </span>
                            ) : (
                                <FileUp className="size-4 shrink-0 text-muted-foreground" />
                            )}

                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">
                                    {item.file.name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {formatBytes(item.file.size)}
                                </p>
                            </div>

                            {reorderable && (
                                <div className="flex items-center gap-1">
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="size-7"
                                        disabled={index === 0}
                                        onClick={() => move(index, -1)}
                                        aria-label="Naikkan urutan"
                                    >
                                        <ChevronUp className="size-4" />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="size-7"
                                        disabled={index === files.length - 1}
                                        onClick={() => move(index, 1)}
                                        aria-label="Turunkan urutan"
                                    >
                                        <ChevronDown className="size-4" />
                                    </Button>
                                </div>
                            )}

                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-7 text-muted-foreground hover:text-destructive"
                                onClick={() => remove(item.id)}
                                aria-label={`Hapus ${item.file.name} dari daftar`}
                            >
                                <Trash2 className="size-4" />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
