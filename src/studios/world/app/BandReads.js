import { FILRODENSWMB } from "../../../config.js";
import { Caverns } from "../layers/Caverns.js";
import { Frame } from "../layers/Frame.js";
import { WorldLinks } from "./WorldLinks.js";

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
            .filter((deposit) => taken.has(String(deposit.id)) && hearts.some((heart) => Math.hypot(heart.x - deposit.x, heart.y - deposit.y) <= heart.r))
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
        const surface = WorldLinks.surfaceNow(app);
        if (!surface || !map?.caverns?.length) return [];
        const clearPx = FILRODENSWMB.GENERATOR.BAND.GATE_CLEAR_KM / surface.kmPerRootPx;
        const hearts = map.caverns.map((record) => {
            const [x, y] = Caverns.heartOf(record);
            return { x, y, r: Caverns.radiusOf(record) + clearPx };
        });
        return [...surface.settlements, ...BandReads.caseBGates(app)]
            .filter((point) => hearts.some((heart) => Math.hypot(heart.x - point.x, heart.y - point.y) <= heart.r))
            .map((point) => `${Math.round(point.x)}:${Math.round(point.y)}`)
            .sort();
    },
});
