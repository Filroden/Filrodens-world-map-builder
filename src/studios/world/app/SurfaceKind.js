import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { SurfacePage } from "./SurfacePage.js";
import { WorldOverview } from "./WorldOverview.js";

/**
 * The Surface map's registration (FA4b; see MapKinds): what it shares with every map type (its
 * title, its maps, its thumbnail, its card and its page). It is not a layer map: it has no file
 * header, cut, transfer or history of its own, being the world's map file (MapSerializer), cut by
 * RegionalExtractor and stepped by the document's ledger.
 */
export const SURFACE_KIND = Object.freeze({
    type: MAP_TYPES.SURFACE,
    layer: false,
    icon: "landscape",

    title: () => platform.i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"),

    maps(app) {
        if (!app.surfaceMade) return [];
        const document = app.worldMaps?.().find((map) => map.type === MAP_TYPES.SURFACE)?.document ?? null;
        return [{ id: WorldRecord.openId(MAP_TYPES.SURFACE, app.currentSaveId ?? null), savedId: app.currentSaveId ?? null, map: document }];
    },

    /** The Surface map drawn from the canvas, only while no other map is drawn over its terrain. */
    thumbnail(app) {
        if (app.canvasEngine?.geologyShown || app.canvasEngine?.undergroundShown) return null;
        return app.canvasEngine?.thumbnail?.() ?? null;
    },

    // Today's code, which FA4c makes one (9.3)
    card: (app) => WorldOverview.surface(app),

    /**
     * Its page (see SurfacePage), from its data with its world's settings merged in, and its links.
     * @param {object} _app
     * @param {{payload: object, links?: string[]}} map
     */
    page: (_app, { payload, links = [] }) => SurfacePage.of(payload, { title: SURFACE_KIND.title(), links }),
});
