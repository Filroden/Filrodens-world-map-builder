import { FILRODENSWMB } from "../../../config.js";
import { portCost, travelCost } from "./CellGraph.js";
import { SearchSpace, searchAll } from "./Search.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Cultures: where each people lives, how they mix, and how they meet.
 *
 * Each culture has a homeland (where it fits best, spaced from the others, unless one is given) and
 * spreads outwards over the travel graph, cheaply through land that suits it and slowly through
 * land that does not. The culture that arrives first holds a cell; others blend in by how much
 * later they arrive, over a width that depends on how open both cultures are, so open cultures mix
 * widely and a closed culture keeps sharp edges and keeps others out of its land. Each cell then
 * gets a population multiplier: how well the cultures living there fit it, times their density.
 *
 * With the single default culture (open 0.5, density 1, no habitat) every effect here is neutral:
 * it fits everywhere at 1, the multiplier is 1, barriers and hostility are 1 and affinity is 1. A
 * run with no cultures therefore gives exactly the model's culture-free output.
 */

/**
 * @typedef {object} Culture
 * @property {string} name
 * @property {string} nameBase - A name base of the name generator.
 * @property {number} openness - 0 closed to 1 open.
 * @property {number} density - Population multiplier.
 * @property {object} habitat - Soft ranges: the climate as temperature and moisture [lo, hi] (0 to
 *     1) and heightM [lo, hi] (metres), or as `zones` (each { temperature, moisture, heightM }, a
 *     list of such ranges per measure or null for none; the best zone counts); reliefM [lo, hi]
 *     (metres); coast and river affinity (-1 avoids to 1 seeks).
 * @property {number[]} [homelandCells] - Model cells it starts from (all at once), or none to
 *     place one automatically. (`homelandCell`, a single cell, is read as a list of one.)
 */

/**
 * @typedef {object} CultureData
 * @property {Culture[]} cultures
 * @property {Int32Array} shareStart - Each cell's shares are entries shareStart[c] to shareStart[c + 1].
 * @property {Int32Array} shareCulture
 * @property {Float64Array} shareValue - Largest first within a cell.
 * @property {Int32Array} dominant - The culture holding each land cell, or -1.
 * @property {Float64Array} popMult
 * @property {Int32Array[]} homelands - The homeland cells of each culture.
 * @property {{auto: boolean, offLand: number}[]} homelandNotes - Each culture's homelands: whether
 *     one was placed for it, and how many of those it was given lay off the land.
 */

/** The cultures a run uses: the given ones, or the single default culture. */
export function resolveCultures(list) {
    const fallback = FILRODENSWMB.GENERATOR.CULTURES.DEFAULT;
    const source = list?.length ? list : [fallback];
    return source.map((culture) => ({ ...fallback, ...culture, habitat: culture.habitat ?? {} }));
}

/** Soft band: 1 inside [lo, hi], easing to 0 over `soft` outside it; 1 with no range or value. */
function band(value, range, soft) {
    if (!range || Number.isNaN(value)) return 1;
    const [lo, hi] = range;
    let out = 0;
    if (value < lo) out = lo - value;
    else if (value > hi) out = value - hi;
    if (out <= 0) return 1;
    const t = Math.min(1, out / soft);
    return 1 - t * t * (3 - 2 * t);
}

/** Raises the fit where a sought feature is present, and lowers it (when sought) where it is missing. */
function affinityFactor(affinity, present) {
    if (!affinity) return 1;
    const { AFFINITY_RAISE, AFFINITY_LOWER } = FILRODENSWMB.GENERATOR.CULTURES;
    return present ? 1 + AFFINITY_RAISE * affinity : 1 - AFFINITY_LOWER * Math.max(0, affinity);
}

/** The best of an axis's soft bands at a value; 1 with no bands (no limit on that axis). */
function axisFit(value, bands, soft) {
    if (!bands) return 1;
    let best = 0;
    for (const range of bands) best = Math.max(best, band(value, range, soft));
    return best;
}

/**
 * How well a cell's climate suits a culture, 0 to 1. A culture with zones (its chosen biomes, or
 * zones set by hand; see CultureClimate) fits as well as its best zone, each zone's three measures
 * multiplied as single bands are; one with its older single bands, by those, exactly as before
 * zones existed; one with neither fits every climate.
 */
