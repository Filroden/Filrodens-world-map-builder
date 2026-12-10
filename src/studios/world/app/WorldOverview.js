import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { Inspector } from "./Inspector.js";
import { MapMarks } from "./MapMarks.js";
import { WorldEditor, WorldsPanel } from "./WorldsPanel.js";
import { SettlementMaps } from "./SettlementMaps.js";
import { GenerateAll } from "./GenerateAll.js";
import { UndergroundStudio } from "./UndergroundStudio.js";
import { MapStack } from "./MapStack.js";
import { GeologyPanel } from "../layers/GeologyPanel.js";
import { StaleNotice } from "./StaleNotice.js";

/** The engines' short names, as World setup and Worlds name them. */
const ENGINES = Object.freeze({
    standard: "FILRODENSWMB.UI.EngineShortStandard",
    flat: "FILRODENSWMB.UI.EngineShortFlat",
    advanced: "FILRODENSWMB.UI.EngineShortAdvanced",
    guided: "FILRODENSWMB.UI.EngineShortGuided",
});

/**
 * The world overview (v5, S0 step 4; board W1): the open world at a glance, the world's rail's
 * first tool. It fills the map's place beside that rail and the inspector: the world's maps (S0:
 * the Surface map, Add a map drawn for Layers 1), its settlement maps (a table, L-surface) and
 * its regional worlds (Cut regional world… drawn for step 5) as cards. A card is chosen as in
 * Worlds: one click shows it in the inspector (a map in WorldMapCard, a regional world in
 * WorldEditor), a second goes to the map or opens the world.
 */
export class WorldOverview {
    /**
     * What the overview's template reads (tools-worldOverview.hbs).
     * @param {object} app
     * @param {{dirtyGroups?: string[]}} [options]
     */
    static async context(app, { dirtyGroups = [] } = {}) {
        const { i18n } = platform;
        const world = app.world ?? null;
        // The worlds kept for the inspector, as Worlds keeps them, so a regional world can be shown there
        await WorldsPanel.load(app);
        const node = world ? WorldsPanel.find(app, world.id) : null;
        const inspected = Inspector.inspected(app);
        // Each map's card by its id in the world (Sub B2a1); the one in the inspector is chosen
        const surface = WorldOverview.surface(app);
        const surfaceCard = { ...surface, selected: WorldRecord.names(inspected.worldMap, { id: surface.id, type: "surface" }) };
        const geology = WorldOverview.geology(app);
        const geologyCard = geology ? { ...geology, selected: WorldRecord.names(inspected.worldMap, { id: geology.id, type: "geology" }) } : null;

        const regional = (node?.children ?? []).map((child) => ({
            id: child.id,
            mapId: child.mapId,
            name: WorldsPanel.named(child),
            thumbnail: child.thumbnail,
            marks: WorldsPanel.marks(child),
            meta: WorldsPanel.summary(child),
            selected: inspected.world === child.id,
        }));

        const undergroundCards = app.underground ? UndergroundStudio.cards(app, inspected.worldMap) : [];
        // The map stack beside the cards (Sub B2a2b1; board Sb10 A): a map chosen there selects its
        // card and inspector, as a card does; the card chosen takes the secondary accent
        const stackOf = (card, type) => {
            if (!card) return null;
            const underground = type === "underground" ? app.underground.find(card.mapId) : null;
            return { id: card.id, type, icon: card.icon, name: card.name, short: underground?.names.short ?? card.name, current: !!card.selected, marks: card.marks, band: underground?.band ?? card.band ?? null };
        };
        const stack = app.surfaceMade === false ? null : MapStack.context(app, [stackOf(surfaceCard, "surface"), stackOf(geologyCard, "geology"), ...undergroundCards.map((card) => stackOf(card, "underground"))].filter(Boolean), { select: true });

        const name = world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld");
        return {
            title: world?.name || i18n.localize("FILRODENSWMB.UI.OverviewUnsaved"),
            // The two groups (round 4c, board C3): what is in the world, and the worlds cut from it
            inTitle: i18n.format("FILRODENSWMB.UI.OverviewInWorld", { name }),
            relatedTitle: i18n.format("FILRODENSWMB.UI.OverviewCutFrom", { name }),
            relatedHint: i18n.format("FILRODENSWMB.UI.OverviewCutFromHint", { name }),
            line: WorldOverview.line(app, dirtyGroups),
            // A world with no maps yet offers to make its Surface map (board N3)
            maps: app.surfaceMade === false ? [] : [surfaceCard, geologyCard, ...undergroundCards].filter(Boolean),
            stack,
            // Add a map… (Sub B2a2; board Sb1): off, with why, where a map can't be added
            add: { off: UndergroundStudio.addState(app).off },
            // Made in the tab holding a world open view only (WL)
            makeOff: app.viewOnly ? (app.cutOff?.() ?? null) : null,
            regional,
            // Cut regional world… (S0 step 5), off with why when the Surface map cannot be cut from
            cutOff: app.cutOff?.() ?? null,
            // A held regional world: what it was cut from, at what zoom, why it is Out of date, Cut again…
            cutFrom: node?.held && node.parentId ? WorldOverview.#cutFrom(app, node) : null,
            // Its settlement maps (L-surface; board L4), a searchable table
            settlements: SettlementMaps.overview(app),
            // What Generate all would run, at the head of the In group when anything needs a run (step 4b; board L4b)
            update: GenerateAll.overview(app),
            // What could be done that nothing requires: a quiet box under it, never counted
            could: GenerateAll.couldBeDone(app),
            settlementsHere: SettlementMaps.available(app),
        };
    }

