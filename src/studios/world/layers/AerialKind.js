import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { AerialIslands } from "../app/AerialIslands.js";
import { AERIAL_ICON, AerialStudio } from "../app/AerialStudio.js";
import { GroundReading } from "../app/GroundReading.js";
import { HistoryView } from "../app/HistoryView.js";
import { MapMarks } from "../app/MapMarks.js";
import { MapPages } from "../app/MapPages.js";
import { ThematicView } from "../app/ThematicView.js";
import { TravelView } from "../app/TravelView.js";
import { WorldsPanel } from "../app/WorldsPanel.js";
import { WorldLinks } from "../app/WorldLinks.js";
import { AerialCut } from "./AerialCut.js";
import { AerialFile } from "./AerialFile.js";
import { AERIAL_VIEW } from "./AerialMap.js";
import { AerialTransfer } from "./AerialTransfer.js";
import { LayerFile } from "./LayerFile.js";
import { SettlementSource } from "../settlement/SettlementSource.js";
import { WaysDown } from "../settlement/WaysDown.js";

/**
 * The Aerial map's registration (Layers 4; see MapKinds): one per world, a map of the Surface map's
 * kind with a document of its own (`app.aerial`), its own steps (Remake islands…, Refresh from
 * surface…, its band, Warmth and name) ordered with its masks', strokes' and links' steps by its
 * document's ledger (AerialStudio.LEDGER).
 */