function climateFit(habitat, cells, cell, soft) {
    if (!habitat.zones) {
        return band(cells.temperature[cell], habitat.temperature, soft.temperature)
            * band(cells.moisture[cell], habitat.moisture, soft.moisture)
            * band(cells.heightM[cell], habitat.heightM, soft.heightM);
    }
    let best = 0;
    for (const zone of habitat.zones) {
        const fit = axisFit(cells.temperature[cell], zone.temperature, soft.temperature)
            * axisFit(cells.moisture[cell], zone.moisture, soft.moisture)
            * axisFit(cells.heightM[cell], zone.heightM, soft.heightM);
        best = Math.max(best, fit);
    }
    return best;
}

/** How well a land cell suits a culture, FIT_FLOOR to 1 (1 everywhere for a generalist). */
export function habitatFit(culture, cells, cell) {
    const { FIT_FLOOR, SOFT } = FILRODENSWMB.GENERATOR.CULTURES;
    const habitat = culture.habitat;
    let fit = climateFit(habitat, cells, cell, SOFT) * band(cells.reliefM[cell], habitat.reliefM, SOFT.reliefM);
    fit *= affinityFactor(habitat.coast, cells.coastal[cell] === 1);
    fit *= affinityFactor(habitat.river, cells.riverKm[cell] > 0);
    return Math.min(1, Math.max(FIT_FLOOR, fit));
}

/** Closedness of two cultures meeting: 0 for the same culture or two fully open ones, 1 when either is fully closed. */
export function closedness(cultures, a, b) {
    if (a === b || a < 0 || b < 0) return 0;
    return 1 - Math.sqrt(cultures[a].openness * cultures[b].openness);
}

/** Trade affinity of two culture mixes ([[culture, share], ...]): 1 for one identical culture. */
export function affinity(cultures, mixA, mixB) {
    const floor = FILRODENSWMB.GENERATOR.CULTURES.AFFINITY_FLOOR;
    let total = 0;
    for (const [a, shareA] of mixA) {
        for (const [b, shareB] of mixB) total += shareA * shareB * (a === b ? 1 : Math.max(floor, 1 - closedness(cultures, a, b)));
    }
    return total;
}

/** The shares of one cell as [[culture, share], ...]. */
export function sharesOf(data, cell) {
    const shares = [];
    for (let entry = data.shareStart[cell]; entry < data.shareStart[cell + 1]; entry++) shares.push([data.shareCulture[entry], data.shareValue[entry]]);
    return shares;
}

/**
 * The culture mix of a town: the people of the cells within `hops` steps (more for bigger places),
 * nearer cells counting more and open cultures drawn in from further (cities as melting pots).
 * @returns {[number, number][]} [[culture, share], ...] largest first.
 */
export function townMix(data, cells, cellPop, cell, hops) {
    const { URBAN_PULL, MIX_MIN_SHARE } = FILRODENSWMB.GENERATOR.CULTURES;
    const totals = new Map();
    const seen = new Set([cell]);
    let frontier = [cell];
    for (let ring = 0; ring <= hops; ring++) {
        const weight = 1 / (1 + ring);
        for (const at of frontier) {
            for (let entry = data.shareStart[at]; entry < data.shareStart[at + 1]; entry++) {
                const culture = data.shareCulture[entry];
                const pull = 1 + URBAN_PULL * data.cultures[culture].openness * (ring / Math.max(1, hops));
                totals.set(culture, (totals.get(culture) ?? 0) + (cellPop[at] || 1) * data.shareValue[entry] * weight * pull);
            }
        }
        frontier = nextRing(cells, frontier, seen);
    }
    const sum = [...totals.values()].reduce((total, value) => total + value, 0) || 1;
    const mix = [...totals.entries()].map(([culture, value]) => [culture, value / sum]).filter(([, share]) => share >= MIX_MIN_SHARE).sort(byShare);
    return mix.length ? mix : [[Math.max(0, data.dominant[cell]), 1]];
}

function nextRing(cells, frontier, seen) {
    const next = [];
    for (const at of frontier) {
        for (let slot = cells.neighbourStart[at]; slot < cells.neighbourStart[at + 1]; slot++) {
            const neighbour = cells.neighbourList[slot];
            if (seen.has(neighbour)) continue;
            seen.add(neighbour);
            next.push(neighbour);
        }
    }
    return next;
}

/** Largest share first; the lower culture index first on a tie. */
function byShare(a, b) {
    return b[1] - a[1] || a[0] - b[0];
}

