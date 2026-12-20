/**
 * A settlement's **Setting** (L-under c; l-under-plan.md §4, 6, Ken's yes to question 6): the rows
 * saying where it stands, on its report and in Map setup's **From the pin**, from the input its map
 * was made from (so they agree with the map, out of date or not), by the place it is:
 *
 * - **A town** (the Surface map's): **Land** (biome and lie), **Height**, **Climate**, **Water**, **Roads**;
 * - **An island town** (its sea open sky, the Aerial map's): **Height** (above the sea of cloud),
 *   **Climate**, **Open sky** (the side the island falls away on), **Air lanes**;
 * - **A place below** (a band's, or case B under the Surface map): **Depth** (the rock overhead),
 *   **Ground** (a cavern floor or solid rock), **Dark water**, **Ways out** (its tunnels and gate),
 *   **The surface above** (the land at its gate);
 * - **A mine of its own:** **Way in** (an adit, or shafts).
 *
 * A row with no meaning there is left out (a case B place has no cavern, so no dark water). The
 * place is told apart by its input's own kind, never by the map type: what differs by map is in
 * what each map's reader puts in the input (decision 64).
 *
 * Pure: it is handed its words and measures.
 */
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
        if (input.kind === "mine") return [row("FILRODENSWMB.UI.Setting.wayIn", tools.localize(input.adit != null ? "FILRODENSWMB.UI.FromPinMineAdit" : "FILRODENSWMB.UI.FromPinMineShafts"), tools)];
        return [];
    },
});

/** A row, its label's key named in full (the key's last part its id), its value starting with a capital as every row's does. */
function row(key, value, { localize }) {
    const text = String(value ?? "");
    return { id: key.slice(key.lastIndexOf(".") + 1), label: localize(key), value: text.charAt(0).toLocaleUpperCase() + text.slice(1) };
}

const percent = (share) => `${Math.round(Math.max(0, Math.min(1, Number(share) || 0)) * 100)}%`;

/** A town's rows: on the Surface map, or an island's in the sky. */
function townRows(input, tools) {
    const { localize, format, height } = tools;
    const sky = input.shore?.body === "sky";
    const rows = [];
    const lie = input.relief?.lie ? localize(`FILRODENSWMB.UI.FromPinLie.${input.relief.lie}`) : null;
    if (!sky && input.biome) rows.push(row("FILRODENSWMB.UI.Setting.land", [localize(`FILRODENSWMB.BIOMES.${input.biome}`), lie].filter(Boolean).join(", "), tools));
    if (Number.isFinite(input.relief?.heightM)) rows.push(row("FILRODENSWMB.UI.Setting.height", format(sky ? "FILRODENSWMB.UI.SettingHeightSky" : "FILRODENSWMB.UI.SettingHeight", { height: height(input.relief.heightM) }), tools));
    if (input.climate) rows.push(row("FILRODENSWMB.UI.Setting.climate", format("FILRODENSWMB.UI.SettingClimate", { temperature: percent(input.climate.temperature), moisture: percent(input.climate.moisture) }), tools));
    if (sky) {
        rows.push(row("FILRODENSWMB.UI.Setting.openSky", input.shore ? format("FILRODENSWMB.UI.SettingOpenSky", { side: pointOf(input.shore.side) }) : localize("FILRODENSWMB.UI.FromPinNoWater"), tools));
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
