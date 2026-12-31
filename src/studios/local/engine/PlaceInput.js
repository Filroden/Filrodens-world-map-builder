/**
 * A settlement's input by what it is (L-under, `l-under-plan.md` §4, questions 2 to 4 and 9; Ken's
 * §10, 11): the spec `Underground.buildPlace` builds, from any parent's settlement source.
 *
 * - **A town** on a Surface map: its input as always (LocalInput.inputFrom), one level; a town
 *   working a mine has its mine as a second level (decision 78).
 * - **An island town** on the Aerial map (its source `sky`): a town of the same input, its sea open
 *   sky, so its edge falls into cloud with no harbour and no ships; a port on an air lane (its sea
 *   lanes) has a sky dock; with its ways down (`waysDown`, Layers 2.5c), which only its Setting reads.
 * - **A place below** (`kind` "underground"): on a Surface map (case B) a carved hold near the
 *   surface, read from its own cell, its gate on the cell's road, else facing downhill; on an
 *   Underground map (its source a band's, BandSettlementSource) from its cavern (walls and dark
 *   water by bearing, its floor's biome), the tunnels leaving it, its gate where it has one with
 *   the Surface map's full reading there (`readingAt`), its mine, cultures and security.
 * - **A mine of its own** (`kind` "mine"): one level, reached by an adit from a steep mountainside,
 *   else by shafts.
 *
 * A place's mine carries its miners' households (`miners`) and a place or mine below its band's
 * `heat` (Layers 2.5c), for the report's rows; the engine builds from neither.
 *
 * The style (carved or open floor) and the number of settled levels are the user's, Automatic by
 * default: open floor for a place in a cavern far wider than its map with a rich floor (P-layers'
 * Y2 rule), carved otherwise; a case B place is always carved (it has no cavern floor).
 *
 * Pure: a source in, a spec out.
 */
import { culturesOf, inputFrom, readingAt } from "./LocalInput.js";
import { undergroundInput } from "./Underground.js";

export const PLACE = Object.freeze({
    /** Automatic style: open floor in a cavern this wide (radius, km) or more, with a rich floor. */
    FLOOR_RADIUS_KM: 15,
    /** The floors rich enough to lay a place out on (P-layers' Y2: a fungus forest, a shore). */
    RICH_FLOORS: Object.freeze(["fungusForest", "shore"]),
    /** A mine of its own on a slope this steep (m a km) or more is reached by an adit from the mountainside. */
    ADIT_SLOPE_M_PER_KM: 60,
    /** The style a user may choose. */
    STYLES: Object.freeze(["auto", "carved", "floor"]),
});

/**
 * What a source's place is: "town", "island", "underground" or "mine" (the registration's place
 * kinds, `l-under-plan.md` §4, question 7), or null for none.
 * @param {object} source
 * @param {{id: string}} pin
 * @returns {string|null}
 */
export function placeKindOf(source, pin) {
    const place = source?.places?.find((p) => p.id === pin?.id);
    if (!place) return null;
    if (place.kind === "underground" || place.kind === "mine") return place.kind;
    return source.sky ? "island" : "town";
}

/**
 * The style Automatic chooses for a place below: open floor in a wide cavern with a rich floor,
 * else carved.
 * @param {{radiusKm?: number, floorBiome?: string|null}|null} cavern
 * @returns {"carved"|"floor"}
 */
export function autoStyle(cavern) {
    return cavern && cavern.radiusKm >= PLACE.FLOOR_RADIUS_KM && PLACE.RICH_FLOORS.includes(cavern.floorBiome) ? "floor" : "carved";
}

/**
 * The spec of a source's settlement, for Underground.buildPlace.
 * @param {object} source - A settlement source (LocalInput's shape; a band's adds `band` and its places' caverns).
 * @param {{id: string, biome?: string}} pin - The settlement, and the built-in biome the map shows at it.
 * @param {{seed?: string, frameShare?: number, style?: string, levels?: number|string}} [options] -
 *     The settlement's seed; its style and settled levels ("auto" or a number) for a place below.
 * @returns {object}
 */
export function placeInputFrom(source, pin, options = {}) {
    const place = source.places.find((p) => p.id === pin?.id);
    if (!place) throw new Error(`no settlement ${pin?.id} on this map`);
    const seed = options.seed ?? `${source.mapSeed}:${place.id}`;
    if (place.kind === "mine") return ownMineSpec(source, place, pin, seed);
    if (place.kind === "underground") return source.band ? bandSpec(source, place, seed, options) : caseBSpec(source, place, pin, seed, options);
    const town = inputFrom(source, pin, { ...(options.seed ? { seed: options.seed } : {}), ...(options.frameShare ? { frameShare: options.frameShare } : {}) });
    if (source.sky) return { kind: "town", town: { ...skyInput(town), waysDown: place.waysDown ?? [] } };
    if (place.mine) return { kind: "miningTown", town, mine: mineOf(place) };
    return { kind: "town", town };
}