/**
 * Stage 1b: spreads the cultures and works out each cell's shares.
 * @param {import("./CellGraph.js").CellGraph} graph
 * @param {Culture[]} cultures
 * @param {{invader?: number, scales?: Map<number, Float64Array>}} [options] - invader: the index of a
 *     culture invading in this age (see Pipeline's ages), which spreads at AGES.INVASION.SPREAD of
 *     the cost, taking land; scales: a culture's scale on its spreading cost per cell, by its index
 *     (a migrant or colonist finding others' land harder; see AgeEvents); below: an underground run
 *     (U-surface's case B), where a people living only below holds the rock before a people of
 *     both worlds (see belowStanding). A surface run passes none, so it is as it was.
 * @returns {CultureData}
 */
export function spreadCultures(graph, cultures, { invader = -1, scales = null, regions = null, below = false } = {}) {
    const cells = graph.cells;
    const base = graph.costs(travelCost(graph, { portKm: portCost(cells) }));
    const land = landCells(cells);
    const fits = cultures.map((culture) => fitTable(culture, cells, land));
    const meanFits = fits.map((fit) => meanFit(fit, cells, land));
    const placed = placeHomelands(graph, cultures, fits, land, base);
    const homelands = placed.map((entry) => entry.cells);
    const homelandNotes = placed.map(({ auto, offLand }) => ({ auto, offLand }));
    // The spread starts from the homelands and the seeds in the map's regions; the seeds are not
    // homelands the run reports (the region, not a point, is what the user chose)
    const starts = [...homelands];
    const held = regionCultures(cultures, cells, fits, land, starts, regions);
    const scaleOf = (index) => combinedScale(scales?.get(index) ?? null, held?.scales.get(index) ?? null);
    const standing = below ? belowStanding(cultures) : null;
    const advantageOf = (index) => (index === invader ? FILRODENSWMB.GENERATOR.AGES.INVASION.SPREAD : 1) * (standing?.spread[index] ?? 1);
    const distances = cultures.map((_, index) => spreadCost(graph, base, fits[index], meanFits[index], starts[index], advantageOf(index), scaleOf(index)));
    return { cultures, homelands, homelandNotes, ...shareCells(cells, cultures, fits, distances, land, held?.given ?? null, standing?.weight ?? null) };
}

/**
 * A people's standing below ground (U-surface's case B): where peoples living only below meet
 * peoples of both worlds, the first spread at BELOW.SPREAD of the cost (as an invader does) and the
 * second blend into every cell at BELOW.BOTH_SHARE of their weight. Above ground the both people's
 * homeland is the surface; below it is the newcomer. Null where only one kind lives below, so
 * nothing changes.
 * @returns {{spread: number[], weight: number[]}|null}
 */
function belowStanding(cultures) {
    const { SPREAD, BOTH_SHARE } = FILRODENSWMB.GENERATOR.UNDERGROUND.BELOW;
    const mixed = cultures.some((culture) => culture.dwelling === "both") && cultures.some((culture) => culture.dwelling === "underground");
    if (!mixed) return null;
    return {
        spread: cultures.map((culture) => (culture.dwelling === "underground" ? SPREAD : 1)),
        weight: cultures.map((culture) => (culture.dwelling === "both" ? BOTH_SHARE : 1)),
    };
}

/**
 * The cultures the map's own regions are given (UC phase 2; see RunSources.userRegions), as the
 * spread reads them, for the present age only. `regions` lists them outer first (realms, then
 * duchies, then counties), each its model cells and its cultures by index in `cultures`, in the
 * user's order (the first the ruling one), with whole shares (percent) or none.
 *
 * - **A seed:** each chosen culture gains one homeland in the region: the region's land cell it
 *   fits best (a whole region as a homeland swamped its neighbours; see the UC handoff, §3.4).
 *   `starts` (each culture's starting cells) is added to in place.
 * - **The border cost:** any other culture spreading into the region pays its step cost times
 *   1 + REGION_BORDER x the least closedness between it and the region's cultures, so a closed
 *   people keeps others out of its land more than an open one. Nested regions multiply.
 * - **Given shares:** the region's land cells take them outright after the spread; a rest the
 *   shares leave (Unassigned) is filled by the cell's own spread, scaled to it. An inner region's
 *   shares win over an outer one's. Cultures without shares are left to the spread.
 *
 * Returns null when no region has a culture.
 * @returns {{scales: Map<number, Float64Array>, given: Map<number, [number, number][]>}|null}
 */
