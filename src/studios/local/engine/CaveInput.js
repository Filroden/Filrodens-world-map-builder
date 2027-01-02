/**
 * The parent input for a cavern settlement: a place in a cavern, its tunnels the fixed routes (as a
 * town's roads are), drawn by the town engine in cave mode (`town/Cave.js`). The town engine reads
 * CAVE's figures for every build; `caveInput` makes one level of an underground place
 * (Underground.js), from P-towns' `cave-input.mjs` (L-under a).
 *
 * The chamber is sized from the people: the ground its share of their houses, lanes and yards
 * take at CAVE.DENSITY, a share more for the plaza, places of worship, pillars and the lake, and
 * room for part of the fungus beds that feed them. A galleried place has galleries long enough for
 * the rest of its houses. Side caverns make room for most of the beds, with pools for fish; what
 * still does not fit is bought in, as a town buys what its fields lack.
 *
 * Pure: the place's figures and its tunnels in, the input record out.
 */
import { FRAME, planOf } from "./LocalInput.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

export const CAVE = Object.freeze({
    /** People per hectare of built floor (houses, lanes, yards), as a city's suburbs. */
    DENSITY: 180,
    /** The plaza, places of worship, pillars and lake as a share more floor. */
    FLOOR_EXTRA: 0.2,
    /**
     * Fungus beds that feed one person for a year (m²): about 3,600 kg a year at some 2,200 kcal
     * a day, from beds yielding about 150 kg a m² (several flushes a year, as in intensive
     * mushroom growing). The ground they take is BED_GROUND times as much, for paths and compost.
     */
    FUNGUS_M2_PER_FED: 25,
    BED_GROUND: 1.5,
    /** Fish ponds take this share of the farmed ground, and feed this many times what beds on
     * the same ground would (the fish are fed on the beds' waste). */
    POND_SHARE: 0.1,
    POND_YIELD: 0.3,
    /** The store a cavern keeps above its people's need, as on the surface. */
    RESERVE: 0.15,
    /** Shares of the food ground the main cavern and the side caverns make room for. */
    FOOD_ON_FLOOR: 0.35,
    SIDE_SHARE: 0.65,
    /**
     * A settlement aims to feed itself, and buys in for variety (and what it cannot grow): this
     * share of its need, rising with its size by the logarithm of its people (BASE at 1,000, PER
     * each tenfold more), within MOST. It buys from its neighbours above and below ground.
     */
    IMPORT: Object.freeze({ BASE: 0.03, PER: 0.12, LEAST: 0.02, MOST: 0.35 }),
    /**
     * The plans a cavern settlement is laid out on: one great chamber with side caverns round it;
     * winding galleries that are its streets, with halls where they meet (as the dwarf-halls of
     * legend); or a chamber with galleries snaking out from it. By plan: the share of the houses
     * in the chamber (the rest along galleries), of the chamber's room for beds, and of the houses
     * cut into the rock.
     */
    PLANS: Object.freeze({
        chamber: Object.freeze({ inChamber: 1, bedsInChamber: 1, rockCut: 0.12 }),
        hybrid: Object.freeze({ inChamber: 0.55, bedsInChamber: 0.6, rockCut: 0.2 }),
        streets: Object.freeze({ inChamber: 0, bedsInChamber: 0, rockCut: 0.4 }),
        // Two great chambers side by side, joined by a broad way, the houses and beds in both
        twin: Object.freeze({ inChamber: 1, bedsInChamber: 1, rockCut: 0.14 }),
    }),
    /** A galleried place's hub: its plaza and great place of worship, for a city of 20,000 (m²),
     * scaled by the square root of the people, and at least HUB_LEAST. */
    HUB_M2: 70000,
    HUB_LEAST: 15000,
    /** Gallery wall each house takes (m, on both sides), and the share of it built along. */
    GALLERY_FRONTAGE: 9,
    GALLERY_FILL: 0.7,
    /** Of a cavern's free floor, this share takes whole bed plots (the rest is edges, gaps and
     * corners too small for one), so caverns are sized for the beds by it. */
    PACKING: 0.65,
    /** A side cavern, smaller and more broken by its pool and edges, packs fewer. */
    SIDE_PACKING: 0.4,
    /** The frame's short side is at least this many times the cavern's width. */
    FRAME_REACH: 2.0,
    /** Half the width of a main way (m), and of the passage to a side cavern. */
    TUNNEL_HALF: 11,
    BRANCH_HALF: 6,
});

/**
 * @param {object} source
 * @param {string} source.mapSeed
 * @param {{id: string, name: string, tier: string, population: number}} source.place
 * @param {{bearing: number, class?: string}[]} source.tunnels - The tunnels that reach the
 *     cavern, by their bearing from it (degrees clockwise from north), as the layer's routes.
 * @param {number} [source.security] - The layer's security at the place, 0 to 1.
 * @param {{name: string, share: number, openness: number, nameBase: string}[]} [source.cultures]
 * @param {"chamber"|"hybrid"|"streets"} [source.plan] - How the place is laid out (CAVE.PLANS).
 * @param {{from: number, to: number, widthM: number}} [source.river] - An underground river through
 *     the place: it enters and leaves on these bearings, in flooded tunnels through the rock.
 * @param {{seed?: string, frame?: object, landings?: number[][], gate?: {bearing: number}, airShafts?: number, townOutside?: {foodShare: number}, mine?: object}} [source.options] -
 *     For a level of an underground settlement (Underground.js): its shared frame; the landings of its stairs and
 *     shafts (metres from the frame's middle), kept open and joined to the place's ways; a great
 *     gate onto the surface on a road's bearing, with a town before it (Outside.js) whose fields
 *     grow `foodShare` of the place's need; air shafts up to the
 *     surface; and the mine the place works.
 */
