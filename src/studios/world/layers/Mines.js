import { FILRODENSWMB } from "../../../config.js";
import { Noise } from "./Noise.js";
import { PointBuckets } from "./PointBuckets.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Mines (U-surface): which of the Geology map's deposits are worked, by whom, and how big each mine
 * is (the layers prototype's mines, Y2b).
 *
 * **Demand caps the mines.** A world works only as much as its people use in a year, so each kind
 * of deposit is worked until the world's demand for it is met, and no further (UNDERGROUND.DEMAND:
 * a medieval world's kilograms a person a year of metal ores, traded building stone and rock salt,
 * sea salt from pans on the coast not mapped; gems by the mine, one per GEMS_PEOPLE). A stope yields
 * STOPE_TONNES a year, as the Local studio counts it, so demand in stopes is the people times the
 * kilograms over that. The rest of the deposits stay in the ground, there to be found.
 *
 * **Who works them, best first.** Every pairing of a deposit with a place within REACH_KM is
 * scored by the deposit's richness, the place's culture's mining affinity and the distance; so is
 * every rich deposit (OWN_RICHNESS and up) within ROUTE_KM of a route, as a mine of its own (an adit
 * and shafts, its workers counted as country people of its cell), a little behind a place that
 * could work it. The best are taken in turn, a place working at most one mine and a deposit worked
 * once, until each kind's demand is met. Stopes rise with richness; HOUSEHOLDS_PER_STOPE a stope.
 *
 * **The deposits as they stand:** every deposit the Geology map shows (generated ones not removed,
 * hand-placed ones with their own richness), each custom type as the kind it behaves like, whatever
 * its visibility (a mine takes it; see Materialise).
 *
 * Pure and deterministic: deposits, places, route points and the world's people in; records out.
 */

/** The stopes a world of `people` needs of each kind in a year (gems as mines). */
export function demandOf(people) {
    const { DEMAND, MINE } = FILRODENSWMB.GENERATOR.UNDERGROUND;
    const stopes = (kg) => (people * kg) / (MINE.STOPE_TONNES * 1000);
    return { ore: stopes(DEMAND.ore), stone: stopes(DEMAND.stone), salt: stopes(DEMAND.salt), gems: people / DEMAND.GEMS_PEOPLE };
}

/**
 * @param {object} spec
 * @param {{id: string, x: number, y: number, kind: string, richness: number}[]} spec.deposits - In map pixels, each kind one of ore, stone, gems, salt.
 * @param {{id: string, x: number, y: number, affinity: number}[]} spec.places - Every place that may work a deposit.
 * @param {{x: number, y: number}[]} spec.routePoints - Points along the routes, in map pixels.
 * @param {number} spec.kmPerPx
 * @param {number} spec.people - Everyone the mines serve (the surface and below).
 * @param {boolean} spec.enabled - Peoples and realms' Mines.
 * @param {number} spec.seed - The Geology map's seed (see Geology.seedOf).
 * @returns {{byPlace: Map<string, object>, own: object[], demand: object, worked: object}}
 */
export function assignMines({ deposits, places, routePoints, kmPerPx, people, enabled, seed }) {
    const M = FILRODENSWMB.GENERATOR.UNDERGROUND.MINE;
    const byPlace = new Map();
    const own = [];
    const demand = demandOf(people);
    const worked = { ore: 0, stone: 0, salt: 0, gems: 0 };
    if (!enabled) return { byPlace, own, demand, worked };
    const reachPx = M.REACH_KM / kmPerPx;
    const routePx = M.ROUTE_KM / kmPerPx;
    const candidates = [];
    // Places and route points in buckets, so each deposit visits only those near it
    const placeBuckets = new PointBuckets(places.map((p) => p.x), places.map((p) => p.y), reachPx);
    const routeBuckets = new PointBuckets(routePoints.map((p) => p.x), routePoints.map((p) => p.y), routePx);
    for (const deposit of deposits) {
        if (!Object.hasOwn(worked, deposit.kind)) continue;
        const noise = M.NOISE * (hashOf(deposit.id, seed) - 0.5);
        placeBuckets.near(deposit.x, deposit.y, reachPx, (k) => {
            const place = places[k];
            const d = ExactMath.hypot(place.x - deposit.x, place.y - deposit.y);
            if (d > reachPx) return;
            candidates.push({ deposit, place, km: d * kmPerPx, score: deposit.richness + M.AFFINITY * place.affinity - (M.NEAR * d) / reachPx + noise });
        });
        if (deposit.richness >= M.OWN_RICHNESS && routeBuckets.any(deposit.x, deposit.y, routePx)) {
            candidates.push({ deposit, place: null, km: null, score: deposit.richness - M.OWN_PENALTY + noise });
        }
    }
    candidates.sort((a, b) => b.score - a.score || compare(a.deposit.id, b.deposit.id) || ((a.place?.id ?? "") < (b.place?.id ?? "") ? -1 : 1));
    const taken = new Set();
    for (const c of candidates) {
        const { deposit, place } = c;
        const kind = deposit.kind;
        if (worked[kind] >= demand[kind] || taken.has(deposit.id) || (place && byPlace.has(place.id))) continue;
        const stopes = Math.round(M.FEW_STOPES + M.MORE_STOPES * deposit.richness);
        const mine = { deposit: deposit.id, kind, richness: deposit.richness, stopes, households: stopes * M.HOUSEHOLDS_PER_STOPE, km: c.km === null ? null : +c.km.toFixed(1), seamBearing: null };
        taken.add(deposit.id);
        worked[kind] += kind === "gems" ? 1 : stopes;
        if (place) byPlace.set(place.id, mine);
        else own.push({ id: `mine/${deposit.id}`, x: deposit.x, y: deposit.y, ...mine });
    }
    return { byPlace, own, demand, worked };
}

function compare(a, b) {
    if (a < b) return -1;
    return a > b ? 1 : 0;
}

/** A deposit's noise, from its id and the seed. */
function hashOf(id, seed) {
    let h = 0;
    for (let k = 0; k < id.length; k++) h = (Math.imul(h, 31) + id.charCodeAt(k)) | 0;
    return Noise.hash01(h, seed, 41);
}
