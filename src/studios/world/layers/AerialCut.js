import { MapSettings } from "../app/MapSettings.js";
import { RegionalExtractor } from "../app/RegionalExtractor.js";
import { AerialFile } from "./AerialFile.js";
import { Frame } from "./Frame.js";

/** The most samples a carried climate grid keeps (as AerialMap's own). */
const CLIMATE_SAMPLES = 65536;

/**
 * What a regional world's cut takes from its parent's Aerial map (Layers 4b; plan §1 and §5, 4b
 * step 5), read once here so the cut (AERIAL_KIND.cut.entries) and the crop fingerprint
 * (`cut.print`) can't disagree, as UndergroundCut is for the Underground maps:
 *
 * - **Its sky carried:** its band, settings and seed, its own terrain settings scaled to the crop
 *   as the Surface map's are, its islands (land masks), strokes, rivers and faults moved into the
 *   crop's pixels (RegionalExtractor.forLayer), and the surface's temperature it was made from,
 *   on the crop. The regional world makes its terrain from them as the Aerial map's is made
 *   anywhere; it is never made again, refreshed or remade there (`carried`, no digest named).
 * - **Its run's and Populate's content:** its pins and labels in the crop, its regions (with who
 *   holds each cell), routes and influences on the regional world's own mesh, and a copy of its run
 *   on the crop (`parentRun`, RunCells.forRegion). Its run itself stays its parent's: Generate is
 *   off there, as on a held regional world.
 */
export class AerialCut {
    /**
     * What a cut takes of the map for a crop, for the crop fingerprint: its islands, rivers and
     * faults meeting the crop, its strokes (each moved with the crop, whichever it reaches), and its
     * pins, labels and routes in it; null when the map isn't made.
     * @param {object} map - The AerialMap.
     * @param {{cropBox: {x: number, y: number, width: number, height: number}}} plan
     */
    static taken(map, { cropBox }) {
        if (!map?.exists || !cropBox) return null;
        const box = { x0: cropBox.x, y0: cropBox.y, x1: cropBox.x + cropBox.width, y1: cropBox.y + cropBox.height };
        const meets = (points) => {
            const b = AerialCut.#bounds(points);
            return !!b && b.x1 >= box.x0 && b.x0 <= box.x1 && b.y1 >= box.y0 && b.y0 <= box.y1;
        };
        const inside = (item) => Number.isFinite(item?.x) && Number.isFinite(item?.y) && item.x >= box.x0 && item.x <= box.x1 && item.y >= box.y0 && item.y <= box.y1;
        const document = map.document;
        return {
            masks: (document.landMasks ?? []).filter((mask) => meets(mask.points)),
            rivers: (document.manualRivers ?? []).filter((river) => meets(river.points)),
            faults: (document.tectonicFaults ?? []).filter((fault) => meets(fault.points)),
            history: document.brushEngine?.history ?? map.strokesSaved ?? [],
            pins: (document.mapPins ?? []).filter(inside),
            labels: (document.mapLabels ?? []).filter(inside),
            routes: (document.mapRoutes ?? []).filter((route) => (route.waypoints ?? []).some(inside)),
        };
    }

    /**
     * What the crop fingerprint hashes of it (CropFingerprint, `cut.print`): its settings, band and
     * what the cut takes, by what shapes the land and what a cut carries of the rest; null with no
     * Aerial map made (so a world without one keeps its fingerprints).
     * @param {object} app
     * @param {object} plan
     */
    static print(app, plan) {
        const map = app.aerial?.made ?? null;
        const taken = AerialCut.taken(map, plan);
        if (!taken) return null;
        const point = (item) => ({ id: item.id, x: item.x, y: item.y, name: item.name ?? null });
        return {
            band: map.file.band,
            settings: map.file.settings,
            seed: map.file.seed,
            masks: taken.masks.map((mask) => ({ id: mask.id, points: mask.points })),
            rivers: taken.rivers.map((river) => ({ id: river.id, points: river.points })),
            faults: taken.faults.map((fault) => ({ id: fault.id, points: fault.points })),
            history: taken.history.length,
            pins: taken.pins.map((pin) => ({ ...point(pin), pinStyle: pin.pinStyle ?? null })),
            labels: taken.labels.map(point),
            routes: taken.routes.map((route) => ({ id: route.id, waypoints: route.waypoints })),
            run: map.document.modelRun?.run ?? null,
        };
    }

