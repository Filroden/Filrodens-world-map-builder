import { PaintStrokes } from "./PaintStrokes.js";

/**
 * One paint stroke under way on a layer map (FA4c, 2.1): its points, the brush's last stamp and
 * the pixels it has changed so far, the brush's radius held once (PaintStrokes.size). The Geology
 * map's rock and an Underground map's biomes both paint through it; each map says what a stroke
 * paints (its code), where it may paint (the buffer stamped), and what ending it does (the Geology
 * map rebuilds its paint from every stroke, an Underground map keeps the live paint, as a replay
 * paints the same pixels). The Surface map's biome strokes stay BrushEngine's (see PaintStrokes).
 */
export class PaintSession {
    /**
     * @param {string} field - What the stroke names what it paints by ("rock", "biome").
     * @param {*} value - What it paints, or null to erase.
     * @param {number} size - The brush's radius in map pixels.
     */
    constructor(field, value, size) {
        /** The stroke as saved: what it paints, its radius and its points. */
        this.stroke = { [field]: value ?? null, size: PaintStrokes.size(size), points: [] };
        /** The brush's last stamp (see PaintStrokes.stampTo). */
        this.cursor = null;
        /** Every pixel the stroke has changed so far, or null. */
        this.bounds = null;
    }

    /**
     * The stroke taken on to (x, y), its stamps written into the buffer.
     * @param {number} x
     * @param {number} y
     * @param {number} code - The code it paints (0 erases).
     * @param {Uint8Array|Uint8Array[]} target - The buffer, or buffers, it stamps.
     * @param {number} width
     * @param {number} height
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null} The pixels changed, or null.
     */
    extend(x, y, code, target, width, height) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        this.stroke.points.push({ x, y });
        const { bounds, cursor } = PaintStrokes.stampTo(this.stroke, code, this.cursor, x, y, target, width, height);
        this.cursor = cursor;
        this.bounds = PaintStrokes.union(this.bounds, bounds);
        return bounds;
    }

    /** Whether it has painted anything (a stroke with no points is no step). */
    get painted() {
        return this.stroke.points.length > 0;
    }
}
