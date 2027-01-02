import { FILRODENSWMB } from "../../../config.js";
import { MinHeap } from "../../../kernel/util/MinHeap.js";
import { MAX_LEVEL, clampLevel, levelFactors } from "./InfluenceLevels.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * An Underground map's model cells for its run (B3b, case A; the layers prototype's Y8 as Ken
 * signed it off at B3a), read from the map as B2b made it: its cavern records and mask, its floor
 * (the ruled and painted biomes, dark water by height; see UndergroundFloor) and its tunnels
 * (routes on its band's mesh). The result is in the form CellValues gives the Surface map's run
 * (ModelCells), so the stages after it run unchanged (see Pipeline).
 *
 * **Built apart, with a reason** (b3-plan.md §3): a band's ground is caverns and tunnels, not
 * terrain, so its cells are read from them, not from the heights, climate and rivers CellValues
 * reads. Everything after the cells is the Surface map's run.
 *
 * - **Rock is not a node.** A model cell of the band's mesh is a node when any of its pixels is
 *   open (a cavern's floor or water); the cell under each cavern's heart always is, so a cavern
 *   smaller than a cell is never lost.
 * - **Within a cavern** neighbouring open cells of the same cavern join; **between caverns** each
 *   tunnel is an edge from end to end, its length its drawn line's times the tunnel's cost over a
 *   floor's (TUNNEL_OVER_FLOOR). A tunnel ends at its cavern's heart, or on a wet cavern's dry
 *   shore nearest the far end (a landing). A flooded tunnel is no way on foot.
 * - **Water:** a cell mostly dark water is a water cell (a dark lake LAKE, the band's water SEA),
 *   so ports and lanes work on dark water; a drowned cavern is water too, never land.
 * - **Food, cover, travel and raiders** from the floor's biomes' numbers (each floor kind's
 *   `numbers`; see UndergroundBiomes.table), pixel by pixel: food PEAK_DENSITY × the world's
 *   density × farming per km² of dry floor (no climate below: the biome is the climate).
 * - **Influences** painted on the band (B3c; the Influences tool, as on the Surface map): its
 *   capacity values scale each dry pixel's food, its security values give each cell its strife
 *   scale and painted danger over its dry floor (CellValues' strifeScale and dangerThreat), read
 *   only for a kind that is painted, so an unpainted band's cells are exactly as before.
 * - **Height** reads as the rock over the cavern (its record's `rockM`), so a culture's height band
 *   is the depth of rock it likes; **temperature** is the band's heat by depth; **moisture** the
 *   seepage the cavern keeps.
 *
 * Read in one pass over the pixels into typed arrays; each cell's cavern is the one holding most of
 * its pixels, kept in four slots a cell.
 *
 * Pure: the map's arrays and records in, typed arrays out, so it runs on the main thread (it reads
 * the band's mesh) and its result goes to the worker with the run's payload.
 */

const SLOTS = 4;
const LAND = 0;
/** A floor kind's numbers where it has none (a world's own biome read before B3b): Bare floor's. */
const fallbackNumbers = () => FILRODENSWMB.UNDERGROUND.BIOMES.find((row) => row.key === FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME).numbers;

/**
 * A band's heat by its depth (its middle's), as a share: what its cells' temperature is, and what a
 * place's settlement map says of it (BandSettlementSource).
 * @param {{top: number, bottom: number}} band - In km below the datum.
 * @returns {number} 0 to 1.
 */
export function bandHeat(band) {
    const C = FILRODENSWMB.GENERATOR.BAND.CELLS;
    return Math.min(1, C.HEAT_AT_TOP + (C.HEAT_PER_KM * (band.top + band.bottom)) / 2);
}

export class BandCells {
    /**
     * A band's cells.
     * @param {object} spec
     * @param {{width: number, height: number, classes: Uint8Array, kinds: object[]}} spec.floor - The map's floor with its paint (UndergroundMap.floor).
     * @param {Int32Array} spec.mask - The cavern under each pixel, by its index, or -1 for rock.
     * @param {{id: string, x: number, y: number, kind: string, rockM: number, moisture?: number}[]} spec.nodes - The map's caverns as its network gives them (root px).
     * @param {{id: string, a: number, b: number, lengthKm: number, class: string, flooded: boolean}[]} spec.tunnels - Its tunnels, by cavern index.
     * @param {object} spec.mesh - The band's mesh (parentOf, cellRaster, sites, modelCount, modelDelaunay).
     * @param {{kmPerPx: number, zoom: number, originX: number, originY: number}} spec.frame
     * @param {{top: number, bottom: number}} spec.band - In km below the datum.
     * @param {number} [spec.density] - The world's density (Peoples and realms' World).
     * @param {{capacity: Int8Array|null, security: Int8Array|null}|null} [spec.influences] - The influences painted on the band, per pixel (Generation.influencePixels).
     * @returns {{cells: object, modelOf: Int32Array, nodeOf: Int32Array, cavernOf: Int32Array, heartOf: Int32Array, landing: Set<number>, tunnelEdges: object[], tunnelEnds: object[], pixelNode: Int32Array}}
     *     `cells` the run's (ModelCells), `modelOf` each node's model cell, `nodeOf` each model cell's
     *     node (or -1 in rock), `cavernOf` each node's cavern, `pixelNode` each pixel's node (-1 in rock).
     */
    static build({ floor, mask, nodes, tunnels, mesh, frame, band, density = 1, influences = null }) {
        const C = FILRODENSWMB.GENERATOR.BAND.CELLS;
        const fallback = fallbackNumbers();
        const { width, height, classes, kinds } = floor;
        // The frame's km a map pixel (Frame.of; a regional world's own, its root world's over its zoom)
        const kmPerPx = frame.kmPerPx;
        const pixelKm2 = kmPerPx * kmPerPx;
        const models = mesh.modelCount;
        const raster = mesh.cellRaster;
        const parentOf = mesh.parentOf;
        // Each floor kind's numbers and group, by its class
        const group = new Uint8Array(kinds.length); // 0 rock, 1 dry floor, 2 water
        const waterOf = new Uint8Array(kinds.length);
        const farm = new Float64Array(kinds.length);
        const cover = new Float64Array(kinds.length);
        const travel = new Float64Array(kinds.length);
        const raid = new Float64Array(kinds.length);
        kinds.forEach((kind, k) => {
            if (kind.group === "water") {
                group[k] = 2;
                waterOf[k] = C.WATER_KEYS[kind.key] ?? 2;
                return;
            }
            if (kind.group !== "floor") return;
            group[k] = 1;
            const n = kind.numbers ?? fallback;
            farm[k] = n.farming;
            cover[k] = n.cover;
            travel[k] = n.travel;
            raid[k] = n.raiders;
        });
        const peak = C.PEAK_DENSITY * density;

        // One pass: open, dry and wet pixels, food and the numbers' sums, the water's kind, the caverns
        const open = new Float64Array(models);
        const dry = new Float64Array(models);
        const lake = new Float64Array(models);
        const sea = new Float64Array(models);
        const food = new Float64Array(models);
        const sumCover = new Float64Array(models);
        const sumTravel = new Float64Array(models);
        const sumRaid = new Float64Array(models);
        const slotCavern = new Int32Array(models * SLOTS).fill(-1);
        const slotCount = new Int32Array(models * SLOTS);
        const size = width * height;
        // The influences painted, each kind only where it is painted and the right size
        const painted = (kind) => (influences?.[kind] instanceof Int8Array && influences[kind].length === size ? influences[kind] : null);
        const capacity = painted("capacity");
        const security = painted("security");
        const factors = capacity || security ? levelFactors() : null;
        const strife = security ? new Float64Array(models) : null;
        const threat = security ? new Float64Array(models) : null;
        for (let pixel = 0; pixel < size; pixel++) {
            const cls = classes[pixel];
            const g = group[cls];
            if (!g) continue;
            const cell = parentOf[raster[pixel]];
            open[cell]++;
            if (g === 1) {
                dry[cell]++;
                food[cell] += capacity ? farm[cls] * factors[clampLevel(capacity[pixel]) + MAX_LEVEL] : farm[cls];
                if (security) {
                    const level = clampLevel(security[pixel]);
                    strife[cell] += factors[MAX_LEVEL - level];
                    if (level < 0) threat[cell] += -level / MAX_LEVEL;
                }
                sumCover[cell] += cover[cls];
                sumTravel[cell] += travel[cls];
                sumRaid[cell] += raid[cls];
            } else if (waterOf[cls] === 1) lake[cell]++;
            else sea[cell]++;
            const cavern = mask[pixel];
            if (cavern < 0) continue;
            const base = cell * SLOTS;
            for (let s = 0; s < SLOTS; s++) {
                const held = slotCavern[base + s];
                if (held === cavern) {
                    slotCount[base + s]++;
                    break;
                }
                if (held < 0) {
                    slotCavern[base + s] = cavern;
                    slotCount[base + s] = 1;
                    break;
                }
            }
        }
        const cavernOfModel = new Int32Array(models).fill(-1);
        for (let cell = 0; cell < models; cell++) {
            let best = -1;
            let most = 0;
            for (let s = 0; s < SLOTS; s++) {
                const c = slotCavern[cell * SLOTS + s];
                const n = slotCount[cell * SLOTS + s];
                if (c >= 0 && (n > most || (n === most && c < best))) {
                    best = c;
                    most = n;
                }
            }
            cavernOfModel[cell] = best;
        }
        // Each cavern's heart cell, open whatever the floor's pixels give it
        const toMap = (x, y) => [(x - frame.originX) * frame.zoom, (y - frame.originY) * frame.zoom];
        const cellAtMap = (x, y) => {
            const px = Math.floor(x);
            const py = Math.floor(y);
            if (px < 0 || py < 0 || px >= width || py >= height) return -1;
            return parentOf[raster[py * width + px]];
        };
        const heartOf = new Int32Array(nodes.length).fill(-1);
        nodes.forEach((node, k) => {
            const [x, y] = toMap(node.x, node.y);
            const cell = cellAtMap(x, y);
            heartOf[k] = cell;
            if (cell < 0) return;
            if (!open[cell]) {
                // A cavern smaller than its cell: its floor counted as one pixel of bare floor (or water)
                open[cell] = 1;
                if (node.kind === "cavern") {
                    dry[cell] = 1;
                    food[cell] = fallback.farming;
                    sumCover[cell] = fallback.cover;
                    sumTravel[cell] = fallback.travel;
                    sumRaid[cell] = fallback.raiders;
                } else sea[cell] = 1;
            }
            if (cavernOfModel[cell] < 0) cavernOfModel[cell] = k;
        });

        // Nodes: the open cells, numbered compactly
        const nodeOf = new Int32Array(models).fill(-1);
        const modelOfList = [];
        for (let cell = 0; cell < models; cell++) if (open[cell] > 0) nodeOf[cell] = modelOfList.push(cell) - 1;
        const count = modelOfList.length;
        const modelOf = Int32Array.from(modelOfList);

        // Landings: a tunnel into a wet cavern comes out on its dry cell nearest the tunnel's far end
        const cellsOfCavern = new Map();
        for (let node = 0; node < count; node++) {
            const cavern = cavernOfModel[modelOf[node]];
            if (!cellsOfCavern.has(cavern)) cellsOfCavern.set(cavern, []);
            cellsOfCavern.get(cavern).push(modelOf[node]);
        }
        const wetCell = (cell) => (lake[cell] + sea[cell]) / open[cell] > C.WATER_SHARE;
        const landing = new Set();
        const endOf = (k, far) => {
            const heart = heartOf[k];
            if (heart < 0) return -1;
            if (!wetCell(heart)) return nodeOf[heart];
            const [fx, fy] = toMap(nodes[far].x, nodes[far].y);
            const nearest = (floor) => {
                let best = -1;
                let bestD = Infinity;
                for (const cell of cellsOfCavern.get(k) ?? [heart]) {
                    if (!floor(cell)) continue;
                    const d = (mesh.sites[2 * cell] - fx) ** 2 + (mesh.sites[2 * cell + 1] - fy) ** 2;
                    if (d < bestD || (d === bestD && cell < best)) {
                        bestD = d;
                        best = cell;
                    }
                }
                return best;
            };
            // A dark lake or sea with no dry floor at all is landed on at its shore nearest the far
            // end (B3c, Ken's tests: such tunnels were lost); a drowned cavern has none, and no
            // tunnel comes out there
            let best = nearest((cell) => dry[cell]);
            if (best < 0 && nodes[k].kind !== "drowned") best = nearest(() => true);
            if (best < 0) return -1;
            landing.add(best);
            return nodeOf[best];
        };
        const lists = Array.from({ length: count }, () => []);
        const link = (a, b) => {
            if (!lists[a].includes(b)) lists[a].push(b);
            if (!lists[b].includes(a)) lists[b].push(a);
        };
        for (let node = 0; node < count; node++) {
            const cell = modelOf[node];
            for (const next of mesh.modelDelaunay.neighbors(cell)) {
                const other = nodeOf[next];
                if (other >= 0 && other !== node && cavernOfModel[next] === cavernOfModel[cell]) link(node, other);
            }
        }
        const tunnelKm = new Map();
        const tunnelEdges = [];
        const tunnelEnds = [];
        for (const tunnel of tunnels) {
            if (tunnel.flooded || tunnel.a < 0 || tunnel.b < 0) continue;
            const a = endOf(tunnel.a, tunnel.b);
            const b = endOf(tunnel.b, tunnel.a);
            if (a < 0 || b < 0 || a === b) continue;
            link(a, b);
            const key = Math.min(a, b) * count + Math.max(a, b);
            const km = tunnel.lengthKm * C.TUNNEL_OVER_FLOOR;
            if (!tunnelKm.has(key) || km < tunnelKm.get(key)) tunnelKm.set(key, km);
            tunnelEnds.push({ id: tunnel.id, a, b, lengthKm: tunnel.lengthKm, class: tunnel.class });
        }
        for (const [key, km] of tunnelKm) tunnelEdges.push({ a: Math.floor(key / count), b: key % count, km });
        const neighbourStart = new Int32Array(count + 1);
        const flat = [];
        for (let node = 0; node < count; node++) {
            for (const next of lists[node].sort((p, q) => p - q)) flat.push(next);
            neighbourStart[node + 1] = flat.length;
        }

        // The cells' values
        const real = () => new Float64Array(count);
        const flag = () => new Uint8Array(count);
        const cells = {
            count,
            kmPerPx,
            x: real(),
            y: real(),
            kind: flag(),
            water: flag(),
            landKm2: real(),
            temperature: real().fill(Number.NaN),
            moisture: real().fill(Number.NaN),
            heightM: real().fill(Number.NaN),
            reliefM: real(),
            biome: flag(),
            cover: real().fill(1),
            raiders: real().fill(1),
            food: real(),
            density: real(),
            coastal: flag(),
            shelter: real(),
            riverKm: real(),
            navigable: flag(),
            mouthKm: real(),
            landCost: real().fill(1),
            waterShare: real(),
            shorePixel: new Int32Array(count).fill(-1),
            riverPixel: new Int32Array(count).fill(-1),
            neighbourStart,
            neighbourList: Int32Array.from(flat),
        };
        const heat = bandHeat(band);
        for (let node = 0; node < count; node++) {
            const cell = modelOf[node];
            cells.x[node] = mesh.sites[2 * cell];
            cells.y[node] = mesh.sites[2 * cell + 1];
            const wet = wetCell(cell) && !landing.has(cell);
            cells.waterShare[node] = (lake[cell] + sea[cell]) / open[cell];
            if (wet) {
                cells.kind[node] = lake[cell] > sea[cell] ? 1 : 2;
                cells.water[node] = 1;
                continue;
            }
            const cavern = nodes[cavernOfModel[cell]];
            const dryPx = Math.max(dry[cell], landing.has(cell) ? open[cell] * C.LANDING_SHARE : 0);
            const scale = dry[cell] ? dryPx / dry[cell] : 0;
            cells.kind[node] = LAND;
            cells.landKm2[node] = dryPx * pixelKm2;
            cells.temperature[node] = heat;
            cells.moisture[node] = cavern?.moisture ?? 0.5;
            cells.heightM[node] = cavern?.rockM ?? band.top * 1000;
            cells.reliefM[node] = C.RELIEF_M;
            cells.biome[node] = C.BEHAVES_AS;
            cells.food[node] = food[cell] * scale * peak * pixelKm2;
            cells.density[node] = cells.landKm2[node] ? cells.food[node] / cells.landKm2[node] : 0;
            if (dry[cell]) {
                cells.cover[node] = sumCover[cell] / dry[cell];
                cells.raiders[node] = sumRaid[cell] / dry[cell];
                cells.landCost[node] = sumTravel[cell] / dry[cell];
            } else cells.landCost[node] = fallback.travel;
        }
        // The security painted: each dry cell's mean strife factor and danger over its dry floor
        if (security) {
            cells.strifeScale = new Float64Array(count).fill(1);
            cells.dangerThreat = new Float64Array(count);
            for (let node = 0; node < count; node++) {
                const cell = modelOf[node];
                if (cells.water[node] || !dry[cell]) continue;
                cells.strifeScale[node] = strife[cell] / dry[cell];
                cells.dangerThreat[node] = threat[cell] / dry[cell];
            }
        }
        // Shores: a dry cell beside dark water
        for (let node = 0; node < count; node++) {
            if (cells.water[node]) continue;
            for (let slot = neighbourStart[node]; slot < neighbourStart[node + 1]; slot++) {
                if (cells.water[flat[slot]]) {
                    cells.coastal[node] = 1;
                    cells.shelter[node] = C.SHELTER;
                    break;
                }
            }
        }
        // Each open pixel's node (the payload's modelOf), -1 in rock
        const pixelNode = new Int32Array(size);
        for (let pixel = 0; pixel < size; pixel++) pixelNode[pixel] = group[classes[pixel]] ? nodeOf[parentOf[raster[pixel]]] : -1;
        return { cells, modelOf, nodeOf, cavernOf: Int32Array.from(modelOf, (cell) => cavernOfModel[cell]), heartOf, landing, tunnelEdges, tunnelEnds, pixelNode };
    }

    /**
     * The band mesh's model cells as the worker reads them for the rock a realm claims (see
     * claimRock): their sites and their Delaunay neighbours, flat.
     * @param {object} mesh - The band's mesh.
     * @returns {{count: number, sites: Float64Array, start: Int32Array, list: Int32Array}}
     */
    static modelGraph(mesh) {
        const count = mesh.modelCount;
        const start = new Int32Array(count + 1);
        const flat = [];
        for (let cell = 0; cell < count; cell++) {
            for (const next of mesh.modelDelaunay.neighbors(cell)) flat.push(next);
            start[cell + 1] = flat.length;
        }
        return { count, sites: Float64Array.from(mesh.sites.subarray(0, 2 * count)), start, list: Int32Array.from(flat) };
    }

    /**
     * Rock claimed by flood (Y2's claimRock; the subterranean plan's B3.1): each rock cell of the
     * band's mesh takes the realm (or duchy, or county) of the nearest open cell holding one within
     * ROCK_REACH_KM, across the model cells' neighbours. Open cells keep their own unit (or none).
     * @param {{count: number, sites: Float64Array, start: Int32Array, list: Int32Array}} graph - modelGraph's.
     * @param {Int32Array} modelOf - Each node's model cell.
     * @param {Int32Array} nodeOf - Each model cell's node, or -1 in rock.
     * @param {ArrayLike<number>} unitOfNode - Each node's unit, or -1.
     * @param {number} kmPerPx
     * @param {number} [reachKm]
     * @returns {Int32Array} Each model cell's unit, or -1.
     */
    static claimRock(graph, modelOf, nodeOf, unitOfNode, kmPerPx, reachKm = FILRODENSWMB.GENERATOR.BAND.ROCK_REACH_KM) {
        const { count, sites, start, list } = graph;
        const unitOf = new Int32Array(count).fill(-1);
        const dist = new Float64Array(count).fill(Infinity);
        const heap = new MinHeap(1024);
        for (let node = 0; node < modelOf.length; node++) {
            const cell = modelOf[node];
            unitOf[cell] = unitOfNode[node];
            if (unitOfNode[node] >= 0) {
                dist[cell] = 0;
                heap.push(0, cell);
            }
        }
        const reachPx = reachKm / kmPerPx;
        while (heap.size) {
            const cell = heap.pop();
            const d = heap.lastPriority;
            if (d > dist[cell]) continue;
            for (let slot = start[cell]; slot < start[cell + 1]; slot++) {
                const next = list[slot];
                if (nodeOf[next] >= 0) continue;
                const nd = d + ExactMath.hypot(sites[2 * next] - sites[2 * cell], sites[2 * next + 1] - sites[2 * cell + 1]);
                if (nd > reachPx || nd >= dist[next]) continue;
                dist[next] = nd;
                unitOf[next] = unitOf[cell];
                heap.push(nd, next);
            }
        }
        return unitOf;
    }

    /**
     * A pixel of a node's open floor nearest a point (its cell's site may lie in its rock): the
     * centre of the nearest such pixel in square rings out to OPEN_RINGS pixels, or null.
     * @param {Int32Array} pixelNode
     * @param {number} width
     * @param {number} node
     * @param {number} px
     * @param {number} py
     * @returns {{x: number, y: number}|null}
     */
    static openPixelNear(pixelNode, width, node, px, py) {
        const height = pixelNode.length / width;
        const [sx, sy] = [Math.floor(px), Math.floor(py)];
        const rings = FILRODENSWMB.GENERATOR.BAND.OPEN_RINGS;
        for (let r = 0; r <= rings; r++) {
            for (let dy = -r; dy <= r; dy++) {
                const edge = Math.abs(dy) === r;
                for (let dx = -r; dx <= r; dx += edge ? 1 : 2 * r || 1) {
                    const [x, y] = [sx + dx, sy + dy];
                    if (x >= 0 && y >= 0 && x < width && y < height && pixelNode[y * width + x] === node) return { x: x + 0.5, y: y + 0.5 };
                }
            }
        }
        return null;
    }
}
