import { FILRODENSWMB } from "../../../config.js";
import { engineCultures } from "./CultureInput.js";
import { culturesByRun, dwellingOf, resolveUnderground } from "./GeneratorSettings.js";
import { townMix } from "./Cultures.js";
import { assignMines } from "../layers/Mines.js";
import { buildRockCells, gatePoints } from "../layers/RockCells.js";

/**
 * U-surface's case B, the parts of the run that are not the stages themselves (see Pipeline, which
 * runs the stages): which cultures each run takes, the underground run's cells and seats, its
 * places with their gates and set-asides, and the mines.
 *
 * **The order** (the U-surface U2 plan, §1): the underground run first, on the Surface map's rock
 * country (its own run of the stages, present age only, homelands left to it, no realms or routes
 * put on the map); then the surface run, with each place's set-aside taken from its surface cell;
 * then the gates, away from the surface's towns; then the mines, by the places of both runs.
 *
 * Only from REVISION_3 (`rules.underground`), and only for what the run reads: with Underground
 * settlements off (or no culture below) and Mines off, nothing here runs and the run is today's.
 *
 * Platform-neutral: it runs in the generation worker beside the run.
 */

/**
 * What a run does below ground: the Underground settings resolved, and the cultures each run takes
 * (see culturesByRun). Null before REVISION_3.
 * @param {object} payload
 * @param {object} settings - The run's settings (resolveSettings).
 * @param {object} rules - GeneratorRevision.rules.
 * @returns {{settlements: boolean, mines: boolean, surface: object[], underground: object[], unplaced: object[]}|null}
 */
export function undergroundPlan(payload, settings, rules) {
    if (!rules.underground) return null;
    const resolved = resolveUnderground(payload.settings?.underground, settings.cultures);
    const byRun = culturesByRun(settings.cultures, resolved);
    return { settlements: resolved.settlements, mines: resolved.mines, ...byRun };
}

/**
 * The underground run's cells (see RockCells), with the seats of the map's underground pins on
 * them, or null when the run has no rock to read or too little rock country (fewer than two cells).
 * @param {object} payload
 * @param {{neighbourStart: Int32Array, neighbourList: Int32Array}} surfaceCells - The surface's model cells.
 * @returns {{cells: object, modelOf: Int32Array, nodeOf: Int32Array, suitability: Float64Array, offRock: object[]}|null}
 */
export function rockCellsOf(payload, surfaceCells) {
    if (!(payload.rock instanceof Uint8Array) || payload.rock.length !== payload.elevation.length) return null;
    const rock = buildRockCells(payload, surfaceCells, payload.rock);
    if (rock.cells.count < 2) return null;
    const offRock = [];
    rock.cells.seats = belowSeats(payload.seats, rock, surfaceCells, offRock);
    return { ...rock, offRock };
}

/** The underground tiers' seat kinds, as the stages read a seat (a city, a large town, a town; see Pipeline.SEAT_TIERS). */
const BELOW_KINDS = Object.freeze(["city", "largeTown", "town"]);

/**
 * The map's underground pins as seats of the underground run (UC's entered figures, case B): each
 * pin whose style is an underground tier, by its model cell's rock node (one ring of neighbours out
 * when its own cell is no node); one with no rock country there is listed in `offRock` (reason
 * `noRock`). As Pipeline.seatsOf keeps them: by cell, `{kind, tier, pins, target?, targetPin?}`.
 * Null when there are none.
 */
function belowSeats(list, rock, surfaceCells, offRock) {
    const seats = new Map();
    for (const seat of Array.isArray(list) ? list : []) {
        if (seat.kind !== "underground" || !Number.isInteger(seat.cell) || !Number.isInteger(seat.tier)) continue;
        const node = nodeNear(rock, surfaceCells, seat.cell);
        if (node < 0) {
            offRock.push({ pin: seat.pin, kind: "underground", reason: "noRock" });
            continue;
        }
        const tier = Math.min(2, Math.max(0, seat.tier));
        const target = Number.isFinite(seat.target) && seat.target >= 0 ? seat.target : undefined;
        const held = seats.get(node);
        if (!held) {
            const entry = { kind: BELOW_KINDS[tier], tier, pins: [seat.pin] };
            if (target !== undefined) Object.assign(entry, { target, targetPin: seat.pin });
            seats.set(node, entry);
            continue;
        }
        held.pins.push(seat.pin);
        if (tier < held.tier) Object.assign(held, { kind: BELOW_KINDS[tier], tier });
        if (target !== undefined && !(held.target >= target)) Object.assign(held, { target, targetPin: seat.pin });
    }
    return seats.size ? seats : null;
}

/** A model cell's rock node, or failing that its first neighbour's that is one, or -1. */
function nodeNear(rock, cells, cell) {
    if (cell < 0 || cell >= rock.nodeOf.length) return -1;
    if (rock.nodeOf[cell] >= 0) return rock.nodeOf[cell];
    for (let slot = cells.neighbourStart[cell]; slot < cells.neighbourStart[cell + 1]; slot++) {
        const node = rock.nodeOf[cells.neighbourList[slot]];
        if (node >= 0) return node;
    }
    return -1;
}

/**
 * The cultures the underground run takes, in the engine's form, their homelands left to the run (a
 * homeland is a point on the Surface map, and an underground culture's may lie on a plain).
 */
