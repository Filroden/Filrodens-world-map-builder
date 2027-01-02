/**
 * An underground place drawn on an open cavern floor: the other style an underground settlement
 * may take (the user's choice, or Automatic's for a place in a cavern far wider than its map). It
 * is laid out as a surface town is, by the town engine, on a lightless floor with no rock about it:
 * its ways in are its roads, a river crosses the floor as a surface river does, and farms lie round
 * it as far as its food asks. The floor's biome sets what the farms yield and what the unfarmed
 * floor is.
 *
 * One settled level on the floor (a mine below if it works one, reached by shafts); a place near
 * the surface has a great passage rising to its gate, and an Entrance level above it with the town
 * before the gate (Underground.js). From P-towns' `floor.mjs` (L-under a).
 *
 * Pure: the place's input (Underground.js's) in, its input for the town engine out.
 */
import { frameFor, planOf } from "./LocalInput.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

export const FLOOR = Object.freeze({
    /**
     * Floor biomes (as the world layers' underground biome set names them): the ground (ha) that
     * feeds one person for a year as beds and grazing on that floor, and the shares of the
     * unfarmed floor as the town engine's wild-land kinds (common: open floor grazed by the
     * place's beasts; wood: stands of great fungi; moor: lichen and moss; dry: bare or
     * crystal-strewn floor). Stand-in numbers, to be tuned with the biomes' own food figures.
     */
    BIOMES: Object.freeze({
        // The Underground map's floor and shore biomes (WORLD's UNDERGROUND.BIOMES), the ground
        // feeding one person by the biome's farming number (L-under a; Ken judges them on the board)
        fungusForest: Object.freeze({ haPerFed: 0.02, wild: Object.freeze({ common: 0.2, wood: 0.65, moor: 0.15, dry: 0 }) }),
        glowcapForest: Object.freeze({ haPerFed: 0.02, wild: Object.freeze({ common: 0.2, wood: 0.6, moor: 0.2, dry: 0 }) }),
        rootHollow: Object.freeze({ haPerFed: 0.035, wild: Object.freeze({ common: 0.35, wood: 0.4, moor: 0.25, dry: 0 }) }),
        mudFlats: Object.freeze({ haPerFed: 0.035, wild: Object.freeze({ common: 0.5, wood: 0.05, moor: 0.45, dry: 0 }) }),
        lichenFloor: Object.freeze({ haPerFed: 0.05, wild: Object.freeze({ common: 0.45, wood: 0.05, moor: 0.4, dry: 0.1 }) }),
        ventField: Object.freeze({ haPerFed: 0.07, wild: Object.freeze({ common: 0.25, wood: 0, moor: 0.2, dry: 0.55 }) }),
        flowstone: Object.freeze({ haPerFed: 0.07, wild: Object.freeze({ common: 0.2, wood: 0, moor: 0.2, dry: 0.6 }) }),
        crystalCavern: Object.freeze({ haPerFed: 0.08, wild: Object.freeze({ common: 0.2, wood: 0.05, moor: 0.1, dry: 0.65 }) }),
        bareFloor: Object.freeze({ haPerFed: 0.08, wild: Object.freeze({ common: 0.3, wood: 0, moor: 0.15, dry: 0.55 }) }),
        scree: Object.freeze({ haPerFed: 0.12, wild: Object.freeze({ common: 0.15, wood: 0, moor: 0.1, dry: 0.75 }) }),
        shore: Object.freeze({ haPerFed: 0.03, wild: Object.freeze({ common: 0.35, wood: 0.35, moor: 0.3, dry: 0 }) }),
        hotSprings: Object.freeze({ haPerFed: 0.03, wild: Object.freeze({ common: 0.4, wood: 0.25, moor: 0.3, dry: 0.05 }) }),
    }),
    /** The floor biome taken where the layer gives none. */
    DEFAULT_BIOME: "fungusForest",
    /** The store a place keeps above its people's need. */
    RESERVE: 0.15,
    /** A cavern floor is near level: its slope (m a km). */
    SLOPE_M_PER_KM: 4,
});

