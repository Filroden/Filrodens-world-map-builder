import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { SurfacePage } from "./SurfacePage.js";
import { MapMarks } from "./MapMarks.js";
import { GroundReading } from "./GroundReading.js";
import { HistoryView } from "./HistoryView.js";
import { ThematicView } from "./ThematicView.js";
import { TravelView } from "./TravelView.js";
import { SettlementSource } from "../settlement/SettlementSource.js";

/** Reads the Surface map's state whichever map is in view (see MapStudio.onSurface). */
const onSurface = (app, read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());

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

    /** Its tick in a culture's Lives (Layers 4b; see GeneratorSettings.livesOf). */
    lives: Object.freeze({ label: "FILRODENSWMB.UI.CultureLivesSurface", hint: "FILRODENSWMB.UI.CultureLivesSurfaceHint" }),

    /**
     * Its settlement maps (L-under b; see MapKinds and SettlementMaps): its towns, its places below
     * (case B) and its mines, read from the Surface map's own document; a report's inset is its
     * picture, drawn whichever map is in view (the Geology or an Underground map put away for it).
     */
    settlements: Object.freeze({
        source: (app) => onSurface(app, () => SettlementSource.of(app)),
        pin: (app, _entry, pinId) => onSurface(app, () => SettlementSource.pin(app, pinId)),
        inset: (app) => (app.aerialShown ? null : { surface: true }),
    }),

    maps(app) {
        // Not made yet: Make the Surface map takes its card's place (the overview)
        if (app.surfaceMade === false) return [];
        const document = app.worldMaps?.().find((map) => map.type === MAP_TYPES.SURFACE)?.document ?? null;
        return [{ id: WorldRecord.openId(MAP_TYPES.SURFACE, app.currentSaveId ?? null), savedId: app.currentSaveId ?? null, map: document }];
    },

    /** The Surface map drawn from the canvas, only while no other map is drawn over its terrain. */
    thumbnail(app) {
        if (app.canvasEngine?.geologyShown || app.canvasEngine?.undergroundShown || app.canvasEngine?.skyShown) return null;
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
     * The information bar on it (FA4d, 10.1; see MapReadout): the ground's height, moisture,
     * temperature and biome, the same reading Inspect's ground row gives (GroundReading); and the
     * thematic view shown, History's realm and Travel's days under the pointer.
     */
    readout: Object.freeze({
        rows: Object.freeze([
            { key: "elev", label: "FILRODENSWMB.UI.ReadoutElevation" },
            { key: "mois", label: "FILRODENSWMB.UI.ReadoutMoisture" },
            { key: "temp", label: "FILRODENSWMB.UI.ReadoutTemperature" },
            { key: "biome", label: "FILRODENSWMB.UI.ReadoutBiome" },
        ]),
        at(app, x, y) {
            const ground = app.currentElevationData ? GroundReading.at(app, x, y) : null;
            if (!ground) return null;
            return { elev: GroundReading.heightText(app, ground.elevation), mois: GroundReading.percentText(ground.moisture), temp: GroundReading.percentText(ground.temperature), biome: ground.biome };
        },
        also(app, x, y) {
            const on = x !== null && !!app.currentElevationData;
            ThematicView.readout(app, on ? x : null, on ? y : null);
            HistoryView.readout(app, on ? x : null, on ? y : null);
            TravelView.readout(app, on ? x : null, on ? y : null);
        },
    }),

    /**
     * Its Cartography (FA4d, §8 question 9; see MapCartography): its scale bar and border in the UI
     * state (saved in its params), its decorations in its document's `mapDecorations`.
     */
    cartography: Object.freeze({
        settings: (app) => app.uiState,
    }),

    /**
     * Its image export (FA4d, 11.7 and 11.9): the client setting that remembers the What chosen on
     * it (Map only or Report; the key as it has always been), and the Report's hint.
     */
    // Its scene carries the grid cell data read from its terrain (Layers 25a)
    export: Object.freeze({ what: "exportWhatSurface", sheetHint: "FILRODENSWMB.UI.ExportSheetHintMap", scene: Object.freeze({ gridData: "terrain" }) }),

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