export function caveInput({ mapSeed, place, tunnels, security = 0.5, cultures = null, plan = "chamber", river = null, options = {} }) {
    const population = place.population ?? 1000;
    const kind = planOf(place.tier, population);
    const P = CAVE.PLANS[plan];
    const need = population * (1 + CAVE.RESERVE);
    // What it grows: its need less what it buys in, and less what its fields outside give
    // A level of a larger place buys in by the whole place's size
    const imports = options.importShare ?? importShare(population);
    const outsideFed = options.townOutside ? need * options.townOutside.foodShare : 0;
    const foodTarget = Math.max(0, need * (1 - imports) - outsideFed);
    const foodGround = (foodTarget * CAVE.FUNGUS_M2_PER_FED * CAVE.BED_GROUND) / CAVE.PACKING;
    const builtM2 = (population / CAVE.DENSITY) * 10000;
    // The chamber: its share of the houses and of the room for beds; a galleried place's is its hub
    const hubM2 = Math.max(CAVE.HUB_LEAST, CAVE.HUB_M2 * Math.sqrt(population / 20000));
    const chamberM2 = Math.max(hubM2, (builtM2 * P.inChamber + foodGround * CAVE.FOOD_ON_FLOOR * P.bedsInChamber) * (1 + CAVE.FLOOR_EXTRA));
    const floorM2 = chamberM2;
    const radiusM = Math.sqrt(floorM2 / Math.PI);
    // The galleries: wall enough on both sides for the houses not in the chamber or cut into it
    const houses = population / (kind === "city" ? 6 : kind === "town" ? 5.5 : 4.6);
    const galleryM = plan === "chamber" ? 0 : (houses * (1 - P.inChamber) * CAVE.GALLERY_FRONTAGE) / 2 / CAVE.GALLERY_FILL;
    // How far the galleries reach: they take about a fifth of the ground they wander over
    const reachM = plan === "chamber" ? radiusM : Math.max(radiusM * 1.6, Math.sqrt((galleryM * 28 + chamberM2) / 0.22 / Math.PI));
    // The side caverns make room for their share of the beds, and for what the chamber does not
    const sideM2 = ((foodGround * CAVE.PACKING) / CAVE.SIDE_PACKING) * (CAVE.SIDE_SHARE + CAVE.FOOD_ON_FLOOR * (1 - P.bedsInChamber));
    return {
        id: place.id,
        name: place.name,
        seed: options.seed ?? `${mapSeed}:${place.id}`,
        population,
        tier: place.tier,
        kind,
        walled: false,
        capital: place.tier === "capital",
        fortified: false,
        port: false,
        riverPort: false,
        shore: null,
        cave: { plan, radiusM, floorM2, foodGround, sideM2, need, foodTarget, importShare: imports, outsideFed, galleryM, reachM, rockCut: P.rockCut, landings: options.landings ?? [], gate: options.gate ?? null, airShafts: options.airShafts ?? 0, townOutside: options.townOutside ?? null },
        // The mine the place works, if any (Mine.js stats): its miners are counted from it
        mine: options.mine ?? null,
        roads: tunnels.map((tunnel) => ({ bearing: tunnel.bearing, class: tunnel.class ?? "main" })),
        waterRoutes: [],
        river: river ? { from: river.from, to: river.to, widthM: river.widthM ?? 12, upstreamKm: null, rises: false, endsIn: null, flooded: true } : null,
        otherRivers: [],
        water: null,
        kindOfPlace: "cavern",
        // A cavern floor is near level, with seeded detail
        relief: { heightM: 0, slopeMPerKm: 3, downhill: null, lie: "flat" },
        climate: null,
        biome: "CAVERN",
        neighbours: [],
        frame: options.frame ?? caveFrame(reachM, plan === "chamber" ? CAVE.FRAME_REACH : CAVE.FRAME_REACH * 1.1),
        frameShare: FRAME.SHARE,
        ownShare: 1,
        ownFood: need,
        supply: null,
        countryDensity: 0,
        security,
        cultures: cultures ?? [{ name: "Local", share: 1, openness: 0.5, nameBase: "English" }],
    };
}

/** The share of its need a settlement of this many people buys in (CAVE.IMPORT). */
export function importShare(population) {
    const { BASE, PER, LEAST, MOST } = CAVE.IMPORT;
    return Math.max(LEAST, Math.min(MOST, BASE + PER * ExactMath.log10(Math.max(1, population) / 1000)));
}

/** The smallest of the fixed frame sizes whose short side is `reach` times the place's width. */
export function caveFrame(radiusM, reach) {
    const [w, h] = FRAME.SIZES_KM.find(([, height]) => height * 1000 >= 2 * radiusM * reach) ?? FRAME.SIZES_KM[FRAME.SIZES_KM.length - 1];
    return { width: w * 1000, height: h * 1000, widthPx: Math.round((w * 1000) / FRAME.M_PER_PX), heightPx: Math.round((h * 1000) / FRAME.M_PER_PX) };
}
