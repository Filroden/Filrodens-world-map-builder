import { FILRODENSWMB } from "../../../config.js";
import { Caverns } from "../layers/Caverns.js";
import { Frame } from "../layers/Frame.js";
import { WorldLinks } from "./WorldLinks.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** Each cavern record's heart and radius in root pixels, worked out once (a record is replaced, never changed, when edited). */
const hearts = new WeakMap();
const heartOf = (record) => {
    if (!hearts.has(record)) {
        const [x, y] = Caverns.heartOf(record);
        hearts.set(record, { x, y, r: Caverns.radiusOf(record) });
    }
    return hearts.get(record);
};

/**
 * What an Underground map's run (B3b; see BandGeneration) reads of the maps above it, in one place
 * for the run and its fingerprint (UNDERGROUND_INPUTS in RunInputs), so the run is out of date only
 * when what it read has changed (Ken's answer to b3-plan.md §10, 3: `surfaceRun` and `above`
 * fingerprint only what the band reads):
 *
 * - **taken:** the deposits the runs above work (the Surface map's mines and the places working
 *   one, then each band's above), never worked again below;
 * - **clearOf:** the surface's settlements and case B's gates (their pins, in root pixels), which
 *   the top band's gates keep clear of.
 */
export const BandReads = Object.freeze({
    /** The band (UndergroundMap) whose document is the studio's now, or null. */
    bandIn(app) {
        return app.underground?.ordered?.find((map) => map.document === app.document) ?? null;
    },

    /** Whether a band is the world's top band (the first made, by depth): the one with ways up to the surface. */
    isTop(app, map) {
        return !!map && (app.underground?.ordered ?? []).find((band) => band.exists) === map;
    },

    /**
     * The deposits the runs above a band work, by id: the Surface map's mine pins and the places
     * working one, and each band's above it (their pins' `mine`).
     * @returns {Set<string>}
     */
    takenAbove(app, map) {
        const taken = new Set();
        const add = (pins) => {
            for (const pin of pins ?? []) {
                const deposit = pin.generated?.mine?.deposit ?? pin.modelled?.mine?.deposit;
                if (deposit !== undefined && deposit !== null) taken.add(String(deposit));
            }
        };
        add(typeof app.onSurface === "function" ? app.onSurface(() => app.mapPins) : null);
        for (const band of app.underground?.ordered ?? []) {
            if (band === map) break;
            add(band.document?.mapPins);
        }
        return taken;
    },

    /**
     * The taken deposits a band could reach (within a mine's reach of one of its caverns): those it
     * reads, for its fingerprint. Each as `id:x:y`, sorted.
     * @returns {string[]}
     */
    takenInReach(app, map, deposits) {
        const taken = BandReads.takenAbove(app, map);
        if (!taken.size || !map?.caverns?.length) return [];
        const frame = map.frame();
        const reachPx = FILRODENSWMB.GENERATOR.UNDERGROUND.MINE.REACH_KM / frame.kmPerPx;
        const hearts = map.caverns.map((record) => {
            const [rx, ry] = Caverns.heartOf(record);
            const at = Frame.fromRoot(frame, rx, ry);
            return { x: at.x, y: at.y, r: Caverns.radiusOf(record) * frame.zoom + reachPx };
        });
        return (deposits ?? [])
            .filter((deposit) => taken.has(String(deposit.id)) && hearts.some((heart) => ExactMath.hypot(heart.x - deposit.x, heart.y - deposit.y) <= heart.r))
            .map((deposit) => `${deposit.id}:${deposit.x}:${deposit.y}`)
            .sort();
    },

    /**
     * Case B's places on the Surface map (U-surface): each stands at its gate, so a band's gate
     * keeps clear of it. In root pixels.
     * @returns {{x: number, y: number}[]}
     */
    caseBGates(app) {
        if (typeof app.onSurface !== "function") return [];
        const frame = WorldLinks.frame(app);
        return app.onSurface(() => (app.mapPins ?? []).filter((pin) => pin.generated?.kind === "underground" && Number.isFinite(pin.x) && Number.isFinite(pin.y)).map((pin) => Frame.toRoot(frame, pin.x, pin.y)));
    },

    /**
     * The points the top band's gates keep clear of (the surface's settlements and case B's
     * gates), only those near enough a cavern of the band to matter, in root pixels, rounded.
     * @returns {string[]}
     */
    clearOfInReach(app, map) {
        // The settlements alone, not the surface's digest (B3c: read on every look at the bands)
        const surface = WorldLinks.settlementsNow(app);
        if (!surface || !map?.caverns?.length) return [];
        const clearPx = FILRODENSWMB.GENERATOR.BAND.GATE_CLEAR_KM / surface.kmPerRootPx;
        // Each cavern's reach, found from a grid of cells as wide as the widest (B3c: read on every look)
        const reaches = map.caverns.map((record) => {
            const heart = heartOf(record);
            return { x: heart.x, y: heart.y, r: heart.r + clearPx };
        });
        const cell = Math.max(1, ...reaches.map((reach) => reach.r));
        const grid = new Map();
        for (const reach of reaches) {
            const key = `${Math.floor(reach.x / cell)},${Math.floor(reach.y / cell)}`;
            if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(reach);
        }
        const near = (point) => {
            const cx = Math.floor(point.x / cell);
            const cy = Math.floor(point.y / cell);
            for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) for (const reach of grid.get(`${gx},${gy}`) ?? []) if (ExactMath.hypot(reach.x - point.x, reach.y - point.y) <= reach.r) return true;
            return false;
        };
        return [...surface.settlements, ...BandReads.caseBGates(app)]
            .filter(near)
            .map((point) => `${Math.round(point.x)}:${Math.round(point.y)}`)
            .sort();
    },
});