export const AERIAL_KIND = Object.freeze({
    type: MAP_TYPES.AERIAL,
    layer: true,
    icon: AERIAL_ICON,

    /** Its full name (its own, else "Aerial map"). */
    title: (_app, map) => map?.names?.full ?? AerialFile.names(map?.file ?? map ?? {}, (key, values) => platform.i18n.format(key, values)).full,

    /** The shortcuts sheet's heading over its tools (a key). */
    sheetTitle: "FILRODENSWMB.UI.LayerAerialFull",

    /** Its tick in a culture's Lives (Layers 4b): living in the sky, on its islands. */
    lives: Object.freeze({ label: "FILRODENSWMB.UI.CultureLivesSky", hint: "FILRODENSWMB.UI.CultureLivesSkyHint" }),

    /**
     * Its settlement maps (L-under b; see MapKinds and SettlementMaps): its island towns, read from
     * its own document, its sea open sky (an edge falling into cloud, a port's sky dock), each with
     * its ways down (Layers 2.5c; WaysDown).
     */
    settlements: Object.freeze({
        source: (app, entry) => app.onMap(entry.document, () => WaysDown.into(app, SettlementSource.of(app, { sky: true }))),
        pin: (app, entry, pinId) => app.onMap(entry.document, () => SettlementSource.pin(app, pinId)),
        // Its name in the Settlement maps menu where a settlement map's own map can't be told (its pin gone)
        typeName: "FILRODENSWMB.UI.LayerAerialFull",
        // A report's inset (L-under c): its own picture, while it is the map on the canvas
        inset: (app, entry) => (entry?.document && app.aerialShown?.document === entry.document ? { inset: true } : null),
    }),

    /**
     * Travel on it (Layers 4c; see TravelView): the Surface map's network on its terrain, its sea
     * open sky crossed by airship along its air lanes and by skiff elsewhere, at the sea's speeds;
     * its seasons as the Surface map's, but open sky never ices or slows with the cold.
     */
    travel: Object.freeze({
        waterFreezes: false,
        words: Object.freeze({
            sea: "FILRODENSWMB.UI.TravelAirship",
            boat: "FILRODENSWMB.UI.TravelSkiff",
            noRoads: "FILRODENSWMB.UI.TravelNoRoadsAerial",
            modeHint: "FILRODENSWMB.UI.TravelModeHintAerial",
            seasonHint: "FILRODENSWMB.UI.TravelSeasonHintAerial",
            speedsHint: "FILRODENSWMB.UI.TravelSpeedsHintAerial",
        }),
    }),

    /**
     * Its land masks, its islands (Layers 4c; see AerialIslands): Map setup's **Random mask** and
     * **Random map** make islands (never the Surface map's continents), off while it is held by a
     * regional world's cut; an island's sky anchor follows it when MaskTool moves, resizes,
     * reshapes or removes it.
     */
    masks: Object.freeze({
        random: Object.freeze({
            can: (app) => AerialIslands.can(app),
            map: (app) => AerialIslands.randomMap(app),
            one: (app, operation) => AerialIslands.randomMask(app, operation),
            hints: Object.freeze({ one: "FILRODENSWMB.UI.AerialRandomMaskHint", map: "FILRODENSWMB.UI.AerialRandomMapHint" }),
        }),
        follow: (app, mask, from, how, id) => AerialIslands.follow(app, mask, from, how, id),
    }),

    /** What its page says it is (see MapPages). */
    lede: () => platform.i18n.localize("FILRODENSWMB.JOURNAL.LedeAerial"),

    maps(app) {
        const aerial = app.aerial;
        if (!aerial) return [];
        if (aerial.leftOut) return [{ id: aerial.leftOut.mapId, savedId: aerial.leftOut.mapId, leftOut: aerial.leftOut }];
        const map = aerial.made;
        return map ? [{ id: map.id, savedId: map.mapId ?? null, map }] : [];
    },

    file: AerialFile,

    ready: (app) => app.aerial?.ready?.(),

    /** What a save hands Worlds for it (see AerialMap.saveEntry), with its thumbnail, named by its id for the world's links. */
    async save(app, { asNew }) {
        await app.aerial?.ready?.();
        const map = app.surfaceMade ? app.aerial?.made : null;
        if (!map) return [];
        const entry = await map.saveEntry({ asNew, thumbnail: AERIAL_KIND.thumbnail(app, map) });
        entry.linkId = map.id;
        return [{ id: map.id, map, entry, saved: (savedId) => map.saved(savedId) }];
    },

    /** The one removed since the last save, by saved id, and forgotten once saved. */
    removed: (app) => app.aerial?.removed ?? [],
    remove: (app, id) => AerialStudio.remove(app, id),
    afterSave: (app) => app.aerial?.saved(),

    /** Whether it has changes not yet saved. */
    unsaved: (app) => !!app.aerial?.changed,

    history: Object.freeze({
        owner: (app) => app.aerialShown ?? null,
        ledger: AerialStudio.LEDGER,
        busy: (map) => !!map.busy,
        cancel() {},
        after(app, step, isUndo) {
            // The links the step placed again (Remake islands…, Refresh from surface…) go back with it
            WorldLinks.restore(app, step, isUndo);
            app.showUnsaved();
            app.aerialChanged({ terrain: true });
            app._repaintVectors();
        },
    }),

    /**
     * The cut (plan §1, 4b): a regional world takes its parent's sky, carried (see AerialCut): its
     * islands and terrain inputs, its run's and Populate's content and a copy of its run on the
     * crop. One is never added there (Add a map… refuses), and the carried one is never made
     * again, refreshed or run there.
     */
    cut: Object.freeze({
        taken: (map, plan) => AerialCut.taken(map, plan),
        print: (app, plan) => AerialCut.print(app, plan),
        linkNear: (app, id, crop) => AerialCut.linkNear(app.aerial?.made, id, crop, WorldLinks.frame(app)),
        async entries(app, plan, payload) {
            const map = app.aerial?.made ?? null;
            const file = await AerialCut.fileFor(app, plan, payload);
            if (!map || !file) return [];
            const title = AERIAL_KIND.title(app, file);
            return [{ id: null, linkId: map.id, type: MAP_TYPES.AERIAL, title, data: file, changed: true, card: AerialTransfer.card(file), blobs: [], page: await MapPages.bare(title, AERIAL_KIND.lede()) }];
        },
    }),

    transfer: Object.freeze({
        key: MAP_TYPES.AERIAL,
        gather: (world) => AerialTransfer.gather(world),
        part: () => "aerial",
        // One file per world, as the Geology map's
        toBackup: (entries) => LayerFile.pack(entries[0]),
        fromBackup: (content) => (content === null || content === undefined ? [] : [LayerFile.unpack(content)]),
        attach: (worldId, entries, options) => AerialTransfer.attach(worldId, entries, options),
    }),

    /** Its picture from the canvas while it is in view, else as last drawn. */
    thumbnail(app, map) {
        const shown = app.aerialShown;
        if (!shown || shown !== map || !app.canvasEngine?.skyShown) return map?.drawnThumbnail?.url ?? null;
        const kept = map.drawnThumbnail;
        if (kept?.stamp === map.stamp && kept.url) return kept.url;
        const url = app.canvasEngine.thumbnail?.() ?? null;
        if (url) map.drawnThumbnail = { stamp: map.stamp, url };
        return url ?? kept?.url ?? null;
    },

    /**
     * The information bar on it (see MapReadout): the ground's two heights (above its band's base
     * and above sea level; Ken's answer 4) or Open sky, its moisture, temperature and biome, the
     * reading Inspect's ground gives (GroundReading); and the thematic view shown, History's realm
     * and Travel's days and way under the pointer, as on the Surface map.
     */
    readout: Object.freeze({
        rows: Object.freeze([
            { key: "sky-elev", label: "FILRODENSWMB.UI.ReadoutElevation" },
            { key: "sky-mois", label: "FILRODENSWMB.UI.ReadoutMoisture" },
            { key: "sky-temp", label: "FILRODENSWMB.UI.ReadoutTemperature" },
            { key: "sky-biome", label: "FILRODENSWMB.UI.ReadoutBiome" },
        ]),
        at(app, x, y) {
            const ground = app.currentElevationData ? GroundReading.at(app, x, y) : null;
            if (!ground) return null;
            // Open sky: no ground, so no moisture or temperature to read
            if (ground.sky) return { "sky-elev": ground.biome, "sky-mois": null, "sky-temp": null, "sky-biome": null };
            return { "sky-elev": GroundReading.heightText(app, ground.elevation), "sky-mois": GroundReading.percentText(ground.moisture), "sky-temp": GroundReading.percentText(ground.temperature), "sky-biome": ground.biome };
        },
        also(app, x, y) {
            const on = x !== null && !!app.currentElevationData;
            ThematicView.readout(app, on ? x : null, on ? y : null);
            HistoryView.readout(app, on ? x : null, on ? y : null);
            TravelView.readout(app, on ? x : null, on ? y : null);
        },
    }),

    /** What Show draws of it: the surface beneath its sea of cloud, at an opacity. */
    view: Object.freeze({
        defaults: AERIAL_VIEW,
        parts: Object.freeze(["islands"]),
        of: (app) => app.aerialShown?.view ?? null,
        title: (app) => app.aerialShown.names.full,
    }),

    /** Its own Cartography (FA4d), in its file; its decorations in its document's `mapDecorations`. */
    cartography: Object.freeze({
        settings: (app) => app.aerialShown?.cartography.settings,
        changed: (app) => {
            if (app.aerialShown) app.aerialShown.changed = true;
        },
    }),

    // A scene of its own (Layers 25a), its grid cell data read from its terrain with its sea as open sky
    export: Object.freeze({ what: "exportWhatAerial", sheetHint: "FILRODENSWMB.UI.ExportSheetHintMap", scene: Object.freeze({ gridData: "sky" }) }),

    /** Its card's own lines: its band, when it was made from the surface, its marks; left out, why. */
    card(app, entry) {
        const { i18n } = platform;
        const remove = { off: app.viewOnly ? (app.viewOnlyHint?.() ?? null) : null };
        if (entry.leftOut) return { meta: i18n.localize("FILRODENSWMB.UI.OverviewLeftOut"), marks: MapMarks.of({ leftOut: true }), remove };
        const map = entry.map;
        const madeAt = Date.parse(map.file.madeAt ?? "");
        return {
            go: "showLayer",
            meta: AerialStudio.bandWords(app, map.band),
            detail: Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.OverviewMadeFromSurface", { when: WorldsPanel.savedLabel(madeAt) }) : null,
            marks: MapMarks.forMap(app, map.id),
            sky: map.band,
            remove,
        };
    },

    /** What it was made from: its seed, the Surface map on a date, its band and the islands' settings. */
    made(app, map) {
        const { i18n } = platform;
        const settings = map.file.settings;
        return MapPages.made(map.file, [
            MapPages.row(i18n.localize("FILRODENSWMB.UI.AerialBand"), AerialStudio.bandWords(app, map.band)),
            MapPages.row(i18n.localize("FILRODENSWMB.UI.AerialWarmth"), Measure.number(settings.warmth)),
        ]);
    },

    /** What it holds: its islands and satellites (on its card), and the reader's own. */
    holds(_app, map) {
        const { i18n } = platform;
        const summary = map.summary;
        if (!summary) return [];
        return [
            MapPages.row(i18n.localize("FILRODENSWMB.UI.AerialIslands"), Measure.count(summary.islands), { card: true }),
            MapPages.row(i18n.localize("FILRODENSWMB.UI.AerialSatellites"), Measure.count(summary.satellites)),
            MapPages.row(i18n.localize("FILRODENSWMB.UI.AerialOwnIslands"), Measure.count(summary.drawn + summary.edited)),
        ];
    },

    /** Map setup's own (see AerialStudio.context), its status the shared one (`made`, `holds`). */
    setup(app) {
        const own = AerialStudio.context(app);
        if (own.making) return own;
        return { ...own, status: MapPages.setup(app, AERIAL_KIND, app.aerialShown, { ok: !own.needs, report: own.report }) };
    },

    // Refresh from surface… (see LayerRefresh): the surface's temperature below read again; its islands kept
    refresh: Object.freeze({
        find: (app) => app.aerial?.made ?? null,
        can: (map) => !!map.stale,
        line: "FILRODENSWMB.UI.AerialRefreshLine",
        working: "FILRODENSWMB.UI.AerialRefreshing",
        undo: "FILRODENSWMB.UI.UndoStepRefresh",
        keeps: () => [platform.i18n.localize("FILRODENSWMB.UI.AerialRefreshKeeps")],
        run(app, map) {
            const before = WorldLinks.all(app);
            const done = map.refresh();
            if (!done) return null;
            // Its anchors read the surface again where they stand
            WorldLinks.generate(app, { maps: [map.id], reread: true });
            return { before: done.before, links: WorldLinks.stepOf(app, before) };
        },
        after: (app) => app.aerialChanged({ terrain: true }),
    }),

    /** Its page (see MapPages): how it was made, what it holds, its links. None before it is made. */
    page(app, map) {
        if (!map?.summary) return null;
        const title = AERIAL_KIND.title(app, map);
        return {
            name: title,
            title,
            lede: AERIAL_KIND.lede(),
            sections: [...MapPages.status(app, AERIAL_KIND, map), MapPages.links(app.linkLines?.(map.id) ?? [])].filter(Boolean),
        };
    },
});

/** The Aerial map's id in a world's record, or null (see WorldRecord.linkMaps). */
export function aerialIdOf(world) {
    return WorldRecord.linkMaps(world).aerial;
}
