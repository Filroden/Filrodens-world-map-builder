import { FILRODENSWMB } from "../../../config.js";
import { MapStateManager } from "./MapStateManager.js";
import { TerrainVersion } from "../tools/TerrainVersion.js";
import { TectonicFeatureEngine } from "../generation/TectonicFeatureEngine.js";
import { ProceduralOrchestrator } from "../ProceduralOrchestrator.js";
import { StrokeHistory } from "../tools/StrokeHistory.js";
import { UpwindMargin } from "../tools/UpwindMargin.js";
import { ProceduralEngine } from "../generation/ProceduralEngine.js";
import { extractRegionalVectors } from "../mesh/RegionalMesh.js";
import { clampAreaFactor, effectiveKmPerPx } from "../mesh/Schema.js";
import { DetailLevel } from "./DetailLevel.js";
import { RunCells } from "./RunCells.js";
import { GeneratorRevision } from "../generator/GeneratorRevision.js";
import { panelSettings } from "../generator/GeneratorSettings.js";
import { worldScaleTick } from "../../../kernel/data/MapUnit.js";
import { scaleBarOnMap, scaleBarTick } from "../data/MapScale.js";
import { DrawnDecoration } from "../../../kernel/decorations/DrawnDecoration.js";
import { platform } from "../../../platform/index.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

