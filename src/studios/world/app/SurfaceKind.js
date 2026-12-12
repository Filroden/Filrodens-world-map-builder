import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { SurfacePage } from "./SurfacePage.js";
import { MapMarks } from "./MapMarks.js";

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

    /** The shortcuts sheet's heading over its tools (a key). */
    sheetTitle: "FILRODENSWMB.UI.LayerSurfaceFull",

    maps(app) {
        // Not made yet: Make the Surface map takes its card's place (the overview)
        if (app.surfaceMade === false) return [];
        const document = app.worldMaps?.().find((map) => map.type === MAP_TYPES.SURFACE)?.document ?? null;
        return [{ id: WorldRecord.openId(MAP_TYPES.SURFACE, app.currentSaveId ?? null), savedId: app.currentSaveId ?? null, map: document }];
    },

    /** The Surface map drawn from the canvas, only while no other map is drawn over its terrain. */
    thumbnail(app) {
        if (app.canvasEngine?.geologyShown || app.canvasEngine?.undergroundShown) return null;
        return app.canvasEngine?.thumbnail?.() ?? null;
    },

    /**
     * Its card's own lines (FA4c, 9.3; the rest is every card's, see WorldOverview.card): whether it
     * has been populated, read from its own document whichever map is in view (FA2, 7.4), as the
     * layer switcher reads it; its marks with the world's regional mark; and its picture as it is
     * now when it has changed since it was saved, or was never saved.
     */
    card(app, _entry, record) {
        const read = () => MapMarks.state(app);
        const state = typeof app.onSurface === "function" ? app.onSurface(read) : read();
        return {
            go: "showMap",
            meta: platform.i18n.localize(!state.hasRun ? "FILRODENSWMB.UI.OverviewShaped" : state.runEdited ? "FILRODENSWMB.UI.OverviewRunEdited" : "FILRODENSWMB.UI.OverviewRun"),
            marks: MapMarks.of(state),
            thumbnail: (!app.isDirty && record?.thumbnail) || drawnSurface(app) || record?.thumbnail || null,
        };
    },

    /**
     * Its page (see SurfacePage), from its data with its world's settings merged in, and its links.
     * @param {object} _app
     * @param {{payload: object, links?: string[]}} map
     */
    page: (_app, { payload, links = [] }) => SurfacePage.of(payload, { title: SURFACE_KIND.title(), links }),
});

/**
 * The Surface map drawn as it is now, kept until the map changes again (its surfaceStamp): drawing
 * it reads the whole map back from the GPU, so the overview does not draw it again on each render
 * while only a settlement map changed (L-surface step 4b). Kept on the Surface map's document (Sub
 * B2a1, RF's carried rule: no longer in a WeakMap keyed on the studio). While another map is drawn
 * over the Surface map's terrain, the canvas can't draw it: its card keeps the one it has (Sub B2a2).
 * @returns {string|null}
 */
function drawnSurface(app) {
    const key = `${app.currentSaveId ?? ""}:${app.surfaceStamp ?? ""}`;
    const document = app.worldMaps?.().find((map) => map.type === MAP_TYPES.SURFACE)?.document ?? null;
    const kept = document?.drawnThumbnail;
    if (kept?.key === key && kept.url) return kept.url;
    const url = SURFACE_KIND.thumbnail(app);
    if (url && document) document.drawnThumbnail = { key, url };
    return url;
}