    /**
     * The open world's Surface map as its card and the inspector show it: its thumbnail (as it is
     * now when it has changed since it was saved, or was never saved), whether it has been
     * populated, its marks, and when it was saved with its revision.
     */
    static surface(app) {
        const { i18n } = platform;
        // Its card in the world record by its saved id, else (not saved yet, or a world record
        // without ids) the world's one Surface map
        const id = WorldRecord.openId("surface", app.currentSaveId ?? null);
        const map = WorldOverview.#card(app, id, "surface");
        // Its state read from its own document, whichever map is in view (FA2, 7.4), as the layer
        // switcher reads it (MapMarks.forMap); its marks with the world's regional mark, as there
        const read = () => MapMarks.state(app);
        const state = typeof app.onSurface === "function" ? app.onSurface(read) : read();
        const saved = Date.parse(map?.savedAt ?? "");
        // What could be done, quietly: a first run, and its older terrain rules' update (FA3: said
        // with its marks, never instead of them)
        const could = [MapMarks.couldBeDone(state, { held: !!app.world?.held }), app.terrainOffer?.() ? "FILRODENSWMB.UI.CouldTerrainOffer" : null].filter(Boolean);
        return {
            id,
            icon: "landscape",
            go: "showMap",
            name: i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"),
            thumbnail: (!app.isDirty && map?.thumbnail) || WorldOverview.#drawnThumbnail(app) || map?.thumbnail || null,
            meta: i18n.localize(!state.hasRun ? "FILRODENSWMB.UI.OverviewShaped" : state.runEdited ? "FILRODENSWMB.UI.OverviewRunEdited" : "FILRODENSWMB.UI.OverviewRun"),
            // What could be done, said quietly below (never a mark)
            could: could.length ? could.map((key) => i18n.localize(key)).join(" · ") : null,
            saved: [
                Number.isFinite(saved) ? WorldsPanel.savedLabel(saved) : i18n.localize("FILRODENSWMB.UI.OverviewNotSaved"),
                map?.revision ? i18n.format("FILRODENSWMB.UI.WorldMapRevision", { revision: map.revision }) : null,
            ].filter(Boolean).join(" · "),
            // Its marks (MapMarks): what needs doing only
            marks: MapMarks.named(MapMarks.of(state)),
        };
    }

    /**
     * The open world's Geology map as its card and the inspector show it, once made: when it was
     * made from the surface, its marks (Out of date), when it was saved with its revision, and, out
     * of date, Refresh from surface… (off in view only).
     */
    static geology(app) {
        const geology = app.geology;
        if (geology?.leftOut) return WorldOverview.#leftOutGeology(app);
        if (!geology?.exists) return null;
        const { i18n } = platform;
        const id = WorldRecord.openId("geology", geology.mapId ?? null);
        const map = WorldOverview.#card(app, id, "geology");
        const saved = Date.parse(map?.savedAt ?? "");
        const madeAt = Date.parse(geology.file?.madeAt ?? "");
        const summary = geology.summary;
        return {
            id,
            icon: "strata",
            go: "showGeology",
            name: i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"),
            // Drawn from its rock (Sub B2a2; B2a1's finding: it had none)
            thumbnail: UndergroundStudio.geologyThumbnail(app),
            meta: Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.OverviewGeologyMade", { when: WorldsPanel.savedLabel(madeAt) }) : i18n.localize("FILRODENSWMB.UI.OverviewGeologyMadeNow"),
            detail: summary ? i18n.format("FILRODENSWMB.UI.OverviewGeologyHolds", { deposits: summary.deposits.toLocaleString(i18n.lang) }) : null,
            saved: [
                Number.isFinite(saved) ? WorldsPanel.savedLabel(saved) : i18n.localize("FILRODENSWMB.UI.OverviewNotSaved"),
                map?.revision ? i18n.format("FILRODENSWMB.UI.WorldMapRevision", { revision: map.revision }) : null,
            ].filter(Boolean).join(" · "),
            marks: MapMarks.named(MapMarks.geology(app)),
            notice: geology.stale || geology.older ? GeologyPanel.notice(app, { attr: "inspector-action" }) : null,
        };
    }

