/** A thumbnail's long side in pixels, every map's alike (Worlds' cards and the overview's). */
export const THUMBNAIL_SIDE = 320;
/** The image quality a thumbnail is written at. */
const QUALITY = 0.8;

/**
 * The one encoder every map's thumbnail goes through (FA4b, 12.1): the Surface map's, drawn from
 * the canvas as an export draws it (StudioCanvas.thumbnail), and the layer maps', drawn from their
 * own pixels (RasterThumbnail), so each is the same size, type and quality.
 */
export class MapThumbnail {
    /**
     * A canvas already drawn at its thumbnail's size, as a WebP (a JPEG where the browser can't
     * write WebP).
     * @param {HTMLCanvasElement} canvas
     * @returns {string} A data URL.
     */
    static encode(canvas) {
        const webp = canvas.toDataURL("image/webp", QUALITY);
        return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", QUALITY);
    }

    /** The scale that makes a map's long side THUMBNAIL_SIDE (or `side`) pixels, never above 1. */
    static scale(width, height, side = THUMBNAIL_SIDE) {
        return Math.min(1, side / Math.max(width, height));
    }
}