/**
 * A settlement map's input (L-under b): a town of one level as its town's input (as every
 * settlement map before, its record unchanged), an island town's with its sea open sky, and a
 * place with levels as its spec (a town working a mine, a place below, a mine of its own).
 * @param {object} source
 * @param {{id: string, biome?: string}} pin
 * @param {object} [options] - As placeInputFrom's.
 * @returns {object}
 */
export function settlementInputFrom(source, pin, options = {}) {
    const spec = placeInputFrom(source, pin, options);
    return spec.kind === "town" ? spec.town : spec;
}

/** A town's input with its sea read as open sky (the Aerial map's); a lake on an island stays a lake. */
export function skyInput(input) {
    const sky = (water) => (water?.body === "sea" ? { ...water, body: "sky" } : water);
    return { ...input, shore: sky(input.shore), water: sky(input.water) };
}

/** The settled levels a user set, or null for Automatic. */
function levelsOf(options) {
    const n = Number(options.levels);
    return options.levels !== "auto" && Number.isInteger(n) && n >= 1 ? n : null;
}

/** A mine as the engine takes it from a place's record: the stopes the run worked, and its miners; the seam's run seeded. */
function mineOf(place) {
    return place.mine ? { seamBearing: null, stopes: Number.isInteger(place.mine.stopes) ? place.mine.stopes : null, ...minersOf(place) } : null;
}

/** A mine's miners as the run counted them, a household each (HOUSEHOLDS_PER_STOPE), or nothing where no run did. */
function minersOf(place) {
    return Number.isInteger(place.mine?.households) ? { miners: place.mine.households } : {};
}

/** A band's heat where a place's reader gives it (BandSettlementSource). */
function heatOf(place) {
    return Number.isFinite(place.heat) ? { heat: place.heat } : {};
}

/**
 * A Surface map's place below (case B): a carved hold near the surface under its own cell, its
 * gate on the cell's road (a main road's first), else facing downhill; no tunnels (its gate is its
 * way in); the town before its gate on the cell's reading.
 */
function caseBSpec(source, place, pin, seed, options) {
    const reading = readingAt(source, place, { biome: pin.biome ?? null, id: place.id });
    const roads = (reading?.routes ?? []).filter((route) => route.transport === "road");
    const road = roads.find((route) => route.class === "main") ?? roads[0] ?? null;
    const gateBearing = road ? road.bearing : (reading?.relief?.downhill ?? 180);
    return undergroundInput({
        mapSeed: source.mapSeed,
        place: { id: place.id, name: place.name, population: place.population ?? 1000 },
        tunnels: [],
        gateBearing,
        mine: mineOf(place),
        levels: levelsOf(options),
        style: "carved",
        // What Automatic chooses (Map setup's Style goes back to it): under the Surface map, carved
        autoStyle: "carved",
        security: reading?.security ?? 0.5,
        cultures: culturesOf(source, place, null),
        surface: reading,
        options: { seed },
    });
}

/**
 * An Underground map's place: from its cavern, the tunnels leaving it, its gate and the Surface
 * map's reading there, its mine, cultures and security (BandSettlementSource).
 */
function bandSpec(source, place, seed, options) {
    const cavern = place.cavern ?? null;
    const style = options.style === "carved" || options.style === "floor" ? options.style : autoStyle(cavern);
    const near = place.nearSurface && Number.isFinite(place.gateBearing);
    const surface = near && source.surface && place.gate ? readingAt(source.surface, place.gate, { biome: place.gateBiome ?? null }) : null;
    return undergroundInput({
        mapSeed: source.mapSeed,
        place: { id: place.id, name: place.name, population: place.population ?? 1000 },
        tunnels: (place.tunnels ?? []).map((tunnel) => ({ bearing: tunnel.bearing, class: tunnel.class })),
        gateBearing: near ? place.gateBearing : null,
        mine: mineOf(place),
        levels: levelsOf(options),
        style,
        // What Automatic chooses, kept for Map setup's Style going back to it
        autoStyle: autoStyle(cavern),
        floorBiome: cavern?.floorBiome ?? null,
        cavern: cavern ? { outline: cavern.outline, water: cavern.water ?? null } : null,
        capital: !!place.capital,
        rockM: cavern?.rockM ?? null,
        ...heatOf(place),
        security: place.security ?? 0.5,
        cultures: culturesOf(source, place, place.runCulture ?? null),
        surface,
        options: { seed },
    });
}

/**
 * A mine of its own: on a Surface map, an adit in from the mountainside where its slope is steep
 * (on its downhill bearing), else shafts sunk from the surface; below, shafts from its cavern.
 */
function ownMineSpec(source, place, pin, seed) {
    const reading = source.band ? null : readingAt(source, place, { biome: pin.biome ?? null, id: place.id });
    const steep = reading && reading.relief.slopeMPerKm >= PLACE.ADIT_SLOPE_M_PER_KM && Number.isFinite(reading.relief.downhill);
    return {
        kind: "mine",
        seed,
        name: place.name,
        adit: steep ? reading.relief.downhill : null,
        shafts: steep ? 1 : 2,
        seamBearing: null,
        stopes: mineOf(place)?.stopes ?? null,
        ...minersOf(place),
        ...heatOf(place),
    };
}
