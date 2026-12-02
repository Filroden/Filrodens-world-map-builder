/** A thumbnail's long side in pixels, as the Surface map's (StudioCanvas.thumbnail). */
export const THUMBNAIL_SIDE = 320;
/** The image quality a thumbnail is written at. */
const QUALITY = 0.8;

/**
 * A small picture of a map drawn from its own pixels (Sub B2a2: the Geology map's and each
 * Underground map's thumbnail, which the canvas can't draw while another map is shown): the RGBA
 * pixels scaled down to THUMBNAIL_SIDE on their long side, as a WebP (a JPEG where the browser
 * can't write WebP), as the Surface map's thumbnail is.
 */
export class RasterThumbnail {
    /**
     * @param {Uint8Array} pixels - RGBA, width × height.
     * @param {number} width
     * @param {number} height
     * @param {number} [side]
     * @returns {string|null} A data URL, or null where no canvas can be made (a test).
     */
    static of(pixels, width, height, side = THUMBNAIL_SIDE) {
        const document = globalThis.document;
        if (!document?.createElement || !(width > 0) || !(height > 0) || pixels?.length !== width * height * 4) return null;
        try {
            const full = document.createElement("canvas");
            full.width = width;
            full.height = height;
            const context = full.getContext("2d");
            if (!context?.putImageData) return null;
            context.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length), width, height), 0, 0);
            const scale = Math.min(1, side / Math.max(width, height));
            const small = document.createElement("canvas");
            small.width = Math.max(1, Math.round(width * scale));
            small.height = Math.max(1, Math.round(height * scale));
            const target = small.getContext("2d");
            target.imageSmoothingQuality = "high";
            target.drawImage(full, 0, 0, small.width, small.height);
            const webp = small.toDataURL("image/webp", QUALITY);
            return webp.startsWith("data:image/webp") ? webp : small.toDataURL("image/jpeg", QUALITY);
        } catch (error) {
            console.warn("FWMB | A map's thumbnail could not be drawn:", error);
            return null;
        }
    }
}
