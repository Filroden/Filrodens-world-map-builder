import { FILRODENSWMB } from "../../../config.js";
import { ROCK } from "./Geology.js";
import { PointBuckets } from "./PointBuckets.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Underground settlements on the Surface map (U-surface's case B): the Surface map's own model cells
 * where there is rock to live in, as the run's cells (see CellValues' ModelCells), for an
 * underground run of the cultures that live below (the layers prototype's rock cells, Y2b).
 *
 * - **Where:** a land cell is a node when its rock suits (ROCK_SUITS: limestone best, then the hard
 *   rocks, sedimentary barely, alluvium not) and it is hill country (its relief, highest less
 *   lowest land, ramps from RELIEF_FROM to RELIEF_FULL). Flat plains and the sea are not nodes.
 * - **Capacity:** from the rock, not the farmland: the cell's land × its suitability ×
 *   UNDER_DENSITY people a km² (the culture's own density scales it, as on the surface). Its town
 *   before the gate takes a little of its surface cell's food, set aside before the surface run.
 * - **Edges:** the model cells' own neighbours between nodes (the ways between holds run over the
 *   hills, gate to gate, as roads do); and each separate patch of rock country joined to the
 *   nearest other within BRIDGE_KM, by its two nearest cells (a journey over the surface between
 *   hill countries). Without these a people could never reach a patch beyond its homeland's.
 *
 * **The rock** is the Geology map's as shown (its paint over the rock made from the surface), each
 * custom rock type already read as the class it behaves like (see Generation.underground), one byte
 * a pixel in the Surface map's pixels.
 *
 * Pure: it runs in the generation worker beside the run.
 */

const C = () => FILRODENSWMB.GENERATOR.UNDERGROUND.ROCK_CELLS;

/**
 * @param {object} input - The run's payload (see GeneratorInput): width, height, kmPerPx, seaLevel,
 *     metresPerUnit, elevation, waterMask, moisture, temperature, modelOf and modelSites.
 * @param {{neighbourStart: Int32Array, neighbourList: Int32Array}} neighbours - The model cells' own neighbour rows.
 * @param {Uint8Array} rock - The rock raster, as built-in classes (see ROCK).
 * @returns {{cells: object, modelOf: Int32Array, nodeOf: Int32Array, suitability: Float64Array}}
 *     The rock cells (as the stages read cells), each node's model cell, each model cell's node (-1
 *     for none) and each node's suitability.
 */
export function buildRockCells(input, neighbours, rock) {
    const R = C();
    const models = input.modelSites.length / 2;
    const pixelKm2 = input.kmPerPx ** 2;
    const land = new Float64Array(models);
    const suit = new Float64Array(models);
    const hi = new Float64Array(models).fill(-Infinity);
    const lo = new Float64Array(models).fill(Infinity);
    const heightSum = new Float64Array(models);
    const wet = new Float64Array(models);
    const warm = new Float64Array(models);
    const { elevation, waterMask, moisture, temperature, modelOf, seaLevel, metresPerUnit } = input;
    for (let pixel = 0; pixel < elevation.length; pixel++) {
        if (waterMask[pixel] > 0 || elevation[pixel] < seaLevel) continue;
        const cell = modelOf[pixel];
        const m = (elevation[pixel] - seaLevel) * metresPerUnit;
        land[cell] += pixelKm2;
        suit[cell] += (R.ROCK_SUITS[rock[pixel]] ?? 0) * pixelKm2;
        if (m > hi[cell]) hi[cell] = m;
        if (m < lo[cell]) lo[cell] = m;
        heightSum[cell] += m * pixelKm2;
        wet[cell] += moisture[pixel] * pixelKm2;
        warm[cell] += temperature[pixel] * pixelKm2;
    }
    const nodeOf = new Int32Array(models).fill(-1);
    const nodeModel = [];
    const suitability = [];
    for (let cell = 0; cell < models; cell++) {
        if (!land[cell]) continue;
        const relief = hi[cell] - lo[cell];
        const hills = Math.min(1, Math.max(0, (relief - R.RELIEF_FROM) / (R.RELIEF_FULL - R.RELIEF_FROM)));
        const s = (suit[cell] / land[cell]) * hills;
        if (s < R.MIN_SUIT) continue;
        nodeOf[cell] = nodeModel.push(cell) - 1;
        suitability.push(s);
    }
    const count = nodeModel.length;
    const lists = Array.from({ length: count }, () => new Set());
    for (let node = 0; node < count; node++) {
        const cell = nodeModel[node];
        for (let slot = neighbours.neighbourStart[cell]; slot < neighbours.neighbourStart[cell + 1]; slot++) {
            const next = neighbours.neighbourList[slot];
            if (nodeOf[next] >= 0) lists[node].add(nodeOf[next]);
        }
    }
    const sites = input.modelSites;
    bridgePatches(lists, (node) => sites[2 * nodeModel[node]], (node) => sites[2 * nodeModel[node] + 1], R.BRIDGE_KM / input.kmPerPx);
    const start = new Int32Array(count + 1);
    const list = [];
    for (let node = 0; node < count; node++) {
        list.push(...lists[node]);
        start[node + 1] = list.length;
    }
    const f64 = () => new Float64Array(count);
    const cells = {
        count,
        kmPerPx: input.kmPerPx,
        x: f64(),
        y: f64(),
        kind: new Uint8Array(count),
        water: new Uint8Array(count),
        landKm2: f64(),
        temperature: f64(),
        moisture: f64(),
        heightM: f64(),
        reliefM: f64(),
        biome: new Uint8Array(count).fill(R.BEHAVES_AS),
        // As the surface's cells carry them (see CellValues); bare rock is neither covered nor raided
        cover: f64().fill(1),
        raiders: f64().fill(1),
        food: f64(),
        density: f64(),
        coastal: new Uint8Array(count),
        shelter: f64(),
        riverKm: f64(),
        navigable: new Uint8Array(count),
        mouthKm: f64(),
        landCost: f64().fill(R.LAND_COST),
        waterShare: f64(),
        neighbourStart: start,
        neighbourList: Int32Array.from(list),
    };
    for (let node = 0; node < count; node++) {
        const cell = nodeModel[node];
        cells.x[node] = sites[2 * cell];
        cells.y[node] = sites[2 * cell + 1];
        cells.landKm2[node] = land[cell];
        cells.temperature[node] = warm[cell] / land[cell];
        cells.moisture[node] = wet[cell] / land[cell];
        cells.heightM[node] = heightSum[cell] / land[cell];
        cells.reliefM[node] = Math.min(hi[cell] - lo[cell], 600);
        cells.density[node] = R.UNDER_DENSITY * suitability[node];
        cells.food[node] = cells.density[node] * land[cell];
    }
    return { cells, modelOf: Int32Array.from(nodeModel), nodeOf, suitability: Float64Array.from(suitability) };
}

/** True when a pixel's rock is one a hold can be cut into (for placing a gate). */
export function delvable(rock) {
    return rock === ROCK.limestone || rock === ROCK.metamorphic || rock === ROCK.granite || rock === ROCK.volcanic;
}

/**
 * Each underground place's gate (see Pipeline): the point of its model cell with rock to cut into
 * that lies furthest from every surface settlement, its cell scanned every GATE_STEP pixels (its
 * cell's site when no pixel there is delvable), and how far that is from the nearest one (pixels).
 * @param {object} input - The payload (width, height, modelOf).
 * @param {Uint8Array} rock
 * @param {{model: number, x: number, y: number}[]} places - Each place's model cell and its site.
 * @param {{x: number, y: number}[]} surface - The surface's settlements.
 * @returns {{x: number, y: number, clear: number}[]}
 */
export function gatePoints(input, rock, places, surface) {
    const step = FILRODENSWMB.GENERATOR.UNDERGROUND.GATE_STEP;
    const boxes = cellBoxes(input, new Set(places.map((place) => place.model)));
    const nearest = (x, y, towns = surface) => {
        let best = Infinity;
        for (const p of towns) best = Math.min(best, ExactMath.hypot(p.x - x, p.y - y));
        return best;
    };
    return places.map(({ model, x: sx, y: sy }) => {
        let best = { x: sx, y: sy, clear: nearest(sx, sy) };
        const box = boxes.get(model);
        if (!box) return best;
        const towns = townsNear(surface, box);
        let found = false;
        for (let y = box[1]; y <= box[3]; y += step) {
            for (let x = box[0]; x <= box[2]; x += step) {
                const pixel = y * input.width + x;
                if (input.modelOf[pixel] !== model || !delvable(rock[pixel])) continue;
                const clear = nearest(x, y, towns);
                if (!found || clear > best.clear) {
                    best = { x, y, clear };
                    found = true;
                }
            }
        }
        return best;
    });
}

/**
 * The surface's towns that can be the nearest to some point of a box ([x0, y0, x1, y1]): none
 * further from the box at its closest than the nearest town is at its furthest, so the nearest
 * distance at every point of the box is the same as over them all.
 */
function townsNear(surface, [x0, y0, x1, y1]) {
    let furthest = Infinity;
    const closest = surface.map((p) => {
        const dx = Math.max(x0 - p.x, 0, p.x - x1);
        const dy = Math.max(y0 - p.y, 0, p.y - y1);
        furthest = Math.min(furthest, ExactMath.hypot(Math.max(Math.abs(p.x - x0), Math.abs(p.x - x1)), Math.max(Math.abs(p.y - y0), Math.abs(p.y - y1))));
        return ExactMath.hypot(dx, dy);
    });
    return surface.filter((_, index) => closest[index] <= furthest);
}

/** The bounding boxes in pixels ([x0, y0, x1, y1]) of the model cells asked for. */
function cellBoxes({ width, height, modelOf }, wanted) {
    const boxes = new Map();
    for (const cell of wanted) boxes.set(cell, [width, height, -1, -1]);
    for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const box = boxes.get(modelOf[row + x]);
            if (!box) continue;
            if (x < box[0]) box[0] = x;
            if (y < box[1]) box[1] = y;
            if (x > box[2]) box[2] = x;
            if (y > box[3]) box[3] = y;
        }
    }
    return boxes;
}

