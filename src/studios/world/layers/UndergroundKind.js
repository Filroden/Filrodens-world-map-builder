import { FILRODENSWMB } from "../../../config.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { bandDepth } from "../app/MapStack.js";
import { MapPages } from "../app/MapPages.js";
import { mapUnitOf } from "../data/MapScale.js";
import { UNDERGROUND_ICON, UndergroundStudio, bandWords } from "../app/UndergroundStudio.js";
import { MapMarks } from "../app/MapMarks.js";
import { WorldsPanel } from "../app/WorldsPanel.js";
import { WorldLinks } from "../app/WorldLinks.js";
import { CavernTool } from "./CavernTool.js";
import { LayerFile } from "./LayerFile.js";
import { UndergroundBiomeTool } from "./UndergroundBiomeTool.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { UNDERGROUND_VIEW } from "./UndergroundMap.js";
import { UndergroundPanel } from "./UndergroundPanel.js";
import { UndergroundReading } from "../app/UndergroundReading.js";
import { UndergroundTransfer } from "./UndergroundTransfer.js";
import { UndergroundCut } from "./UndergroundCut.js";
import { BandExplore } from "../app/BandExplore.js";
import { HistoryView } from "../app/HistoryView.js";
import { ThematicView } from "../app/ThematicView.js";
import { TravelView } from "../app/TravelView.js";
import { BandSettlementSource } from "../settlement/BandSettlementSource.js";

/**
 * The Underground maps' registration (FA4b; see MapKinds): several per world, each a document of
 * its own, its own undo steps (Remake caverns, Refresh from surface, a painted stroke) ordered with
 * its tunnels' and links' by its document's ledger (UndergroundStudio.LEDGER).
 */
