import { CUSTOM_DEPOSIT, CUSTOM_ROCK } from "../layers/GeologyKeys.js";
import { panelSettings } from "../generator/GeneratorSettings.js";
import { FILRODENSWMB } from "../../../config.js";
import { RangeCurve } from "../../../kernel/util/RangeCurve.js";
import { BiomeRuleEngine } from "../generation/BiomeRuleEngine.js";
import { BiomePlacement } from "../generation/BiomePlacement.js";
import { TerrainVersion } from "../tools/TerrainVersion.js";
import { FaultThickness } from "../tools/FaultThickness.js";
import { PAINT_BRUSH } from "../tools/PaintStrokes.js";
import { platform } from "../../../platform/index.js";
import { VectorHistory } from "./VectorHistory.js";
import { TerrainBuffers } from "./TerrainBuffers.js";

export class MapStateManager {
    /**
     * Allocates the memory buffers required for procedural generation, at the map's size (see
     * TerrainBuffers.allocate). A stand-in app with no `terrain` (the tests') is given the fields
     * directly.
     * @param {Object} app - The MapStudio instance.
     */
    static allocateBuffers(app) {
        if (app.terrain instanceof TerrainBuffers) {
            app.terrain.allocate(app.mapWidth, app.mapHeight);
            return;
        }
        const buffers = new TerrainBuffers();
        buffers.allocate(app.mapWidth, app.mapHeight);
        for (const field of TerrainBuffers.FIELDS) app[field] = buffers[field];
    }

    /**
     * Computes the next sequential ID for a new custom biome, and permanently reserves it by
     * advancing `state.nextCustomBiomeId` - the returned ID is never handed out again, even
     * once the biome that used it is deleted. Custom biome IDs are plain integers rather than
     * GUIDs (unlike Quick Styles) because they're written directly into the currentBiomeOverrides
     * raster buffer as pixel values, and reusing one isn't safe: onDeleteCustomBiome
     * (MapDialogManager) deliberately leaves a deleted biome's old ID sitting in painted pixels
     * and brush strokes rather than scrubbing it out, so undo/redo can restore the paint just by
     * bringing the biome back (see ProceduralEngine.resolveBiomeLookup's doc comment) - handing
     * that same ID to an unrelated new biome would make it silently inherit that leftover paint.
     *
     * `state.nextCustomBiomeId` is absent on maps saved before this counter existed; those fall
     * back to the old highest-existing-ID scheme, which is exactly as safe as it always was for
     * a map that has no already-deleted biome IDs to collide with yet.
     * @param {object} state - The map's uiState (read customBiomes, written back with the new counter).
     * @returns {number} The ID to assign to the new biome.
     */
    static getNextCustomBiomeId(state) {
        if (state.nextCustomBiomeId) {
            return state.nextCustomBiomeId++;
        }
        const currentIds = (state.customBiomes || []).map((biome) => biome.id);
        const id = currentIds.length > 0 ? Math.max(...currentIds) + 1 : FILRODENSWMB.LIMITS.CUSTOM_BIOME_START_ID;
        state.nextCustomBiomeId = id + 1;
        return id;
    }

    /**
     * The River Meander value for a map saved before it existed, from the legacy River Meander
     * value it saved (random noise on the river trace, 0 to MEANDER_JITTER_MAX). No noise means
     * the default meander and the most noise twice the default, so a map whose rivers were set to
     * wander more keeps meandering more.
     * @param {number} jitter - The saved legacy value.
     * @returns {number}
     */
    static riverMeanderFromJitter(jitter) {
        const channels = FILRODENSWMB.HYDROLOGY.CHANNELS;
        const share = Math.min(1, Math.max(0, (jitter ?? 0) / FILRODENSWMB.HYDROLOGY.MEANDER_JITTER_MAX));
        return channels.MEANDER * (1 + share);
    }

