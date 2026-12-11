import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { JournalPage } from "../../../shell/JournalPage.js";
import { MapPages } from "../app/MapPages.js";
import { UndergroundStudio } from "../app/UndergroundStudio.js";
import { WorldOverview } from "../app/WorldOverview.js";
import { GeologyCut } from "./GeologyCut.js";
import { GeologyFile } from "./GeologyFile.js";
import { GeologyPanel } from "./GeologyPanel.js";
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

    // Today's code, which FA4c makes one (9.3, 5.1, 5.2)
    card: (app) => WorldOverview.geology(app),
    setup: (app) => GeologyPanel.context(app),
    refresh: Object.freeze({
        ask: (app) => app.refreshGeology(),
        now: (app) => app.refreshGeologyNow(),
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
                MapPages.made(geology.file),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionHolds"), [[i18n.localize("FILRODENSWMB.UI.GeologyDeposits"), Measure.count(summary.deposits)]]),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionRock"), rocks, { columns: [i18n.localize("FILRODENSWMB.UI.GeologyRock"), i18n.localize("FILRODENSWMB.JOURNAL.Share")] }),
                JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionDeposits"), kinds, { columns: [i18n.localize("FILRODENSWMB.UI.GeologyDeposits"), i18n.localize("FILRODENSWMB.JOURNAL.FeatureCount")] }),
            ],
        };
    },
});
