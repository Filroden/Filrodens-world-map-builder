/**
 * A settlement's **Setting** (L-under c; l-under-plan.md §4, 6, Ken's yes to question 6): the rows
 * saying where it stands, on its report and in Map setup's **From the pin**, from the input its map
 * was made from (so they agree with the map, out of date or not), by the place it is:
 *
 * - **A town** (the Surface map's): **Land** (biome and lie), **Height**, **Climate**, **Water**, **Roads**;
 * - **An island town** (its sea open sky, the Aerial map's): **Height** (above the sea of cloud),
 *   **Climate**, **Open sky** (the side the island falls away on), **Ways down** (its island's sky
 *   anchors and landings, Layers 2.5c), **Air lanes**;
 * - **A place below** (a band's, or case B under the Surface map): **Depth** (the rock overhead),
 *   **Heat** (its band's; none for case B), **Ground** (a cavern floor or solid rock), **Dark water**, **Ways out** (its tunnels and gate),
 *   **The surface above** (the land at its gate);
 * - **A mine of its own:** **Way in** (an adit, or shafts), **Heat** below.
 *
 * And apart from the Setting, **Miners** (`miners`): a mine's, in the report's mine figures and in
 * **From the pin**.
 *
 * A row with no meaning there is left out (a case B place has no cavern, so no dark water). The
 * place is told apart by its input's own kind, never by the map type: what differs by map is in
 * what each map's reader puts in the input (decision 64).
 *
 * Pure: it is handed its words and measures.
 */
import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { isSpec } from "../data/SettlementRecord.js";

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const pointOf = (bearing) => POINTS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];

export const SettingRows = Object.freeze({
    /**
     * The rows of a settlement's input.
     * @param {object} input - A record's input: a town's, or a place's spec.
     * @param {object} tools
     * @param {(key: string) => string} tools.localize
     * @param {(key: string, data: object) => string} tools.format
     * @param {(metres: number) => string} tools.height - A height or depth in the world's smaller unit.
     * @returns {Array<{id: string, label: string, value: string}>}
     */
    of(input, tools) {
        if (!input) return [];
        if (!isSpec(input)) return townRows(input, tools);
        if (input.kind === "miningTown") return input.town ? townRows(input.town, tools) : [];
        if (input.kind === "underground") return belowRows(input, tools);
        if (input.kind === "mine") return [row("FILRODENSWMB.UI.Setting.wayIn", tools.localize(input.adit != null ? "FILRODENSWMB.UI.FromPinMineAdit" : "FILRODENSWMB.UI.FromPinMineShafts"), tools), ...heatRow(input, tools)];
        return [];
    },

    /**
     * A mine's **Miners** (Layers 2.5c): how many, and where they live: in the settlement that works
     * it, or for a mine of its own in the country (below, the caverns) round it.
     * @param {object} input - A record's input.
     * @param {object} tools - As `of`'s, with:
     * @param {(n: number) => string} tools.count
     * @param {string} tools.name - The settlement's name, as its map is called now.
     * @param {number|null} [tools.drawn] - The miners the workings drawn would take, for a mine no run counted (placed by hand).
     * @returns {{id: string, label: string, value: string}|null} Null for a settlement with no mine, or a count not known.
     */
    miners(input, tools) {
        const own = input?.kind === "mine";
        const mine = own ? input : isSpec(input) ? input.mine : null;
        const count = mine ? (mine.miners ?? tools.drawn ?? null) : null;
        if (!Number.isFinite(count)) return null;
        const words = !own ? "FILRODENSWMB.UI.MinersPlace" : input.heat === undefined ? "FILRODENSWMB.UI.MinersCountry" : "FILRODENSWMB.UI.MinersCaverns";
        return row("FILRODENSWMB.UI.Setting.miners", tools.format(words, { count: tools.count(count), name: tools.name }), tools);
    },
});

/** A row, its label's key named in full (the key's last part its id), its value starting with a capital as every row's does. */
function row(key, value, { localize }) {
    const text = String(value ?? "");
    return { id: key.slice(key.lastIndexOf(".") + 1), label: localize(key), value: text.charAt(0).toLocaleUpperCase() + text.slice(1) };
}

/** A band's heat in words, from each share up. */
const WARMTH = Object.freeze([
    [0.75, "FILRODENSWMB.UI.WarmthHot"],
    [0.55, "FILRODENSWMB.UI.WarmthWarm"],
    [0, "FILRODENSWMB.UI.WarmthMild"],
]);

/** The **Heat** row of a place or mine below, or none. */
function heatRow(input, tools) {
    if (!Number.isFinite(input.heat)) return [];
    const warmth = tools.localize(WARMTH.find(([from]) => input.heat >= from)[1]);
    return [row("FILRODENSWMB.UI.Setting.heat", tools.format("FILRODENSWMB.UI.SettingHeat", { warmth, temperature: percent(input.heat) }), tools)];
}

/** Nearer than this (km), a way down stands in the settlement itself. */
const IN_PLACE_KM = 0.5;
/** Each way down's kind, as the Links tool names it. */
const WAY_DOWN = Object.freeze({ [LINK_KINDS.SKY_ANCHOR]: "FILRODENSWMB.UI.LinkKindSkyAnchor", [LINK_KINDS.LANDING]: "FILRODENSWMB.UI.LinkKindLanding" });

/** An island town's ways down in words: each its kind, how far and which way, and the settlement at its foot. */
function waysDown(ways, { localize, format, height }) {
    if (!ways.length) return localize("FILRODENSWMB.UI.FromPinNoWaysDown");
    return ways
        .map((way) => {
            const kind = localize(WAY_DOWN[way.kind]);
            const words = way.km < IN_PLACE_KM ? format("FILRODENSWMB.UI.FromPinWayDownHere", { kind }) : format("FILRODENSWMB.UI.FromPinWayDown", { kind, distance: height(way.km * 1000), side: pointOf(way.bearing) });
            return way.name ? format("FILRODENSWMB.UI.FromPinWayDownTo", { way: words, name: way.name }) : words;
        })
        .join("; ");
}

