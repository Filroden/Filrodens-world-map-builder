import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { JournalPage } from "../../../shell/JournalPage.js";
import { bandDepth } from "../app/MapStack.js";
import { MapPages } from "../app/MapPages.js";
import { mapUnitOf } from "../data/MapScale.js";
import { UndergroundStudio } from "../app/UndergroundStudio.js";
import { WorldLinks } from "../app/WorldLinks.js";
import { CavernTool } from "./CavernTool.js";
import { LayerFile } from "./LayerFile.js";
import { UndergroundBiomeTool } from "./UndergroundBiomeTool.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { UndergroundPanel } from "./UndergroundPanel.js";
import { UndergroundTransfer } from "./UndergroundTransfer.js";
import { UndergroundCut } from "./UndergroundCut.js";

/**
 * The Underground maps' registration (FA4b; see MapKinds): several per world, each a document of
 * its own, its own undo steps (Remake caverns, Refresh from surface, a painted stroke) ordered with
 * its tunnels' and links' by its document's ledger (UndergroundStudio.LEDGER).
 */
export const UNDERGROUND_KIND = Object.freeze({
    type: MAP_TYPES.UNDERGROUND,
    layer: true,
    icon: "landslide",

    /** An Underground map's full name (its name, or its number), made or left out. */
    title: (_app, map) => map?.names?.full ?? UndergroundFile.names(map ?? {}, (key, values) => platform.i18n.format(key, values)).full,

    /** What its page says it is (see MapPages). */
    lede: () => platform.i18n.localize("FILRODENSWMB.JOURNAL.LedeUnderground"),

    maps(app) {
        const underground = app.underground;
        if (!underground) return [];
        const made = underground.made.map((map) => ({ id: map.id, savedId: map.mapId ?? null, map, band: map.band }));
        const leftOut = underground.leftOut.map((held) => ({ id: held.mapId, savedId: held.mapId, leftOut: held, band: held.band }));
        return [...made, ...leftOut].sort((a, b) => a.band.top - b.band.top).map(({ band: _band, ...entry }) => entry);
    },

    file: UndergroundFile,

    ready: (app) => app.underground?.ready?.(),

    /** What a save hands Worlds for each map, by depth (see UndergroundMap.saveEntry), each with its thumbnail and named by its id for the world's links. */
    async save(app, { asNew }) {
        if (!app.surfaceMade) return [];
        const saved = await app.underground.saveEntries({ asNew, thumbnail: (map) => UNDERGROUND_KIND.thumbnail(app, map) });
        return saved.map(({ map, entry }) => {
            entry.linkId = map.id;
            return { id: map.id, map, entry, saved: (savedId) => map.saved(savedId) };
        });
    },

    /** Those removed since the last save, by saved id, and the list cleared once saved (see UndergroundMaps.saved). */
    removed: (app) => app.underground?.removed ?? [],
    afterSave: (app) => app.underground?.saved(),

    history: Object.freeze({
        owner: (app) => app.undergroundShown ?? null,
        ledger: UndergroundStudio.LEDGER,
        busy: (map) => !!map.busy,
        cancel(app) {
            CavernTool.cancel(app);
            UndergroundBiomeTool.cancel(app);
        },
        after(app, step, isUndo) {
            // The links the step placed again (Remake caverns, Refresh from surface; Sub B2b3) go back with it
            WorldLinks.restore(app, step, isUndo);
            app.showUnsaved();
            app.undergroundChanged();
            app._repaintVectors();
        },
    }),

    cut: Object.freeze({
        taken: (map, plan) => UndergroundCut.of(map, plan),
        print: (app, plan) => cutPrint(app, plan),
        async entries(app, plan, payload) {
            // Each its parent's records carried into the crop (Sub B2b1)
            const parents = app.underground.ordered.filter((map) => map.exists);
            const files = app.underground.filesForCut(payload);
            // Carried, so never out of date by the regional world's own surface (plan §3, question 6); its page's figures at its first save
            const entries = [];
            for (const [index, file] of files.entries()) {
                const title = UNDERGROUND_KIND.title(app, file);
                entries.push({ id: null, linkId: parents[index].id, type: MAP_TYPES.UNDERGROUND, title, data: file, changed: true, card: { number: file.number, band: file.band, ...(file.name ? { name: file.name } : {}) }, blobs: [], page: await MapPages.bare(title, UNDERGROUND_KIND.lede()) });
            }
            return entries;
        },
    }),

    transfer: Object.freeze({
        key: MAP_TYPES.UNDERGROUND,
        gather: (world) => UndergroundTransfer.gather(world),
        part: (entry, index) => `underground-${entry.card?.number ?? entry.file?.number ?? index + 1}`,
        // Every map of a world in one file, as the folder has always held them
        toBackup: (entries) => entries.map((entry) => LayerFile.pack(entry)),
        fromBackup: (content) => (Array.isArray(content) ? content.map((each) => LayerFile.unpack(each)) : []),
        attach: (worldId, entries, options) => UndergroundTransfer.attach(worldId, entries, options),
    }),

    thumbnail: (_app, map) => UndergroundStudio.thumbnail(map),

    // Today's code, which FA4c makes one (9.3, 5.1, 5.2)
    card: (app, entry) => (entry.leftOut ? UndergroundStudio.leftOutCard(app, entry.leftOut) : UndergroundStudio.card(app, entry.map)),
    setup: (app) => UndergroundPanel.context(app),
    refresh: Object.freeze({
        ask: (app, id) => UndergroundStudio.refresh(app, id),
        now: (app, id) => UndergroundStudio.refreshNow(app, id),
    }),

    /**
     * Its page (see MapPages): how it was made and its band, its caverns by kind and its tunnels,
     * and its links to the maps above and below (Sub B2b3). None before it is made (its page is kept).
     */
    page(app, map) {
        const summary = map?.summary;
        if (!summary) return null;
        const { i18n } = platform;
        const unit = mapUnitOf(app.uiState);
        const title = UNDERGROUND_KIND.title(app, map);
        const band = i18n.format("FILRODENSWMB.UI.UndergroundBandValue", { top: bandDepth(unit, map.file.band.top), bottom: bandDepth(unit, map.file.band.bottom), unit: unit.name });
        return {
            name: title,
            title,
            lede: UNDERGROUND_KIND.lede(),
            sections: [
                MapPages.made(map.file, [[i18n.localize("FILRODENSWMB.UI.UndergroundBand"), band]], i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromParent")),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionHolds"), [
                    [i18n.localize("FILRODENSWMB.UI.UndergroundCaverns"), Measure.count(summary.kinds.cavern)],
                    [i18n.localize("FILRODENSWMB.UI.UndergroundLakes"), Measure.count(summary.kinds.lake)],
                    [i18n.localize("FILRODENSWMB.UI.UndergroundSeas"), Measure.count(summary.kinds.sea)],
                    [i18n.localize("FILRODENSWMB.UI.UndergroundDrownedCount"), Measure.count(summary.kinds.drowned)],
                    [i18n.localize("FILRODENSWMB.UI.UndergroundTunnels"), i18n.format("FILRODENSWMB.UI.UndergroundTunnelsValue", { main: Measure.count(summary.tunnels.main), side: Measure.count(summary.tunnels.side) })],
                ]),
                MapPages.links(app.linkLines?.(map.id) ?? []),
            ].filter(Boolean),
        };
    },
});

