/**
 * A settlement's levels (L-under, decision 78): an underground place on one to six levels sharing a
 * frame, each a cavern settlement of its own (cave mode's plans: one great chamber, two chambers
 * side by side, a chamber with galleries, or galleries and halls) or a mine, joined by stairs and
 * shafts that land on open floor on every level they join; a place on an open cavern floor; a
 * surface town with its mine below; and a mine of its own. From P-towns' `underground.mjs`.
 *
 * - **How many levels:** from the people (about LEVEL_PEOPLE a settled level), and a mine below for
 *   a place that works one, at most MOST_LEVELS in all; the user may set the settled levels, never
 *   below one per LEAST_LEVEL_PEOPLE nor above the most (`levelCount`).
 * - **Their names** (Ken, l-under-plan.md §4, 2): each level has a `key` the studio words
 *   (LEVEL_NAMES), and an English `name` for tests and the board: **Entrance** (a place near the
 *   surface: its great gate in the mountainside, its hall, and the town before the gate outside on
 *   the same level), the halls below by how many there are (**Hall**; **Upper** and **Lower hall**;
 *   **Upper**, **Middle**, **Lower hall**; then **Deep** and **Deepest hall**), **Cavern floor**,
 *   **Town** (a surface mining town) and **Mine**.
 * - **One frame for every level** (decision 78), so stairs and shafts line up and the levels stack
 *   as one scene's: a place on an open floor near the surface has its Entrance on the floor's frame
 *   too (the prototype gave its town before the gate a frame of its own), its mountain face at the
 *   frame's edge on the gate's side, as a carved hold's gate level has it (Outside.mountainFace).
 * - **The layer's tunnels** reach the settled levels in turn; a river runs through one.
 * - **Food:** each settled level aims to feed itself from its beds, ponds and (at the gate) the
 *   fields outside, buying in a share for variety that rises with the whole place's size, from its
 *   neighbours above ground (through the gate) and below (along the tunnels).
 * - **Miners** are counted from the mine and live on the level above it.
 *
 * The landings are chosen first, in frame coordinates, and every level is built round them, so a
 * stair from one level always lands on open floor on the next.
 *
 * Pure: the settlement's input in, its levels and links out.
 */
import { caveFrame, caveInput, importShare } from "./CaveInput.js";
import { angleBetween, compass, dist, pointInPolygon, stageRandom } from "./Geometry.js";
import { buildMine, mineInput } from "./Mine.js";
import { FLOOR, floorInput } from "./Floor.js";
import { mountainFace, outsideInput } from "./Outside.js";
import { buildTown } from "./Town.js";

/** Stairs are spread over at least this radius (m), however small a level's chamber or hub. */
const STAIR_LEAST_R = 180;

export const UNDERGROUND = Object.freeze({
    /** People a settled level holds, about; and the most levels a place has, its mine among them. */
    LEVEL_PEOPLE: 6000,
    MOST_LEVELS: 6,
    /** The fewest settled levels a user may set: one per this many people (Ken, P-towns). */
    LEAST_LEVEL_PEOPLE: 12000,
    /** A gate level holds this many times a level's share of the people (its great hall,
     * garrison and markets; its town before the gate takes a share of them). */
    GATE_WEIGHT: 0.8,
    /** The plans a level is laid out on, with their chances, at the gate and below it. */
    PLANS: Object.freeze({
        gate: Object.freeze([["chamber", 0.4], ["twin", 0.3], ["hybrid", 0.3]]),
        below: Object.freeze([["chamber", 0.25], ["twin", 0.2], ["hybrid", 0.25], ["streets", 0.3]]),
    }),
    /** Stairs between settled levels; shafts down to the mine. */
    STAIRS: 3,
    SHAFTS: 2,
    /** Stairs stand this share of the smaller level's stair reach from the middle (a chamber's
     * radius; for galleries, a share of how far they run), at least STAIR_APART apart or this share
     * of that reach, clear of the gate road and the tunnels by these angles. */
    STAIR_AT: [0.35, 0.7],
    GALLERY_STAIR_REACH: 0.45,
    STAIR_APART: 120,
    STAIR_APART_SHARE: 0.35,
    CLEAR_OF_GATE: 35,
    CLEAR_OF_TUNNELS: 15,
    /** Air shafts up to the surface from the top level and the next (a place near the surface). */
    AIR: [4, 3, 2],
    /** The town outside the gate: its share of the gate level's people, and the share of the
     * level's food its fields grow for the hold. */
    OUTSIDE: Object.freeze({ share: 0.12, foodShare: 0.06 }),
    /** Of what a place buys in, this share comes through its gate from the surface, the rest along its tunnels. */
    FROM_ABOVE: 0.5,
    /** An open floor's great passage down starts this far (m) inside the mountain from its gate. */
    PASSAGE_IN: 150,
    /** A mine of its own reaches this far (m) along its seam, about. */
    OWN_MINE_M: 2600,
});