function regionCultures(cultures, cells, fits, land, starts, regions) {
    if (!Array.isArray(regions) || !regions.length) return null;
    const K = FILRODENSWMB.GENERATOR.CULTURES.REGION_BORDER;
    const isLand = new Uint8Array(cells.count);
    for (const cell of land) isLand[cell] = 1;
    const scales = new Map();
    const given = new Map();
    let any = false;
    for (const region of regions) {
        const inside = (region.cells ?? []).filter((cell) => Number.isInteger(cell) && cell >= 0 && cell < cells.count && isLand[cell]);
        const chosen = (region.cultures ?? []).filter((entry) => Number.isInteger(entry?.index) && entry.index >= 0 && entry.index < cultures.length);
        if (!inside.length || !chosen.length) continue;
        any = true;
        const indexes = chosen.map((entry) => entry.index);
        for (const index of indexes) {
            const seed = inside.reduce((best, cell) => (fits[index][cell] > fits[index][best] ? cell : best), inside[0]);
            if (!starts[index].includes(seed)) starts[index] = Int32Array.from([...starts[index], seed]);
        }
        cultures.forEach((_, other) => {
            if (indexes.includes(other)) return;
            const shut = Math.min(...indexes.map((index) => closedness(cultures, other, index)));
            if (!(shut > 0)) return;
            let scale = scales.get(other);
            if (!scale) scales.set(other, (scale = new Float64Array(cells.count).fill(1)));
            for (const cell of inside) scale[cell] *= 1 + K * shut;
        });
        if (chosen.every((entry) => Number.isFinite(entry.share))) {
            const shares = chosen.map((entry) => [entry.index, Math.max(0, entry.share) / 100]).filter(([, share]) => share > 0);
            const total = shares.reduce((sum, [, share]) => sum + share, 0);
            if (total > 0) {
                const fixed = total > 1 ? shares.map(([index, share]) => [index, share / total]) : shares;
                for (const cell of inside) given.set(cell, fixed);
            }
        }
    }
    return any ? { scales, given } : null;
}

/** Two per-cell cost scales as one (either may be null). */
function combinedScale(a, b) {
    if (!a) return b;
    if (!b) return a;
    return Float64Array.from(a, (value, cell) => value * b[cell]);
}

/**
 * A cell's shares with a region's given shares set outright (see regionCultures): each given
 * culture at its share, and the rest the given shares leave (Unassigned) filled by the cell's own
 * spread, scaled to it, so a given culture the spread also brings gains that part too.
 */
function withGiven(spread, fixed) {
    const rest = Math.max(0, 1 - fixed.reduce((sum, [, share]) => sum + share, 0));
    const total = new Map(fixed);
    if (rest > 1e-9) for (const [index, share] of spread) total.set(index, (total.get(index) ?? 0) + rest * share);
    return [...total].filter(([, share]) => share > 0).sort(byShare);
}

function landCells(cells) {
    const land = [];
    for (let cell = 0; cell < cells.count; cell++) if (!cells.water[cell] && cells.landKm2[cell] > 0) land.push(cell);
    return land;
}

/** A culture's fit per cell (water 1: anyone can sail). */
function fitTable(culture, cells, land) {
    const fit = new Float64Array(cells.count).fill(1);
    for (const cell of land) fit[cell] = habitatFit(culture, cells, cell);
    return fit;
}

function meanFit(fit, cells, land) {
    let weighted = 0;
    let area = 0;
    for (const cell of land) {
        weighted += fit[cell] * cells.landKm2[cell];
        area += cells.landKm2[cell];
    }
    return area ? weighted / area : 1;
}

/**
 * Each culture's homelands: the given land cells (several start it at once), or, with none on
 * land, one placed where the culture fits best (see #placeAuto).
 *
 * Placing homelands one culture at a time in list order let the first cultures take the best land
 * and leave a later one whatever was left: often a strip on the map's edge, or ground it barely
 * fits, from which it could not spread against its neighbours. So with several cultures:
 * - given homelands are claimed first, since they are fixed;
 * - cultures that fit the least of the world (the narrowest habitats) are placed next, so a
 *   mountain or desert people is seated in its niche before a people that could live anywhere;
 * - homelands keep HOMELAND_EDGE_KM from the map's edges where they can, since a people seated on
 *   the edge has half the room to grow;
 * - beyond the spacing every homeland keeps from the others, a place is favoured the further it
 *   is from them (up to twice the spacing), so homelands spread out rather than packing along the
 *   edge of each other's spacing;
 * - the spacing shrinks on a world with little land for its cultures (see homelandSpacing), so
 *   each culture still finds free ground;
 * - when no free ground is left at all, the culture takes its best place regardless.
 * A single culture (the default one, or one of the map's own) is placed as it always was, so a run
 * with no cultures gives exactly the model's culture-free output.
 */