    /**
     * Whether a generated sky anchor the reader deleted lies near a crop (as
     * UndergroundCut.linkNear for the caverns' links): its id names its island ("ai<i>_<j>"),
     * placed by its grid cell of Island spacing (see Islands.build), a cell's margin round it. An
     * id that names no island, or a map with no spacing to place it by, counts as near.
     * @param {object|null} map - The AerialMap.
     * @param {string} id
     * @param {{x: number, y: number, width: number, height: number}} cropBox - In the map's pixels.
     * @param {ReturnType<typeof Frame.of>} frame - The open world's.
     * @returns {boolean}
     */
    static linkNear(map, id, cropBox, frame) {
        const cell = /^ai(\d+)_(\d+)$/.exec(id ?? "");
        const spacing = Number(map?.file?.settings?.spacingKm) / (frame.kmPerPx * frame.zoom);
        if (!cell || !(spacing > 0)) return true;
        const [i, j] = [Number(cell[1]), Number(cell[2])];
        const from = Frame.fromRoot(frame, (i - 1) * spacing, (j - 1) * spacing);
        const to = Frame.fromRoot(frame, (i + 2) * spacing, (j + 2) * spacing);
        return to.x >= cropBox.x && from.x <= cropBox.x + cropBox.width && to.y >= cropBox.y && from.y <= cropBox.y + cropBox.height;
    }

    /**
     * The regional world's entry for the map (`cut.entries`): its file carried, as RegionalExtractor
     * cuts the Surface map's, with its mesh opened for its regions and routes. None with no Aerial
     * map made.
     * @param {object} app - The studio, the parent world open.
     * @param {object} plan - The cut's plan (RegionalExtractor.planCrop).
     * @param {object} payload - The regional world's Surface map, as the cut made it.
     * @returns {Promise<object|null>} The file.
     */
    static async fileFor(app, plan, payload) {
        const map = app.aerial?.made ?? null;
        if (!map?.exists) return null;
        await map.openMesh();
        const mesh = { seed: map.own.mapSeed ?? map.file.seed, params: { latTop: payload.params?.latTop, latBottom: payload.params?.latBottom }, world: payload.world ?? null };
        const read = () => RegionalExtractor.forLayer(app, plan, mesh, map.strokesSaved ?? []);
        const cut = typeof app.onMap === "function" ? app.onMap(map.document, read) : read();
        const { file } = map;
        const own = AerialFile.own({ ...MapSettings.ownFrom(cut.own), generatorStale: false });
        const out = {
            version: file.version,
            name: file.name,
            seed: file.seed,
            band: file.band,
            settings: file.settings,
            madeFrom: null,
            madeAt: file.madeAt,
            own,
            islands: [],
            climate: AerialCut.climate(file.climate, plan),
            masks: cut.masks,
            history: cut.history,
            rivers: cut.rivers,
            faults: cut.faults,
            carried: true,
            ...(cut.mesh ? { mesh: cut.mesh } : {}),
            ...(cut.pins.length ? { pins: cut.pins } : {}),
            ...(cut.roads.length ? { roads: cut.roads } : {}),
            ...(cut.labels.length ? { labels: cut.labels } : {}),
            ...(cut.layerSets.length ? { layerSets: cut.layerSets, owners: cut.owners ?? {} } : {}),
            ...(cut.influences ? { influences: cut.influences } : {}),
            ...(cut.parentRun ? { parentRun: cut.parentRun } : {}),
            ...(cut.decorations.length ? { decorations: cut.decorations } : {}),
        };
        return AerialFile.write(out);
    }

    /**
     * The surface's temperature it was made from, on the crop: a grid of the regional world's
     * pixels, each sample the parent's under its middle. Null with none.
     * @param {{columns: number, rows: number, block: number, values: Uint8Array}|null} climate
     * @param {{cropBox: object, zoomScale: number, targetWidth: number, targetHeight: number}} plan
     */
    static climate(climate, { cropBox, zoomScale, targetWidth, targetHeight }) {
        if (!climate || !(zoomScale > 0)) return null;
        let block = Math.max(1, Math.round(climate.block * zoomScale));
        while (Math.ceil(targetWidth / block) * Math.ceil(targetHeight / block) > CLIMATE_SAMPLES) block++;
        const columns = Math.ceil(targetWidth / block);
        const rows = Math.ceil(targetHeight / block);
        const values = new Uint8Array(columns * rows);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const x = cropBox.x + ((column + 0.5) * block) / zoomScale;
                const y = cropBox.y + ((row + 0.5) * block) / zoomScale;
                const c = Math.min(climate.columns - 1, Math.max(0, Math.floor(x / climate.block)));
                const r = Math.min(climate.rows - 1, Math.max(0, Math.floor(y / climate.block)));
                values[row * columns + column] = climate.values[r * climate.columns + c];
            }
        }
        return { columns, rows, block, values };
    }

    /** A list of points' bounds, or null with none. */
    static #bounds(points) {
        if (!Array.isArray(points) || !points.length) return null;
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const point of points) {
            const x = Array.isArray(point) ? point[0] : point?.x;
            const y = Array.isArray(point) ? point[1] : point?.y;
            if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
            if (x < x0) x0 = x;
            if (y < y0) y0 = y;
            if (x > x1) x1 = x;
            if (y > y1) y1 = y;
        }
        return x0 <= x1 ? { x0, y0, x1, y1 } : null;
    }
}
