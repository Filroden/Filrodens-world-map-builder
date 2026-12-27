import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { Inspector } from "./Inspector.js";
import { MapMarks } from "./MapMarks.js";
import { WorldEditor, WorldsPanel } from "./WorldsPanel.js";
import { SettlementMaps } from "./SettlementMaps.js";
import { MapNotices } from "./MapNotices.js";
import { UndergroundStudio } from "./UndergroundStudio.js";
import { AerialStudio } from "./AerialStudio.js";
import { MapKinds } from "./MapKinds.js";
import { MapPages } from "./MapPages.js";
import { MapStack } from "./MapStack.js";
import { DeleteWords } from "./DeleteWords.js";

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
        // Each map's card by its id in the world (Sub B2a1), in order; the one in the inspector is chosen
        const cards = WorldOverview.cards(app).map((card) => ({ ...card, selected: WorldOverview.#names(inspected.worldMap, card) }));

        const regional = (node?.children ?? []).map((child) => ({
            id: child.id,
            mapId: child.mapId,
            name: WorldsPanel.named(child),
            thumbnail: child.thumbnail,
            marks: WorldsPanel.marks(child),
            meta: WorldsPanel.summary(child),
            selected: inspected.world === child.id,
        }));

        // The map stack beside the cards (Sub B2a2b1; board Sb10 A): a map chosen there selects its
        // card and inspector, as a card does; the card chosen takes the secondary accent
        const stackOf = (card) => ({ id: card.id, type: card.type, icon: card.icon, name: card.name, short: card.short, current: !!card.selected, marks: card.marks, band: card.band, sky: card.sky });
        const stack = app.surfaceMade === false ? null : MapStack.context(app, cards.map(stackOf), { select: true });

        const name = world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld");
        return {
            title: world?.name || i18n.localize("FILRODENSWMB.UI.OverviewUnsaved"),
            // The two groups (round 4c, board C3): what is in the world, and the worlds cut from it
            inTitle: i18n.format("FILRODENSWMB.UI.OverviewInWorld", { name }),
            relatedTitle: i18n.format("FILRODENSWMB.UI.OverviewCutFrom", { name }),
            relatedHint: i18n.format("FILRODENSWMB.UI.OverviewCutFromHint", { name }),
            line: WorldOverview.line(app, dirtyGroups),
            // A world with no maps yet offers to make its Surface map (board N3)
            maps: app.surfaceMade === false ? [] : cards,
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
            // The world's notice block at the head of the In group (FA4a, decision 69): every map's
            // items, Needs doing and Could be done, with Update all… in Needs doing's heading; none
            // for a world with no maps yet
            notices: app.surfaceMade === false ? null : WorldOverview.notices(app),
            settlementsHere: SettlementMaps.available(app),
        };
    }

    /** The overview's notice block (see MapNotices.items), or null when nothing needs or could be done. */
    static notices(app) {
        const block = MapNotices.items(app, { scope: "world", update: true });
        return block.empty ? null : block;
    }

    /**
     * Every map of the open world as its card and the inspector show it (FA4c, 9.3), in order: the
     * Surface map, the Geology map, then the Underground maps by depth, made or left out.
     * @returns {object[]}
     */
    static cards(app) {
        return MapKinds.all().flatMap((kind) => kind.maps(app).map((entry) => WorldOverview.card(app, kind, entry)));
    }

    /**
     * One map's card (FA4c, 9.3; was built three ways): what every card shares (its id, name, icon,
     * picture, Holds line, when it was saved with its revision, its marks) and its kind's own lines
     * (`card`: what it is, Go to the map, its band, Remove map…). A map left out (FA2) has no Go to
     * the map, its picture the one its card kept.
     * @param {object} app
     * @param {object} kind - Its registration (MapKinds).
     * @param {{id: string, savedId: string|null, map?: object, leftOut?: object}} entry - As `kind.maps` gives it.
     */
    static card(app, kind, entry) {
        const { i18n } = platform;
        const record = WorldOverview.#record(app, kind.type, entry.savedId);
        const own = kind.card(app, entry, record);
        const saved = Date.parse(record?.savedAt ?? "");
        const map = entry.map ?? null;
        const name = kind.title(app, map ?? entry.leftOut);
        return {
            id: entry.id,
            mapId: entry.id,
            savedId: entry.savedId ?? null,
            type: kind.type,
            icon: kind.icon,
            name,
            short: map?.names?.short ?? name,
            go: entry.leftOut ? null : (own.go ?? null),
            thumbnail: own.thumbnail !== undefined ? own.thumbnail : ((!entry.leftOut && kind.thumbnail(app, map)) || record?.thumbnail || null),
            meta: own.meta ?? "",
            detail: own.detail ?? null,
            holds: map && kind.holds ? MapPages.cardLine(kind.holds(app, map)) : null,
            saved: [Number.isFinite(saved) ? WorldsPanel.savedLabel(saved) : i18n.localize("FILRODENSWMB.UI.OverviewNotSaved"), record?.revision ? i18n.format("FILRODENSWMB.UI.WorldMapRevision", { revision: record.revision }) : null].filter(Boolean).join(" · "),
            marks: MapMarks.named(own.marks ?? []),
            band: own.band ?? null,
            // The Aerial map's band of height (Layers 4), for the map stack
            sky: own.sky ?? null,
            remove: own.remove ?? null,
            leftOut: !!entry.leftOut,
        };
    }

    /** The card of the map a reference names (its id, or its type before its first save; see WorldRecord.names), or null. */
    static cardOf(app, ref) {
        for (const kind of MapKinds.all()) {
            const entry = kind.maps(app).find((each) => WorldOverview.#names(ref, { id: each.id, savedId: each.savedId, type: kind.type }));
            if (entry) return WorldOverview.card(app, kind, entry);
        }
        return null;
    }

    /** Whether a reference names a card's map (by its id, or a single map's type). */
    static #names(ref, card) {
        return !!ref && (ref === card.id || WorldRecord.names(ref, { id: card.savedId ?? null, type: card.type }));
    }

    /**
     * A map's entry in its world record, by its saved id (Sub B2a1), else, where the world holds
     * one map of its type (a world record without ids), that one; null when the record holds neither.
     */
    static #record(app, type, savedId) {
        const maps = app.world?.maps ?? [];
        const byId = savedId ? maps.find((each) => each.id === savedId) : null;
        if (byId) return byId;
        const ofType = maps.filter((each) => each.type === type);
        return ofType.length === 1 ? ofType[0] : null;
    }

    /** A held regional world's "Cut from" note (see context). */
    static #cutFrom(app, node) {
        const { i18n } = platform;
        const parentName = node.parentName || i18n.localize("FILRODENSWMB.UI.UnnamedWorld");
        const zoom = Number.isFinite(node.zoom) ? i18n.format("FILRODENSWMB.UI.RegionalZoomValue", { zoom: new Intl.NumberFormat(i18n.lang, { maximumFractionDigits: 1 }).format(node.zoom) }) : null;
        return {
            id: node.id,
            line: zoom ? i18n.format("FILRODENSWMB.UI.OverviewCutFromZoom", { name: parentName, zoom }) : i18n.format("FILRODENSWMB.UI.OverviewCutFromLine", { name: parentName }),
            // Not from a world open view only (WL): Cut again… writes it. While it is Out of date, Cut
            // again… is its notice block item's act (FA4a), so not here
            again: app.viewOnly || WorldsPanel.staleLines(node).length ? null : WorldEditor.cutAgain(app, node),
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
        // The world's settings, never the map in view's: the Aerial map has an engine and a seed of its own (MapSettings)
        const state = app.worldState ?? app.uiState ?? {};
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
    // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
    deleteLabel: (context) => (context.map?.remove ? DeleteWords.mapAsks : null),
    icon: (_app, map) => map.icon,
    template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-world-map.hbs",
    // By the map's id in the world (Sub B2a1), or its type when chosen before its first save
    find: (app, ref) => {
        if (!app.inWorld) return null;
        return WorldOverview.cardOf(app, ref.id);
    },
    header: (app, map) => ({ title: map.name, subtitle: app.world?.name || platform.i18n.localize("FILRODENSWMB.UI.OverviewUnsaved"), swatch: null }),
    // Its notice block (FA4a, decision 69): its items as the overview's, every one of them, each with its act
    context: (app, map) => {
        const notices = MapNotices.items(app, { scope: "map", mapId: map.id, at: "inspector", others: false });
        return { map, notices: notices.empty ? null : notices };
    },
    apply: () => false,
    actions: {
        showMap: (app) => app.showMap(),
        showGeology: (app) => app.showGeology(),
        // A map left out (FA2): made again, asked first
        remakeGeology: (app) => app.remakeGeology(),
        remakeUnderground: (app, map) => UndergroundStudio.remakeLeftOut(app, map.mapId),
        // An Underground map's (Sub B2a2), by its id
        showLayer: (app, map) => app.showLayer(map.mapId),
        // Remove map…, by its kind: an Underground map's, or the Aerial map's (Layers 4)
        removeMap: (app, map) => MapKinds.of(map.type)?.remove?.(app, map.mapId),
        remakeAerial: (app, map) => AerialStudio.remakeLeftOut(app, map.mapId),
    },
});
