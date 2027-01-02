import { ThematicSource } from "../thematic/ThematicData.js";
import { bandTravelGraph } from "../travel/TravelGraph.js";
import { coarseGrid } from "../travel/TravelGrid.js";
import { UndergroundReading } from "./UndergroundReading.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * What Explore and the Influences tool read of an Underground map that the Surface map works out
 * from its terrain (B3c), registered on the Underground map's kind (UndergroundKind's `travel` and
 * `capacity`), so the tools stay one each (decision 64):
 * - its travel network (TravelNetwork's), from its band's cells (bandTravelGraph) on its mesh's
 *   model cells, with those cells as its travel cells (TravelGrid's coarseGrid);
 * - the food its floor feeds without a run (InfluenceView's base layer), from the same cells.
 *
 * **Built apart, with a reason** (b3-plan.md §3): a band's ground is caverns and tunnels, read by
 * BandCells, not terrain; both are worked out here on the main thread (a band's cells take a tenth
 * of a second), where the Surface map's are worked out in the generation worker.
 *
 * Each is kept per band until the band changes (its `stamp`, raised by every change to its caverns,
 * floor and run, and its tunnels' count).
 */

/** Per band: its network and capacity, with what they were worked out from. */
const kept = new WeakMap();

/** The band in view with its mesh and records ready, or null. */
function bandOf(app) {
    const map = app.undergroundShown ?? null;
    return map?.exists && map.mask && map.meshSession?.mesh ? map : null;
}

/** What a band's figures are worked out from: its changes, its tunnels and its mesh. */
const keyOf = (map) => `${map.stamp}:${map.routes?.length ?? 0}:${map.meshSession.mesh.modelCount}`;

function entryOf(map) {
    const key = keyOf(map);
    let entry = kept.get(map);
    if (entry?.key !== key || entry.mesh !== map.meshSession.mesh) {
        entry = { key, mesh: map.meshSession.mesh, network: null, capacity: null };
        kept.set(map, entry);
    }
    return entry;
}

/**
 * A band's tunnels by the model cells their travel edge joins (the shortest where two join the
 * same cells), and the course of one as the canvas draws it, so a journey's way is drawn along the
 * tunnel rather than straight across the rock (Ken's B3c tests).
 * @returns {(a: number, b: number) => {x: number, y: number}[]|null} The course from a to b, or null for a step that is no tunnel.
 */
function courseFinder(map, built) {
    const tunnelOf = new Map();
    for (const end of built.tunnelEnds) {
        const [a, b] = [built.modelOf[end.a], built.modelOf[end.b]];
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!tunnelOf.has(key) || end.lengthKm < tunnelOf.get(key).lengthKm) tunnelOf.set(key, end);
    }
    return (a, b) => {
        const end = tunnelOf.get(a < b ? `${a}:${b}` : `${b}:${a}`);
        if (!end) return null;
        const points = UndergroundReading.courses(map).find((course) => course.tunnel.id === end.id)?.points ?? [];
        if (points.length < 2) return null;
        // From a's end: the course as drawn may run either way
        const startsAtA = built.modelOf[end.a] === a;
        const [first, last] = [points[0], points.at(-1)];
        const ax = built.cells.x[end.a];
        const ay = built.cells.y[end.a];
        const nearFirst = ExactMath.hypot(first.x - ax, first.y - ay) <= ExactMath.hypot(last.x - ax, last.y - ay);
        return nearFirst === startsAtA ? points : [...points].reverse();
    };
}

export class BandExplore {
    /**
     * The band in view's travel network, with its travel cells (`grid`), built on first asking.
     * @param {object} app
     * @returns {object|null} Null off a band or before its caverns are made.
     */
    static network(app) {
        const map = bandOf(app);
        if (!map) return null;
        const entry = entryOf(map);
        if (!entry.network) {
            const mesh = map.meshSession.mesh;
            const built = map.bandCells(1, { influences: false });
            entry.network = Object.assign(bandTravelGraph(built, mesh), { grid: coarseGrid(mesh), courseOf: courseFinder(map, built) });
        }
        return entry.network;
    }

    /**
     * The food the band in view's floor feeds without a run (as LandCapacity's on the Surface map),
     * as a thematic source on its mesh, before any influence painted on it.
     * @param {object} app
     * @param {number} density - The world's density (Peoples and realms' World).
     * @returns {ThematicSource|null}
     */
    static capacity(app, density = 1) {
        const map = bandOf(app);
        if (!map) return null;
        const entry = entryOf(map);
        if (entry.capacity?.density !== density) {
            const mesh = map.meshSession.mesh;
            const built = map.bandCells(density, { influences: false });
            const count = mesh.modelCount;
            const capacity = new Float32Array(count);
            const landArea = new Float32Array(count);
            const water = new Uint8Array(count);
            built.modelOf.forEach((cell, node) => {
                capacity[cell] = built.cells.food[node];
                landArea[cell] = built.cells.landKm2[node];
                water[cell] = built.cells.water[node];
            });
            entry.capacity = { density, source: ThematicSource.ofArrays({ capacity, landArea, water }, mesh) };
        }
        return entry.capacity.source;
    }
}