function placeHomelands(graph, cultures, fits, land, base) {
    const isLand = new Uint8Array(graph.count);
    for (const cell of land) isLand[cell] = 1;
    const onLand = (cell) => Number.isInteger(cell) && cell >= 0 && cell < graph.count && isLand[cell] === 1;
    const asked = cultures.map((culture) => givenHomelands(culture));
    const given = asked.map((cells) => [...new Set(cells.filter(onLand))]);
    const results = cultures.map((_, index) => ({ cells: Int32Array.from(given[index]), auto: given[index].length === 0, offLand: asked[index].filter((cell) => !onLand(cell)).length }));

    const autos = results.map((result, index) => (result.auto ? index : -1)).filter((index) => index >= 0);
    if (!autos.length) return results;
    const spacing = homelandSpacing(graph.cells, land, autos.length);
    const taken = new Uint8Array(graph.count);
    const space = new SearchSpace(graph);
    const claim = (cells) => space.run(cells, base, { limit: spacing, visit: (reached) => (taken[reached] = 1) });
    for (const cells of given) if (cells.length) claim(cells);

    if (cultures.length === 1) {
        const cell = bestHomeland(graph.cells, fits[0], land, taken);
        results[0].cells = Int32Array.of(cell);
        return results;
    }
    const nearEdge = edgeBand(graph.cells, land);
    const meanFits = fits.map((fit) => meanFit(fit, graph.cells, land));
    // Narrowest habitats first; equal ones in list order, so the result never depends on sorting
    const order = [...autos].sort((a, b) => meanFits[a] - meanFits[b] || a - b);
    const placed = given.flat();
    for (const index of order) {
        const distance = placed.length ? searchAll(graph, placed, base).best : null;
        const cell = placeAuto(graph.cells, fits[index], land, { taken, nearEdge, distance, spacing });
        results[index].cells = Int32Array.of(cell);
        placed.push(cell);
        claim([cell]);
    }
    return results;
}

/**
 * The spacing between automatic homelands: HOMELAND_SPACING_KM, or less on a world whose land
 * would not otherwise hold them all (about HOMELAND_SHARE of the side of each culture's even share
 * of the land).
 */
function homelandSpacing(cells, land, count) {
    const { HOMELAND_SPACING_KM, HOMELAND_SHARE } = FILRODENSWMB.GENERATOR.CULTURES;
    let area = 0;
    for (const cell of land) area += cells.landKm2[cell];
    return Math.min(HOMELAND_SPACING_KM, HOMELAND_SHARE * Math.sqrt(area / Math.max(1, count)));
}

/** Land cells within HOMELAND_EDGE_KM of the map's edge (the model sites' bounds). */
function edgeBand(cells, land) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let cell = 0; cell < cells.count; cell++) {
        minX = Math.min(minX, cells.x[cell]);
        maxX = Math.max(maxX, cells.x[cell]);
        minY = Math.min(minY, cells.y[cell]);
        maxY = Math.max(maxY, cells.y[cell]);
    }
    const margin = FILRODENSWMB.GENERATOR.CULTURES.HOMELAND_EDGE_KM / cells.kmPerPx;
    const band = new Uint8Array(cells.count);
    for (const cell of land) {
        const x = cells.x[cell];
        const y = cells.y[cell];
        if (x - minX < margin || maxX - x < margin || y - minY < margin || maxY - y < margin) band[cell] = 1;
    }
    return band;
}

/**
 * An automatic homeland: the free land cell with the best fit x food x room, where room grows
 * from a half at the spacing to 1 at twice the spacing from the homelands already placed. Free
 * means outside the others' spacing and, while any such cell is left, off the edge band; with no
 * free land at all, the best cell anywhere.
 */
function placeAuto(cells, fit, land, { taken, nearEdge, distance, spacing }) {
    const score = (cell) => {
        const room = distance ? Math.min(1, 0.5 + (0.5 * Math.max(0, distance[cell] - spacing)) / spacing) : 1;
        return fit[cell] * (cells.density[cell] + 1) * room;
    };
    const best = (allowed) => {
        let chosen = -1;
        let top = -Infinity;
        for (const cell of land) {
            if (!allowed(cell)) continue;
            const value = score(cell);
            if (value > top) {
                top = value;
                chosen = cell;
            }
        }
        return chosen;
    };
    const inland = best((cell) => !taken[cell] && !nearEdge[cell]);
    if (inland >= 0) return inland;
    const free = best((cell) => !taken[cell]);
    return free >= 0 ? free : best(() => true);
}

