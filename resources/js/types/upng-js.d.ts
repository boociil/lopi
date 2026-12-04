declare module "upng-js" {
    export type UpngImage = {
        width: number;
        height: number;
        depth: number;
        ctype: number;
        frames: unknown[];
        tabs: Record<string, unknown>;
        data: Uint8Array;
    };

    const UPNG: {
        decode(buffer: ArrayBuffer): UpngImage;
        toRGBA8(image: UpngImage): ArrayBuffer[];
        encode(
            frames: ArrayBuffer[],
            width: number,
            height: number,
            colorCount: number,
            delays?: number[],
        ): ArrayBuffer;
    };

    export default UPNG;
}