    /**
     * The Geology map left out (FA2): its file saved by a newer version or one that can't be read,
     * kept as it is; its card says why, with Make the Geology map again… (off in view only), and
     * has no Go to the map.
     */
    static #leftOutGeology(app) {
        const { i18n } = platform;
        const geology = app.geology;
        const id = WorldRecord.openId("geology", geology.mapId ?? null);
        const map = WorldOverview.#card(app, id, "geology");
        const saved = Date.parse(map?.savedAt ?? "");
        return {
            id,
            icon: "strata",
            go: null,
            name: i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"),
            thumbnail: map?.thumbnail ?? null,
            meta: i18n.localize("FILRODENSWMB.UI.OverviewLeftOut"),
            saved: [Number.isFinite(saved) ? WorldsPanel.savedLabel(saved) : null, map?.revision ? i18n.format("FILRODENSWMB.UI.WorldMapRevision", { revision: map.revision }) : null].filter(Boolean).join(" · "),
            marks: MapMarks.named(MapMarks.geology(app)),
            notice: StaleNotice.leftOut({ leftOut: geology.leftOut, label: "FILRODENSWMB.UI.GeologyRemake", action: "remakeGeology", attr: "inspector-action", off: app.viewOnly ? i18n.localize("FILRODENSWMB.UI.GeologyRefreshViewOnly") : null }),
            leftOut: true,
        };
    }

    /**
     * One of the open world's maps' entry in its world record, by its id there (Sub B2a1), else
     * the world's one map of its type (a map not saved yet has its type as its id; see
     * WorldRecord.names); null when the record holds neither.
     */
    static #card(app, id, type) {
        const maps = app.world?.maps ?? [];
        return maps.find((each) => each.id && each.id === id) ?? maps.find((each) => each.type === type) ?? null;
    }

    /**
     * The Surface map drawn as it is now, kept until the map changes again (its surfaceStamp):
     * drawing it reads the whole map back from the GPU, so the overview does not draw it again on
     * each render while only a settlement map changed (L-surface step 4b). Kept on the Surface
     * map's document (Sub B2a1, RF's carried rule: no longer in a WeakMap keyed on the studio).
     */
    static #drawnThumbnail(app) {
        const key = `${app.currentSaveId ?? ""}:${app.surfaceStamp ?? ""}`;
        const document = app.worldMaps?.().find((map) => map.type === "surface")?.document ?? null;
        const kept = document?.drawnThumbnail;
        if (kept?.key === key && kept.url) return kept.url;
        // While another map is drawn over the Surface map's terrain (the Geology map, an Underground
        // map), the canvas can't draw the Surface map: its card keeps the one it has (Sub B2a2)
        if (app.canvasEngine?.geologyShown || app.canvasEngine?.undergroundShown) return null;
        const url = app.canvasEngine?.thumbnail?.() ?? null;
        if (url && document) document.drawnThumbnail = { key, url };
        return url;
    }

    /** A held regional world's "Cut from" note (see context). */
    static #cutFrom(app, node) {
        const { i18n } = platform;
        const parentName = node.parentName || i18n.localize("FILRODENSWMB.UI.UnnamedWorld");
        const zoom = Number.isFinite(node.zoom) ? i18n.format("FILRODENSWMB.UI.RegionalZoomValue", { zoom: new Intl.NumberFormat(i18n.lang, { maximumFractionDigits: 1 }).format(node.zoom) }) : null;
        return {
            id: node.id,
            line: zoom ? i18n.format("FILRODENSWMB.UI.OverviewCutFromZoom", { name: parentName, zoom }) : i18n.format("FILRODENSWMB.UI.OverviewCutFromLine", { name: parentName }),
            stale: WorldsPanel.staleLines(node),
            // Not from a world open view only (WL): Cut again… writes it
            again: app.viewOnly ? null : WorldEditor.cutAgain(app, node),
        };
    }

    /** A world's node in the tree of worlds (Worlds.tree), with its children, or null. */
    static async nodeOf(worldId) {
        const find = (nodes) => {
            for (const node of nodes) {
                if (node.id === worldId) return node;
                const found = find(node.children);
                if (found) return found;
            }
            return null;
        };
        return find(await Worlds.tree());
    }

    /** The header's line (W1): engine, seed, frame, area factor, latitudes, then when saved and what is unsaved. */
    static line(app, dirtyGroups = []) {
        const { i18n } = platform;
        const state = app.uiState ?? {};
        const latitude = (value) => `${Math.abs(Math.round(value))}° ${value >= 0 ? i18n.localize("FILRODENSWMB.UI.North") : i18n.localize("FILRODENSWMB.UI.South")}`;
        // The engine and seed are its Surface map's, once made
        const made = app.surfaceMade !== false;
        const parts = [
            made && ENGINES[state.generationEngine] ? i18n.localize(ENGINES[state.generationEngine]) : null,
            made && state.mapSeed ? i18n.format("FILRODENSWMB.UI.OverviewSeed", { seed: state.mapSeed }) : null,
            app.mapWidth && app.mapHeight ? `${app.mapWidth} × ${app.mapHeight}` : null,
            Number.isFinite(state.world?.areaFactor) ? i18n.format("FILRODENSWMB.UI.OverviewAreaFactor", { factor: state.world.areaFactor }) : null,
            Number.isFinite(state.latTop) && Number.isFinite(state.latBottom) ? i18n.format("FILRODENSWMB.UI.OverviewLatitudes", { from: latitude(state.latTop), to: latitude(state.latBottom) }) : null,
        ];
        const saved = app.world ? WorldsPanel.lastSaved(WorldsPanel.find(app, app.world.id) ?? { maps: app.world.maps ?? [], settingsSavedAt: app.world.settingsSavedAt }) : null;
        parts.push(saved ? WorldsPanel.savedLabel(saved) : i18n.localize("FILRODENSWMB.UI.OverviewNotSaved"));
        if (app.isDirty) parts.push(dirtyGroups.length ? i18n.format("FILRODENSWMB.UI.OverviewUnsavedGroups", { groups: dirtyGroups.join(", ") }) : i18n.localize("FILRODENSWMB.UI.OverviewUnsavedChanges"));
        return parts.filter(Boolean).join(" · ");
    }
}