/**
 * @param {object} source
 * @param {string} source.mapSeed
 * @param {{id: string, name: string, population: number}} source.place
 * @param {(number|{bearing: number, class?: string})[]} source.tunnels - The underground layer's
 *     tunnels: their bearings, with their classes (or bearings alone, with `tunnelClasses` beside).
 * @param {string[]} [source.tunnelClasses] - The layer's class of each tunnel, by index.
 * @param {number} [source.gateBearing] - A place near the surface: the surface road's bearing.
 * @param {boolean|{seamBearing?: number}} [source.mine] - A mine below the settled levels.
 * @param {number} [source.levels] - Settled levels, if the user sets them.
 * @param {string[]} [source.plans] - Each settled level's plan, top down, if the user sets them.
 * @param {{from: number, to: number, widthM: number, level?: number}} [source.river]
 * @param {"carved"|"floor"} [source.style] - Carved chambers in the rock (the default), or the
 *     place laid out on an open cavern floor (Floor.js), for a place in a cavern far wider than its map.
 * @param {string} [source.floorBiome] - The cavern floor's biome (the world layers' underground biome set).
 * @param {number} [source.security]
 * @param {object[]} [source.cultures]
 * @param {{seed?: string}} [source.options]
 */
export function undergroundInput(source) {
    const { mapSeed, place, options = {} } = source;
    return { ...source, kind: "underground", seed: options.seed ?? `${mapSeed}:${place.id}` };
}

/**
 * How many settled levels a place has, and the range a user may set them in: about one per
 * LEVEL_PEOPLE, from one per LEAST_LEVEL_PEOPLE to the most (MOST_LEVELS less a mine).
 * @param {number} population
 * @param {{mine?: boolean, levels?: number|null}} [options] - The user's number, if set.
 * @returns {{count: number, auto: number, least: number, most: number}}
 */
export function levelCount(population, { mine = false, levels = null } = {}) {
    const people = Math.max(0, Number(population) || 0);
    const most = UNDERGROUND.MOST_LEVELS - (mine ? 1 : 0);
    const clamp = (n, low) => Math.max(low, Math.min(most, n));
    const least = clamp(Math.ceil(people / UNDERGROUND.LEAST_LEVEL_PEOPLE), 1);
    const auto = clamp(Math.ceil(people / UNDERGROUND.LEVEL_PEOPLE), 1);
    const count = Number.isInteger(levels) ? clamp(levels, least) : auto;
    return { count, auto, least, most };
}

export function buildUnderground(spec) {
    // The style: carved chambers (the default), or an open cavern floor (the user's, or Automatic's)
    if (spec.style === "floor") return buildOnFloor(spec);
    const plan = planUnderground(spec);
    for (let k = 0; k < plan.count; k++) buildUndergroundLevel(plan, k);
    return finishUnderground(plan);
}

/**
 * A carved place's plan (L-under b, `l-under-plan.md` §4, 8): its levels' people, plans, frame,
 * stairs and shafts and its mine, worked out before any level is built, so each level can be built
 * on its own (`buildUndergroundLevel`), in any order, with the same result as building them all
 * together: the studio builds the level it opens on first, and the rest after.
 * @param {object} spec - `undergroundInput`'s, carved.
 * @returns {object} The plan: its `count` of settled levels, the levels' `names` (top first, the
 *     mine last where it has one), its `frame`, `links` and `mine`, and the levels built so far.
 */
