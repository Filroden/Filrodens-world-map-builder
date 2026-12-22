// Regional maps cut from a map on the display mesh, and the exporters that read regions from it.
import "./foundry-stubs.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { MeshSession } from "../../src/studios/world/mesh/MeshSession.js";
import { decodeOwners } from "../../src/studios/world/mesh/OwnerLayer.js";
import { extractRegionalVectors } from "../../src/studios/world/mesh/RegionalMesh.js";
import { UNCLAIMED } from "../../src/studios/world/mesh/Schema.js";
import { cellsAlongPolyline } from "../../src/studios/world/mesh/RoutePath.js";
import { FIXTURES, P0_SKIP, isContiguous, loadP0, readJson } from "./helpers.mjs";

const CROP = { x: 500, y: 300, width: 400, height: 300 };
const ZOOM = 2;
const MAX_COVERAGE_GAP = 0.02;

let opened = null;
async function openV3() {
    opened ??= await MeshSession.open(readJson(join(FIXTURES, "v3-vectors.json")), { buffers: loadP0().buffers });
    return opened;
}

async function extract() {
    const { session, mapData } = await openV3();
    const childMapData = { mapWidth: CROP.width * ZOOM, mapHeight: CROP.height * ZOOM, seed: "P0JBVA-child", params: { latTop: 40, latBottom: 20 }, world: { zoom: ZOOM, areaFactor: 15 } };
    const result = extractRegionalVectors({ session, layerSets: mapData.layerSets, routes: mapData.mapRoutes, pins: [], childMapData, crop: CROP, zoom: ZOOM });
    return { ...result, session, mapData };
}

test("a regional map's cells take the owner of the parent cell under their site", { skip: P0_SKIP }, async () => {
    const { fields, owners, mesh, session } = await extract();
    assert.equal(fields.vectorSchemaVersion, 4);
    assert.equal(fields.mesh.cells, mesh.cellCount);
    for (const level of fields.layerSets.flatMap((set) => set.levels)) {
        const child = decodeOwners(owners[level.id]);
        assert.equal(child.length, mesh.cellCount);
        for (let cell = 0; cell < mesh.cellCount; cell += 97) {
            const parentOwner = session.ownerAt(level.id, mesh.siteX(cell) / ZOOM + CROP.x, mesh.siteY(cell) / ZOOM + CROP.y);
            const kept = level.regions.some((region) => region.key === parentOwner);
            assert.equal(child[cell], kept ? parentOwner : UNCLAIMED);
        }
    }
});

test("a region crossing the crop's edge keeps the part inside; regions outside are dropped", { skip: P0_SKIP }, async () => {
    const { fields, owners, session, mapData } = await extract();
    for (const level of mapData.layerSets.flatMap((set) => set.levels)) {
        const carried = fields.layerSets.flatMap((set) => set.levels).find((candidate) => candidate.id === level.id);
        for (const region of level.regions) {
            const box = session.regionBounds(level.id, region.key);
            const crossesEdge = box.minX < CROP.x && box.maxX > CROP.x && box.minY < CROP.y + CROP.height && box.maxY > CROP.y;
            const inChild = carried && decodeOwners(owners[level.id]).includes(region.key);
            if (crossesEdge && inChild) assert.ok(carried.regions.some((candidate) => candidate.id === region.id), `${region.name} survives`);
            if (!inChild) assert.ok(!carried?.regions.some((candidate) => candidate.id === region.id), `${region.name} is dropped`);
        }
    }
    assert.ok(fields.layerSets.length > 0, "at least one region reaches into the crop");
});

test("routes are re-traced on the regional mesh as contiguous legs", { skip: P0_SKIP }, async () => {
    const { fields, mesh } = await extract();
    for (const route of fields.mapRoutes) {
        assert.equal(route.legs.length, route.waypoints.length - 1);
        route.legs.forEach((leg, k) => {
            assert.equal(leg[0], route.waypoints[k]);
            assert.equal(leg.at(-1), route.waypoints[k + 1]);
            assert.ok(isContiguous(mesh, leg), `${route.name} leg ${k}`);
        });
    }
});

// ------------------------------------------------------------------ exporters

/** A Foundry square grid as far as GridDataExporter uses it. */
class SquareGridStub {
    constructor({ size }) {
        this.size = size;
    }

