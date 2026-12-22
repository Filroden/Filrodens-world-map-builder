import { FILRODENSWMB } from "../../../config.js";
import { GridAggregator, VoteTally } from "../generation/GridAggregator.js";
import { ProceduralEngine } from "../generation/ProceduralEngine.js";
import { RiverNetwork } from "../generation/RiverNetwork.js";
import { MapStateManager } from "./MapStateManager.js";
import { platform } from "../../../platform/index.js";

/**
 * Builds the per-grid-cell exploration data layer written to
 * `scene.flags["filrodens-world-map-builder"].gridData` at export time. Every field is documented,
 * for the modules and game systems that read it, on the module wiki's "Grid Cell Data" page, so a
 * change to what this class writes needs that page updating to match.
 *
 * The payload gives every cell of the Scene's configured grid a dominant biome, terrain band,
 * moisture band, temperature band, river/coastal flags, and which regions, points of interest,
 * routes and named custom rivers overlap it - a structured summary a third-party system can read
 * straight from the Scene document to decide what happens when a token explores into a cell,
 * without needing to understand FWMB's own raster buffers or generation pipeline at all.
 *
 * This runs once, at export time, over the map's current generated state. It is not maintained
 * live during editing and is not part of the Studio's regular render pipeline.
 */
export class GridDataExporter {
    /** `uiState.gridType` value for a gridless map - see `build()`. */
    static #GRIDLESS_TYPE = "none";