/**
 * One of the open world's maps in the inspector, chosen from its card in the world overview (its
 * Surface map or its Geology map): what it is, its marks, when it was saved, Refresh from
 * surface… on an out-of-date Geology map, and Go to the map.
 */
export const WorldMapCard = Object.freeze({
    id: "worldMap",
    template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-world-map.hbs",
    // By the map's id in the world (Sub B2a1), or its type when chosen before its first save
    find: (app, ref) => {
        if (!app.inWorld) return null;
        if (WorldRecord.names(ref.id, { id: app.currentSaveId ?? null, type: "surface" })) return WorldOverview.surface(app);
        if (WorldRecord.names(ref.id, { id: app.geology?.mapId ?? null, type: "geology" })) return WorldOverview.geology(app);
        // An Underground map, by its id (its unsaved one, from its number, before its first save)
        const underground = app.underground?.find(ref.id);
        if (underground?.exists) return UndergroundStudio.card(app, underground);
        // One left out (FA2), by its saved id
        const held = app.underground?.leftOutMap(ref.id);
        return held ? UndergroundStudio.leftOutCard(app, held) : null;
    },
    header: (app, map) => ({ title: map.name, subtitle: app.world?.name || platform.i18n.localize("FILRODENSWMB.UI.OverviewUnsaved"), swatch: null }),
    context: (_app, map) => ({ map }),
    apply: () => false,
    actions: {
        showMap: (app) => app.showMap(),
        showGeology: (app) => app.showGeology(),
        refreshGeology: (app) => app.refreshGeology(),
        // A map left out (FA2): made again, asked first
        remakeGeology: (app) => app.remakeGeology(),
        remakeUnderground: (app, map) => UndergroundStudio.remakeLeftOut(app, map.mapId),
        // An Underground map's (Sub B2a2), by its id
        showLayer: (app, map) => app.showLayer(map.mapId),
        refreshUnderground: (app, map) => UndergroundStudio.refresh(app, map.mapId),
        removeUnderground: (app, map) => UndergroundStudio.remove(app, map.mapId),
    },
});