export class RegionalExtractor {
    /**
     * Orchestrates the mathematical scaling and data translation for a regional crop.
     *
     * @param {object} app - The studio, with the parent map open.
     * @param {{x: number, y: number, width: number, height: number}} drawnCropBox - The crop, in the parent's pixels.
     * @param {object} [options]
     * @param {number} [options.targetWidth] - The regional map's width (the panel's by default).
     * @param {boolean} [options.mesh] - False to leave out the regions and routes, which need the
     *     regional map's own mesh built: the crop fingerprint reads those from the parent instead
     *     (see CropFingerprint).
     * @param {boolean} [options.align] - Whether the crop is fitted to the parent's grid (see
     *     planCrop); the panel's tick (regionalAlignGrid) by default.
     * @returns {{payload: object, owners: Object<string, string>|null, plan: object}} The regional map's
     *     data, ready to save, the encoded owner arrays to save beside it (null for a map whose
     *     regions are polygons; see platform.store.saveMapData), and the crop as planCrop fitted it.
     */
    static createPayload(app, drawnCropBox, { targetWidth: requestedWidth, mesh = true, align = app.uiState?.regionalAlignGrid !== false } = {}) {
        const state = platform.utils.deepClone(app.uiState);
        // Read before the state is scaled to the crop: the parent's own wind reach decides how
        // much of its ground beyond the crop the regional map's climate needs
        const upwindMargin = this.#buildUpwindMargin(app, state);

        // 1. Size, zoom and grid. From here on the crop is the one the regional map actually
        // shows, fitted round the drawn one so its grid lines up with the parent's (see planCrop)
        const plan = this.planCrop(drawnCropBox, requestedWidth ?? state.regionalTargetWidth, { type: state.gridType, size: state.gridSize }, app.mapWidth ?? state.mapWidth, app.mapHeight ?? state.mapHeight, { align });
        const { cropBox, zoomScale, targetWidth, targetHeight, gridSize } = plan;

        // 2. Mutate Map State Properties
        // A legacy regional parent does not record the size of the map at the top of its chain;
        // app.legacyRootSize holds it if it was found when the parent was loaded.
        const rootSize = app.legacyRootSize ?? null;
        const world = TerrainVersion.deriveChildWorld(state, cropBox, zoomScale, rootSize);
        const windDistance = TerrainVersion.getRegionalWindDistance(state, cropBox, rootSize);
        this.#applyScaleToState(state, cropBox, zoomScale, targetWidth, targetHeight, app.mapHeight, gridSize);

        // A regional map is built with at least revision 2's terrain rules, whatever revision its
        // parent was made with, so it gets the corrected wind distance and the extra detail (see
        // TerrainVersion.getRegionalVersion). Both the world description and the wind distance
        // are worked out from the parent's unscaled state, since #applyScaleToState overwrites the
        // size they are derived from.
        state.terrainVersion = TerrainVersion.getRegionalVersion(app.uiState);
        // The regional map shows the same world, so keeps its parent's area factor
        state.world = world ? { ...world, areaFactor: clampAreaFactor(app.uiState.world?.areaFactor) } : world;
        // With the regional map's scale known, the whole scale bar is brought onto it
        const bar = scaleBarOnMap(state, targetWidth, targetHeight);
        state.cartographyScaleX = bar.x;
        state.cartographyScaleY = bar.y;
        state.windDistance = windDistance;

        // 3. Derive Map Parameters
        const { currentSeed, params: newParams } = MapStateManager.getDerivedMapParameters(state, app.customBiomeColors);

        // 4. Translate Spatial Vector Arrays
        const translate = (list) => this.#translateVectorList(list, cropBox, zoomScale, targetWidth, targetHeight);

        // 5. Pack and Return the Payload
        const payload = {
            seed: currentSeed,
            generationEngine: state.generationEngine,
            terrainVersion: state.terrainVersion,
            // Its Fill in reads the parent's run, so it follows the generator rules the parent does
            generatorRevision: GeneratorRevision.forRegional(app.uiState),
            sizeRevision: FILRODENSWMB.SYMBOLS.REVISION,
            nameLevels: true,
            localLevel: true,
            waterRoutes: true,
            world: state.world,
            // The regional map shows the same world, so keeps its parent's unit
            mapUnit: state.mapUnit,
            ...(Number.isFinite(state.mapUnitKm) ? { mapUnitKm: state.mapUnitKm } : {}),
            ...(state.mapSmallUnit ? { mapSmallUnit: state.mapSmallUnit } : {}),
            ...(Number.isFinite(state.mapSmallUnitPer) ? { mapSmallUnitPer: state.mapSmallUnitPer } : {}),
            springsBaked: true,
            mapWidth: targetWidth,
            mapHeight: targetHeight,
            gridType: state.gridType,
            gridSize: state.gridSize,
            params: newParams,
            customBiomes: state.customBiomes,
            ...(state.undergroundBiomes?.length ? { undergroundBiomes: state.undergroundBiomes } : {}),
            ...(Object.keys(state.undergroundBiomeColors ?? {}).length ? { undergroundBiomeColors: state.undergroundBiomeColors } : {}),
            // The world's rock and deposit types, which its Geology map's strokes and deposits name
            customRocks: state.customRocks ?? [],
            customDeposits: state.customDeposits ?? [],
            nextCustomRockId: state.nextCustomRockId,
            nextCustomDepositId: state.nextCustomDepositId,
            geologyColors: state.geologyColors ?? {},
            customRouteStyles: state.customRouteStyles,
            customPinStyles: state.customPinStyles,
            customLabelStyles: state.customLabelStyles,
            customRegionStyles: state.customRegionStyles,
            // The cultures come too, their homelands moved onto the regional map (one outside it is left behind)
            cultures: this.#translateCultures(state.cultures ?? [], cropBox, zoomScale, targetWidth, targetHeight),
            // And the Generate settings its run was made with, for when the map leaves its parent
            generatorSettings: this.carrySettings(state.generatorSettings, cropBox, zoomScale, targetWidth, targetHeight),
            history: StrokeHistory.translate(app.brushEngine.history, cropBox, zoomScale, targetWidth, targetHeight, this.#resolveAnchors(app, newParams.seaLevel)),
            tectonicFaults: this.#translateFaults(app.tectonicFaults ?? [], cropBox, zoomScale, targetWidth, targetHeight),
            manualRivers: this.carryRivers(app, cropBox, zoomScale),
            mapPins: [...translate(app.mapPins), ...this.#riverInflows(app, cropBox, zoomScale, targetWidth, targetHeight)],
            mapRoutes: translate(app.mapRoutes),
            // A natural feature's name comes as the reader's own label: its feature record is in
            // the parent's pixels, and the regional map finds its own features
            mapLabels: translate(app.mapLabels).map(({ feature: _feature, ...label }) => label),
            landMasks: state.generationEngine === "guided" ? this.#translateLandMasks(app.landMasks ?? [], cropBox, zoomScale) : [],
            mapDecorations: this.carryDecorations(app.mapDecorations ?? [], { width: app.mapWidth, height: app.mapHeight }, { width: targetWidth, height: targetHeight }, translate),
            upwindMargin: upwindMargin(cropBox, zoomScale),
            // The run its generated content came from, on its own area (see ParentRun)
            parentRun: RunCells.forRegion(app, cropBox, zoomScale),
            parentId: app.currentSaveId,
        };
        // Closer in, more is shown: the parent's detail level, raised to what a run would start
        // the regional map at for its scale (see DetailLevel.forScale), so its places and their
        // names appear as the zoom gives them room
        payload.detailLevel = Math.max(DetailLevel.current(app), DetailLevel.forScale(effectiveKmPerPx(payload)));
        const owners = mesh ? this.#meshVectors(app, payload, cropBox, zoomScale) : null;
        // A regional map's own Fill in replaces only what it added itself: what the map it was cut
        // from filled in is inherited content on it, like that map's own run's
        for (const item of [...payload.mapPins, ...payload.mapRoutes]) if (item.generated) delete item.generated.infill;
        // Filled in once opened, when asked for and the regional map is close enough in (see Infilling)
        if (app.uiState.regionalInfill === true && payload.parentRun?.spacingPx >= FILRODENSWMB.INFILL.MIN_PARENT_PX) payload.infillPending = true;
        return { payload, owners, plan };
    }

    /**
     * A terrain map of a layer's own (the Aerial map's, Layers 4b) as a regional world cut from it
     * takes it, read on the document in view (through MapStudio.onMap), by the crop the Surface
     * map's cut fitted (createPayload's plan): its own settings scaled to the crop as the Surface
     * map's are, its strokes, faults, rivers and land masks moved into the crop's pixels, its pins,
     * labels and decorations in the crop, its regions (with who holds each cell), routes and
     * influences on the regional map's own mesh (a block made from `mesh`, kept with it), and a
     * copy of its run on the crop (RunCells.forRegion). Its mesh session must be open; its terrain
     * need not be made (its strokes then as saved, a slope stroke keeping its own anchor).
     * @param {object} app - The studio, the layer's document in view.
     * @param {{cropBox: object, zoomScale: number, targetWidth: number, targetHeight: number, gridSize: number}} plan
     * @param {{seed: string, params: object, world: object|null}} mesh - The regional map's mesh as the layer opens it there.
     * @param {object[]} [strokes] - Its strokes as saved, where its terrain isn't made (no brush engine).
     * @returns {{own: object, history: object[], faults: object[], rivers: object[], masks: object[], pins: object[], roads: object[], labels: object[], decorations: object[], layerSets: object[], owners: Object<string, string>|null, influences: string|null, mesh: object, parentRun: object|null}}
     */
    static forLayer(app, plan, mesh, strokes = []) {
        const { cropBox, zoomScale, targetWidth, targetHeight, gridSize } = plan;
        const state = platform.utils.deepClone(app.uiState);
        this.#applyScaleToState(state, cropBox, zoomScale, targetWidth, targetHeight, app.mapHeight, gridSize);
        const { params } = MapStateManager.getDerivedMapParameters(platform.utils.deepClone(state), app.customBiomeColors ?? {});
        const translate = (list) => this.#translateVectorList(list ?? [], cropBox, zoomScale, targetWidth, targetHeight);
        const pins = translate(app.mapPins);
        const labels = translate(app.mapLabels).map(({ feature: _feature, ...label }) => label);
        const session = app.meshSession;
        let fields = { layerSets: [], mapRoutes: [], mapPins: pins, influences: null, mesh: null };
        let owners = null;
        if (session) {
            session.setLayerSets(app.layerSets ?? []);
            const childMapData = { mapWidth: targetWidth, mapHeight: targetHeight, seed: mesh.seed, params: mesh.params, world: mesh.world };
            const carried = extractRegionalVectors({ session, layerSets: app.layerSets, routes: app.mapRoutes, pins, influences: session.influences ?? null, childMapData, crop: { x: cropBox.x, y: cropBox.y }, zoom: zoomScale });
            fields = carried.fields;
            owners = carried.owners;
        }
        return {
            own: state,
            history: StrokeHistory.translate(app.brushEngine?.history ?? strokes, cropBox, zoomScale, targetWidth, targetHeight, this.#resolveAnchors(app, params.seaLevel)),
            faults: this.#translateFaults(app.tectonicFaults ?? [], cropBox, zoomScale, targetWidth, targetHeight),
            rivers: this.carryRivers(app, cropBox, zoomScale),
            masks: this.#translateLandMasks(app.landMasks ?? [], cropBox, zoomScale),
            pins: fields.mapPins,
            roads: fields.mapRoutes,
            labels,
            decorations: this.carryDecorations(app.mapDecorations ?? [], { width: app.mapWidth, height: app.mapHeight }, { width: targetWidth, height: targetHeight }, translate),
            layerSets: fields.layerSets,
            owners: fields.layerSets.length ? owners : null,
            influences: fields.influences ?? null,
            mesh: fields.mesh,
            parentRun: RunCells.forRegion(app, cropBox, zoomScale),
        };
    }

    /**
     * What a cut delivered, kept with the regional world's map as its `cutBase` blob (see
     * RegionalRecord and Blobs): the land inputs (the strokes, faults, rivers and masks), the
     * pins, routes, labels and decorations, the region levels with their owners, and the
     * influences, as the cut gave them. A later release compares the map with it to tell the
     * regional world's own edits from what it inherited (`claude/v5-r-regional-diff.md` §6).
     * @param {object} payload - From createPayload.
     * @param {Object<string, string>|null} owners - Its encoded owner arrays.
     * @returns {object}
     */
    static cutBase(payload, owners) {
        const pick = (key) => (payload[key] === undefined ? null : payload[key]);
        return {
            version: 1,
            history: pick("history"),
            tectonicFaults: pick("tectonicFaults"),
            manualRivers: pick("manualRivers"),
            landMasks: pick("landMasks"),
            mapPins: pick("mapPins"),
            mapRoutes: pick("mapRoutes"),
            mapLabels: pick("mapLabels"),
            mapDecorations: pick("mapDecorations"),
            layerSets: pick("layerSets"),
            owners: owners ?? null,
            influences: pick("influences"),
        };
    }

    /**
     * The parent's Generate settings as the regional map keeps them (see GeneratorSettings.
     * panelSettings): its ages with their eras, strifes and events, the world sliders, the name
     * style and the output switches. The seed is the regional map's own (a seed the parent chose
     * for its runs is not carried). An event's place moves onto the regional map with the rest; a
     * place outside it is dropped, so the event falls back as with none chosen (the largest realm,
     * or the largest coastal or river town).
     * @param {object} [settings] - The parent's generatorSettings.
     * @param {{x: number, y: number}} cropBox
     * @param {number} zoomScale
     * @param {number} targetWidth
     * @param {number} targetHeight
     */
    static carrySettings(settings, cropBox, zoomScale, targetWidth, targetHeight) {
        const carried = panelSettings(settings);
        carried.seed = "";
        const move = (place) => {
            if (!place) return null;
            const x = (place.x - cropBox.x) * zoomScale;
            const y = (place.y - cropBox.y) * zoomScale;
            return x >= 0 && y >= 0 && x < targetWidth && y < targetHeight ? { x, y } : null;
        };
        for (const age of carried.ages) for (const event of age.events) if ("place" in event) event.place = move(event.place);
        return carried;
    }

    /**
     * Gives the payload the parent's regions and routes on the display mesh, carried onto the
     * regional map's own mesh (see RegionalMesh.extractRegionalVectors). Without a mesh session
     * (the parent's mesh could not be prepared) the regional map has no regions or routes.
     *
     * @returns {Object<string, string>|null} The regional map's encoded owner arrays.
     */
    static #meshVectors(app, payload, cropBox, zoomScale) {
        if (!app.meshSession) {
            payload.mapRoutes = [];
            return null;
        }

        app.meshSession.setLayerSets(app.layerSets);
        const { fields, owners } = extractRegionalVectors({
            session: app.meshSession,
            layerSets: app.layerSets,
            routes: app.mapRoutes,
            pins: payload.mapPins,
            influences: app.meshSession.influences ?? null,
            childMapData: { mapWidth: payload.mapWidth, mapHeight: payload.mapHeight, seed: payload.seed, params: payload.params, world: payload.world },
            crop: { x: cropBox.x, y: cropBox.y },
            zoom: zoomScale,
        });
        Object.assign(payload, fields);
        // The influences painted on the parent come too, on the regional map's own cells
        if (!payload.influences) delete payload.influences;
        return owners;
    }

    /**
     * The parent's ground either side of the crop, which the regional map's climate reads when
     * it looks upwind past its own left or right edge (see UpwindMargin). Returns a function of
     * the crop and zoom, since those are settled after the parent's settings are read here.
     */
    static #buildUpwindMargin(app, parentState) {
        const { params } = MapStateManager.getDerivedMapParameters(parentState, app.customBiomeColors ?? {});
        const parent = {
            elevation: app.currentElevationData ?? null,
            width: app.mapWidth,
            height: app.mapHeight,
            windDistance: ProceduralEngine.getWindDistance(app.mapWidth, params),
            margin: app.upwindMargin ?? null,
        };
        return (cropBox, zoomScale) => UpwindMargin.build(parent, cropBox, zoomScale);
    }

    /**
     * Works out the regional map a drawn crop makes: its size, its zoom, its grid, and the part of
     * the parent it actually shows.
     *
     * A regional map keeps its parent's grid size in pixels, so a scene made from it is played at
     * the same zoom as its parent's; what changes is the ground a cell covers, which shrinks with
     * the zoom. Foundry always starts a scene's grid at the scene's top-left corner, and the grid
     * itself cannot be shifted, so the two grids line up only when:
     * - the zoom is a whole number: every parent cell is then exactly zoom x zoom regional cells
     *   on a square grid, and on a hex grid every parent hex's centre is a regional hex's centre
     *   (the hex pattern repeats every two rows, and a whole number of those fits each parent's);
     * - the crop's top-left corner sits where the parent's grid pattern starts again (see
     *   #gridPeriod): a cell corner on a square grid, the same place in the pattern on a hex grid.
     * The crop is therefore fitted round what was drawn:
     * - The zoom is the requested width over the drawn crop's, to the nearest whole number (at
     *   least 1, and enough for the parent to fill the width).
     * - The regional map is the requested width, and its height the drawn crop's at that zoom to
     *   the nearest pixel; the crop is that size in the parent's pixels, centred where the drawn
     *   one was, so it grows or shrinks a little to fit the zoom.
     * - Its corner moves to the nearest start of the parent's grid pattern, kept inside the parent
     *   by moving back a whole period if needed.
     * The zoom is the same across and down, so the latitude range matches the terrain.
     *
     * A gridless parent has nothing to line up with: the zoom is the requested width divided by
     * the crop's, and the crop keeps its corner (its height moves by under a pixel). A crop cut
     * without lining up with the grid (`align` false; Ken, 2026-11-20: on a hex grid the pattern
     * repeats only every two rows or columns, so a small crop could land far from where it was
     * drawn) is fitted the same way, and its grid does not line up with its parent's.
     *
     * Regional maps used to scale the grid with the zoom instead, so each parent cell stayed one
     * cell: a regional map of a regional map at x4 each time had a grid of 800 pixels on a 50 pixel
     * parent, too large to play on or to zoom out from in Foundry.
     *
     * @param {{x: number, y: number, width: number, height: number}} cropBox - The crop as drawn, in the parent's pixels.
     * @param {number} baseTargetWidth - The requested width of the regional map.
     * @param {{type: string, size: number}} grid - The parent's grid type ("none", "square", "hexR" or "hexC") and size.
     * @param {number} mapWidth - The parent's width.
     * @param {number} mapHeight - The parent's height.
     * @param {{align?: boolean}} [options] - align false: keep the crop where it was drawn, the grid
     *     not lined up (see above). True by default.
     * @returns {{cropBox: {x: number, y: number, width: number, height: number}, zoomScale: number, targetWidth: number, targetHeight: number, gridSize: number}}
     *   The crop the regional map shows, the zoom, the regional map's size and its grid size.
     */
    static planCrop(cropBox, baseTargetWidth, grid, mapWidth, mapHeight, { align = true } = {}) {
        const gridSize = Math.max(this.#MIN_GRID, Number(grid.size) || this.#MIN_GRID);
        const period = align ? this.#gridPeriod(grid.type, gridSize) : null;
        const requestedWidth = Math.max(1, Math.round(baseTargetWidth));
        const drawnWidth = Math.max(1, cropBox.width);

        // A whole-number zoom when there is a grid to line up, large enough that the parent fills the width
        const zoomScale = period ? Math.max(1, Math.round(requestedWidth / drawnWidth), Math.ceil(requestedWidth / mapWidth - 1e-9)) : requestedWidth / drawnWidth;

        // The size, no larger than the parent can show at this zoom
        const targetWidth = Math.min(requestedWidth, Math.max(1, Math.floor(mapWidth * zoomScale + 1e-9)));
        const targetHeight = Math.min(Math.max(1, Math.floor(mapHeight * zoomScale + 1e-9)), Math.max(1, Math.round(cropBox.height * zoomScale)));
        const width = targetWidth / zoomScale;
        const height = targetHeight / zoomScale;

        if (!period) {
            const x = Math.max(0, Math.min(mapWidth - width, cropBox.x));
            const y = Math.max(0, Math.min(mapHeight - height, cropBox.y + (cropBox.height - height) / 2));
            return { cropBox: { x, y, width, height }, zoomScale, targetWidth, targetHeight, gridSize };
        }
        const x = this.#snapToPeriod(cropBox.x + (cropBox.width - width) / 2, period.x, mapWidth - width);
        const y = this.#snapToPeriod(cropBox.y + (cropBox.height - height) / 2, period.y, mapHeight - height);
        return { cropBox: { x, y, width, height }, zoomScale, targetWidth, targetHeight, gridSize };
    }

    /** The smallest grid size Foundry allows (see FILRODENSWMB.LIMITS.MIN_GRID_SIZE). */
    static #MIN_GRID = FILRODENSWMB.LIMITS.MIN_GRID_SIZE;

    /**
     * How far apart, across and down, the points are where a grid's pattern starts again, in the
     * grid's own pixels; null for a gridless map. A square grid repeats every cell. A hex grid's
     * size is the distance between its flat sides, and its offset rows (or columns) make the
     * pattern repeat every two of them: two rows of pointed-top hexes are 1.5 hex heights, which
     * is size x sqrt(3), apart (and likewise across for flat-topped columns).
     */
    static #gridPeriod(type, size) {
        if (type === "square") return { x: size, y: size };
        if (type === "hexR") return { x: size, y: size * Math.sqrt(3) };
        if (type === "hexC") return { x: size * Math.sqrt(3), y: size };
        return null;
    }

    /** The multiple of `step` nearest `value`, between 0 and `limit` (moving back a step if needed). */
    static #snapToPeriod(value, step, limit) {
        const last = Math.max(0, Math.floor(limit / step + 1e-9));
        return Math.min(last, Math.max(0, Math.round(value / step))) * step;
    }