    /**
     * @param {MapStudio} app - the live Studio application, read for its generated buffers
     * (`currentElevationData` etc.), its mesh session (the regions), vector entities (`mapPins`,
     * `mapRoutes`, `manualRivers`) and `uiState`.
     * @param {object} [options]
     * @param {Array|null} [options.regions] - The regions to test cells against, each
     *     `{ id, name, visibility, layer: {id, name}, contains(px, py), bounds }`, in place of the
     *     mesh session's (for comparing another description of the same regions, such as the
     *     polygons a map's regions were migrated from).
     * @param {{x: number, y: number, width: number, height: number}|null} [options.area] - An
     *     export's area (S0 step 7b), snapped to the grid (see SceneArea.snap): only the cells over
     *     it are built, in the map's own pixels.
     * @param {{i: number, j: number}} [options.offset] - Subtracted from every cell's offsets (and
     *     the bounds), so the cell at the area's corner is the scene's first (see SceneArea.offset).
     * @param {{type: string, name: string}|null} [options.map] - The map the scene is of (Layers
     *     25a; schema 2), named in the header so a reader can tell a Surface scene from an Aerial one.
     * @param {boolean} [options.sky] - The Aerial map's (Layers 25a): where its sea would be is open
     *     sky, a cell over it reading `terrainBand: "openSky"` with no biome.
     * @returns {object|null} The full `gridData` payload, or `null` for a gridless map - there is
     * no cell geometry to aggregate into, so the feature does not run.
     */
    static build(app, { regions = null, area = null, offset = { i: 0, j: 0 }, map = null, sky = false } = {}) {
        if (app.uiState.gridType === GridDataExporter.#GRIDLESS_TYPE) return null;

        const grid = GridDataExporter.#buildGrid(app.uiState);
        const [i0, j0, i1, j1] = grid.getOffsetRange(area ?? { x: 0, y: 0, width: app.mapWidth, height: app.mapHeight });

        const { params } = MapStateManager.getDerivedMapParameters(app.uiState, app.customBiomeColors);
        const biomeIdToKey = GridDataExporter.#buildBiomeIdToKeyMap();
        const visibleRegions = regions ?? (app.meshSession ? GridDataExporter.#collectMeshRegions(app.meshSession) : []);
        const pinStyles = GridDataExporter.#stylesById(app.uiState.customPinStyles);
        const visiblePins = (app.mapPins || []).filter((pin) => pin.visibility !== "none" && pin.icon).map((pin) => GridDataExporter.#pinEntry(pin, pinStyles));
        const visibleRoutes = GridDataExporter.#collectVisibleRoutes(app);
        const namedRivers = (app.manualRivers || []).filter((river) => river.points?.length >= 2);

        const cells = {};
        // `getOffsetRange` returns its end offsets exclusive (matching the same convention as the
        // width/height it was given), so the loops below stop short of i1/j1 - confirmed against a
        // live Foundry instance during manual verification.
        //
        // Every offset in that range gets a cell - there is deliberately no early skip for one
        // whose bounding box doesn't overlap the raster at all. A hex grid's row/column offsets
        // don't line up neatly with a rectangular pixel raster (an odd-row-offset grid's trailing
        // column is the clearest example: an odd row is shifted half a cell relative to an even
        // one, so at the last column an odd row's cell can fall entirely past the raster's edge
        // while the even row's cell at the same column still overlaps it), so `getOffsetRange`'s
        // own rectangular index range necessarily includes some fringe offsets like this whose true
        // polygon sits partly or wholly outside the map image. `#buildCell`'s fallback sampling (see
        // its own doc comment) already exists specifically to give a cell like that real,
        // clamped-to-raster data instead of nothing - an earlier version of this loop skipped such
        // a cell before that fallback ever ran, which produced a `bounds` rectangle advertising
        // offsets `cells` didn't actually contain, breaking the schema's own guarantee that every
        // offset within `bounds` always has an entry. Do not reintroduce that skip.
        for (let i = i0; i < i1; i++) {
            for (let j = j0; j < j1; j++) {
                const polygon = grid.getVertices({ i, j });
                const cellBounds = GridAggregator.getPolygonPixelBounds(polygon);
                const cell = GridDataExporter.#buildCell(app, params, polygon, cellBounds, biomeIdToKey, visibleRegions, visiblePins, visibleRoutes, namedRivers);
                cells[`${i - offset.i},${j - offset.j}`] = sky ? GridDataExporter.#overSky(cell) : cell;
            }
        }

        const gridType = FILRODENSWMB.GRID_TYPES[app.uiState.gridType];
        return {
            schemaVersion: FILRODENSWMB.GRID_DATA.SCHEMA_VERSION,
            generatedAt: new Date().toISOString(),
            // Which map the scene is of (schema 2): its type ("surface", "aerial") and its name
            ...(map ? { map: { type: map.type, name: map.name } } : {}),
            grid: { type: gridType.value, typeName: gridType.name, size: MapStateManager.gridSizeOf(app.uiState.gridSize) },
            bounds: { iMin: i0 - offset.i, iMax: i1 - 1 - offset.i, jMin: j0 - offset.j, jMax: j1 - 1 - offset.j },
            cells,
        };
    }

    /**
     * An Aerial map's cell (Layers 25a): one whose most pixels are where the sea would be is over
     * open sky, so it reads `terrainBand: "openSky"` and no biome; an island's cell is read as the
     * Surface map's are.
     */
    static #overSky(cell) {
        if (cell.terrainBand !== "deepOcean" && cell.terrainBand !== "shallowOcean") return cell;
        return { ...cell, terrainBand: GridDataExporter.OPEN_SKY, biome: { id: null, name: "", code: null } };
    }

    /** The terrain band of an Aerial map's cell over open sky (schema 2). */
    static OPEN_SKY = "openSky";

    /**
     * Constructs a standalone Grid instance from the map's own grid settings, independent of any
     * live Scene document - the export needs the grid's cell geometry, not a placed canvas.
     */
    static #buildGrid(uiState) {
        // The host supplies the grid geometry (in Foundry, its own grid classes; FWMB only uses
        // the odd-offset hex variants, see FILRODENSWMB.GRID_TYPES and platform.grid)
        return platform.grid.create({ type: uiState.gridType, size: MapStateManager.gridSizeOf(uiState.gridSize) });
    }

    /** Reverse lookup from a built-in biome's numeric id (FILRODENSWMB.BIOME_IDS) back to its string key. */
    static #buildBiomeIdToKeyMap() {
        const map = new Map();
        for (const [key, id] of Object.entries(FILRODENSWMB.BIOME_IDS)) {
            map.set(id, key);
        }
        return map;
    }