    getOffsetRange({ x, y, width, height }) {
        return [Math.floor(y / this.size), Math.floor(x / this.size), Math.ceil((y + height) / this.size), Math.ceil((x + width) / this.size)];
    }

    getVertices({ i, j }) {
        const [x, y, s] = [j * this.size, i * this.size, this.size];
        return [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
    }
}

async function exporterApp() {
    globalThis.foundry.grid = { SquareGrid: SquareGridStub };
    const { setupApp } = await import("../support/pipeline-setup.mjs");
    const v3 = readJson(join(FIXTURES, "v3-vectors.json"));
    const app = setupApp(v3);
    const { buffers } = loadP0();
    app.currentElevationData = buffers.elevation;
    app.currentMoistureData = new Float32Array(buffers.elevation.length).fill(0.5);
    app.currentTemperatureData = new Float32Array(buffers.elevation.length).fill(0.5);
    app.currentBiomeOverrides = new Uint8Array(buffers.elevation.length);
    app.bufferWaterMask = buffers.waterMask;
    app.uiState.gridType = "square";
    app.uiState.gridSize = 100;
    app.mapRoutes = [];
    return { app, v3 };
}

/**
 * The v3 fixture's region polygons in the form the grid exporter tests cells against (see
 * GridDataExporter.build's `regions`): a pixel is in a region when it lies inside the polygon's
 * raw points, as the exporter tested regions before they moved onto the display mesh.
 */
async function polygonRegions(regionLayers) {
    const { GridAggregator } = await import("../../src/studios/world/generation/GridAggregator.js");
    return regionLayers.flatMap((layer) =>
        layer.regions.map((region) => ({
            id: region.id,
            name: region.name,
            visibility: layer.visibility === "gm" ? "gm" : region.visibility || "all",
            layer: { id: layer.id, name: layer.name },
            contains: (px, py) => GridAggregator.pointInPolygon(px, py, region.points),
            bounds: GridAggregator.getPolygonPixelBounds(region.points),
        })),
    );
}

test("grid data: region coverage from the cell raster matches the polygon test within 2%", { skip: P0_SKIP }, async () => {
    const { GridDataExporter } = await import("../../src/studios/world/app/GridDataExporter.js");
    const { app, v3 } = await exporterApp();
    const polygons = GridDataExporter.build(app, { regions: await polygonRegions(v3.regionLayers) });

    const { session, mapData } = await openV3();
    Object.assign(app, { meshSession: session, mapRoutes: mapData.mapRoutes });
    const mesh = GridDataExporter.build(app);

    // Where two polygons of a layer overlap, both used to claim the pixels; on the mesh the later
    // region owns them (as it was drawn on top). Cells holding such an overlap are left out.
    const overlapped = (cell) => {
        const perLayer = new Map();
        for (const region of cell.regions) perLayer.set(region.layer.id, (perLayer.get(region.layer.id) ?? 0) + region.coverage);
        return [...perLayer.values()].some((sum) => sum > 1 + 1e-9);
    };
    let gap = 0;
    let total = 0;
    for (const [offset, cell] of Object.entries(polygons.cells)) {
        if (overlapped(cell)) continue;
        const byId = new Map(mesh.cells[offset].regions.map((region) => [region.id, region.coverage]));
        for (const region of cell.regions) {
            gap += Math.abs(region.coverage - (byId.get(region.id) ?? 0));
            total += region.coverage;
        }
    }
    assert.ok(total > 0);
    assert.ok(gap / total <= MAX_COVERAGE_GAP, `coverage differs by ${((100 * gap) / total).toFixed(2)}%`);
    assert.equal(mesh.schemaVersion, polygons.schemaVersion, "same schema");
    assert.ok(Object.values(mesh.cells).some((cell) => cell.infrastructure.routes.length > 0), "routes on the mesh still mark the cells they cross");
});

test("grid data for an area: only its cells, keyed from the area's corner, each the same as the whole map's", { skip: P0_SKIP }, async () => {
    const { GridDataExporter } = await import("../../src/studios/world/app/GridDataExporter.js");
    const { SceneArea } = await import("../../src/kernel/export/ExportScale.js");
    const { app, v3 } = await exporterApp();
    const regions = await polygonRegions(v3.regionLayers);
    const whole = GridDataExporter.build(app, { regions });
    const grid = { type: "square", size: 100 };
    const { area } = SceneArea.snap({ x: 310, y: 190, width: 420, height: 300 }, grid, { width: app.mapWidth, height: app.mapHeight });
    const offset = SceneArea.offset(area, grid);
    assert.deepEqual(offset, { i: 2, j: 3 });
    const part = GridDataExporter.build(app, { regions, area, offset });
    assert.deepEqual(part.bounds, { iMin: 0, iMax: 2, jMin: 0, jMax: 3 }, "3 rows by 4 columns, from 0");
    assert.equal(Object.keys(part.cells).length, 12);
    for (const [key, cell] of Object.entries(part.cells)) {
        const [i, j] = key.split(",").map(Number);
        assert.deepEqual({ ...cell }, { ...whole.cells[`${i + offset.i},${j + offset.j}`] }, `cell ${key} is the map's ${i + offset.i},${j + offset.j}`);
    }
});

test("a route the crop splits keeps its id on its first stretch and <id>-<n> on the rest, the same for every cut", { skip: P0_SKIP }, async () => {
    const { session, mapData } = await openV3();
    // In from the west, out through the south edge, back in, and out again east: two stretches inside
    const line = [400, 450, 600, 450, 600, 700, 800, 700, 800, 450, 1000, 450];
    const cells = Array.from(cellsAlongPolyline(session.mesh, line));
    const route = { ...structuredClone(mapData.mapRoutes[0]), id: "road1", name: "Old road", waypoints: [cells[0], cells.at(-1)], legs: [cells] };
    const cut = () => extractRegionalVectors({ session, layerSets: [], routes: [route], pins: [], childMapData: { mapWidth: CROP.width * ZOOM, mapHeight: CROP.height * ZOOM, seed: "P0JBVA-child", params: { latTop: 40, latBottom: 20 }, world: { zoom: ZOOM, areaFactor: 15 } }, crop: CROP, zoom: ZOOM }).fields.mapRoutes.map((piece) => piece.id);
    const ids = cut();
    assert.deepEqual(ids, ["road1", "road1-2"]);
    assert.deepEqual(cut(), ids, "two cuts of the same crop give the same ids");
});

test("grid data, schema 2 (Layers 25a): the header names the map; an Aerial map's sea is open sky with no biome, its islands as the Surface map's", { skip: P0_SKIP }, async () => {
    const { GridDataExporter } = await import("../../src/studios/world/app/GridDataExporter.js");
    const { FILRODENSWMB } = await import("../../src/config.js");
    const { app } = await exporterApp();
    const area = { x: 0, y: 0, width: app.mapWidth, height: app.mapHeight };
    const surface = GridDataExporter.build(app, { area, map: { type: "surface", name: "Surface map" } });
    assert.equal(surface.schemaVersion, 2);
    assert.equal(FILRODENSWMB.GRID_DATA.SCHEMA_VERSION, 2);
    assert.deepEqual(surface.map, { type: "surface", name: "Surface map" });
    assert.equal(GridDataExporter.build(app, { area }).map, undefined, "no map named, no header field");
    assert.ok(!Object.values(surface.cells).some((cell) => cell.terrainBand === "openSky"), "a Surface map has no open sky");

    const sky = GridDataExporter.build(app, { area, map: { type: "aerial", name: "Aerial map" }, sky: true });
    assert.deepEqual(sky.map, { type: "aerial", name: "Aerial map" });
    let open = 0;
    let land = 0;
    for (const [offset, cell] of Object.entries(sky.cells)) {
        const below = surface.cells[offset];
        if (below.terrainBand === "deepOcean" || below.terrainBand === "shallowOcean") {
            open++;
            assert.equal(cell.terrainBand, "openSky", offset);
            assert.deepEqual(cell.biome, { id: null, name: "", code: null }, "no biome over open sky");
            assert.deepEqual({ ...cell, terrainBand: below.terrainBand, biome: below.biome }, below, "the rest of the cell as read");
        } else {
            land++;
            assert.deepEqual(cell, below, "an island's cell as the Surface map's");
        }
    }
    assert.ok(open > 0 && land > 0, "both kinds of cell in the area");
});
