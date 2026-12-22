import { PaintStrokes } from "../tools/PaintStrokes.js";
import { Tunnels } from "./Tunnels.js";

/**
 * What a regional world's cut takes from one of its parent's Underground maps (FA2, 13.2), read
 * once here so the cut (UndergroundMap.fileForCut) and the crop fingerprint (CropFingerprint) can't
 * disagree, as GeologyCut is both for the Geology map:
 *
 * - **Caverns** whose outline meets the crop (root-world records, taken whole).
 * - **Tunnels** whose drawn line crosses the crop, at the cut's zoom, even with both ends outside
 *   (the cut traces each again on the regional world's mesh, cut at its edges).
 * - **Generated caverns deleted** whose grid cell, with a cell's margin, meets the crop: a generated
 *   cavern lies inside its cell (see Realm), its outline within a cell of it.
 * - **Painted biomes' strokes** reaching the crop.
 * - **Its run's pins and labels** (B3b) standing in the crop; its regions and roads go by its mesh
 *   (RegionalMesh.extractRegionalVectors, in UndergroundMap.fileForCut).
 *
 * Everything in this map's pixels; the crop as the cut's plan has it.
 */
export class UndergroundCut {
    /**
     * What a cut takes from a map for a crop, or null when the map isn't made.
     * @param {object} map - An Underground map (UndergroundMap), made.
     * @param {{cropBox: {x: number, y: number, width: number, height: number}, zoomScale: number}} plan
     * @returns {{caverns: object[], routes: Array<{route: object, line: Array<[number, number]>}>, removed: string[], strokes: object[], pins: object[], labels: object[]}|null}
     */
    static of(map, { cropBox, zoomScale }) {
        if (!map?.exists || !cropBox) return null;
        const box = { x0: cropBox.x, y0: cropBox.y, x1: cropBox.x + cropBox.width, y1: cropBox.y + cropBox.height };
        const meets = (b) => b.x1 >= box.x0 && b.x0 <= box.x1 && b.y1 >= box.y0 && b.y0 <= box.y1;
        const caverns = map.caverns.filter((cavern) => meets(UndergroundCut.#bounds(map.toMap(cavern.points))));
        const mesh = map.meshSession?.mesh ?? null;
        const routes = [];
        if (mesh) {
            for (const route of map.routes) {
                const line = Tunnels.drawnLine(route, mesh, { scale: zoomScale > 0 ? zoomScale : 1, seed: map.file.network?.seed ?? 0 });
                if (UndergroundCut.crosses(line, box)) routes.push({ route, line });
            }
        }
        const removed = map.removed.filter((id) => UndergroundCut.near(map, id, cropBox)).sort();
        const strokes = (map.file.strokes ?? []).filter((stroke) => {
            const bounds = PaintStrokes.bounds(stroke);
            return !!bounds && meets({ x0: bounds.minX, y0: bounds.minY, x1: bounds.maxX, y1: bounds.maxY });
        });
        const inside = (item) => Number.isFinite(item?.x) && Number.isFinite(item?.y) && item.x >= box.x0 && item.x <= box.x1 && item.y >= box.y0 && item.y <= box.y1;
        const pins = (map.document?.mapPins ?? []).filter(inside);
        const labels = (map.document?.mapLabels ?? []).filter(inside);
        return { caverns, routes, removed, strokes, pins, labels };
    }

    /**
     * Whether a line (map pixels) crosses a box: a point inside it, or a segment passing through it.
     * @param {Array<[number, number]>} line
     * @param {{x0: number, y0: number, x1: number, y1: number}} box
     * @returns {boolean}
     */
    static crosses(line, box) {
        const inside = ([x, y]) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
        for (let k = 0; k < line.length; k++) {
            if (inside(line[k])) return true;
            if (k && UndergroundCut.#segmentMeets(line[k - 1], line[k], box)) return true;
        }
        return false;
    }

    /** Whether a segment meets a box (Liang and Barsky's clipping, kept to a yes or no). */
    static #segmentMeets([ax, ay], [bx, by], box) {
        let t0 = 0;
        let t1 = 1;
        const dx = bx - ax;
        const dy = by - ay;
        for (const [p, q] of [
            [-dx, ax - box.x0],
            [dx, box.x1 - ax],
            [-dy, ay - box.y0],
            [dy, box.y1 - ay],
        ]) {
            if (p === 0) {
                if (q < 0) return false;
                continue;
            }
            const t = q / p;
            if (p < 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
            if (t0 > t1) return false;
        }
        return true;
    }

    /**
     * Whether a generated cavern, by id, lies near a crop: its grid cell, a cell's margin round it,
     * meets the crop (a generated cavern lies inside its cell, its outline within a cell of it; see
     * Realm). An id that names no cell, or a map with no spacing to place it by, counts as near.
     * @param {object} map - An Underground map (UndergroundMap).
     * @param {string} id - A generated cavern's id ("c<i>_<j>").
     * @param {{x: number, y: number, width: number, height: number}} cropBox - In the map's pixels.
     * @returns {boolean}
     */
    static near(map, id, cropBox) {
        const cell = /^c(\d+)_(\d+)$/.exec(id ?? "");
        const spacing = map?.file?.network?.spacingPx;
        if (!cell || !(spacing > 0)) return true;
        const [i, j] = [Number(cell[1]), Number(cell[2])];
        const b = UndergroundCut.#bounds(map.toMap([(i - 1) * spacing, (j - 1) * spacing, (i + 2) * spacing, (j + 2) * spacing]));
        return b.x1 >= cropBox.x && b.x0 <= cropBox.x + cropBox.width && b.y1 >= cropBox.y && b.y0 <= cropBox.y + cropBox.height;
    }

    /**
     * Whether a generated link the reader deleted lies near a crop (FA2, 13.2): its id names its
     * cavern (a cave mouth's, "m<cavern>", or a run's gate's, "g<cavern>", on the top band) or caverns (a shaft's,
     * "s<number>-<upper>-<lower>", the upper on the map of that number), placed by its cell (see
     * near). An id that names none it can place counts as near.
     * @param {object[]} maps - The world's Underground maps, by depth.
     * @param {string} id
     * @param {{x: number, y: number, width: number, height: number}} cropBox
     * @returns {boolean}
     */
    static linkNear(maps, id, cropBox) {
        const made = maps.filter((map) => map.exists);
        const mouth = /^[mg](c\d+_\d+)$/.exec(id ?? "");
        if (mouth) return !made[0] || UndergroundCut.near(made[0], mouth[1], cropBox);
        const shaft = /^s(\d+)-(c\d+_\d+)-c\d+_\d+$/.exec(id ?? "");
        if (!shaft) return true;
        const upper = made.find((map) => map.file.number === Number(shaft[1]));
        return !upper || UndergroundCut.near(upper, shaft[2], cropBox);
    }

    /** The bounds of points given as [x0, y0, x1, y1, …]. */
    static #bounds(points) {
        const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        for (let k = 0; k + 1 < points.length; k += 2) {
            b.x0 = Math.min(b.x0, points[k]);
            b.x1 = Math.max(b.x1, points[k]);
            b.y0 = Math.min(b.y0, points[k + 1]);
            b.y1 = Math.max(b.y1, points[k + 1]);
        }
        return b;
    }
}