/**
 * What the crop fingerprint hashes of the Underground maps (FA2's, from CropFingerprint): what a
 * cut carries of the reader's own from each map, read by the cut's own code (UndergroundCut.of):
 * the caverns drawn or edited by hand whose outline meets the crop, the tunnels drawn, edited or
 * locked whose drawn line crosses it, the generated caverns deleted there, and the painted biomes'
 * strokes reaching it (a part only where there are some, so earlier fingerprints stand); with the
 * map's band and settings. Null where no map has any. The generated caverns and tunnels are the
 * surface's and the settings', which the rest of the fingerprint covers.
 * @returns {object[]|null}
 */
function cutPrint(app, plan) {
    const own = (record) => !record.generated || record.generated.edited === true || record.generated.locked === true;
    const parts = [];
    for (const map of app.underground?.ordered ?? []) {
        const taken = UndergroundCut.of(map, plan);
        if (!taken) continue;
        const caverns = taken.caverns.filter(own);
        const routes = taken.routes.map(({ route }) => route).filter(own);
        const { removed, strokes } = taken;
        if (!caverns.length && !routes.length && !removed.length && !strokes.length) continue;
        parts.push({
            number: map.file.number,
            band: map.file.band,
            settings: map.file.settings,
            caverns,
            removed,
            routes: routes.map((route) => ({ id: route.id, waypoints: route.waypoints, class: route.class ?? null, quickStyle: route.quickStyle ?? null, name: route.name ?? null })),
            ...(strokes.length ? { strokes } : {}),
        });
    }
    return parts.length ? parts : null;
}