/** The homeland cells a culture was given (a list, or the single cell of older settings). */
function givenHomelands(culture) {
    if (Array.isArray(culture.homelandCells)) return culture.homelandCells;
    return Number.isInteger(culture.homelandCell) ? [culture.homelandCell] : [];
}

function bestHomeland(cells, fit, land, taken) {
    let best = -Infinity;
    let chosen = -1;
    for (const cell of land) {
        if (taken[cell]) continue;
        const score = fit[cell] * (cells.density[cell] + 1);
        if (score > best) {
            best = score;
            chosen = cell;
        }
    }
    return chosen >= 0 ? chosen : land[0];
}

/** A culture's arrival cost at every cell, spreading from all its homelands at once. */
function spreadCost(graph, base, fit, mean, homelands, advantage = 1, scale = null) {
    const { FIT_COST, SPECIALIST_BONUS } = FILRODENSWMB.GENERATOR.CULTURES;
    const bonus = (1 - SPECIALIST_BONUS * (1 - mean)) * advantage;
    const cost = graph.costs((edge) => base[edge] * (1 + FIT_COST * (1 - 0.5 * (fit[graph.edgeA[edge]] + fit[graph.edgeB[edge]]))) * bonus * (scale ? 0.5 * (scale[graph.edgeA[edge]] + scale[graph.edgeB[edge]]) : 1));
    return searchAll(graph, Array.from(homelands), cost).best;
}

/** Shares, dominant culture and population multiplier of every land cell. */
function shareCells(cells, cultures, fits, distances, land, given = null, weights = null) {
    const start = new Int32Array(cells.count + 1);
    const cultureList = [];
    const valueList = [];
    const dominant = new Int32Array(cells.count).fill(-1);
    const popMult = new Float64Array(cells.count).fill(1);
    const isLand = new Uint8Array(cells.count);
    for (const cell of land) isLand[cell] = 1;
    for (let cell = 0; cell < cells.count; cell++) {
        if (isLand[cell]) {
            const spread = cellShares(cultures, fits, distances, cell, weights);
            const fixed = given?.get(cell);
            const shares = fixed ? withGiven(spread, fixed) : spread;
            for (const [culture, share] of shares) {
                cultureList.push(culture);
                valueList.push(share);
            }
            dominant[cell] = shares[0][0];
            popMult[cell] = populationMultiplier(cultures, fits, shares, cell);
        }
        start[cell + 1] = cultureList.length;
    }
    return { shareStart: start, shareCulture: Int32Array.from(cultureList), shareValue: Float64Array.from(valueList), dominant, popMult };
}

/**
 * One land cell's shares: the first to arrive holds it, the others blend in by how late they come,
 * each weighted by its standing there (`standings`; none for a surface run).
 */
function cellShares(cultures, fits, distances, cell, standings = null) {
    const { BLEND_KM, MIN_SHARE } = FILRODENSWMB.GENERATOR.CULTURES;
    let holder = 0;
    let first = Infinity;
    distances.forEach((distance, index) => {
        if (distance[cell] < first) {
            first = distance[cell];
            holder = index;
        }
    });
    const weights = cultures.map((culture, index) => {
        const standing = standings ? standings[index] : 1;
        if (index === holder) return fits[index][cell] * standing;
        const width = BLEND_KM * culture.openness * cultures[holder].openness;
        if (width <= 0 || !Number.isFinite(distances[index][cell])) return 0;
        return fits[index][cell] * standing * ExactMath.exp(-(distances[index][cell] - first) / width);
    });
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const kept = weights.map((weight, index) => [index, weight / total]).filter(([index, share]) => share >= MIN_SHARE || index === holder);
    const keptTotal = kept.reduce((sum, [, share]) => sum + share, 0);
    return kept.map(([index, share]) => [index, share / keptTotal]).sort(byShare);
}

function populationMultiplier(cultures, fits, shares, cell) {
    const floor = FILRODENSWMB.GENERATOR.CULTURES.POP_FLOOR;
    return shares.reduce((sum, [index, share]) => sum + share * (floor + (1 - floor) * fits[index][cell]) * (cultures[index].density ?? 1), 0);
}