export function planUnderground(spec) {
    const started = performance.now();
    const random = stageRandom(spec.seed, "underground");
    const { place } = spec;
    const hasMine = !!spec.mine;
    const gate = spec.gateBearing != null;
    const { count } = levelCount(place.population, { mine: hasMine, levels: spec.levels ?? null });
    // People by level: the gate level a little fewer
    const weights = Array.from({ length: count }, (_, k) => (gate && k === 0 && count > 1 ? UNDERGROUND.GATE_WEIGHT : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    const people = weights.map((w) => Math.round((place.population * w) / total));
    people[count - 1] += place.population - people.reduce((a, b) => a + b, 0);
    // The town outside the gate takes its share of the gate level's people
    const outsidePeople = gate ? Math.round(people[0] * UNDERGROUND.OUTSIDE.share) : 0;
    people[0] -= outsidePeople;
    // Plans: the user's, or seeded by the level's place in the stack
    const pick = (table) => {
        let r = random.next();
        for (const [plan, chance] of table) if ((r -= chance) <= 0) return plan;
        return table[0][0];
    };
    const plans = people.map((_, k) => spec.plans?.[k] ?? pick(gate && k === 0 ? UNDERGROUND.PLANS.gate : UNDERGROUND.PLANS.below));
    // Tunnels: the layer's routes reach the settled levels in turn, below the gate level
    const tunnelsOf = people.map(() => []);
    const first = gate && count > 1 ? 1 : 0;
    const ways = waysOf(spec);
    // A place deep underground with no tunnel would have no way in
    if (!gate && !ways.length) throw new Error(`${place.name}: a place with no gate needs at least one tunnel`);
    const classOf = new Map(ways.map((w) => [w.bearing, w.class]));
    ways.forEach((w, k) => tunnelsOf[first + (k % (count - first))].push(w.bearing));
    if (gate) tunnelsOf[0].unshift(spec.gateBearing);
    const riverLevel = spec.river ? Math.min(count - 1, spec.river.level ?? count - 1) : -1;
    // The whole place buys in by its size, each level the same share
    const share = importShare(place.population);
    const tier = (n) => (n >= 8000 ? "city" : n >= 800 ? "town" : "village");
    const levelInput = (k, options) =>
        caveInput({
            mapSeed: spec.mapSeed,
            place: { id: `${place.id}:${k}`, name: count > 1 ? `${place.name}, ${levelOf(k, count, gate).name}` : place.name, tier: tier(people[k]), population: people[k] },
            tunnels: tunnelsOf[k].map((bearing) => ({ bearing, class: caveClass(classOf.get(bearing)) })),
            security: spec.security ?? 0.5,
            cultures: spec.cultures,
            plan: plans[k],
            river: k === riverLevel ? spec.river : null,
            options: { seed: `${spec.seed}:level:${k}`, importShare: share, ...(gate && k === 0 ? { gate: { bearing: spec.gateBearing }, townOutside: { foodShare: UNDERGROUND.OUTSIDE.foodShare } } : {}), ...options },
        });
    // The frame: the largest of the levels' own
    const drafts = people.map((_, k) => levelInput(k, {}));
    const frame = drafts.map((d) => d.frame).reduce((a, b) => (b.height > a.height ? b : a));
    const W = frame.width;
    const H = frame.height;
    const inFrame = (p, by) => Math.abs(p[0]) < W / 2 - by && Math.abs(p[1]) < H / 2 - by;
    const avoid = (k) => [...tunnelsOf[k]];

    // Stairs between each settled level and the next, spread round both levels' middles. A level
    // of galleries reaches well beyond its hub, so its stairs may stand out along them (a landing
    // beyond a chamber's wall has a passage to it); each pair of levels turns its stairs a little
    // from the pair above, so the flights down a deep place do not stack on one another.
    const links = [];
    const all = () => links.map((l) => l.p);
    const stairReach = (d) => (d.cave.plan === "chamber" || d.cave.plan === "twin" ? d.cave.radiusM : Math.max(d.cave.radiusM, d.cave.reachM * UNDERGROUND.GALLERY_STAIR_REACH));
    const firstBearing = random.range(0, 360);
    for (let k = 0; k + 1 < count; k++) {
        const R = Math.max(STAIR_LEAST_R, Math.min(stairReach(drafts[k]), stairReach(drafts[k + 1])));
        const apart = Math.max(UNDERGROUND.STAIR_APART, R * UNDERGROUND.STAIR_APART_SHARE);
        const base = firstBearing + (k * 360) / (UNDERGROUND.STAIRS * Math.max(1, count - 1));
        for (let s = 0; s < UNDERGROUND.STAIRS; s++) {
            for (let tries = 0; tries < 160; tries++) {
                const bearing = (base + (s * 360) / UNDERGROUND.STAIRS + random.range(-25, 25) * (1 + tries / 10) + 720) % 360;
                if ([...avoid(k), ...avoid(k + 1)].some((b) => angleBetween(b, bearing) < (gate && k === 0 && b === spec.gateBearing ? UNDERGROUND.CLEAR_OF_GATE : UNDERGROUND.CLEAR_OF_TUNNELS))) continue;
                const v = compass(bearing);
                const d = random.range(UNDERGROUND.STAIR_AT[0], UNDERGROUND.STAIR_AT[1]) * R;
                const p = [v[0] * d, v[1] * d];
                // Closer together only after many tries, never nearer than STAIR_LEAST_R / 3
                if (all().some((q) => dist(q, p) < Math.max(STAIR_LEAST_R / 3, apart * (1 - tries / 200)))) continue;
                links.push({ p, kind: "stair", joins: [k, k + 1] });
                break;
            }
        }
    }
    // Shafts from the lowest settled level down to the mine, out in that level's reach
    const shafts = [];
    if (hasMine) {
        const k = count - 1;
        const reach = drafts[k].cave.reachM;
        for (let tries = 0; tries < 300 && shafts.length < UNDERGROUND.SHAFTS; tries++) {
            const bearing = random.range(0, 360);
            const v = compass(bearing);
            const d = random.range(0.35, 0.75) * reach;
            const p = [v[0] * d, v[1] * d];
            if (!inFrame(p, 200) || [...all(), ...shafts].some((q) => dist(q, p) < Math.min(250, reach * 0.3)) || avoid(k).some((b) => angleBetween(b, bearing) < UNDERGROUND.CLEAR_OF_TUNNELS)) continue;
            shafts.push(p);
        }
        for (const p of shafts) links.push({ p, kind: "shaft", joins: [k, count] });
    }
    // The mine first (its stopes set the miners), then every settled level round its landings
    const mine = hasMine ? buildMine(mineInput({ seed: `${spec.seed}:level:${count}`, name: `${place.name}, ${LEVELS.mine.name}`, frame, landings: shafts, seamBearing: spec.mine.seamBearing ?? null, stopes: spec.mine.stopes ?? null })) : null;
    const names = people.map((_, k) => ({ ...levelOf(k, count, gate), role: gate && k === 0 ? "gate" : "dwellings" }));
    if (mine) names.push({ ...LEVELS.mine, role: "mine" });
    return { spec, count, gate, people, plans, frame, links, mine, names, levelInput, outsidePeople, levels: new Array(count).fill(null), started };
}

/**
 * One settled level of a carved place built on its plan (see planUnderground), round its landings;
 * the gate level with the town before its gate. Kept in the plan, so it is built once.
 * @param {object} plan
 * @param {number} k - The level, 0 the top.
 * @returns {object} The level: its key, name, role, plan, town, input and town outside.
 */
export function buildUndergroundLevel(plan, k) {
    if (plan.levels[k]) return plan.levels[k];
    const { spec, count, gate, frame, links, mine, levelInput } = plan;
    const { place } = spec;
    const landings = links.filter((l) => l.kind !== "air" && l.joins.includes(k)).map((l) => l.p);
    const air = gate ? (UNDERGROUND.AIR[k] ?? 0) : 0;
    const input = levelInput(k, { frame, landings, airShafts: air, ...(mine && k === count - 1 ? { mine: mine.stats } : {}) });
    const town = buildTown(input);
    // Before the gate, the town outside: the surface engine's, against the gate level's mountain face
    const outside =
        gate && k === 0 && town.gate
            ? buildTown(outsideInput({ spec, face: town.shore.cave.outside, gateP: town.gate.p, frame: input.frame, people: plan.outsidePeople, feeds: input.cave.outsideFed, name: `${place.name}, before the gate` }))
            : null;
    const level = { ...levelOf(k, count, gate), role: gate && k === 0 ? "gate" : "dwellings", plan: plan.plans[k], town, input, outside };
    plan.levels[k] = level;
    return level;
}

/**
 * The air shafts a built level reaches the surface by (a place near the surface's top levels), as
 * links: each joins its level and "surface".
 * @param {object} level - A built level.
 * @param {number} k
 */
export function airLinks(level, k) {
    return (level?.town?.airShafts ?? []).map((p) => ({ p, kind: "air", joins: [k, "surface"] }));
}

/**
 * A carved place once every level is built (see planUnderground): its levels, every link (the
 * air shafts among them) and its food over the whole place.
 * @param {object} plan
 */
export function finishUnderground(plan) {
    const { spec, count, gate, frame, mine } = plan;
    const { place } = spec;
    const levels = [];
    const links = [...plan.links];
    for (let k = 0; k < count; k++) {
        const level = buildUndergroundLevel(plan, k);
        levels.push(level);
        links.push(...airLinks(level, k));
    }
    if (mine) levels.push({ ...LEVELS.mine, role: "mine", mine });
    // Food over the whole place
    const need = levels.filter((l) => l.town).reduce((a, l) => a + l.town.land.ownFood, 0);
    // The town outside grows its own food and the share of the hold's that comes through the gate;
    // as for any surface town, what of its fields the frame cannot hold lies beyond it
    const outside = levels[0].outside ?? null;
    const throughGate = outside ? levels[0].input.cave.outsideFed : 0;
    const bought = levels.filter((l) => l.town).reduce((a, l) => a + l.town.land.fedImported, 0);
    const share = importShare(place.population);
    return {
        kind: "underground",
        name: place.name,
        population: place.population,
        style: "carved",
        frame,
        gate,
        levels,
        links,
        outside,
        food: {
            need: Math.round(need),
            grown: Math.round(need) - Math.round(bought),
            bought: Math.round(bought),
            aim: +share.toFixed(3),
            // The fields before the gate: what they grow for the hold, and of the town outside's own need what they could not
            throughGate: Math.round(throughGate),
            outside: outside ? { grows: Math.round(outside.land.ownFood), inFrame: Math.round(outside.land.ownFedDrawn), beyondFrame: Math.round(outside.land.ownFedClipped) } : null,
            fromAbove: Math.round(gate ? bought * UNDERGROUND.FROM_ABOVE : 0),
            fromBelow: Math.round(gate ? bought * (1 - UNDERGROUND.FROM_ABOVE) : bought),
        },
        ms: Math.round(performance.now() - plan.started),
    };
}

/** The tunnels as bearings with the layer's classes. */
function waysOf(spec) {
    return (spec.tunnels ?? []).map((t, k) => (typeof t === "number" ? { bearing: t, class: spec.tunnelClasses?.[k] ?? "main" } : { bearing: t.bearing, class: t.class ?? "main" }));
}

/** The layer's tunnel classes as the cave engine's ways: a main way or a floor way at full width,
 * a side way narrower. */
function caveClass(layerClass) {
    return layerClass === "side" ? "minor" : "main";
}

/** Shafts down to a mine from an open floor or a surface town: on the place's roads just beyond its houses, apart. */
const SHAFTS_AT = Object.freeze({ FROM_BUILT: [0.9, 1.4], APART: 250 });

/**
 * Shafts from a level's roads just beyond its houses, down to a mine (an open floor's, a surface
 * town's), and the mine built round them; the town's input given the mine's figures, which its
 * households count miners from.
 */
function mineBelow(town, input, random, { seed, name, mine }) {
    const houses = town.buildings.filter((b) => b.kind === "house").map((b) => dist(b.poly[0], town.centre)).sort((a, b) => a - b);
    const reach = houses[Math.floor(houses.length * 0.97)] ?? 200;
    const candidates = town.roads.flatMap((r) => r.points).filter((p) => {
        const d = dist(p, town.centre);
        return d > reach * SHAFTS_AT.FROM_BUILT[0] && d < reach * SHAFTS_AT.FROM_BUILT[1] && !town.buildings.some((b) => pointInPolygon(p, b.poly));
    });
    const shafts = [];
    for (let tries = 0; tries < 200 && shafts.length < UNDERGROUND.SHAFTS && candidates.length; tries++) {
        const p = candidates[Math.floor(random.next() * candidates.length)];
        if (shafts.every((q) => dist(p, q) > SHAFTS_AT.APART)) shafts.push(p);
    }
    const built = buildMine(mineInput({ seed, name, frame: input.frame, landings: shafts, seamBearing: mine?.seamBearing ?? null, stopes: mine?.stopes ?? null }));
    input.mine = built.stats;
    return { mine: built, shafts };
}

/**
 * A place on an open cavern floor: its floor one level, laid out as a surface town is (Floor.js);
 * a place near the surface has an Entrance level above it on the same frame (the town before its
 * gate against the mountain face at the frame's edge, a great passage down to the floor's gate road),
 * and a mine below if it works one.
 */
function buildOnFloor(spec) {
    const started = performance.now();
    const random = stageRandom(spec.seed, "floor");
    const { place } = spec;
    const gate = spec.gateBearing != null;
    const share = importShare(place.population);
    // The town before the gate takes its share of the people, and grows a share of the floor's food
    const outsidePeople = gate ? Math.round(place.population * UNDERGROUND.OUTSIDE.share) : 0;
    const people = place.population - outsidePeople;
    const feeds = gate ? people * (1 + FLOOR.RESERVE) * UNDERGROUND.OUTSIDE.foodShare : 0;
    const input = floorInput(spec, { people, share, feeds });
    const town = buildTown(input);
    const levels = [];
    const links = [];
    // The Entrance, on the floor's frame: the mountain face at the frame's edge on the gate's side,
    // the gate on it, and a great passage down from behind the gate to the floor's gate road
    let outside = null;
    if (gate) {
        const face = mountainFace(`${spec.seed}:outside`, spec.gateBearing, input.frame);
        outside = buildTown(outsideInput({ spec, face, gateP: face.gate, frame: input.frame, people: outsidePeople, feeds, name: `${place.name}, ${LEVELS.entrance.name}` }));
        const u = face.u;
        const target = [u[0] * (face.at(0) - UNDERGROUND.PASSAGE_IN), u[1] * (face.at(0) - UNDERGROUND.PASSAGE_IN)];
        // On a road on the floor, clear of houses and fields, under the mountain on the Entrance
        const onRoad = town.roads.flatMap((r) => r.points).filter((p) => !town.buildings.some((b) => pointInPolygon(p, b.poly)) && !town.fields.some((f) => pointInPolygon(p, f.poly)) && !face.contains(p));
        const p = onRoad.length ? onRoad.reduce((a, b) => (dist(b, target) < dist(a, target) ? b : a)) : target;
        levels.push({ ...LEVELS.entrance, role: "entrance", plan: "outside", town: outside, input: outside.input, outside: null, face });
        // The great passage down, marked as a stair on both levels
        links.push({ p, kind: "stair", joins: [0, 1] });
    }
    const floorAt = levels.length;
    levels.push({ ...LEVELS.floor, role: "floor", plan: "floor", town, input });
    // A mine below: shafts on its roads just beyond its houses; its miners counted from its stopes
    if (spec.mine) {
        const { mine, shafts } = mineBelow(town, input, random, { seed: `${spec.seed}:mine`, name: `${place.name}, ${LEVELS.mine.name}`, mine: spec.mine });
        levels.push({ ...LEVELS.mine, role: "mine", mine });
        for (const p of shafts) links.push({ p, kind: "shaft", joins: [floorAt, floorAt + 1] });
    }
    const need = people * (1 + FLOOR.RESERVE);
    const bought = need * share;
    return {
        kind: "underground",
        name: place.name,
        population: place.population,
        style: "floor",
        frame: input.frame,
        gate,
        levels,
        links,
        outside,
        food: {
            need: Math.round(need),
            grown: Math.round(need) - Math.round(bought),
            bought: Math.round(bought),
            aim: +share.toFixed(3),
            throughGate: Math.round(feeds),
            inFrame: Math.round(town.land.ownFedDrawn),
            beyondFrame: Math.round(town.land.ownFedClipped),
            outside: outside ? { grows: Math.round(outside.land.ownFood), inFrame: Math.round(outside.land.ownFedDrawn), beyondFrame: Math.round(outside.land.ownFedClipped) } : null,
            fromAbove: Math.round(gate ? bought * UNDERGROUND.FROM_ABOVE : 0),
            fromBelow: Math.round(gate ? bought * (1 - UNDERGROUND.FROM_ABOVE) : bought),
        },
        ms: Math.round(performance.now() - started),
    };
}

/**
 * A surface town that works a mine (decision 78): the town as any surface town is, its first level,
 * and its mine below, reached by shafts on its roads beyond its houses; its miners counted from the
 * mine's stopes.
 * @param {object} townInput - The town's input (LocalInput).
 * @param {{seamBearing?: number|null, stopes?: number|null}|true} mine - The mine it works.
 */
export function buildMiningTown(townInput, mine) {
    const started = performance.now();
    const input = { ...townInput };
    const town = buildTown(input);
    const random = stageRandom(input.seed, "mine-shafts");
    const below = mineBelow(town, input, random, { seed: `${input.seed}:mine`, name: `${input.name}, ${LEVELS.mine.name}`, mine: mine === true ? null : mine });
    return {
        kind: "miningTown",
        name: input.name,
        population: input.population,
        style: "surface",
        frame: input.frame,
        gate: false,
        levels: [{ ...LEVELS.town, role: "town", plan: town.kind, town, input }, { ...LEVELS.mine, role: "mine", mine: below.mine }],
        links: below.shafts.map((p) => ({ p, kind: "shaft", joins: [0, 1] })),
        outside: null,
        food: null,
        ms: Math.round(performance.now() - started),
    };
}

/**
 * A mine of its own (Ken, l-under-plan.md §10, 11): a mine pin's one level, reached by an adit
 * from the mountainside or shafts from the surface, its drifts and stopes along the seam.
 * @param {{seed: string, name: string, extentM?: number, adit?: number|null, shafts?: number, seamBearing?: number|null, stopes?: number|null}} spec
 */
export function buildOwnMine(spec) {
    const started = performance.now();
    const extentM = spec.extentM ?? UNDERGROUND.OWN_MINE_M;
    const frame = caveFrame(extentM / 2, 1.1);
    const mine = buildMine(mineInput({ seed: spec.seed, name: spec.name, frame, adit: spec.adit != null ? { bearing: spec.adit } : null, shafts: spec.shafts ?? (spec.adit != null ? 1 : 2), extentM, seamBearing: spec.seamBearing ?? null, stopes: spec.stopes ?? null }));
    return { kind: "mine", name: spec.name, population: 0, style: "mine", frame, gate: false, levels: [{ ...LEVELS.mine, role: "mine", mine }], links: [], outside: null, food: null, ms: Math.round(performance.now() - started) };
}

/**
 * A town of one level (a surface town, an island town): the town engine's town as the one level of
 * a place, so every settlement is built and read the same way.
 * @param {object} townInput - The town's input (LocalInput).
 */
export function buildOneTown(townInput) {
    const started = performance.now();
    const town = buildTown({ ...townInput });
    return { kind: "town", name: townInput.name, population: townInput.population, style: "surface", frame: townInput.frame, gate: false, levels: [{ ...LEVELS.town, role: "town", plan: town.kind, town, input: town.input }], links: [], outside: null, food: null, ms: Math.round(performance.now() - started) };
}

/**
 * Any place with levels, by its kind (PlaceInput): a town of one level (`{kind: "town", town}`),
 * an underground place (`undergroundInput`), a surface mining town (`{kind: "miningTown", town,
 * mine}`) or a mine of its own (`{kind: "mine", ...}`).
 */
export function buildPlace(spec) {
    if (spec.kind === "town") return buildOneTown(spec.town);
    if (spec.kind === "miningTown") return buildMiningTown(spec.town, spec.mine);
    if (spec.kind === "mine") return buildOwnMine(spec);
    return buildUnderground(spec);
}

/** The spec kinds that are places with levels (a town's own input has none of these kinds). */
export const PLACE_KINDS = Object.freeze(["underground", "miningTown", "mine"]);

/** Whether an input is a place's spec (PlaceInput) rather than a town's own input (LocalInput). */
export function isPlaceSpec(input) {
    return PLACE_KINDS.includes(input?.kind);
}

/**
 * The level a place opens on (l-under-plan.md §4, 2): its Entrance where it has one (where a
 * visitor arrives), else its top level.
 * @param {{key: string}[]} names - Its levels, top first.
 */
export function openingLevel(names) {
    const entrance = names.findIndex((level) => level.key === "entrance");
    return entrance >= 0 ? entrance : 0;
}

/**
 * A place built level by level (L-under b, `l-under-plan.md` §4, 8): a carved place's levels each
 * built when first asked for, on its plan (planUnderground), so the studio shows the level it
 * opens on in the time one level takes and builds the rest after; any other place (an open floor,
 * a surface mining town, a mine of its own) built whole at once, its levels small beside its
 * floor or town.
 * @param {object} spec - PlaceInput's.
 * @returns {{kind: string, style: string, frame: object, names: {key: string, name: string, role: string}[],
 *     opens: number, built: (k: number) => boolean, level: (k: number) => object, links: (k: number) => object[],
 *     place: () => object}}
 */
export function placeBuilder(spec) {
    const started = performance.now();
    if (spec.kind === "underground" && spec.style !== "floor") {
        const plan = planUnderground(spec);
        const mineLevel = plan.mine ? { ...LEVELS.mine, role: "mine", mine: plan.mine } : null;
        let whole = null;
        return {
            kind: "underground",
            style: "carved",
            name: spec.place.name,
            population: spec.place.population,
            frame: plan.frame,
            gate: plan.gate,
            names: plan.names.map(({ key, name, role }) => ({ key, name, role })),
            opens: openingLevel(plan.names),
            people: [...plan.people.map((n, k) => n + (plan.gate && k === 0 ? plan.outsidePeople : 0)), ...(plan.mine ? [0] : [])],
            built: (k) => k >= plan.count || !!plan.levels[k],
            level: (k) => (k < plan.count ? buildUndergroundLevel(plan, k) : mineLevel),
            // A level's stairs and shafts, and its own air shafts once it is built
            links: (k) => [...plan.links, ...(k < plan.count ? airLinks(plan.levels[k], k) : [])],
            place: () => (whole ??= finishUnderground(plan)),
            ms: () => Math.round(performance.now() - started),
        };
    }
    const place = buildPlace(spec);
    return {
        kind: place.kind,
        style: place.style,
        name: place.name,
        population: place.population,
        frame: place.frame,
        gate: place.gate,
        names: place.levels.map(({ key, name, role }) => ({ key, name, role })),
        opens: openingLevel(place.levels),
        people: place.levels.map((level) => (level.town ? level.town.input.population : 0)),
        built: () => true,
        level: (k) => place.levels[k] ?? null,
        links: () => place.links,
        place: () => place,
        ms: () => place.ms,
    };
}

/** Each level's key and English name (the studio words them from the key; LEVEL_NAMES). */
const LEVELS = Object.freeze({
    entrance: Object.freeze({ key: "entrance", name: "Entrance" }),
    floor: Object.freeze({ key: "cavernFloor", name: "Cavern floor" }),
    town: Object.freeze({ key: "town", name: "Town" }),
    mine: Object.freeze({ key: "mine", name: "Mine" }),
});

/** The halls by how many there are below the entrance, top first (l-under-plan.md §4, 2). */
const HALLS = Object.freeze([
    Object.freeze([["hall", "Hall"]]),
    Object.freeze([["upperHall", "Upper hall"], ["lowerHall", "Lower hall"]]),
    Object.freeze([["upperHall", "Upper hall"], ["middleHall", "Middle hall"], ["lowerHall", "Lower hall"]]),
    Object.freeze([["upperHall", "Upper hall"], ["middleHall", "Middle hall"], ["lowerHall", "Lower hall"], ["deepHall", "Deep hall"]]),
    Object.freeze([["upperHall", "Upper hall"], ["middleHall", "Middle hall"], ["lowerHall", "Lower hall"], ["deepHall", "Deep hall"], ["deepestHall", "Deepest hall"]]),
    Object.freeze([["upperHall", "Upper hall"], ["middleHall", "Middle hall"], ["lowerHall", "Lower hall"], ["deepHall", "Deep hall"], ["deeperHall", "Deeper hall"], ["deepestHall", "Deepest hall"]]),
]);

/** Every level key, in order top to bottom, for the studio's words. */
export const LEVEL_KEYS = Object.freeze(["entrance", "hall", "upperHall", "middleHall", "lowerHall", "deepHall", "deeperHall", "deepestHall", "cavernFloor", "town", "mine"]);

/** A carved place's settled level `k` of `count`: the Entrance where it has a gate, its halls below. */
function levelOf(k, count, gate) {
    if (gate && k === 0) return LEVELS.entrance;
    const below = count - (gate ? 1 : 0);
    const [key, name] = HALLS[Math.max(0, below - 1)][k - (gate ? 1 : 0)];
    return { key, name };
}