    static #applyScaleToState(state, cropBox, zoomScale, targetWidth, targetHeight, originalMapHeight, gridSize) {
        state.mapWidth = targetWidth;
        state.mapHeight = targetHeight;

        state["noise.offsetX"] = (state["noise.offsetX"] + cropBox.x) * zoomScale;
        state["noise.offsetY"] = (state["noise.offsetY"] + cropBox.y) * zoomScale;
        state["noise.moistureOffset"] = (state["noise.moistureOffset"] || FILRODENSWMB.NOISE.OFFSET_MOISTURE) * zoomScale;
        state["noise.tempOffset"] = (state["noise.tempOffset"] || FILRODENSWMB.NOISE.OFFSET_TEMP) * zoomScale;
        // The wind distance is not scaled here. It is set by createPayload from
        // TerrainVersion.getRegionalWindDistance, because the right value depends on the crop's
        // shape rather than its zoom (getWindDistance already scales it by the map's size).

        state["noise.elevation.scale"] *= zoomScale;
        state["noise.moisture.scale"] *= zoomScale;
        state["noise.temperature.scale"] = (state["noise.temperature.scale"] || FILRODENSWMB.NOISE.TEMPERATURE.SCALE) * zoomScale;

        const originalLatTop = state.latTop;
        const latRange = Math.abs(originalLatTop - state.latBottom);
        state.latTop = originalLatTop - (cropBox.y / originalMapHeight) * latRange;
        state.latBottom = originalLatTop - ((cropBox.y + cropBox.height) / originalMapHeight) * latRange;
        state.gridSize = gridSize;