export function belowCultures(list, payload) {
    return engineCultures(list.map((culture) => ({ ...culture, homelands: [] })), payload);
}

/**
 * The underground run's towns as places on the Surface map (before their gates and names): each
 * its rock node and model cell, tier, people, culture mix (by the run's culture indices) and main
 * culture, and the food its town before the gate takes from its surface cell.
 * @param {object} rock - rockCellsOf's.
 * @param {object} age - The underground run's age (Pipeline.runAge).
 * @returns {object[]}
 */
export function belowTowns(rock, age) {
    const { cultures, feedback, finalTrade } = age;
    const share = FILRODENSWMB.GENERATOR.UNDERGROUND.SET_ASIDE;
    return finalTrade.towns.map((town) => {
        const mix = townMix(cultures, rock.cells, feedback.cellPop, town.cell, 3 - town.tier);
        const population = Math.round(town.population);
        const main = cultures.dominant[town.cell] >= 0 ? cultures.dominant[town.cell] : (mix[0]?.[0] ?? 0);
        return {
            node: town.cell,
            model: rock.modelOf[town.cell],
            x: rock.cells.x[town.cell],
            y: rock.cells.y[town.cell],
            tier: town.tier,
            population,
            mix,
            culture: main,
            security: town.security ?? 1,
            surfaceSetAside: Math.round(population * share),
        };
    });
}

/**
 * Takes each underground place's set-aside from its surface cell's food (the town before its gate
 * farms a little surface land), before the surface run; the cell's density follows.
 * @param {object} cells - The surface's model cells.
 * @param {{model: number, surfaceSetAside: number}[]} places
 */
export function setAside(cells, places) {
    for (const { model, surfaceSetAside } of places) {
        if (!(cells.landKm2[model] > 0) || !(surfaceSetAside > 0)) continue;
        cells.food[model] = Math.max(0, cells.food[model] - surfaceSetAside);
        cells.density[model] = cells.food[model] / cells.landKm2[model];
    }
}

/**
 * Each underground place's gate (see RockCells.gatePoints), away from the surface's settlements,
 * written onto the place: its point, and how far it stands from the nearest (km).
 * @param {object} payload
 * @param {object[]} places - belowTowns'.
 * @param {{x: number, y: number}[]} surface - The surface's towns.
 */
export function placeGates(payload, places, surface) {
    const gates = gatePoints(payload, payload.rock, places, surface);
    places.forEach((place, index) => {
        place.x = gates[index].x;
        place.y = gates[index].y;
        place.gateClearKm = Number.isFinite(gates[index].clear) ? +(gates[index].clear * payload.kmPerPx).toFixed(1) : null;
    });
}

/**
 * The mines (see Mines.assignMines), by every place above and below: a surface town's mining
 * affinity is its cell's main culture's, an underground place's its own main culture's; the route
 * points are the surface run's routes' cells. Writes `mine` onto each place that works one (onto
 * its `record` where it has one).
 * @returns {{own: object[], demand: object, worked: object}}
 */
export function placeMines({ payload, enabled, surfacePlaces, surfaceCultures, belowPlaces, belowCultures: below, routes, people }) {
    const sites = payload.modelSites;
    const affinityOf = (data, index) => data?.cultures[index]?.miningAffinity ?? 0;
    const workers = [
        ...surfacePlaces.map((place) => ({ id: `town/${place.cell}`, x: place.x, y: place.y, affinity: affinityOf(surfaceCultures, surfaceCultures.dominant[place.cell]), place })),
        ...belowPlaces.map((place) => ({ id: `under/${place.model}`, x: place.x, y: place.y, affinity: affinityOf(below, place.culture), place })),
    ];
    const routePoints = [];
    for (const route of routes) for (const cell of route.cells) routePoints.push({ x: sites[2 * cell], y: sites[2 * cell + 1] });
    const mines = assignMines({ deposits: payload.deposits ?? [], places: workers, routePoints, kmPerPx: payload.kmPerPx, people, enabled, seed: payload.geologySeed ?? 0 });
    for (const worker of workers) {
        const mine = mines.byPlace.get(worker.id);
        if (mine) (worker.place.record ?? worker.place).mine = mine;
    }
    const own = mines.own.map((mine) => ({ ...mine, cell: modelCellOf(payload, mine.x, mine.y) }));
    return { own, demand: mines.demand, worked: mines.worked };
}

/** The model cell under a map point, or -1 off the map. */
function modelCellOf(payload, x, y) {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= payload.width || py >= payload.height) return -1;
    return payload.modelOf[py * payload.width + px];
}

/**
 * The cultures with nowhere to live: those living only below when Underground settlements is off
 * (`off`), or when the map has no rock country to live in (`noRock`). Each by the map's id and name.
 */
export function unplacedCultures(plan, placedBelow) {
    const pick = (culture, reason) => ({ id: typeof culture.id === "string" ? culture.id : null, name: String(culture.name ?? ""), reason });
    const out = plan.unplaced.map((culture) => pick(culture, "off"));
    if (plan.settlements && !placedBelow) for (const culture of plan.underground) if (dwellingOf(culture) === "underground") out.push(pick(culture, "noRock"));
    return out;
}
