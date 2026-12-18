import { Loader2 } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type ProcessingState = {
    value: number;
    message: string;
};

export function ProcessingCard({
    state,
    title = "Sedang memproses...",
    className,
}: {
    state: ProcessingState;
    title?: string;
    className?: string;
}) {
    const percent = Math.round(Math.min(1, Math.max(0, state.value)) * 100);

    return (
        <Card className={cn("border-primary/30 bg-primary/5", className)}>
            <CardContent className="space-y-3">
                <div className="flex items-center gap-3">
                    <Loader2 className="size-5 animate-spin text-primary" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                            {state.message}
                        </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-primary">
                        {percent}%
                    </span>
                </div>
                <div
                    className="h-2 overflow-hidden rounded-full bg-primary/15"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                >
                    <div
                        className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                        style={{ width: `${percent}%` }}
                    />
                </div>
            </CardContent>
        </Card>
    );
}
