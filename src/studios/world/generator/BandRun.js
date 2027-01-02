import { FILRODENSWMB } from "../../../config.js";
import { assignMines } from "../layers/Mines.js";
import { BandCells } from "./BandCells.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * An Underground map's run (B3b, case A), in the generation worker: the module's own run
 * (Pipeline.runGenerator) on the band's cells (see BandCells), wrapped in what only a band does.
 *
 * - **The world's ages, as a band takes them** (Ken, b3-plan.md §10, 4): each event kind says
 *   whether it reaches below (GENERATOR.BAND.EVENTS). A people's event reaches a band when its people
 *   lives there (or, for an invasion, migration or colonisation, only there: a people of both
 *   worlds does those on the surface, where the event was set); a plague and a trade boom always; a
 *   famine never; a disaster when its place lies within DISASTER_KM of the band's open floor; a
 *   realm's event (collapse, civil war, union, trade war) when a realm of the band holds its place,
 *   its open floor or the rock it claims, found by a pass without it first, as AgeEvents finds a
 *   realm event's realm. A placed event acts at the nearest open floor.
 * - **Realms claim rock** by flood (ROCK_REACH_KM; see BandCells.claimRock), so a realm, duchy or
 *   county below holds the rock about its caverns, which its borders are drawn through.
 * - **Mines below** (Ken at B3a's checkpoint): the band's places work the Geology map's deposits
 *   within their reach for their own people's demand first, never one the runs above worked.
 * - **The result in the band mesh's model cells** (see expand): the run's cells are the band's open
 *   cells, numbered compactly; its result is given back numbered as the band's model cells, rock
 *   cells holding the units that claim them, so writing it onto the map and everything reading it
 *   afterwards (Materialise, ModelRun, RunCells) work as on the Surface map.
 *
 * The payload is the Surface map's run's (GeneratorInput) with `band` (see Generation's band payload):
 * its cells, tunnel edges, node and model numbering, its model cells' graph, the deposits left to it
 * and who lives below.
 */
export async function runBand(payload, options, runGenerator) {
    const band = payload.band;
    const width = payload.width;
    const made = bandAges(payload.settings.ages ?? [], { livesBelow: new Set(band.livesBelow), onlyBelow: new Set(band.onlyBelow), cells: band.cells, kmPerPx: payload.kmPerPx, pixelNode: payload.modelOf, width });
    // The run marks the cells it is given (their wet cells, their seats): each pass a copy of its own
    const pass = (ages) => runGenerator({ ...payload, band: { ...band, cells: { ...band.cells }, pass: true }, settings: { ...payload.settings, ages } }, options);
    let ages = made.ages;
    let result = await pass(ages);
    // The realms' events: kept where a realm below holds their place, then the run again with them
    if (made.pending.length && result.ages.run === result.ages.asked) {
        const held = holdEvents(made, { result, band, ages, width, kmPerPx: payload.kmPerPx, pixelNode: payload.modelOf });
        if (held.some((age, k) => age.events.length !== ages[k].events.length)) {
            ages = held;
            result = await pass(ages);
        }
    }
    const mines = bandMines(result, payload);
    return expand(result, payload, { events: { kept: made.kept, dropped: made.dropped }, mines });
}

/**
 * The world's ages as a band takes them: each event kept by the table, a placed one moved to the
 * nearest open cell's floor within reach (else dropped), so the band's realm pass finds its realm.
 * The realms' events wait (`pending`) for the pass that finds the realms below.
 * @returns {{ages: object[], kept: object[], dropped: object[], pending: object[]}}
 */
export function bandAges(ages, { livesBelow, onlyBelow, cells, kmPerPx, pixelNode, width }) {
    const table = FILRODENSWMB.GENERATOR.BAND.EVENTS;
    const reachKm = { disaster: FILRODENSWMB.GENERATOR.EVENTS.DISASTER_KM };
    const kept = [];
    const dropped = [];
    const pending = [];
    const nearestOpen = (place, reach) => {
        const best = nearestNode(cells, place, () => true);
        if (best.node < 0 || best.d * kmPerPx > reach) return null;
        const at = BandCells.openPixelNear(pixelNode, width, best.node, cells.x[best.node], cells.y[best.node]);
        return at ? { ...at, km: round(best.d * kmPerPx) } : null;
    };
    const out = ages.map((age, index) => ({
        ...age,
        events: (age.events ?? []).flatMap((event) => {
            const rule = table[event.kind] ?? "never";
            const note = (list, why, extra = {}) => list.push({ age: index, kind: event.kind, why, ...extra });
            if (rule === "always") return note(kept, "always"), [event];
            if (rule === "never") return note(dropped, "never"), [];
            if (rule === "culture") return livesBelow.has(event.culture) ? (note(kept, "livesBelow"), [event]) : (note(dropped, "livesAbove"), []);
            if (rule === "below") return onlyBelow.has(event.culture) ? (note(kept, "onlyBelow"), [event]) : (note(dropped, livesBelow.has(event.culture) ? "bothWorlds" : "livesAbove"), []);
            // With no place it names no land below: it stays on the surface
            if (!event.place) return note(dropped, "noPlace"), [];
            if (rule === "held") return pending.push({ age: index, event }), [];
            const at = nearestOpen(event.place, reachKm[event.kind] ?? 0);
            if (!at) return note(dropped, "outOfReach"), [];
            note(kept, "inReach", { km: at.km });
            return [{ ...event, place: { x: at.x, y: at.y } }];
        }),
    }));
    return { ages: out, kept, dropped, pending };
}

/**
 * The realms' events after a pass without them: each kept where a realm of the band, in its age,
 * holds its place (open floor, or rock it claims), moved to that realm's open floor nearest the
 * place; else dropped. Returns the ages with them added.
 */
function holdEvents(made, { result, band, ages, width, kmPerPx, pixelNode }) {
    const out = ages.map((age) => ({ ...age, events: [...age.events] }));
    const last = out.length - 1;
    const cells = band.cells;
    for (const { age, event } of made.pending) {
        const realm = age === last ? result.modelCells.realm : result.history[age]?.realm;
        if (!realm) continue;
        const rock = BandCells.claimRock(band.graph, band.modelOf, band.nodeOf, realm, kmPerPx);
        const model = nearestModel(band.graph, event.place);
        const node = pixelNodeAt(pixelNode, width, event.place);
        const holder = node >= 0 ? realm[node] : model >= 0 ? rock[model] : -1;
        const best = holder >= 0 ? nearestNode(cells, event.place, (n) => realm[n] === holder) : { node: -1 };
        const at = best.node >= 0 ? BandCells.openPixelNear(pixelNode, width, best.node, cells.x[best.node], cells.y[best.node]) : null;
        if (!at) {
            made.dropped.push({ age, kind: event.kind, why: "notHeld" });
            continue;
        }
        made.kept.push({ age, kind: event.kind, why: "held", km: round(best.d * kmPerPx) });
        out[age].events.push({ ...event, place: { x: at.x, y: at.y } });
    }
    return out;
}

/** The node whose site is nearest a point among those `take` allows: {node, d} (map pixels), node -1 with none. */
function nearestNode(cells, place, take) {
    let node = -1;
    let d = Infinity;
    for (let n = 0; n < cells.count; n++) {
        if (cells.water[n] || !take(n)) continue;
        const dn = ExactMath.hypot(cells.x[n] - place.x, cells.y[n] - place.y);
        if (dn < d) [node, d] = [n, dn];
    }
    return { node, d };
}

/** The band mesh's model cell whose site is nearest a point, or -1. */
function nearestModel(graph, place) {
    let best = -1;
    let bestD = Infinity;
    for (let cell = 0; cell < graph.count; cell++) {
        const d = (graph.sites[2 * cell] - place.x) ** 2 + (graph.sites[2 * cell + 1] - place.y) ** 2;
        if (d < bestD) [best, bestD] = [cell, d];
    }
    return best;
}

/** The node under a map point, or -1 in rock or off the map. */
function pixelNodeAt(pixels, width, { x, y }) {
    const [px, py] = [Math.floor(x), Math.floor(y)];
    if (!pixels || px < 0 || py < 0 || px >= width || py * width + px >= pixels.length) return -1;
    return pixels[py * width + px];
}

/**
 * The band's mines (Ken, b3a-progress.md §5, 4): its places work the deposits within their reach
 * for their own people's demand first, as settlements take their food and stone from close by, so a
 * mining people below has its mines whatever the surface did; deposits already worked above (the
 * Surface map's run and the bands above; `band.deposits` leaves them out) are not worked again.
 * Each place stands on its cell's open floor (see placeStand). Null when the world reads no deposits.
 */
function bandMines(result, payload) {
    const { band } = payload;
    if (!Array.isArray(band.deposits)) return null;
    const affinity = result.cultures.map((culture) => band.miningAffinity?.[culture.id] ?? 0);
    const workers = [];
    result.places.forEach((place, index) => {
        if (place.kind !== "town") return;
        const at = placeStand(place, payload);
        workers.push({ id: `band/${index}`, x: at.x, y: at.y, affinity: Number.isInteger(place.culture) ? (affinity[place.culture] ?? 0) : 0, place });
    });
    const routePoints = [];
    for (const route of result.routes) for (const node of route.cells) routePoints.push({ x: band.cells.x[node], y: band.cells.y[node] });
    const people = result.modelCells.population.reduce((sum, n) => sum + n, 0);
    const mines = assignMines({ deposits: band.deposits, places: workers, routePoints, kmPerPx: payload.kmPerPx, people, enabled: true, seed: payload.geologySeed ?? 0 });
    for (const worker of workers) {
        const mine = mines.byPlace.get(worker.id);
        if (mine) worker.place.mine = mine;
    }
    const demand = Object.fromEntries(Object.entries(mines.demand).map(([kind, value]) => [kind, Math.round(value)]));
    return { own: mines.own, demand, worked: mines.worked, people: Math.round(people) };
}

/** Where a place's pin stands: where it was asked to at a link (Layers 2.5b), else its cell's open floor nearest the cell's site (its site may lie in its rock). */
function placeStand(place, payload) {
    const { cells } = payload.band;
    if (Array.isArray(place.stand)) return { x: place.stand[0], y: place.stand[1] };
    if (place.standAt) return place.standAt;
    const at = BandCells.openPixelNear(payload.modelOf, payload.width, place.cell, cells.x[place.cell], cells.y[place.cell]) ?? { x: cells.x[place.cell], y: cells.y[place.cell] };
    place.standAt = at;
    return at;
}

/**
 * The run's result numbered as the band mesh's model cells (see runBand): every cell id a model
 * cell's, each per-cell array as long as the band mesh's model cells, the rock holding the realm,
 * duchy and county that claim it (and none of the rest); each place with the point it stands at
 * (`stand`); and the band's own report (`band`: the events kept and dropped, its mines, its
 * places' caverns).
 */
function expand(result, payload, { events, mines }) {
    const { band } = payload;
    const { graph, modelOf } = band;
    const count = graph.count;
    const kmPerPx = payload.kmPerPx;
    const cell = (node) => (Number.isInteger(node) && node >= 0 && node < modelOf.length ? modelOf[node] : node);
    const cellsOf = (list) => (list ? Array.from(list, cell) : list);
    const typed = (list, Typed = Int32Array) => (list ? Typed.from(list, cell) : list);
    const spread = (values, Typed, fill = 0) => {
        const out = new Typed(count).fill(fill);
        for (let node = 0; node < modelOf.length; node++) out[modelOf[node]] = values[node];
        return out;
    };
    const claimed = (unitOfNode) => BandCells.claimRock(graph, modelOf, band.nodeOf, unitOfNode, kmPerPx);
    // Each place's point, before its cell is renumbered (the mines placed some already)
    for (const place of result.places) {
        const at = placeStand(place, payload);
        place.stand = [at.x, at.y];
        delete place.standAt;
        place.cavern = band.cavernIds[band.cavernOf[place.cell]] ?? null;
    }
    // What the age before left stands on open floor too
    for (const former of [...(result.ruins ?? []), ...(result.abandonedCastles ?? [])]) {
        const at = placeStand({ cell: former.cell }, payload);
        former.stand = [at.x, at.y];
    }
    const m = result.modelCells;
    // The culture shares, per model cell (none in rock)
    const shareStart = new Int32Array(count + 1);
    const nodeOfCell = band.nodeOf;
    for (let model = 0; model < count; model++) {
        const node = nodeOfCell[model];
        shareStart[model + 1] = shareStart[model] + (node >= 0 ? m.shareStart[node + 1] - m.shareStart[node] : 0);
    }
    const shareCulture = new Int32Array(shareStart[count]);
    const shareValue = new Float32Array(shareStart[count]);
    for (let model = 0; model < count; model++) {
        const node = nodeOfCell[model];
        if (node < 0) continue;
        for (let k = m.shareStart[node], at = shareStart[model]; k < m.shareStart[node + 1]; k++, at++) {
            shareCulture[at] = m.shareCulture[k];
            shareValue[at] = m.shareValue[k];
        }
    }
    result.modelCells = {
        capacity: spread(m.capacity, Float32Array),
        landArea: spread(m.landArea, Float32Array),
        population: spread(m.population, Float32Array),
        security: spread(m.security, Float32Array),
        cleared: spread(m.cleared, Float32Array),
        realm: claimed(m.realm),
        duchy: claimed(m.duchy),
        county: claimed(m.county),
        water: spread(m.water, Uint8Array),
        culture: spread(m.culture, Int32Array, -1),
        shareStart,
        shareCulture,
        shareValue,
    };
    // The cells' graph: the band's own (its tunnels joining caverns), in model cells
    const graphStart = new Int32Array(count + 1);
    const graphList = [];
    for (let model = 0; model < count; model++) {
        const node = nodeOfCell[model];
        if (node >= 0) for (let k = result.modelGraph.neighbourStart[node]; k < result.modelGraph.neighbourStart[node + 1]; k++) graphList.push(modelOf[result.modelGraph.neighbourList[k]]);
        graphStart[model + 1] = graphList.length;
    }
    result.modelGraph = { neighbourStart: graphStart, neighbourList: Int32Array.from(graphList) };
    result.trade = { ...result.trade, from: typed(result.trade.from), to: typed(result.trade.to) };
    // Its roads across the cavern floors: a step along a tunnel is the tunnel's own (see floorRoads)
    result.routes = floorRoads(result.routes, band);
    if (result.oldRoads) result.oldRoads = floorRoads(result.oldRoads, band);
    for (const culture of result.cultures) culture.homelands = cellsOf(culture.homelands);
    for (const place of result.places) place.cell = cell(place.cell);
    for (const list of [result.realms, result.duchies, result.counties]) for (const unit of list) unit.seat = cell(unit.seat);
    for (const route of result.routes) route.cells = cellsOf(route.cells);
    for (const ruin of result.ruins ?? []) ruin.cell = cell(ruin.cell);
    for (const castle of result.abandonedCastles ?? []) castle.cell = cell(castle.cell);
    for (const road of result.oldRoads ?? []) road.cells = cellsOf(road.cells);
    for (const age of result.history ?? []) {
        for (let k = 0; k < age.places.length; k += 3) age.places[k] = cell(age.places[k]);
        age.castles = cellsOf(age.castles);
        age.seats = cellsOf(age.seats);
        age.realm = claimed(age.realm);
        age.culture = spread(age.culture, Int32Array, -1);
        age.roadFrom = typed(age.roadFrom);
        age.roadTo = typed(age.roadTo);
    }
    for (const list of result.events ?? []) {
        for (const entry of list) {
            for (const key of ["cell", "seat", "partnerSeat"]) if (key in entry) entry[key] = cell(entry[key]);
            for (const key of ["cells", "land", "partnerLand", "crownSeats"]) if (Array.isArray(entry[key])) entry[key] = cellsOf(entry[key]);
        }
    }
    result.cellCount = count;
    result.band = {
        events,
        mines: mines ? { own: mines.own, demand: mines.demand, worked: mines.worked } : null,
        people: mines?.people ?? Math.round(m.population.reduce((sum, n) => sum + n, 0)),
        openKm2: round(Array.from(band.cells.landKm2).reduce((sum, n) => sum + n, 0)),
        nodes: band.cells.count,
    };
    return result;
}

/**
 * A band's roads: the run's routes cut where a step goes along a tunnel (the tunnel is the way there,
 * drawn as the band's own), each piece across a cavern's floor or its dark water kept when it has
 * BAND.MIN_ROAD_CELLS cells or more. In the run's cells (nodes), before they are renumbered.
 */
function floorRoads(routes, band) {
    const count = band.cells.count;
    const keyOf = (a, b) => Math.min(a, b) * count + Math.max(a, b);
    const tunnels = new Set(band.tunnelEdges.map(({ a, b }) => keyOf(a, b)));
    const least = FILRODENSWMB.GENERATOR.BAND.MIN_ROAD_CELLS;
    const out = [];
    for (const route of routes ?? []) {
        let piece = [];
        const flush = () => {
            if (piece.length >= least) out.push({ ...route, cells: piece });
            piece = [];
        };
        route.cells.forEach((cell, k) => {
            if (k > 0 && tunnels.has(keyOf(route.cells[k - 1], cell))) flush();
            piece.push(cell);
        });
        flush();
    }
    return out;
}

function round(value, places = 1) {
    const f = ExactMath.pow(10, places);
    return Math.round(value * f) / f;
}