    /**
     * Every visible region of every level as one list, with what stays constant per region for the
     * rest of the export (its bounding box and effective visibility) worked out once: a region
     * holds a pixel when the cell under
     * the pixel is one of its own (read from the cell raster, so membership is exact and costs one
     * lookup per pixel). Its level stands in for the region layer in the exported `layer` field,
     * and a GM-only layer set or level makes its regions GM-only, as on the canvas.
     */
    static #collectMeshRegions(session) {
        const visible = [];
        const { cellRaster, width } = session.mesh;
        for (const set of session.layerSets) {
            if (set.visibility === "none") continue;
            for (const level of set.levels) {
                if (level.visibility === "none") continue;
                const gmOnly = set.visibility === "gm" || level.visibility === "gm";
                const owners = session.layer(level.id).owners;
                for (const region of level.regions) {
                    const regionVisibility = region.visibility || "all";
                    const bounds = session.regionBounds(level.id, region.key);
                    if (regionVisibility === "none" || !bounds) continue;
                    visible.push({
                        id: region.id,
                        name: region.name,
                        visibility: gmOnly ? "gm" : regionVisibility,
                        layer: { id: level.id, name: level.name },
                        contains: (px, py) => owners[cellRaster[Math.floor(py) * width + Math.floor(px)]] === region.key,
                        bounds,
                    });
                }
            }
        }
        return visible;
    }

    /**
     * Routes with a line to test cells against: their own points, or for routes on the display mesh
     * the line drawn through their cells (see MeshSession.routeLine).
     */
    static #collectVisibleRoutes(app) {
        const styles = GridDataExporter.#stylesById(app.uiState.customRouteStyles);
        const routes = [];
        for (const route of app.mapRoutes || []) {
            if (route.visibility === "none") continue;
            const points = route.points ?? GridDataExporter.#meshRoutePoints(app.meshSession, route);
            if (points.length < 2) continue;
            routes.push({
                entry: {
                    id: route.id,
                    name: route.name,
                    visibility: route.visibility,
                    // What kind of way it is: generated routes have no name, so these tell a
                    // consumer a trade road from a lane or a sea lane
                    transport: route.transport ?? "road",
                    class: route.class ?? null,
                    style: GridDataExporter.#styleOf(route.quickStyle, styles),
                },
                points,
            });
        }
        return routes;
    }

    /** A map's style list by id. */
    static #stylesById(styles) {
        return new Map((styles ?? []).map((style) => [style.id, style]));
    }

    /** The `{id, name}` of the map style an item uses, or null for one styled by hand. */
    static #styleOf(id, styles) {
        const style = id ? styles.get(id) : null;
        return style ? { id: style.id, name: style.name ?? "" } : null;
    }

    /**
     * A pin as the cell data lists it. A generated place also says what it is (`kind`, such as
     * town or castle; `tier`, such as city or village) and its population where it has one, so a
     * consumer can tell a city from a hamlet; a pin placed by hand has null for all three.
     */
    static #pinEntry(pin, styles) {
        const generated = pin.generated ?? null;
        return {
            x: pin.x,
            y: pin.y,
            entry: {
                id: pin.id,
                name: pin.name,
                icon: pin.icon,
                visibility: pin.visibility,
                style: GridDataExporter.#styleOf(pin.pinStyle, styles),
                kind: generated?.kind ?? null,
                tier: generated?.tier ?? null,
                population: Number.isFinite(generated?.population) ? generated.population : null,
            },
        };
    }

    static #meshRoutePoints(session, route) {
        if (!session || !route.legs) return [];
        const line = session.routeLine(route);
        const points = [];
        for (let i = 0; i < line.length; i += 2) points.push({ x: line[i], y: line[i + 1] });
        return points;
    }

    /** Builds every field for a single grid cell, sampling the map's raster buffers across the cell's polygon. */
    static #buildCell(app, params, polygon, cellBounds, biomeIdToKey, visibleRegions, visiblePins, visibleRoutes, namedRivers) {
        const rasterWidth = app.mapWidth;
        const rasterHeight = app.mapHeight;
        const tallies = GridDataExporter.#createTallies();
        const candidateRegions = visibleRegions.filter((region) => GridAggregator.boundsOverlap(cellBounds, region.bounds));
        const regionInsideCounts = candidateRegions.map(() => 0);

        let sampleStats = GridDataExporter.#samplePolygon(app, params, polygon, cellBounds, rasterWidth, rasterHeight, tallies, candidateRegions, regionInsideCounts);
        if (sampleStats.sampleCount === 0) {
            // A polygon this thin can only happen at a hex grid's map-edge cells, where the cell's
            // true shape is clipped by the raster bounds tightly enough that no pixel *centre*
            // (the point every other cell is sampled at) happens to fall inside it. The cell still
            // needs every field populated - the schema guarantees complete coverage, never a
            // sparse or missing cell - so fall back to a single sample at the cell's own centre.
            sampleStats = GridDataExporter.#sampleFallbackCenter(app, params, polygon, rasterWidth, rasterHeight, tallies, candidateRegions, regionInsideCounts);
        }

        return {
            biome: GridDataExporter.#resolveBiomeInfo(tallies.biome.winner.value, biomeIdToKey, app.uiState.customBiomes),
            terrainBand: tallies.terrain.winner.value,
            moistureBand: tallies.moisture.winner.value,
            temperatureBand: tallies.temperature.winner.value,
            hasRiver: sampleStats.hasRiver,
            rivers: GridDataExporter.#collectRiversInCell(polygon, cellBounds, namedRivers),
            isCoastal: sampleStats.hasOceanSample && sampleStats.hasLandSample,
            regions: GridDataExporter.#finalizeRegions(candidateRegions, regionInsideCounts, sampleStats.sampleCount),
            infrastructure: {
                pins: GridDataExporter.#collectPinsInCell(polygon, visiblePins),
                routes: GridDataExporter.#collectRoutesInCell(polygon, cellBounds, visibleRoutes),
            },
        };
    }

    static #createTallies() {
        return {
            biome: new VoteTally(),
            terrain: new VoteTally(),
            moisture: new VoteTally(),
            temperature: new VoteTally(),
        };
    }

    /** Walks every pixel centre inside `polygon` (clipped to the raster) and tallies it. */
    static #samplePolygon(app, params, polygon, bounds, rasterWidth, rasterHeight, tallies, candidateRegions, regionInsideCounts) {
        const minX = Math.max(0, bounds.minX);
        const minY = Math.max(0, bounds.minY);
        const maxX = Math.min(rasterWidth - 1, bounds.maxX);
        const maxY = Math.min(rasterHeight - 1, bounds.maxY);

        const stats = { sampleCount: 0, hasRiver: false, hasOceanSample: false, hasLandSample: false };

        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const px = x + 0.5;
                const py = y + 0.5;
                if (!GridAggregator.pointInPolygon(px, py, polygon)) continue;

                GridDataExporter.#accumulatePixel(app, params, x, y, px, py, rasterWidth, tallies, candidateRegions, regionInsideCounts, stats);
            }
        }
        return stats;
    }

    /** Single-pixel fallback for a cell whose polygon sampled nothing (see #buildCell). */
    static #sampleFallbackCenter(app, params, polygon, rasterWidth, rasterHeight, tallies, candidateRegions, regionInsideCounts) {
        const center = GridDataExporter.#getClampedPolygonCenter(polygon, rasterWidth, rasterHeight);
        const stats = { sampleCount: 0, hasRiver: false, hasOceanSample: false, hasLandSample: false };
        GridDataExporter.#accumulatePixel(app, params, center.x, center.y, center.x + 0.5, center.y + 0.5, rasterWidth, tallies, candidateRegions, regionInsideCounts, stats);
        return stats;
    }

    /**
     * Resolves one source pixel's biome, terrain band, moisture band and temperature band, tallies
     * each, and checks it against every region candidate for the cell it belongs to - one pass
     * over the pixel does all of this together rather than a separate scan per field.
     */
    static #accumulatePixel(app, params, x, y, px, py, rasterWidth, tallies, candidateRegions, regionInsideCounts, stats) {
        const pixelIndex = y * rasterWidth + x;
        const elevation = app.currentElevationData[pixelIndex];
        const moisture = app.currentMoistureData[pixelIndex];
        const temperature = app.currentTemperatureData[pixelIndex];
        const overrideId = app.currentBiomeOverrides[pixelIndex];

        // Reuses the exact same priority chain (paint override -> custom rule match -> built-in
        // default) that already resolves the biome for the live biome layer and the on-canvas
        // hover readout, so the exported biome can never disagree with what's visibly on the map.
        // Under water it reports the biome seen from above (the surface biome, such as Pack Ice,
        // if there is one, otherwise the bed's). `isCoastal` below is specifically about the
        // ocean shoreline (see the schema doc), which the terrain band below already answers
        // precisely, so the lookup's own land/water split is not used for it.
        const { visible: lookupKey } = ProceduralEngine.resolveBiomeLookup(
            overrideId,
            elevation,
            moisture,
            temperature,
            params.seaLevel,
            app.bufferWaterMask,
            pixelIndex,
            params.customBiomeRules,
            params.biomePalette,
            params.biomeSides
        );
        const terrainBand = GridDataExporter.#classifyTerrainBand(elevation, params.seaLevel);
        const isOceanPixel = terrainBand === "deepOcean" || terrainBand === "shallowOcean";

        tallies.biome.add(lookupKey);
        tallies.terrain.add(terrainBand);
        tallies.moisture.add(GridDataExporter.#classifyMoistureBand(moisture));
        tallies.temperature.add(GridDataExporter.#classifyTemperatureBand(temperature));

        for (let r = 0; r < candidateRegions.length; r++) {
            if (candidateRegions[r].contains(px, py)) regionInsideCounts[r]++;
        }

        stats.sampleCount++;
        if (isOceanPixel) stats.hasOceanSample = true;
        else stats.hasLandSample = true;
        if (!stats.hasRiver && GridDataExporter.#showsRiver(app, pixelIndex, elevation, params.seaLevel)) stats.hasRiver = true;
    }

    /**
     * Whether the map shows a river at a pixel, for `hasRiver`: the pixel's centre lies inside a
     * drawn river channel (at the width it is drawn, with its meanders and deltas, see
     * RiverNetwork.isInChannel) where the map draws it - on dry ground, or across a pool - or the
     * pixel is part of a lake a river formed.
     *
     * The channel comes from the river image the terrain is painted with (`bufferRivers`), so
     * the export agrees with what the map shows. The river's traced path (`bufferRiverMap`, one
     * pixel wide) is no longer used for the river itself: a wide river or delta covered cells the
     * path missed, and a path could cross a cell where no channel is drawn. It still marks the
     * lakes rivers fill, as it always has.
     */
    static #showsRiver(app, pixelIndex, elevation, seaLevel) {
        const lake = app.bufferWaterMask?.[pixelIndex] > 0;
        if (lake && app.bufferRiverMap?.[pixelIndex]) return true;

        const image = app.bufferRivers;
        if (!image || !RiverNetwork.isInChannel(image, pixelIndex)) return false;

        const dry = elevation >= seaLevel && !lake;
        return dry || RiverNetwork.isOverPool(image, pixelIndex);
    }

    /** Integer pixel coordinates of a polygon's vertex average, clamped onto the raster. */
    static #getClampedPolygonCenter(polygon, rasterWidth, rasterHeight) {
        let sumX = 0,
            sumY = 0;
        for (const point of polygon) {
            sumX += point.x;
            sumY += point.y;
        }
        const x = Math.min(rasterWidth - 1, Math.max(0, Math.floor(sumX / polygon.length)));
        const y = Math.min(rasterHeight - 1, Math.max(0, Math.floor(sumY / polygon.length)));
        return { x, y };
    }

    /**
     * Converts each candidate region's raw inside/total pixel count into its `coverage` fraction,
     * drops any region that didn't actually overlap the cell's sampled pixels, and sorts the
     * result by coverage descending so the first entry is always the cell's dominant region.
     */
    static #finalizeRegions(candidateRegions, regionInsideCounts, sampleCount) {
        return candidateRegions
            .map((region, index) => ({ region, coverage: regionInsideCounts[index] / sampleCount }))
            .filter(({ coverage }) => coverage > 0)
            .sort((a, b) => b.coverage - a.coverage)
            .map(({ region, coverage }) => ({
                id: region.id,
                name: region.name,
                layer: region.layer,
                visibility: region.visibility,
                coverage: Math.round(coverage * 1000) / 1000,
            }));
    }

    static #collectPinsInCell(polygon, visiblePins) {
        const pins = [];
        for (const pin of visiblePins) {
            if (!GridAggregator.pointInPolygon(pin.x, pin.y, polygon)) continue;
            pins.push(pin.entry);
        }
        return pins;
    }

    static #collectRoutesInCell(cellPolygon, cellBounds, visibleRoutes) {
        const routes = [];
        for (const route of visibleRoutes) {
            if (!GridDataExporter.#linestringCrossesCell(route.points, cellPolygon, cellBounds)) continue;
            routes.push(route.entry);
        }
        return routes;
    }

    /**
     * Named custom (hand-drawn) rivers passing through this cell - not procedural rivers, which
     * are traced automatically from spring pins at generation time and never get a name of their
     * own, only drawn into the river image alongside everything else `hasRiver` reports.
     * `hasRiver` can be true here with `rivers` empty (a procedural river, or a lake overflow
     * channel, with no custom river drawn through this particular cell); the reverse - a custom
     * river listed here while `hasRiver` is false - shouldn't normally happen (drawing a custom
     * river always carves its path into the terrain), but the two are computed independently (a
     * raster sample vs. this vector intersection test) rather than one being derived from the
     * other, so it isn't treated as a hard invariant.
     */
    static #collectRiversInCell(cellPolygon, cellBounds, namedRivers) {
        const rivers = [];
        for (const river of namedRivers) {
            if (!GridDataExporter.#linestringCrossesCell(river.points, cellPolygon, cellBounds)) continue;
            rivers.push({ id: river.id, name: river.name });
        }
        return rivers;
    }

    /** True if any segment of a poly-line (a route or a custom river) crosses, touches, or lies inside the cell's polygon. */
    static #linestringCrossesCell(points, cellPolygon, cellBounds) {
        for (let i = 1; i < points.length; i++) {
            const p1 = points[i - 1];
            const p2 = points[i];
            const segmentBounds = {
                minX: Math.min(p1.x, p2.x),
                maxX: Math.max(p1.x, p2.x),
                minY: Math.min(p1.y, p2.y),
                maxY: Math.max(p1.y, p2.y),
            };
            if (!GridAggregator.boundsOverlap(cellBounds, segmentBounds)) continue;
            if (GridAggregator.segmentIntersectsPolygon(p1, p2, cellPolygon)) return true;
        }
        return false;
    }

    /**
     * Classifies elevation into a terrain band relative to sea level. Ocean cells are split by the
     * exact same depth formula `ProceduralEngine`'s own `#getOceanBiome` uses (deep below 50% of
     * the way from sea level to the map's lowest point convention, shallow above), so a cell's
     * terrain band ocean/land boundary and deep/shallow split always agree with what the biome
     * layer actually renders for the same pixel - this is why the ocean split doesn't need to
     * inspect the resolved biome at all. Land bands have a lower threshold only, open-ended at the
     * top, since hand-edited terrain can push elevation arbitrarily far past 1.0.
     */
    static #classifyTerrainBand(elevation, seaLevel) {
        if (elevation < seaLevel) {
            const depth = seaLevel > 0 ? (seaLevel - elevation) / seaLevel : 0;
            return depth > 0.5 ? "deepOcean" : "shallowOcean";
        }

        const offsets = FILRODENSWMB.GRID_DATA.TERRAIN_BAND_OFFSETS;
        const heightAboveSeaLevel = elevation - seaLevel;
        if (heightAboveSeaLevel >= offsets.MOUNTAIN) return "mountain";
        if (heightAboveSeaLevel >= offsets.HIGHLAND) return "highland";
        if (heightAboveSeaLevel >= offsets.UPLAND) return "upland";
        return "lowland";
    }

    static #classifyMoistureBand(moisture) {
        const cutoffs = FILRODENSWMB.GRID_DATA.MOISTURE_CUTOFFS;
        if (moisture < cutoffs.DRY) return "dry";
        if (moisture < cutoffs.WET) return "moderate";
        return "wet";
    }

    static #classifyTemperatureBand(temperature) {
        const cutoffs = FILRODENSWMB.GRID_DATA.TEMPERATURE_CUTOFFS;
        if (temperature < cutoffs.FRIGID) return "frigid";
        if (temperature < cutoffs.COLD) return "cold";
        if (temperature < cutoffs.TEMPERATE) return "temperate";
        if (temperature < cutoffs.WARM) return "warm";
        return "scorching";
    }

    /**
     * Normalises a winning `resolveBiomeLookup` key - a built-in biome's string key, a built-in
     * biome's numeric id (from a hand-painted override), or a custom biome's numeric id - into the
     * schema's uniform `{id, name, code}` shape. `id` is always written out as a string (the
     * published schema promises a string id for every biome), even though a custom biome's real internal id
     * is numeric, so a consumer never has to branch on whether `biome.id` happens to be a number
     * or a string depending on which kind of biome a cell resolved to. Only ever called once per
     * cell, on the vote's winning value, not once per sampled pixel.
     */
    static #resolveBiomeInfo(lookupKey, biomeIdToKey, customBiomes) {
        if (lookupKey === null || lookupKey === undefined) {
            // Unreachable in practice - #buildCell's fallback centre sample always yields a real
            // lookupKey - but kept as a defined result rather than left to throw, in case a future
            // change to the sampling path ever leaves a cell with no votes at all.
            return { id: null, name: "", code: null };
        }

        if (typeof lookupKey === "string") {
            return { id: lookupKey, name: platform.i18n.localize(`FILRODENSWMB.BIOMES.${lookupKey}`), code: null };
        }

        // Built-in and custom biome ids never collide: built-in ids run 0-13 (FILRODENSWMB.BIOME_IDS)
        // and custom ids are always issued starting at FILRODENSWMB.LIMITS.CUSTOM_BIOME_START_ID (14).
        if (lookupKey < FILRODENSWMB.LIMITS.CUSTOM_BIOME_START_ID) {
            const builtInKey = biomeIdToKey.get(lookupKey) ?? null;
            return {
                id: builtInKey ?? String(lookupKey),
                name: builtInKey ? platform.i18n.localize(`FILRODENSWMB.BIOMES.${builtInKey}`) : "",
                code: null,
            };
        }

        const customBiome = (customBiomes || []).find((biome) => biome.id === lookupKey);
        return { id: String(lookupKey), name: customBiome?.name ?? "", code: customBiome?.code ?? null };
    }
}