        // The scale bar keeps its place on the land it was over, on or off (it may be turned on
        // later), and its ticks their length on the map: one the parent set by hand keeps measuring
        // true, its distance per tick rounded (see worldScaleTick) with the tick fitted to it
        state.cartographyScaleX = ((state.cartographyScaleX ?? FILRODENSWMB.UI.REGIONAL_CROP.PADDING) - cropBox.x) * zoomScale;
        state.cartographyScaleY = ((state.cartographyScaleY ?? originalMapHeight - FILRODENSWMB.UI.REGIONAL_CROP.PADDING) - cropBox.y) * zoomScale;
        if (state.cartographyScaleMatchWorld !== true) {
            const { value, intervalPx } = scaleBarTick(state, originalMapHeight);
            const tick = worldScaleTick(value / intervalPx / zoomScale, intervalPx);
            state.cartographyScaleValue = tick.value;
            state.cartographyScaleInterval = Math.max(1, Math.round(tick.intervalPx));
        }
    }

    /**
     * The elevation each of the parent's slope and Level strokes anchors to (see
     * BrushEngine.resolveAnchors), or an empty map if the parent's terrain is not available.
     */
    static #resolveAnchors(app, seaLevel) {
        const engine = app.brushEngine;
        if (!engine?.resolveAnchors || !app.baseElevationData) return new Map();
        return engine.resolveAnchors(app.baseElevationData, seaLevel, ProceduralOrchestrator.getBaseRoughness(app));
    }

    /**
     * Converts fault lines and hotspot chains into the regional map's pixels, scaling their
     * thickness with the crop as brush sizes are, so a fault is as wide in the world on the
     * regional map as on its parent. (Its noise and its hotspot spacing follow the zoom in
     * TectonicEngine, so the two together make the fault look the same.)
     *
     * A fault is kept when its width reaches into the crop anywhere, not only when one of its
     * points lies inside: a fault crossing the crop between two points outside it, or running
     * just outside its edge, still deforms the terrain inside.
     */
    static #translateFaults(faults, cropBox, zoomScale, targetWidth, targetHeight) {
        const translated = [];

        for (const fault of faults) {
            const scaled = platform.utils.deepClone(fault);
            scaled.thickness = (fault.thickness || FILRODENSWMB.TECTONICS.DEFAULT_THICKNESS) * zoomScale;
            scaled.points = (fault.points ?? []).map((point) => ({
                ...point,
                x: (point.x - cropBox.x) * zoomScale,
                y: (point.y - cropBox.y) * zoomScale,
            }));

            // A tectonic feature reaches further from its line than its thickness (a rift's shoulders,
            // a hotspot chain's volcanoes), so each fault is kept by its own reach. A kept fault
            // keeps its whole line, even the parts far outside the crop: a feature is laid out along
            // its whole length (a hotspot chain's volcanoes, a range's taper towards its ends), so
            // cutting the line would change the part inside the crop.
            if (this.#reachesCrop(scaled.points, TectonicFeatureEngine.reachOf(scaled), targetWidth, targetHeight)) translated.push(scaled);
        }

        return translated;
    }

    /**
     * Whether a line of points, widened by `reach` on every side, overlaps the regional map. The
     * test uses the line's bounding box, so it may keep a line that passes near a corner without
     * entering; that costs nothing, since a fault outside the map changes no pixel.
     */
    static #reachesCrop(points, reach, targetWidth, targetHeight) {
        if (points.length === 0) return false;

        const xs = points.map((point) => point.x);
        const ys = points.map((point) => point.y);
        return Math.max(...xs) + reach >= 0 && Math.min(...xs) - reach <= targetWidth && Math.max(...ys) + reach >= 0 && Math.min(...ys) - reach <= targetHeight;
    }

    /**
     * Converts every land mask into the regional map's pixels, keeping all of them.
     *
     * Unlike other vector features, a land mask cannot be dropped just because none of its points
     * falls inside the crop: a crop taken from the middle of a large continent has no mask points
     * inside it at all, yet the continent's mask is exactly what makes it land. Masks wholly
     * outside the crop still shape it too, since guided terrain is shaped by coastlines up to
     * Continent Scale away. Keeping them all is what lets the regional map build the same
     * coastline its parent did (see ProceduralEngine.generateGuidedTopography); the terrain
     * pass works out which ones are near enough to matter.
     */
    static #translateLandMasks(landMasks, cropBox, zoomScale) {
        return landMasks.map((mask) => {
            const translated = platform.utils.deepClone(mask);
            translated.points = translated.points.map((point) => ({
                x: (point.x - cropBox.x) * zoomScale,
                y: (point.y - cropBox.y) * zoomScale,
            }));
            return translated;
        });
    }

    /**
     * The custom rivers a regional map gets, in its pixels: each whose line crosses the crop, even
     * with no point of its own inside it, or whose channel does (it winds along its line, so it can
     * enter where the line passes just outside; #riverInflows gives such a river no spring).
     */
    static carryRivers(app, cropBox, zoomScale) {
        const inside = (point) => point.x >= cropBox.x && point.x <= cropBox.x + cropBox.width && point.y >= cropBox.y && point.y <= cropBox.y + cropBox.height;
        const channels = new Map((app.currentRiverData?.vectors ?? []).filter((vector) => vector.customId).map((vector) => [vector.customId, vector]));
        const crosses = (river) => {
            const { points } = river;
            if (points.some(inside) || points.some((point, i) => i > 0 && this.#segmentCrosses(points[i - 1], point, cropBox))) return true;
            const channel = channels.get(river.id);
            return !!channel && channel.path.slice(0, (channel.guided ?? 0) + 1).some(inside);
        };
        const rivers = (app.manualRivers ?? [])
            .filter((river) => river.points && crosses(river))
            .map((river) => {
                const carried = platform.utils.deepClone(river);
                const move = (point) => {
                    point.x = (point.x - cropBox.x) * zoomScale;
                    point.y = (point.y - cropBox.y) * zoomScale;
                };
                if (carried.label?.x !== undefined) move(carried.label);
                carried.points.forEach(move);
                return carried;
            });
        return this.guideRivers(app, this.#scaleRiverWidths(rivers, zoomScale), cropBox);
    }

    /** Whether the line from `a` to `b` passes through a box (Liang and Barsky's test). */
    static #segmentCrosses(a, b, box) {
        let from = 0;
        let to = 1;
        for (const [start, step, low, high] of [
            [a.x, b.x - a.x, box.x, box.x + box.width],
            [a.y, b.y - a.y, box.y, box.y + box.height],
        ]) {
            if (step === 0) {
                if (start < low || start > high) return false;
                continue;
            }
            const one = (low - start) / step;
            const two = (high - start) / step;
            from = Math.max(from, Math.min(one, two));
            to = Math.min(to, Math.max(one, two));
        }
        return from <= to;
    }

    /**
     * Records on each custom river how much wider than its Width it is drawn and carved
     * (`widthScale`, compounding through crops of crops), so it is as wide in the world as on
     * the parent map. The Width itself stays as it was, since it also picks the channel's depth
     * (see HydrologyEngine).
     */
    static #scaleRiverWidths(rivers, zoomScale) {
        for (const river of rivers) river.widthScale = (river.widthScale ?? 1) * zoomScale;
        return rivers;
    }

    /**
     * The decorations a regional map gets. An image the user supplied is cropped as any item is
     * (kept if its centre is on the regional map). A decoration the module draws is map furniture
     * rather than a place, so the regional map keeps it at the same place relative to the map (a
     * compass at 85% across and 78% down stays there) and the same size relative to the map's
     * shorter side; otherwise most regional maps would lose the compass in their parent's corner.
     *
     * @param {object[]} decorations - The parent's, in their order (which is their drawing order).
     * @param {{width: number, height: number}} parent - The parent map's size.
     * @param {{width: number, height: number}} target - The regional map's size.
     * @param {function(object[]): object[]} translate - Crops and moves a list of items.
     * @returns {object[]}
     */
    static carryDecorations(decorations, parent, target, translate) {
        const shrink = Math.min(target.width, target.height) / Math.min(parent.width, parent.height);
        return decorations.flatMap((decoration) => {
            if (!DrawnDecoration.isDrawn(decoration)) return translate([decoration]);
            const carried = structuredClone(decoration);
            carried.x = (decoration.x / parent.width) * target.width;
            carried.y = (decoration.y / parent.height) * target.height;
            if (Number.isFinite(decoration.size)) carried.size = decoration.size * shrink;
            return [carried];
        });
    }

    /**
     * On a map whose custom rivers are guided (see TerrainVersion.usesGuidedRivers), each custom
     * river carries over the way it runs on this map (`reversed`), so the regional map's river
     * runs the same way whatever the land at the crop's edges, and, where it flows into the crop
     * along its corridor, the flow it has gathered by then (`inflow`), so it enters as wide as it
     * is here.
     *
     * @param {object} app - The studio, with the map's traced rivers.
     * @param {object[]} rivers - The custom rivers as the regional map gets them (changed in place).
     * @param {{x: number, y: number, width: number, height: number}} cropBox - The crop, in this map's pixels.
     * @returns {object[]} `rivers`.
     */
    static guideRivers(app, rivers, cropBox) {
        if (!TerrainVersion.usesGuidedRivers(app.uiState)) return rivers;
        const vectors = app.currentRiverData?.vectors ?? [];
        const flows = app.currentRiverData?.network?.flows;
        const inside = (point) => point.x >= cropBox.x && point.x < cropBox.x + cropBox.width && point.y >= cropBox.y && point.y < cropBox.y + cropBox.height;
        for (const river of rivers) {
            const original = app.manualRivers.find((each) => each.id === river.id);
            const vector = vectors.find((each) => each.customId === river.id);
            if (!original?.points?.length || !vector?.path.length) continue;
            const first = original.points[0];
            const last = original.points.at(-1);
            const rises = vector.path[0];
            river.reversed = ExactMath.hypot(rises.x - last.x, rises.y - last.y) < ExactMath.hypot(rises.x - first.x, rises.y - first.y);
            delete river.inflow;
            const entry = vector.path.findIndex((point, i) => i > 0 && inside(point) && !inside(vector.path[i - 1]));
            if (entry > 0 && entry < (vector.guided ?? 0) && flows?.get(vector.id)) river.inflow = flows.get(vector.id)[entry];
        }
        return rivers;
    }

    /**
     * A spring for every river that flows into the crop from outside it, placed where the river
     * crosses the crop's edge and carrying the flow the river has gathered by then (`inflow`, in
     * baseline pixels of river upstream, see RiverNetwork). Without these, the regional map would
     * only have the rivers whose sources lie inside it: a great river crossing the region would
     * vanish, and the rest would all start as narrow streams.
     *
     * Only a river's first entry into the crop gets a spring. If it leaves and comes back, its
     * return is traced from the first spring anyway, or joins the river that spring starts. A
     * custom river needs none where it enters along its own line: the line is carried over.
     *
     * @returns {object[]} Spring pins, in the regional map's pixels.
     */
    static #riverInflows(app, cropBox, zoomScale, targetWidth, targetHeight) {
        const rivers = app.currentRiverData?.vectors ?? [];
        const flows = app.currentRiverData?.network?.flows;
        if (!flows) return [];

        const inside = (point) => point.x >= cropBox.x && point.x < cropBox.x + cropBox.width && point.y >= cropBox.y && point.y < cropBox.y + cropBox.height;
        const pins = [];
        for (const river of rivers) {
            const entry = river.path.findIndex((point, i) => i > 0 && inside(point) && !inside(river.path[i - 1]));
            // A custom river entering along its own line (or its corridor) is carried over as a
            // custom river
            if (entry < 0 || entry < (river.authored || river.guided || 0)) continue;

            const point = river.path[entry];
            pins.push({
                // From the river's id, so two cuts of the same crop give the same spring
                id: `${river.id}-inflow`,
                name: platform.i18n.localize("FILRODENSWMB.UI.RiverInflow"),
                x: this.#clampInside((point.x - cropBox.x) * zoomScale, targetWidth),
                y: this.#clampInside((point.y - cropBox.y) * zoomScale, targetHeight),
                type: "spring",
                radius: FILRODENSWMB.DISPLAY.PIN_RADIUS,
                visibility: "all",
                inflow: flows.get(river.id)?.[entry] ?? 0,
            });
        }
        return pins;
    }

    /** A coordinate kept a pixel inside the map, so a spring on the edge is traced from a real pixel. */
    static #clampInside(value, size) {
        return Math.min(size - 2, Math.max(1, Math.round(value)));
    }

    /** The cultures with their homelands in the regional map's pixels, those outside it left out. */
    static #translateCultures(cultures, cropBox, zoomScale, targetWidth, targetHeight) {
        return cultures.map((culture) => ({
            ...platform.utils.deepClone(culture),
            homelands: (culture.homelands ?? [])
                .map((point) => ({ x: (point.x - cropBox.x) * zoomScale, y: (point.y - cropBox.y) * zoomScale }))
                .filter((point) => point.x >= 0 && point.y >= 0 && point.x < targetWidth && point.y < targetHeight),
        }));
    }

    static #translateVectorList(list, cropBox, zoomScale, targetWidth, targetHeight) {
        const newList = [];
        const buffer = FILRODENSWMB.LIMITS.OVERFLOW_BUFFER;

        for (const item of list) {
            const translated = platform.utils.deepClone(item);
            let isVisible = false;

            if (translated.label?.x !== undefined) {
                translated.label.x = (translated.label.x - cropBox.x) * zoomScale;
                translated.label.y = (translated.label.y - cropBox.y) * zoomScale;
            }

            if (translated.x !== undefined && translated.y !== undefined) {
                translated.x = (translated.x - cropBox.x) * zoomScale;
                translated.y = (translated.y - cropBox.y) * zoomScale;

                if (translated.x >= -buffer && translated.x <= targetWidth + buffer && translated.y >= -buffer && translated.y <= targetHeight + buffer) {
                    isVisible = true;
                }
            } else if (translated.points) {
                for (const pt of translated.points) {
                    pt.x = (pt.x - cropBox.x) * zoomScale;
                    pt.y = (pt.y - cropBox.y) * zoomScale;

                    if (pt.x >= 0 && pt.x <= targetWidth && pt.y >= 0 && pt.y <= targetHeight) {
                        isVisible = true;
                    }
                }
            }

            if (isVisible) newList.push(translated);
        }
        return newList;
    }
}