/**
 * Joins each patch (connected group of nodes) to the nearest node of another patch, within
 * `limit` pixels, by an edge between the two nearest nodes; repeated until no two patches lie
 * within the limit, so chains of patches join up.
 */
function bridgePatches(lists, xOf, yOf, limit) {
    const count = lists.length;
    const xs = Float64Array.from({ length: count }, (_, k) => xOf(k));
    const ys = Float64Array.from({ length: count }, (_, k) => yOf(k));
    const buckets = new PointBuckets(xs, ys, limit / 4);
    for (;;) {
        const patch = new Int32Array(count).fill(-1);
        let patches = 0;
        for (let seed = 0; seed < count; seed++) {
            if (patch[seed] >= 0) continue;
            const stack = [seed];
            patch[seed] = patches;
            while (stack.length) {
                for (const next of lists[stack.pop()]) {
                    if (patch[next] >= 0) continue;
                    patch[next] = patches;
                    stack.push(next);
                }
            }
            patches++;
        }
        if (patches < 2) return;
        // Each patch's nearest node of any other patch, as a scan of every pair (a < b, in order,
        // keeping the first of equal distances) would find it: buckets visit only nodes in reach
        const best = Array.from({ length: patches }, () => ({ d: limit * limit, a: -1, b: -1 }));
        const better = (p, d, a, b) => d < best[p].d || (d === best[p].d && best[p].a >= 0 && (a < best[p].a || (a === best[p].a && b < best[p].b)));
        for (let a = 0; a < count; a++) {
            buckets.near(xs[a], ys[a], limit, (b, d) => {
                if (b <= a || patch[a] === patch[b] || d >= limit * limit) return;
                for (const p of [patch[a], patch[b]]) if (better(p, d, a, b)) best[p] = { d, a, b };
            });
        }
        let joined = 0;
        for (const { a, b } of best) {
            if (a < 0 || lists[a].has(b)) continue;
            lists[a].add(b);
            lists[b].add(a);
            joined++;
        }
        if (!joined) return;
    }
}