    /**
     * Builds the baseline state for a new map based on its resolution.
     */
    static buildDefaultUiState(width, height) {
        const baseline = Math.max(FILRODENSWMB.DEFAULTS.MAP_WIDTH, FILRODENSWMB.DEFAULTS.MAP_HEIGHT) || FILRODENSWMB.LIMITS.BASELINE_DIMENSION;
        const maxDim = Math.max(width, height);
        const ratio = maxDim / baseline;

        return {
            generationEngine: FILRODENSWMB.DEFAULTS.ENGINE,

            // A new map is always built with the current terrain generation rules, and is never
            // a regional map until RegionalExtractor makes one (see TerrainVersion).
            terrainVersion: FILRODENSWMB.TERRAIN_VERSION.CURRENT,
            world: null,
            // Whether the generator's outputs were made with a different km scale than the map has now (see MapStudio's area factor setting)
            generatorStale: false,
            // A new map follows the current generator rules (see GeneratorRevision); a regional map
            // takes its parent's (see RegionalExtractor)
            generatorRevision: FILRODENSWMB.GENERATOR.REVISION,
            // The Generate panel's settings: the run's seed (empty for the map's), name style,
            // world multipliers and output switches (see GeneratePanel)
            generatorSettings: panelSettings(),
            cultures: [],
            // Set when the owner of a legacy map declined updating it and asked not to be asked
            // again (see TerrainUpgrade.dismiss); never true for a map built at the current revision.
            terrainUpgradeDismissed: false,

            mapWidth: width,
            mapHeight: height,
            gridType: "square",
            gridSize: 50,
            gridVisible: false,
            detailLevel: FILRODENSWMB.DETAIL.EVERYTHING,
            avoidLabelOverlaps: true,
            // The symbol size (see SymbolScale): null for Auto
            symbolSize: null,
            hiddenLabelStyles: [],
            hiddenLevels: [],
            hideRegionFills: false,

            terrainBrushTool: "raise",
            biomesBrushTool: "paint",
            sceneBrushTool: "crop",

            brushSize: PAINT_BRUSH.DEFAULT_SIZE,
            brushStrength: 0.02,
            brushFeather: 0.4,
            // The Influences tool's kind, mode and brush (see InfluenceView and InfluencePainter)
            influenceKind: "capacity",
            influencePaintMode: "raise",
            influenceStrength: FILRODENSWMB.GENERATOR.INFLUENCES.BRUSH.STRENGTH.DEFAULT,
            influenceFeather: FILRODENSWMB.GENERATOR.INFLUENCES.BRUSH.FEATHER.DEFAULT,
            brushBiome: FILRODENSWMB.BIOME_IDS.GRASSLAND,
            customBiomes: [],
            nextCustomBiomeId: FILRODENSWMB.LIMITS.CUSTOM_BIOME_START_ID,
            // The world's underground biomes and the built-in ones' changed colours (see UndergroundBiomes)
            undergroundBiomes: [],
            undergroundBiomeColors: {},
            // The world's rock and deposit types (see GeologyTypes): none of its own at first
            customRocks: [],
            customDeposits: [],
            nextCustomRockId: CUSTOM_ROCK.FIRST_ID,
            nextCustomDepositId: CUSTOM_DEPOSIT.FIRST_ID,
            geologyColors: {},

            mapSeed: FILRODENSWMB.DEFAULTS.SEED,
            // Whether a Flat map's ground starts with the surface texture (chosen when it is created)
            flatTexture: false,
            seaLevel: FILRODENSWMB.DEFAULTS.SEA_LEVEL,
            globalTemp: FILRODENSWMB.DEFAULTS.GLOBAL_TEMP,
            seasonOffset: 0,
            latTop: FILRODENSWMB.DEFAULTS.LAT_TOP,
            latBottom: FILRODENSWMB.DEFAULTS.LAT_BOTTOM,
            globalMoisture: FILRODENSWMB.DEFAULTS.GLOBAL_MOISTURE,
            "noise.offsetX": 0,
            "noise.offsetY": 0,
            // No field sets these: a regional map takes its own from its parent (see RegionalExtractor)
            "noise.moistureOffset": FILRODENSWMB.NOISE.OFFSET_MOISTURE,
            "noise.tempOffset": FILRODENSWMB.NOISE.OFFSET_TEMP,
            windDistance: FILRODENSWMB.CLIMATE.WIND_DISTANCE,

            "noise.elevation.scale": Math.min(Math.max(FILRODENSWMB.LIMITS.NOISE_SCALE_MIN, Math.round(FILRODENSWMB.NOISE.ELEVATION.SCALE * ratio)), FILRODENSWMB.LIMITS.NOISE_SCALE_MAX),
            "noise.elevation.octaves": FILRODENSWMB.NOISE.ELEVATION.OCTAVES,
            "noise.elevation.stretch": FILRODENSWMB.NOISE.ELEVATION.STRETCH,
            "noise.moisture.scale": Math.min(Math.max(FILRODENSWMB.LIMITS.NOISE_SCALE_MIN, Math.round(FILRODENSWMB.NOISE.MOISTURE.SCALE * ratio)), FILRODENSWMB.LIMITS.NOISE_SCALE_MAX),
            "noise.moisture.octaves": FILRODENSWMB.NOISE.MOISTURE.OCTAVES,
            "noise.temperature.scale": Math.min(Math.max(FILRODENSWMB.LIMITS.NOISE_SCALE_MIN, Math.round(FILRODENSWMB.NOISE.TEMPERATURE.SCALE * ratio)), FILRODENSWMB.LIMITS.NOISE_SCALE_MAX),

            tectonicPlates: FILRODENSWMB.GENERATION.TECTONIC_PLATES,
            coastlineFracture: FILRODENSWMB.GENERATION.COASTLINE_FRACTURE,
            continentalGrouping: FILRODENSWMB.GENERATION.CONTINENTAL_GROUPING,
            shelfRange: FILRODENSWMB.GENERATION.SHELF_RANGE,
            coastalPlain: FILRODENSWMB.GENERATION.COASTAL_PLAIN,
            continentScale: FILRODENSWMB.GENERATION.CONTINENT_SCALE,
            oceanScale: FILRODENSWMB.GENERATION.OCEAN_SCALE,
            oceanRidges: FILRODENSWMB.GENERATION.OCEAN_RIDGES,

            activeFeatureMode: "spring",
            // A Guided map's land masks in Map setup (see MaskTool, FA4c): the bar's mode, and what Draw makes
            maskMode: "select",
            sceneMode: "addMask",
            // Rock and deposits on the Geology map (see GeologyRockTool): its mode, the rock painted and the deposit type placed
            geologyMode: "select",
            geologyRock: "granite",
            geologyDeposit: "ore",
            // The Caverns tool on an Underground map (see CavernTool): its mode, and Draw's Detail
            cavernMode: "select",
            cavernDetail: 2,
            // The Biomes tool on an Underground map (see UndergroundBiomeTool, Sub B2b4): Paint or Erase, and the biome painted (its key; the first dry-floor biome while none)
            undergroundPaintMode: "paint",
            undergroundBrushBiome: "",
            // The Links tool (see LinkTool): its mode and Place's kind; and whether Show's Links is on
            linkMode: "select",
            linkKind: "caveMouth",
            linksShown: true,
            riverDensity: FILRODENSWMB.HYDROLOGY.RIVER_DENSITY,
            springsBaked: false,
            faultType: "convergent",
            faultThickness: FaultThickness.limits(width).default,
            faultStrength: FILRODENSWMB.TECTONICS.DEFAULT_STRENGTH,
            faultStyle: FILRODENSWMB.TECTONICS.FEATURES.RANGE.DEFAULT_STYLE,
            riverWidth: 4,
            liveFeatureUpdates: true,

            contourInterval: FILRODENSWMB.DISPLAY.CONTOUR_INTERVAL,
            reliefShading: FILRODENSWMB.DISPLAY.RELIEF_SHADING,
            // The 3D view's Relief Emphasis (see Scene3D), set from its slider there
            reliefEmphasis: FILRODENSWMB.DISPLAY.THREE_D.RELIEF.EMPHASIS,
            seabedRelief: FILRODENSWMB.DISPLAY.WATER.SEABED_RELIEF,
            waterClarity: FILRODENSWMB.DISPLAY.WATER.CLARITY,
            waterHue: FILRODENSWMB.DISPLAY.WATER.HUE,
            waterSaturation: FILRODENSWMB.DISPLAY.WATER.SATURATION,
            biomeAlphaActive: FILRODENSWMB.DISPLAY.BIOME_ALPHA_ACTIVE,
            biomeAlphaInactive: FILRODENSWMB.DISPLAY.BIOME_ALPHA_INACTIVE,
            maxLakeSize: FILRODENSWMB.HYDROLOGY.MAX_LAKE_SIZE,
            springAltOffset: FILRODENSWMB.HYDROLOGY.SPRING_ALTITUDE_OFFSET,
            springMoistMin: FILRODENSWMB.HYDROLOGY.SPRING_MOISTURE_MIN,
            meanderJitter: FILRODENSWMB.HYDROLOGY.MEANDER_JITTER,
            riverMeander: FILRODENSWMB.HYDROLOGY.CHANNELS.MEANDER,
            riverWidthScale: FILRODENSWMB.HYDROLOGY.CHANNELS.WIDTH,
            altCooling: FILRODENSWMB.CLIMATE.ALTITUDE_COOLING,
            freezingThreshold: FILRODENSWMB.CLIMATE.FREEZING_THRESHOLD,

            activeIcon: "map_pin",
            activeInfraMode: "pin",
            // The pin style new pins take (see PinStyles), or "custom" for the icon, colour and scale below
            activePinStyle: "custom",
            // The map's pin styles: null until PinStyles.ensure gives a map its default set
            customPinStyles: null,
            pinColor: "#ffffff",
            pinScale: FILRODENSWMB.PINS.DEFAULT_SCALE,
            // The modes of pins and labels: select or place (see PickTool). Every tool with a
            // Select mode is in it while nothing is being edited (see MapStudio#returnToSelect)
            pinToolMode: "select",
            labelToolMode: "select",
            // The Routes tool's edit mode: select, draw or edit (see RouteTool)
            routeToolMode: "select",
            // How closely a traced stroke is kept, in mesh cells (see RouteTool)
            routeDetail: FILRODENSWMB.MESH.ROUTE_DRAW.DETAIL.DEFAULT,
            // The line and leg mode a new route starts with, which also show and edit the picked route, and the transport it is made for
            routeColor: "#ffffff",
            routeThickness: 2,
            routeStyle: "solid",
            routeOutline: true,
            routeSmoothing: false,
            routeMode: "terrain",
            routeSpanWater: false,
            routeTransport: "road",
            activeRouteQuickStyle: "custom",
            // A new map starts with the route styles for roads and sea lanes; a saved map keeps its own
            customRouteStyles: FILRODENSWMB.ROUTES.DEFAULT_STYLES.map(({ nameKey, ...style }) => ({ ...style, name: platform.i18n.localize(nameKey) })),

            referenceImage: "",
            referenceAlpha: 0.5,
            referenceScale: 1,
            referenceX: width / 2,
            referenceY: height / 2,

            regionPresets: FILRODENSWMB.REGIONS.PRESETS,
            // The Regions tool's edit mode: select, paint, erase, fill, lasso or claim (see RegionPainter)
            regionPaintMode: "select",
            // Whether every level is drawn while painting, rather than only the one being painted (see MeshIntegration.renderRegions)
            regionShowAll: false,
            regionOpacity: FILRODENSWMB.DISPLAY.REGION_OPACITY,
            activeRegionQuickStyle: "custom",
            customRegionStyles: [],

            labelFontFamily: FILRODENSWMB.LABELS?.DEFAULT_FONT,
            labelFontSize: FILRODENSWMB.LABELS?.DEFAULT_SIZE,
            labelFillColor: FILRODENSWMB.LABELS?.DEFAULT_COLOR,
            labelMaxChars: 0,
            labelJustify: "left",
            // Labels were always bold before they could choose (see LabelFonts), and new ones still start so
            labelBold: true,
            labelItalic: false,
            activeLabelQuickStyle: "custom",
            nextLabelText: platform.i18n.localize(FILRODENSWMB.LABELS.DEFAULT_TEXT),
            // A new map starts with a few label styles in the vendored faces, so it can look like an
            // atlas without choosing any; a saved map keeps its own (see MapStudio's load)
            customLabelStyles: FILRODENSWMB.LABELS.DEFAULT_STYLES.map(({ nameKey, ...style }) => ({ ...style, name: platform.i18n.localize(nameKey) })),

            // The thematic layers shown over the map (one colour layer, any line layers) and the colour
            // layer's opacity (see ThematicView)
            thematic: { fill: null, lines: [], opacity: FILRODENSWMB.THEMATIC.OPACITY },
            // The age the History tool shows (see HistoryView): null for the age before the present
            historyAge: null,
            // The Travel tool's way of travel, speeds (km a day), band width (null for automatic) and
            // start (see TravelView)
            travel: { mode: "foot", season: "year", speeds: { ...FILRODENSWMB.TRAVEL_TIME.SPEEDS }, interval: null, start: null },
            // The map's unit (see MapUnit): the name every distance shown is labelled with
            mapUnit: FILRODENSWMB.MAP_UNIT.DEFAULT,
            // The unit's size and settlement maps' smaller unit: none until set (see MapUnit.unitOf)
            mapUnitKm: null,
            mapSmallUnit: null,
            mapSmallUnitPer: null,
            cartographyScaleEnable: false,
            // A new map's scale bar measures the world as it is (see MapUnit.scaleBarTick)
            cartographyScaleMatchWorld: true,
            cartographyScaleValue: 1,
            cartographyScaleInterval: 100,
            cartographyScaleMajorTicks: 4,
            cartographyScaleMinorTicks: 4,
            cartographyBorderEnable: false,
            cartographyBorderStyle: "solid",
            cartographyBorderColor: "#000000",
            cartographyScaleX: 50,
            cartographyScaleY: height - 50,

            regionalTargetWidth: 1000,
            regionalTargetHeight: 1000,
            regionalInfill: false,
            // Cut regional world…'s crop fitted to the map's grid, so the two grids line up (see RegionalExtractor.planCrop)
            regionalAlignGrid: true,
        };
    }