export const UNDERGROUND_KIND = Object.freeze({
    type: MAP_TYPES.UNDERGROUND,
    layer: true,
    icon: UNDERGROUND_ICON,

    /** An Underground map's full name (its name, or its number), made or left out. */
    title: (_app, map) => map?.names?.full ?? UndergroundFile.names(map ?? {}, (key, values) => platform.i18n.format(key, values)).full,

    /** What the maps of its type are called together: the shortcuts sheet's heading over their tools (a key). */
    sheetTitle: "FILRODENSWMB.UI.ShortcutsUndergroundMaps",

    /** Its tick in a culture's Lives (Layers 4b): living below, on every Underground map and the Surface map's rock country. */
    lives: Object.freeze({ label: "FILRODENSWMB.UI.CultureLivesBelow", hint: "FILRODENSWMB.UI.CultureLivesBelowHint" }),

    /**
     * Its settlement maps (L-under b; see MapKinds and SettlementMaps): the places in its caverns
     * and its mines, read from its band (BandSettlementSource), the Surface map's source for the
     * land before each gate.
     */
    settlements: Object.freeze({
        source: (app, entry, { surface = null } = {}) => BandSettlementSource.of(app, entry.map, { surface }),
        pin: (_app, _entry, pinId) => ({ id: pinId, biome: null }),
        // Its name in the Settlement maps menu where a settlement map's own map can't be told (its pin gone)
        typeName: "FILRODENSWMB.UI.LayerUndergroundFull",
        // A report's inset (L-under c): its own picture, while it is the map on the canvas
        inset: (app, entry) => (entry && app.undergroundShown?.id === entry.id ? { inset: true } : null),
    }),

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
    remove: (app, id) => UndergroundStudio.remove(app, id),
    afterSave: (app) => app.underground?.saved(),

    /** Whether any has changes not yet saved (UndergroundMaps.changed). */
    unsaved: (app) => !!app.underground?.changed,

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
        linkNear: (app, id, crop) => UndergroundCut.linkNear(app.underground?.ordered ?? [], id, crop),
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

    /**
     * The information bar on it (FA4d, 10.1; see MapReadout): its floor, the rock over a cavern,
     * the Geology map's rock above and the surface, the reading Inspect's ground gives
     * (UndergroundReading); since B3c the realm holding the point, and the thematic view shown,
     * History's realm and Travel's days under the pointer, as on the Surface map (the present
     * realm a dash while History shows an earlier age, whose realm its own row gives).
     */
    readout: Object.freeze({
        rows: Object.freeze([
            { key: "ug-here", label: "FILRODENSWMB.UI.ReadoutHere" },
            { key: "ug-over", label: "FILRODENSWMB.UI.ReadoutRockOver" },
            { key: "ug-rock", label: "FILRODENSWMB.UI.ReadoutRockAbove" },
            { key: "ug-surface", label: "FILRODENSWMB.UI.ReadoutSurface" },
            { key: "ug-realm", label: "FILRODENSWMB.UI.ReadoutRealm" },
        ]),
        at(app, x, y) {
            const reading = UndergroundReading.at(app, x, y);
            return reading ? { "ug-here": reading.here, "ug-over": reading.rockOver, "ug-rock": reading.rockAbove, "ug-surface": reading.surface, "ug-realm": HistoryView.isPast(app) ? null : UndergroundReading.realmAt(app, x, y) } : null;
        },
        also(app, x, y) {
            ThematicView.readout(app, x, y);
            HistoryView.readout(app, x, y);
            TravelView.readout(app, x, y);
        },
    }),

    /**
     * What Show draws of it (FA4d, 6.1; see MapStudio#setLayerView): its parts, Caverns, Dark water
     * and Tunnels, headed by its full name, and Show the surface at its opacity, for the session;
     * the view of the Underground map in view.
     */
    view: Object.freeze({
        defaults: UNDERGROUND_VIEW,
        parts: Object.freeze(["caverns", "water", "tunnels"]),
        of: (app) => (app.undergroundShown?.exists ? app.undergroundShown.view : null),
        title: (app) => app.undergroundShown.names.full,
    }),

    /**
     * Each Underground map's own Cartography (FA4d, §8 question 9; see MapCartography), in its file:
     * its scale bar and border, and its decorations in its document's `mapDecorations` (undone with
     * its tunnels); their changes mark it changed.
     */
    cartography: Object.freeze({
        settings: (app) => app.undergroundShown?.cartography.settings,
        changed: (app) => {
            if (app.undergroundShown) app.undergroundShown.changed = true;
        },
    }),

    /**
     * Travel on it (B3c; see TravelNetwork and TravelView): its own network from its band's cells
     * (tunnels at their length and cost, cavern floors, dark water), and no climate below, so no
     * seasons, winds or climbs.
     */
    travel: Object.freeze({ network: (app) => BandExplore.network(app), conditions: false }),

    /** The food its floor feeds without a run (B3c), the Influences tool's base layer (see InfluenceView). */
    capacity: (app, density) => BandExplore.capacity(app, density),

    /** Labels on it (B3c; see the Labels tool): no Natural features, which name the Surface map's terrain. */
    labels: Object.freeze({ featureNames: false }),

    /** Its links (B3c; see WaysOut): given a detail level, a way out shown with its settlement. */
    links: Object.freeze({ detailLevel: FILRODENSWMB.LINKS.DETAIL_LEVEL }),

    /**
     * Its image export (FA4d, 11.7 and 11.9): the client setting that remembers the What chosen on
     * it (Map only or Report; the key as it has always been), and the Report's hint.
     */
    // A scene of its own (Layers 25a), with no grid cell data: a band has no terrain to read it from (Ken, 2026-12-21)
    export: Object.freeze({ what: "exportWhatUnderground", sheetHint: "FILRODENSWMB.UI.ExportSheetHintMap", scene: Object.freeze({ gridData: null }) }),

    /**
     * Its card's own lines (FA4c, 9.3; the rest is every card's, see WorldOverview.card): its band
     * and number, when it was made from the surface (or carried from its parent world), its marks,
     * its band (the map stack's order) and Remove map… (off in view only); left out, the same but
     * no Go to the map (FA2; Remove map… since FA4b).
     */
    card(app, entry) {
        const { i18n } = platform;
        const held = entry.leftOut ?? entry.map.file;
        const remove = { off: app.viewOnly ? (app.viewOnlyHint?.() ?? null) : null };
        // Its band, and its number only when its title doesn't already say it (FA5b, 1.3)
        const band = bandWords(app, held.band);
        const meta = held.name?.trim() ? i18n.format("FILRODENSWMB.UI.OverviewUndergroundMeta", { band, number: held.number }) : band;
        if (entry.leftOut) return { meta, marks: MapMarks.of({ leftOut: true }), band: held.band, remove };
        const map = entry.map;
        const madeAt = Date.parse(map.file.madeAt ?? "");
        return {
            go: "showLayer",
            meta,
            detail: map.carried ? i18n.localize("FILRODENSWMB.UI.OverviewUndergroundCarried") : Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.OverviewMadeFromSurface", { when: WorldsPanel.savedLabel(madeAt) }) : null,
            marks: MapMarks.forMap(app, map.id),
            band: map.band,
            remove,
        };
    },

    /** What it was made from (FA4c, 5.1): its seed, the Surface map on a date (or its parent's caverns), its band and the reader's own records. */
    made(app, map) {
        const { i18n } = platform;
        const unit = mapUnitOf(app.uiState);
        const own = map.summary?.own;
        return MapPages.made(map.file, [
            MapPages.row(i18n.localize("FILRODENSWMB.UI.UndergroundBand"), i18n.format("FILRODENSWMB.UI.UndergroundBandValue", { top: bandDepth(unit, map.file.band.top), bottom: bandDepth(unit, map.file.band.bottom), unit: unit.name })),
            // The reader's own records (hand-made, edited or locked), which a remake keeps
            MapPages.row(i18n.localize("FILRODENSWMB.UI.UndergroundEdits"), own && (own.caverns || own.tunnels) ? i18n.format("FILRODENSWMB.UI.UndergroundEditsValue", { caverns: Measure.counted("FILRODENSWMB.UI.UndergroundEditsCaverns", own.caverns), tunnels: Measure.counted("FILRODENSWMB.UI.UndergroundEditsTunnels", own.tunnels) }) : i18n.localize("FILRODENSWMB.UI.UndergroundEditsNone")),
        ], map.carried ? i18n.localize("FILRODENSWMB.UI.UndergroundMadeFromParent") : null);
    },

    /** What it holds: its caverns by kind and its tunnels (both on its card), and its open floor. */
    holds(_app, map) {
        const { i18n } = platform;
        const summary = map.summary;
        if (!summary) return [];
        const row = (key, value, card = false) => MapPages.row(i18n.localize(key), value, { card });
        return [
            row("FILRODENSWMB.UI.UndergroundCaverns", Measure.count(summary.kinds.cavern), true),
            row("FILRODENSWMB.UI.UndergroundLakes", Measure.count(summary.kinds.lake)),
            row("FILRODENSWMB.UI.UndergroundSeas", Measure.count(summary.kinds.sea)),
            row("FILRODENSWMB.UI.UndergroundDrownedCount", Measure.count(summary.kinds.drowned)),
            row("FILRODENSWMB.UI.UndergroundTunnels", i18n.format("FILRODENSWMB.UI.UndergroundTunnelsValue", { main: Measure.count(summary.tunnels.main), side: Measure.count(summary.tunnels.side) }), true),
            row("FILRODENSWMB.UI.UndergroundFloodedTunnels", Measure.count(summary.tunnels.flooded)),
            row("FILRODENSWMB.UI.UndergroundOpenFloor", i18n.format("FILRODENSWMB.UI.UndergroundOpenFloorValue", { share: Measure.share(summary.openShare) })),
        ];
    },

    /** Map setup's own (see UndergroundPanel), its status the shared one (`made`, `holds`). */
    setup(app) {
        const own = UndergroundPanel.context(app);
        if (own.making) return own;
        const map = app.undergroundShown;
        return { ...own, status: MapPages.setup(app, UNDERGROUND_KIND, map, { ok: !own.needs, line: own.carried, lineClass: "fwmb-underground-carried", okClass: "fwmb-underground-ok", report: own.report }) };
    },
    // Refresh from surface… (see LayerRefresh; board Sb4b): its generated links placed again, the
    // top band's cave mouths read again (Sub B2b3), all one step with the map
    refresh: Object.freeze({
        find: (app, id) => app.underground?.find(id) ?? null,
        can: (map) => !!map.stale,
        line: "FILRODENSWMB.UI.UndergroundRefreshLine",
        working: "FILRODENSWMB.UI.UndergroundRefreshing",
        undo: "FILRODENSWMB.UI.UndoStepRefresh",
        keeps: (_app, map) => {
            const own = map.summary?.own;
            return own && (own.caverns || own.tunnels) ? [platform.i18n.format("FILRODENSWMB.UI.UndergroundEditsValue", { caverns: Measure.counted("FILRODENSWMB.UI.UndergroundEditsCaverns", own.caverns), tunnels: Measure.counted("FILRODENSWMB.UI.UndergroundEditsTunnels", own.tunnels) })] : [];
        },
        async run(app, map) {
            const before = WorldLinks.all(app);
            const done = await map.refresh();
            if (!done) return null;
            UndergroundStudio.placeLinks(app, [map.id], { reread: true });
            return { before: done.before, links: WorldLinks.stepOf(app, before) };
        },
        after: (app) => app.undergroundChanged(),
    }),

    /**
     * Its page (see MapPages): how it was made and its band, its caverns by kind and its tunnels,
     * and its links to the maps above and below (Sub B2b3). None before it is made (its page is kept).
     */
    page(app, map) {
        const summary = map?.summary;
        if (!summary) return null;
        const title = UNDERGROUND_KIND.title(app, map);
        return {
            name: title,
            title,
            lede: UNDERGROUND_KIND.lede(),
            sections: [
                ...MapPages.status(app, UNDERGROUND_KIND, map),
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
        // The reader's own pins and labels below in the crop (B3b), by what a cut carries of them
        const pins = taken.pins.filter(own).map((pin) => ({ id: pin.id, x: pin.x, y: pin.y, name: pin.name ?? null, pinStyle: pin.pinStyle ?? null }));
        const labels = taken.labels.filter(own).map((label) => ({ id: label.id, x: label.x, y: label.y, name: label.name ?? null }));
        if (!caverns.length && !routes.length && !removed.length && !strokes.length && !pins.length && !labels.length) continue;
        parts.push({
            number: map.file.number,
            band: map.file.band,
            settings: map.file.settings,
            caverns,
            removed,
            routes: routes.map((route) => ({ id: route.id, waypoints: route.waypoints, class: route.class ?? null, quickStyle: route.quickStyle ?? null, name: route.name ?? null })),
            ...(strokes.length ? { strokes } : {}),
            ...(pins.length ? { pins } : {}),
            ...(labels.length ? { labels } : {}),
        });
    }
    return parts.length ? parts : null;
}
