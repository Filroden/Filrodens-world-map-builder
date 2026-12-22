import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { JournalPage } from "../../../shell/JournalPage.js";
import { MapPages } from "../app/MapPages.js";
import { UndergroundStudio } from "../app/UndergroundStudio.js";
import { MapMarks } from "../app/MapMarks.js";
import { WorldsPanel } from "../app/WorldsPanel.js";
import { GeologyCut } from "./GeologyCut.js";
import { GeologyFile } from "./GeologyFile.js";
import { GEOLOGY_VIEW } from "./GeologyMap.js";
import { GeologyPanel } from "./GeologyPanel.js";
import { GeologyReading } from "./GeologyReading.js";
import { GeologyRockTool } from "./GeologyRockTool.js";
import { GeologyTransfer } from "./GeologyTransfer.js";
import { GeologyTypes } from "./GeologyTypes.js";
import { LayerFile } from "./LayerFile.js";

/**
 * The Geology map's registration (FA4b; see MapKinds): one per world, not a document of its own
 * (`app.geology`, no pins, routes or labels), its undo history its own, not ordered by a ledger
 * (it has no tunnels or links to keep in order with).
 */
export const GEOLOGY_KIND = Object.freeze({
    type: MAP_TYPES.GEOLOGY,
    layer: true,
    icon: "strata",

    title: () => platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"),

    /** What its page says it is (see MapPages). */
    /** The shortcuts sheet's heading over its tools (a key). */
    sheetTitle: "FILRODENSWMB.UI.LayerGeologyFull",

    lede: () => platform.i18n.localize("FILRODENSWMB.JOURNAL.LedeGeology"),

    maps(app) {
        const geology = app.geology;
        if (!geology) return [];
        const id = WorldRecord.openId(MAP_TYPES.GEOLOGY, geology.mapId ?? null);
        if (geology.leftOut) return [{ id, savedId: geology.mapId ?? null, leftOut: geology.leftOut }];
        return geology.exists ? [{ id, savedId: geology.mapId ?? null, map: geology }] : [];
    },

    file: GeologyFile,

    ready: (app) => app.geology?.ready?.(),

    /** What a save hands Worlds (see GeologyMap.saveEntry), with its thumbnail drawn from its rock. */
    async save(app, { asNew }) {
        const entry = app.surfaceMade ? await app.geology.saveEntry({ asNew }) : null;
        if (!entry) return [];
        entry.card.thumbnail = GEOLOGY_KIND.thumbnail(app, app.geology) ?? undefined;
        return [{ id: WorldRecord.openId(MAP_TYPES.GEOLOGY, app.geology.mapId ?? null), map: app.geology, entry, saved: (savedId) => app.geology.saved(savedId) }];
    },

    removed: () => [],

    /**
     * Whether it has changes of its own not yet saved: a refresh or Undo of one on a saved map (its
     * edits also mark the world). A first map, made as the world opens, is written at the next save
     * without marking the world unsaved, as before FA4c.
     */
    unsaved: (app) => !!(app.geology?.changed && app.geology.mapId),

    history: Object.freeze({
        owner: (app) => (app.mapType === MAP_TYPES.GEOLOGY ? (app.geology ?? null) : null),
        ledger: null,
        cancel: (app) => GeologyRockTool.cancel(app),
        after: (app) => app.geologyEdited({ history: true }),
    }),

    cut: Object.freeze({
        taken: (map, plan) => GeologyCut.of(map, plan),
        // Its edits inside the crop, hashed only where there are some, so a crop with none keeps
        // the fingerprint it had before the Geology map was edited
        print: (app, plan) => GeologyCut.of(app.geology, plan),
        async entries(app, plan, payload) {
            const file = GeologyCut.file(GeologyCut.of(app.geology, plan), payload.seed ?? app.uiState.mapSeed);
            // Its parent's edits inside the crop, made when the world first opens; its page's figures at its first save
            const title = GEOLOGY_KIND.title();
            return [{ id: null, type: MAP_TYPES.GEOLOGY, title, data: file, changed: true, card: { madeFrom: null }, blobs: [], page: await MapPages.bare(title, GEOLOGY_KIND.lede()) }];
        },
    }),

    transfer: Object.freeze({
        key: MAP_TYPES.GEOLOGY,
        gather: (world) => GeologyTransfer.gather(world),
        part: () => "geology",
        // One file per world, as the folder has always held it
        toBackup: (entries) => LayerFile.pack(entries[0]),
        fromBackup: (content) => (content === null || content === undefined ? [] : [LayerFile.unpack(content)]),
        attach: (worldId, entries, options) => GeologyTransfer.attach(worldId, entries, options),
    }),

    thumbnail: (app) => UndergroundStudio.geologyThumbnail(app),

    /**
     * The information bar on it (FA4d, 10.1; see MapReadout): its rock, the deposit under the
     * pointer and the surface above, the reading Inspect's ground gives (GeologyReading).
     */
    readout: Object.freeze({
        rows: Object.freeze([
            { key: "rock", label: "FILRODENSWMB.UI.ReadoutRock" },
            { key: "deposit", label: "FILRODENSWMB.UI.ReadoutDeposit" },
            { key: "surface", label: "FILRODENSWMB.UI.ReadoutSurface" },
        ]),
        at(app, x, y) {
            const reading = GeologyReading.at(app, x, y);
            return reading ? { rock: reading.rockText, deposit: reading.deposit, surface: reading.surface } : null;
        },
    }),

    /**
     * What Show draws of it (FA4d, 6.1; see MapStudio#setLayerView): its parts, Rock and Deposits,
     * and Show the surface at its opacity, for the session; its own view while it is in view.
     */
    view: Object.freeze({
        defaults: GEOLOGY_VIEW,
        parts: Object.freeze(["rock", "deposits"]),
        of: (app) => (app.mapType === MAP_TYPES.GEOLOGY && app.geology?.exists ? app.geology.view : null),
    }),

    /**
     * Its own Cartography (FA4d, §8 question 9; see MapCartography), in its file: its scale bar and
     * border, and its decorations, which it keeps itself, not being a document; their changes are
     * steps of its own undo history, and mark it changed.
     */
    cartography: Object.freeze({
        settings: (app) => app.geology?.cartography.settings,
        decorations: (app) => app.geology,
        changed: (app) => {
            app.geology.changed = true;
        },
    }),

    /**
     * Its image export (FA4d, 11.7 and 11.9): the client setting that remembers the What chosen on
     * it (Map only or Report; the key as it has always been), and the Report's hint.
     */
    // No scene of its own (Layers 25a, Ken): ticked in Export to scene, its picture is a page in the Surface map's scene's journal
    export: Object.freeze({ what: "exportWhatGeology", sheetHint: "FILRODENSWMB.UI.ExportSheetHintMap", scene: Object.freeze({ page: true }) }),

    /**
     * Its card's own lines (FA4c, 9.3; the rest is every card's, see WorldOverview.card): when it was
     * made from the surface, its marks; left out, why, with no Go to the map.
     */
    card(app, entry) {
        const { i18n } = platform;
        const marks = MapMarks.geology(app);
        if (entry.leftOut) return { meta: i18n.localize("FILRODENSWMB.UI.OverviewLeftOut"), marks };
        const madeAt = Date.parse(entry.map.file?.madeAt ?? "");
        return { go: "showGeology", meta: Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.OverviewMadeFromSurface", { when: WorldsPanel.savedLabel(madeAt) }) : i18n.localize("FILRODENSWMB.UI.OverviewGeologyMadeNow"), marks };
    },

    /** What it was made from (FA4c, 5.1): its seed, the Surface map on a date, its faults and its plates (an Advanced map's only). */
    made(_app, geology) {
        const { i18n } = platform;
        const plates = geology.record?.plates?.plates?.length;
        return MapPages.made(geology.file, [
            MapPages.row(i18n.localize("FILRODENSWMB.UI.GeologyFaults"), i18n.format("FILRODENSWMB.UI.GeologyFaultsCount", { count: (geology.record?.faults ?? []).length })),
            // Plates only for a map drawn by the Advanced (tectonics) engine, their only source
            ...(plates ? [MapPages.row(i18n.localize("FILRODENSWMB.UI.GeologyPlates"), i18n.format("FILRODENSWMB.UI.GeologyPlatesCount", { count: plates }))] : []),
        ]);
    },

    /** What it holds: its kinds of rock and its deposits, both on its card. */
    holds(_app, geology) {
        const { i18n } = platform;
        const summary = geology.summary;
        if (!summary) return [];
        const types = GeologyTypes.current;
        const rocks = Object.entries(summary.shares).filter(([rock, share]) => share > 0 && types.rock(rock)).length;
        return [MapPages.row(i18n.localize("FILRODENSWMB.UI.GeologyRockKinds"), Measure.count(rocks), { card: true }), MapPages.row(i18n.localize("FILRODENSWMB.UI.GeologyDeposits"), Measure.count(summary.deposits), { card: true })];
    },

    /** Map setup's own (see GeologyPanel), its status the shared one (`made`, `holds`). */
    setup(app) {
        const own = GeologyPanel.context(app);
        return own.making ? own : { ...own, status: MapPages.setup(app, GEOLOGY_KIND, app.geology, { ok: !own.needs }) };
    },
    // Refresh from surface… (see LayerRefresh): out of date, or made by older rules
    refresh: Object.freeze({
        find: (app) => (app.geology?.exists ? app.geology : null),
        can: (geology) => !!geology.refreshable,
        line: "FILRODENSWMB.UI.GeologyRefreshLine",
        working: "FILRODENSWMB.UI.GeologyRefreshing",
        undo: "FILRODENSWMB.UI.UndoStepRefresh",
        keeps: () => ["FILRODENSWMB.UI.GeologyRefreshKeptPaint", "FILRODENSWMB.UI.GeologyRefreshKeptPlaced", "FILRODENSWMB.UI.GeologyRefreshKeptRemoved"].map((key) => platform.i18n.localize(key)),
        run: (_app, geology) => geology.refresh(),
        after: (app) => app.geologyChanged(),
    }),

    /**
     * Its page (see MapPages): how it was made, its deposits, its rock by share of the land and its
     * deposits by kind, each type as the world names it. None before it is made (its page is kept).
     */
    page(app, geology = app.geology) {
        const summary = geology?.summary;
        if (!summary) return null;
        const { i18n } = platform;
        const types = GeologyTypes.current;
        const title = GEOLOGY_KIND.title();
        const rocks = Object.entries(summary.shares).filter(([rock]) => types.rock(rock)).map(([rock, share]) => [types.rock(rock).name, Measure.share(share / 100)]);
        const kinds = Object.entries(summary.kinds).filter(([kind]) => types.deposit(kind)).map(([kind, count]) => [types.deposit(kind).name, Measure.count(count)]);
        return {
            name: title,
            title,
            lede: GEOLOGY_KIND.lede(),
            sections: [
                ...MapPages.status(app, GEOLOGY_KIND, geology),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionRock"), rocks, { columns: [i18n.localize("FILRODENSWMB.UI.GeologyRock"), i18n.localize("FILRODENSWMB.JOURNAL.Share")] }),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionDeposits"), kinds, { columns: [i18n.localize("FILRODENSWMB.UI.GeologyDeposits"), i18n.localize("FILRODENSWMB.JOURNAL.FeatureCount")] }),
            ],
        };
    },
});