    /**
     * Records the vector state as it is now as an undo step (see VectorHistory), before an edit
     * changes it.
     */
    static pushVectorState(app) {
        // A decoration changed on a map that keeps its decorations itself is a step of its own history (FA4d)
        if (app.decorationStep?.()) return;
        VectorHistory.push(app, VectorHistory.snapshot(app));
    }

    /**
     * Syncs the active UI state from the DOM, then gets derived map parameters. The tool panel is
     * read only while it shows the map read, of the world open now (see MapStudio's panelOf): one
     * drawn from another map, or the world before, however late its draw landed, holds that
     * one's values.
     */
    static getMapParameters(app) {
        // After the studio has closed (a save still under way, say) there are no inputs to read,
        // and the state already holds every value they last showed
        // (nor while another map than the one shown is read, whose fields they don't show; see MapStudio.onMap)
        const element = app.readingAway ? null : app.root;
        // The Cartography tool's fields show the map in view's settings (FA4d), which are the UI
        // state's only on the Surface map
        const panel = app.panelOf === undefined ? null : element?.querySelector(".fwmb-context-panel");
        const anothers = !!panel && !(app.panelOf && panel.dataset.panelOf === app.panelOf);
        const ownCartography = !!app.cartographySettings && app.cartographySettings !== app.uiState;
        for (const key of element ? Object.keys(app.uiState) : []) {
            if (ownCartography && key.startsWith("cartography")) continue;
            const input = element.querySelector(`[name="${key}"]`);
            if (!input || (anothers && panel.contains(input))) continue;

            if (key === "mapSeed" || key === "gridType" || key === "generationEngine") {
                app.uiState[key] = input.value;
            } else {
                // A slider on a power curve holds its value apart from its position (see RangeCurve)
                const parsed = Number.parseFloat(RangeCurve.read(input));
                if (!Number.isNaN(parsed)) {
                    app.uiState[key] = parsed;
                }
            }
        }

        return this.getDerivedMapParameters(app.uiState, app.customBiomeColors);
    }