const percent = (share) => `${Math.round(Math.max(0, Math.min(1, Number(share) || 0)) * 100)}%`;

/** A town's rows: on the Surface map, or an island's in the sky. */
function townRows(input, tools) {
    const { localize, format, height } = tools;
    // An island's town, even one with no edge near it: only the Aerial map's have ways down
    const edge = input.shore?.body === "sky";
    const sky = edge || !!input.waysDown;
    const rows = [];
    const lie = input.relief?.lie ? localize(`FILRODENSWMB.UI.FromPinLie.${input.relief.lie}`) : null;
    if (!sky && input.biome) rows.push(row("FILRODENSWMB.UI.Setting.land", [localize(`FILRODENSWMB.BIOMES.${input.biome}`), lie].filter(Boolean).join(", "), tools));
    if (Number.isFinite(input.relief?.heightM)) rows.push(row("FILRODENSWMB.UI.Setting.height", format(sky ? "FILRODENSWMB.UI.SettingHeightSky" : "FILRODENSWMB.UI.SettingHeight", { height: height(input.relief.heightM) }), tools));
    if (input.climate) rows.push(row("FILRODENSWMB.UI.Setting.climate", format("FILRODENSWMB.UI.SettingClimate", { temperature: percent(input.climate.temperature), moisture: percent(input.climate.moisture) }), tools));
    if (sky) {
        rows.push(row("FILRODENSWMB.UI.Setting.openSky", edge ? format("FILRODENSWMB.UI.SettingOpenSky", { side: pointOf(input.shore.side) }) : localize("FILRODENSWMB.UI.FromPinNoWater"), tools));
        if (input.shore?.body === "lake") rows.push(row("FILRODENSWMB.UI.Setting.water", format("FILRODENSWMB.UI.FromPinLake", { side: pointOf(input.shore.side) }), tools));
        // None on a settlement map kept before they were read (Layers 2.5c)
        if (input.waysDown) rows.push(row("FILRODENSWMB.UI.Setting.waysDown", waysDown(input.waysDown, tools), tools));
        const lanes = (input.waterRoutes ?? []).map((route) => pointOf(route.bearing));
        rows.push(row("FILRODENSWMB.UI.Setting.airLanes", lanes.length ? format("FILRODENSWMB.UI.FromPinRoads", { count: lanes.length, ways: [...new Set(lanes)].join(", ") }) : localize("FILRODENSWMB.UI.FromPinNoRoads"), tools));
        return rows;
    }
    const water = [];
    if (input.river) water.push(format("FILRODENSWMB.UI.FromPinRiver", { from: pointOf(input.river.from), to: pointOf(input.river.to) }));
    if (input.shore) water.push(format(input.shore.body === "sea" ? "FILRODENSWMB.UI.FromPinSea" : "FILRODENSWMB.UI.FromPinLake", { side: pointOf(input.shore.side) }));
    rows.push(row("FILRODENSWMB.UI.Setting.water", water.length ? water.join("; ") : localize("FILRODENSWMB.UI.FromPinNoWater"), tools));
    const roads = (input.roads ?? []).map((road) => pointOf(road.bearing));
    rows.push(row("FILRODENSWMB.UI.Setting.roads", roads.length ? format("FILRODENSWMB.UI.FromPinRoads", { count: roads.length, ways: [...new Set(roads)].join(", ") }) : localize("FILRODENSWMB.UI.FromPinNoRoads"), tools));
    return rows;
}

/** A place below's rows (a band's, or case B's under the Surface map). */
function belowRows(spec, tools) {
    const { localize, format, height } = tools;
    const rows = [];
    if (Number.isFinite(spec.rockM)) rows.push(row("FILRODENSWMB.UI.Setting.depth", format("FILRODENSWMB.UI.SettingDepth", { depth: height(spec.rockM) }), tools));
    rows.push(...heatRow(spec, tools));
    rows.push(row("FILRODENSWMB.UI.Setting.ground", localize(spec.cavern ? "FILRODENSWMB.UI.FromPinCavern" : "FILRODENSWMB.UI.FromPinRock"), tools));
    if (spec.cavern) rows.push(row("FILRODENSWMB.UI.Setting.darkWater", localize(spec.cavern.water ? "FILRODENSWMB.UI.FromPinDarkWater" : "FILRODENSWMB.UI.FromPinNoWater"), tools));
    const ways = (spec.tunnels ?? []).map((tunnel) => pointOf(tunnel.bearing));
    const gate = Number.isFinite(spec.gateBearing) ? format("FILRODENSWMB.UI.FromPinGate", { side: pointOf(spec.gateBearing) }) : null;
    rows.push(row("FILRODENSWMB.UI.Setting.waysOut", [ways.length ? format("FILRODENSWMB.UI.FromPinTunnels", { count: ways.length, ways: [...new Set(ways)].join(", ") }) : null, gate].filter(Boolean).join("; ") || localize("FILRODENSWMB.UI.FromPinNoTunnels"), tools));
    const above = spec.surface;
    if (above?.biome) {
        const lie = above.relief?.lie ?? above.lie;
        rows.push(row("FILRODENSWMB.UI.Setting.surfaceAbove", [localize(`FILRODENSWMB.BIOMES.${above.biome}`), lie ? localize(`FILRODENSWMB.UI.FromPinLie.${lie}`) : null].filter(Boolean).join(", "), tools));
    }
    return rows;
}