/** Whether a cavern's walls (the layer's outline: the distance to the wall every few degrees,
 * capped at its reach) come within the map anywhere. */
export function wallsInFrame(cavern, frame) {
    const outline = cavern?.outline;
    if (!outline?.distancesKm?.length) return false;
    const reach = ExactMath.hypot(frame.width, frame.height) / 2;
    return outline.distancesKm.some((d) => d < outline.reachKm && d * 1000 < reach);
}

/** Whether a lake or dark sea (the layer's water by bearing, capped at its reach) comes within the map. */
export function waterInFrame(cavern, frame) {
    const water = cavern?.water;
    if (!water?.distancesKm?.length) return false;
    const reach = ExactMath.hypot(frame.width, frame.height) / 2;
    return water.distancesKm.some((d) => d < water.capKm && d * 1000 < reach);
}

/**
 * @param {object} spec - The place's input (Underground.js `undergroundInput`), with `floorBiome`.
 * @param {object} options
 * @param {number} options.people - The people on the floor (less any in the town before the gate).
 * @param {number} options.share - The share of its need it buys in.
 * @param {number} [options.feeds] - People of the place fed by the town before the gate's fields.
 */
export function floorInput(spec, { people, share, feeds = 0 }) {
    const { place } = spec;
    const tier = people >= 8000 ? "city" : people >= 800 ? "town" : "village";
    const kind = planOf(tier, people);
    const biome = FLOOR.BIOMES[spec.floorBiome] ? spec.floorBiome : FLOOR.DEFAULT_BIOME;
    const ways = (spec.tunnels ?? []).map((t) => (typeof t === "number" ? { bearing: t, class: "main" } : t));
    const roads = ways.map((w) => ({ bearing: w.bearing, class: w.class === "side" ? "minor" : "main" }));
    // Near the surface: a great passage rises from the floor to the gate on its bearing
    if (spec.gateBearing != null) roads.unshift({ bearing: spec.gateBearing, class: "main", gate: true });
    const need = people * (1 + FLOOR.RESERVE);
    const frame = frameFor(kind, people);
    return {
        id: place.id,
        name: place.name,
        seed: `${spec.seed}:floor`,
        population: people,
        tier,
        kind,
        walled: kind === "city",
        capital: !!spec.capital,
        fortified: false,
        port: false,
        riverPort: false,
        // The cavern's walls, and a lake or dark sea's water, where the layer's readings bring them within the map
        shore: wallsInFrame(spec.cavern, frame) || waterInFrame(spec.cavern, frame)
            ? {
                  body: "rock",
                  walls: { distancesM: spec.cavern.outline.distancesKm.map((d) => d * 1000), reachM: spec.cavern.outline.reachKm * 1000 },
                  water: waterInFrame(spec.cavern, frame) ? { distancesM: spec.cavern.water.distancesKm.map((d) => d * 1000), reachM: spec.cavern.water.capKm * 1000, kind: spec.cavern.water.kind } : null,
              }
            : null,
        roads,
        waterRoutes: [],
        river: spec.river ? { from: spec.river.from, to: spec.river.to, widthM: spec.river.widthM ?? 12, upstreamKm: null, rises: false, endsIn: null } : null,
        otherRivers: [],
        water: null,
        kindOfPlace: "cavern floor",
        relief: { heightM: 0, slopeMPerKm: FLOOR.SLOPE_M_PER_KM, downhill: null, lie: "flat" },
        // No weather: the floor's biome alone sets the yield (Fields.js reads `floor`)
        climate: { temperature: 0.6, moisture: 0.6 },
        biome: biome,
        floor: { biome, ...FLOOR.BIOMES[biome] },
        neighbours: [],
        frame,
        frameShare: null,
        ownShare: null,
        // It grows its need less what it buys in for variety, and less what the fields before its gate grow for it
        ownFood: Math.max(0, need * (1 - share) - feeds),
        supply: null,
        countryDensity: 0,
        security: spec.security ?? 0.5,
        cultures: spec.cultures ?? [{ name: "Local", share: 1, openness: 0.5, nameBase: "English" }],
        mine: null,
    };
}