    /**
     * A map's grid size as Foundry will use it: never below the smallest grid Foundry allows
     * (FILRODENSWMB.LIMITS.MIN_GRID_SIZE). The map's grid, the exported scene and its grid data
     * all use this, so they always describe the same cells.
     *
     * @param {number} size - A stored or entered grid size.
     * @returns {number} The grid size in pixels.
     */
    static gridSizeOf(size) {
        return Math.max(FILRODENSWMB.LIMITS.MIN_GRID_SIZE, Math.round(Number(size)) || FILRODENSWMB.LIMITS.MIN_GRID_SIZE);
    }

    /**
     * Converts raw state strings/numbers into the final parameters needed by ProceduralEngine.
     */
    static getDerivedMapParameters(state, customBiomeColors) {
        const compiledPalette = {};
        for (const [key, id] of Object.entries(FILRODENSWMB.BIOME_IDS)) {
            const rgb = customBiomeColors[key] || FILRODENSWMB.BIOMES[key] || [0, 0, 0];
            compiledPalette[id] = rgb;
            compiledPalette[key] = rgb;
        }
        for (const cb of state.customBiomes || []) {
            compiledPalette[cb.id] = cb.color;
        }

        // Where each biome may appear (dry land, under water, on the water's surface), by id, so
        // ProceduralEngine.resolveBiomeLookup can check a painted override's placement in O(1)
        // per pixel. See BiomePlacement.
        const biomeSides = BiomePlacement.buildSidesTable(state.customBiomes || []);

        const params = {
            seaLevel: state.generationEngine === "advanced" ? 0.35 : state.seaLevel,
            tectonicPlates: state.tectonicPlates,
            coastlineFracture: state.coastlineFracture,
            continentalGrouping: state.continentalGrouping,
            shelfRange: state.shelfRange,
            coastalPlain: state.coastalPlain,
            flatTexture: state.flatTexture === true,
            continentScale: state.continentScale,
            oceanScale: state.oceanScale,
            oceanRidges: state.oceanRidges,
            globalTemp: state.globalTemp,
            seasonOffset: state.seasonOffset,
            latTop: state.latTop,
            latBottom: state.latBottom,
            globalMoisture: state.globalMoisture,
            riverDensity: state.riverDensity,
            // Values that depend on the map's terrain revision, already resolved into plain
            // numbers so the generation engines never need to know which revision they serve.
            terrain: TerrainVersion.getTerrainParams(state),
            noise: {
                offsetX: state["noise.offsetX"],
                offsetY: state["noise.offsetY"],
                moistureOffset: state["noise.moistureOffset"] ?? FILRODENSWMB.NOISE.OFFSET_MOISTURE,
                tempOffset: state["noise.tempOffset"] ?? FILRODENSWMB.NOISE.OFFSET_TEMP,
                elevation: {
                    scale: 1 / state["noise.elevation.scale"],
                    octaves: state["noise.elevation.octaves"],
                    stretch: state["noise.elevation.stretch"],
                },
                moisture: {
                    scale: 1 / state["noise.moisture.scale"],
                    octaves: state["noise.moisture.octaves"],
                },
                temperature: {
                    scale: 1 / (state["noise.temperature.scale"] || FILRODENSWMB.NOISE.TEMPERATURE.SCALE),
                    octaves: FILRODENSWMB.NOISE.TEMPERATURE.OCTAVES,
                },
            },
            hydrology: {
                maxLakeSize: state.maxLakeSize,
                springAltOffset: state.springAltOffset,
                springMoistMin: state.springMoistMin,
                meanderJitter: state.meanderJitter,
                riverMeander: state.riverMeander ?? FILRODENSWMB.HYDROLOGY.CHANNELS.MEANDER,
                riverWidthScale: state.riverWidthScale ?? FILRODENSWMB.HYDROLOGY.CHANNELS.WIDTH,
            },
            climate: {
                altCooling: state.altCooling,
                freezingThreshold: state.freezingThreshold,
                windDistance: state.windDistance ?? FILRODENSWMB.CLIMATE.WIND_DISTANCE,
            },
            biomePalette: compiledPalette,
            biomeSides,
            customColors: customBiomeColors,
            // Compiled once per generation, not per pixel - see BiomeRuleEngine's own doc
            // comment for why. Custom biomes with no rules yet (rules: [] or undefined)
            // simply contribute zero rows, so this is a no-op until rules actually exist.
            customBiomeRules: BiomeRuleEngine.compile(state.customBiomes || []),
            display: {
                contourInterval: state.contourInterval,
                reliefShading: state.reliefShading,
                reliefEmphasis: state.reliefEmphasis,
                seabedRelief: state.seabedRelief,
                waterClarity: state.waterClarity,
                waterHue: state.waterHue,
                waterSaturation: state.waterSaturation,
                biomeAlphaActive: state.biomeAlphaActive,
                biomeAlphaInactive: state.biomeAlphaInactive,
                regionOpacity: state.regionOpacity,
            },
            cartography: {
                scaleEnable: state.cartographyScaleEnable,
                scaleMatchWorld: state.cartographyScaleMatchWorld === true,
                scaleInterval: state.cartographyScaleInterval,
                scaleValue: state.cartographyScaleValue,
                scaleMajorTicks: state.cartographyScaleMajorTicks,
                scaleMinorTicks: state.cartographyScaleMinorTicks,
                scaleX: state.cartographyScaleX,
                scaleY: state.cartographyScaleY,
                borderEnable: state.cartographyBorderEnable,
                borderStyle: state.cartographyBorderStyle,
                borderColor: state.cartographyBorderColor,
            },
        };

        // A map whose sea is a sea of cloud (the Aerial map's, Layers 4), and the temperature beneath
        // it that its climate is read from (see ProceduralEngine.prepareClimate); neither on any other map
        if (state.cloudSea === true) params.cloudSea = true;
        if (state.climateBase) params.climate.base = state.climateBase;

        return { currentSeed: state.mapSeed, params };
    }
}
