import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { MARKS, NEEDS_ORDER } from "./Marks.js";
import { MAP_ORDER, MapRuns } from "./MapRuns.js";

/** Each map type's icon in an item (the layer switcher's). A settlement map's is its own. */
const MAP_ICONS = Object.freeze({ geology: "strata", surface: "landscape", underground: "underground", aerial: "cloud", settlement: "location-city" });

/** The could-be-done states and offers an item can say, in the order they are listed. */
const COULD_ORDER = Object.freeze(["noRun", "terrain", "cultures", "pins"]);

/** Whether an item shows at a tool's panel head (its run's `shows`). */
const showsAt = (shows, tool) => shows === "every" || (Array.isArray(shows) && shows.includes(tool));

/** What Update all counts and runs (FA3): Out of date, and Older rules when ticked. */
const UPDATED = Object.freeze(["stale", "older"]);

/**
 * **The notice block** (decision 69; FA4a; the design system's NoticeBlock card): what the world's
 * maps need, in one shape wherever a map's state shows: the World overview (every item, with Update
 * all), the inspector's map card, a tool's panel head (the items of the map in view that the tool
 * shows, then how many other maps need doing), Peoples and realms' Run section, the Explore tools,
 * a settlement map's panel head (through its host), the layer switcher's marks, Worlds' card and side
 * panel (from the saved record, `ofRecord`), and Update all's dialogue (its rows).
 *
 * Built from the runs (MapRuns: each map type registers what its items say and do) and the one table
 * of marks (Marks.js, the chips), never by a map type's name. One item per map: its chips (its
 * states, needs doing first), its reasons (one line a state, joined) and its one act; an offer on the
 * same map (older terrain, pins, cultures below) is its own item in Could be done, as it is a
 * different act. Settlement maps come last in each group, under their own heading and count.
 *
 * An item is `{id, type, icon, name, short, chips: [{kind, icon, label, tooltip}], reasons: [string],
 * reason, act, effect, state, states, key, could, settlement}`; the block is
 * `{needs: {count, maps, settlements: {count, items}} | null, could: {maps, settlements: {items}} | null,
 * others: {count, label, go} | null, update, flush, empty}`. Every count is written by Measure.count.
 */
export const MapNotices = Object.freeze({
    /**
     * Every map of the open world with its run, from each map type's run (MapRuns), in MAP_ORDER.
     * `compute` works settlement maps' Out of date out now (Update all's dialogue).
     * @returns {Array<object>}
     */
    entries(app, { compute = false } = {}) {
        return MapRuns.all().flatMap(({ run }) => run.maps(app, { compute }).map((map) => ({ ...map, run })));
    },

    /**
     * A map's items: one Needs doing item for its needs-doing states (with the act that fixes them),
     * and one Could be done item for each thing that could be done (no run yet, an offer).
     * @param {object} app
     * @param {object} map - An entry (see entries).
     * @param {{at?: string, actions?: boolean}} [options]
     * @returns {object[]}
     */
    itemsOf(app, map, { at = "overview", actions = true } = {}) {
        const run = map.run ?? MapRuns.of(map.type);
        const states = NEEDS_ORDER.filter((state) => state === map.state || (map.also ?? []).includes(state));
        const items = [];
        const base = { id: map.id, type: map.type, icon: MAP_ICONS[map.type] ?? "map", name: map.name, short: map.short ?? map.name, settlement: map.type === "settlement" };
        const chipOf = (state, reason) => {
            const mark = MARKS[state];
            const tooltip = run?.tooltip?.(map, state, app) ?? reason ?? null;
            return { kind: mark.kind, icon: mark.icon, label: platform.i18n.localize(mark.label), tooltip };
        };
        if (states.length) {
            const reasons = states.map((state) => run?.reason?.(map, state, app) ?? null);
            items.push({
                ...base,
                key: "needs",
                could: false,
                state: map.state,
                states,
                chips: states.map((state, index) => chipOf(state, reasons[index])),
                reasons: reasons.filter(Boolean),
                reason: reasons.filter(Boolean).join(" "),
                stateIcon: MARKS[states[0]].icon,
                act: actions ? this.styled(run?.act?.(map, app, "needs", at) ?? null, at) : null,
                effect: run?.effect?.(map, app) ?? null,
                shows: run?.shows?.("needs", map) ?? "overview",
            });
        }
        const could = [map.state === "noRun" ? "noRun" : null, ...(map.offers ?? [])].filter(Boolean).sort((a, b) => COULD_ORDER.indexOf(a) - COULD_ORDER.indexOf(b));
        for (const key of could) {
            const reason = run?.reason?.(map, key, app) ?? null;
            // An offer of the Surface map's pins is the settlement maps' (mock-up A): named so
            const pins = key === "pins";
            items.push({
                ...base,
                ...(pins ? { icon: "location-city", name: platform.i18n.localize("FILRODENSWMB.UI.SettlementMaps"), short: platform.i18n.localize("FILRODENSWMB.UI.SettlementMaps") } : {}),
                key,
                could: true,
                state: key,
                states: [key],
                chips: MARKS[key] ? [chipOf(key, reason)] : [],
                reasons: reason ? [reason] : [],
                reason: reason ?? "",
                stateIcon: "info",
                act: actions ? this.styled(run?.act?.(map, app, key, at) ?? null, at) : null,
                effect: key === "noRun" ? (run?.effect?.(map, app) ?? null) : null,
                shows: run?.shows?.(key, map) ?? "overview",
            });
        }
        return items;
    },

    /**
     * An act as its place draws it (the NoticeBlock card; Ken, FA4a §10, 9): plain in the overview;
     * in a panel the one act is primary, unless it is a Go or it discards work (`danger`: Cut again…,
     * Delete settlement map…, Make it again…), which is never primary, in the Button card's
     * destructive style.
     */
    styled(act, at) {
        if (!act) return null;
        const style = act.go ? "go" : act.danger ? "danger-quiet" : at === "panel" || at === "settlement" ? "primary" : null;
        return { ...act, style };
    },

    /**
     * A block whose acts are never primary (call 21): in a panel whose own act is its reason (Export,
     * whose Export image is its primary), the block's act is a secondary action.
     * @param {object|null} block - As `block` gives it.
     * @returns {object|null}
     */
    secondary(block) {
        if (!block) return block;
        const plain = (item) => (item?.act?.style === "primary" ? { ...item, act: { ...item.act, style: null } } : item);
        const group = (part) => (part ? { ...part, maps: part.maps?.map(plain), settlements: part.settlements ? { ...part.settlements, items: part.settlements.items?.map(plain) } : part.settlements } : part);
        return { ...block, needs: group(block.needs), could: group(block.could) };
    },

    /**
     * The block for a place.
     * @param {object} app
     * @param {object} [options]
     * @param {"world"|"map"} [options.scope] - The world (the overview, Worlds' side panel) or one map.
     * @param {string|null} [options.mapId] - The map, in a `map` scope.
     * @param {string|null} [options.tool] - The tool whose panel head it is (null: every item of the map, as the inspector's card).
     * @param {string} [options.at] - Where it shows (overview, panel, inspector, settlement), for its acts.
     * @param {boolean} [options.actions] - Whether its acts are drawn (Worlds' side panel: none).
     * @param {boolean} [options.update] - Whether Update all… is offered in its heading (the overview).
     * @param {boolean} [options.others] - Whether a `map` scope ends with the other maps that need doing.
     * @param {object[]} [options.entries] - The world's maps, when worked out already.
     * @returns {object}
     */
    items(app, { scope = "world", mapId = null, tool = null, at = scope === "world" ? "overview" : "panel", actions = true, update = false, others = true, entries = null } = {}) {
        const all = (entries ?? this.entries(app)).flatMap((map) => this.itemsOf(app, map, { at, actions }));
        const here = scope === "world" ? all : all.filter((item) => WorldRecord.names(mapId, { id: item.id, type: item.type }) && (tool === null || showsAt(item.shows, tool)));
        const block = this.block(here, { flush: scope === "world" });
        if (scope === "world" && update) block.update = this.updateAll(app, all);
        if (scope === "map" && others) {
            const rest = all.filter((item) => !item.could && !WorldRecord.names(mapId, { id: item.id, type: item.type })).length;
            if (rest) block.others = this.others(rest);
        }
        block.empty = !block.needs && !block.could && !block.others;
        return block;
    },

    /**
     * The block's groups from its items: Needs doing (counted: every item, Can't be opened and Pin
     * gone included; decision 69) and Could be done (never counted), each the world's maps first,
     * then settlement maps in their own list.
     */
    block(items, { flush = false } = {}) {
        const needs = items.filter((item) => !item.could);
        const could = items.filter((item) => item.could);
        const split = (list) => ({ maps: list.filter((item) => !item.settlement), settlements: list.filter((item) => item.settlement) });
        const needsSplit = split(needs);
        const couldSplit = split(could);
        return {
            flush,
            needs: needs.length
                ? {
                      count: Measure.count(needs.length),
                      maps: needsSplit.maps,
                      settlements: needsSplit.settlements.length ? { count: Measure.count(needsSplit.settlements.length), items: needsSplit.settlements } : null,
                  }
                : null,
            could: could.length ? { maps: couldSplit.maps, settlements: couldSplit.settlements.length ? { items: couldSplit.settlements } : null } : null,
            others: null,
            update: null,
        };
    },

    /** "{count} other maps need doing", with Go: World overview. */
    others(count) {
        const { i18n } = platform;
        return {
            count,
            label: count === 1 ? i18n.localize("FILRODENSWMB.UI.NoticeOtherMapsOne") : i18n.format("FILRODENSWMB.UI.NoticeOtherMaps", { count: Measure.count(count) }),
            go: { label: i18n.format("FILRODENSWMB.UI.GoToPlace", { place: i18n.localize("FILRODENSWMB.UI.WorldOverview") }), action: "openWorldTool", data: [{ name: "tool", value: "worldOverview" }] },
        };
    },

    /**
     * Update all… in the overview's Needs doing heading, with how many maps it would update (Out
     * of date and Older rules; FA3), or null when there are none (a held regional world's runs are
     * its parent's) or the world is open view only.
     */
    updateAll(app, items = null) {
        if (app.viewOnly) return null;
        const count = this.updateCount(app, items);
        if (!count) return null;
        return { label: platform.i18n.format("FILRODENSWMB.UI.UpdateAllCount", { count: Measure.count(count) }), hint: platform.i18n.localize("FILRODENSWMB.UI.UpdateAllHint"), action: "updateAll", icon: "run" };
    },

    /** How many maps Update all would update now: those Out of date or made by older rules (FA3, 7.2). */
    updateCount(app, items = null) {
        const list = items ?? this.entries(app).flatMap((map) => this.itemsOf(app, map, { actions: false }));
        return list.filter((item) => !item.could && UPDATED.includes(item.state)).length;
    },

    /** How many items need doing: the Needs doing heading's count (decision 69), as a number. */
    needsCount(app) {
        return this.entries(app).flatMap((map) => this.itemsOf(app, map, { actions: false })).filter((item) => !item.could).length;
    },

    /**
     * Each map's states and offers as saved with its card (FA4a §10, 3), so Worlds shows what the
     * overview showed at the last save: by the map's id, `{states, offers}`. Settlement maps by theirs.
     * @returns {Map<string, {states: string[], offers: object[]}>}
     */
    saved(app, entries = null) {
        const out = new Map();
        for (const map of entries ?? this.entries(app)) {
            const states = [map.state, ...(map.also ?? [])].filter((state) => NEEDS_ORDER.includes(state) && state !== "regionalStale");
            if (map.state === "noRun") states.push("noRun");
            const offers = (map.offers ?? []).map((kind) => (kind === "pins" || kind === "cultures" ? { kind, count: map[kind] } : { kind }));
            out.set(map.id, { states, offers, settlement: map.type === "settlement" });
        }
        return out;
    },

    /**
     * A saved world's block (Worlds' side panel, its card's count), from its record: each map card's
     * and settlement card's `states` and `offers` as saved (FA4a), a card saved before read from FA3's
     * fields; a held regional world's Out of date worked out now (it depends on its parent, saved
     * later). Drawn without acts: Open now is the side panel's.
     * @param {object} world - Its tree node (Worlds.tree), or a world record.
     * @param {{staleLines?: string[], parent?: string}} [regional] - A held world's Out of date, as WorldsPanel words it.
     * @returns {object}
     */
    ofRecord(world, regional = {}) {
        const { i18n } = platform;
        const entries = [];
        const maps = (world?.maps ?? []).filter((map) => MAP_ICONS[map.type]);
        const named = (map) => {
            if (map.type === "surface") return i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull");
            if (map.type === "geology") return i18n.localize("FILRODENSWMB.UI.LayerGeologyFull");
            if (map.type === "aerial") return map.name || i18n.localize("FILRODENSWMB.UI.LayerAerialFull");
            return map.name ? i18n.format("FILRODENSWMB.UI.LayerUndergroundNamed", { name: map.name }) : i18n.format("FILRODENSWMB.UI.LayerUndergroundFullNumbered", { number: map.number ?? 1 });
        };
        for (const map of [...maps].sort((a, b) => MAP_ORDER.indexOf(a.type) - MAP_ORDER.indexOf(b.type))) {
            const { states, offers } = WorldRecord.cardStates(world, map);
            const regionalLines = map.type === "surface" ? (regional.staleLines ?? []) : [];
            const needs = [...(regionalLines.length ? ["regionalStale"] : []), ...states.filter((state) => state !== "noRun")];
            const ordered = NEEDS_ORDER.filter((state) => needs.includes(state));
            const name = named(map);
            entries.push({
                id: map.id ?? map.type,
                type: map.type,
                name,
                short: name,
                state: ordered[0] ?? (states.includes("noRun") && !world?.held ? "noRun" : "current"),
                also: ordered.slice(1),
                offers: world?.held ? [] : offers.map((offer) => offer.kind),
                pins: offers.find((offer) => offer.kind === "pins")?.count ?? 0,
                cultures: offers.find((offer) => offer.kind === "cultures")?.count ?? 0,
                regional: regionalLines.length ? { parent: regional.parent ?? null, lines: regionalLines } : null,
                saved: true,
            });
        }
        // A tree node keeps its settlement maps' cards apart from their count (Worlds.tree); a record holds them
        for (const card of world?.settlementCards ?? (Array.isArray(world?.settlements) ? world.settlements : [])) {
            const states = WorldRecord.settlementStates(card);
            const ordered = NEEDS_ORDER.filter((state) => states.includes(state));
            if (!ordered.length) continue;
            entries.push({ id: card.id, type: "settlement", name: i18n.format("FILRODENSWMB.UI.SettlementMapNamed", { name: card.name ?? "" }), short: card.name ?? "", state: ordered[0], also: ordered.slice(1), offers: [], changed: card.stale ?? [], saved: true });
        }
        const items = entries.flatMap((map) => this.itemsOf(RECORD_APP, map, { actions: false }));
        return this.block(items, { flush: true });
    },
});

/**
 * What a run reads to word a saved world's items (ofRecord): nothing of an open world. A run's
 * reason reads the map entry itself where it can (a settlement map's changed parts, `changed`).
 */
const RECORD_APP = Object.freeze({ saved: true });
