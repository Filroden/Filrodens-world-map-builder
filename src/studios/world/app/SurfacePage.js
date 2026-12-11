/**
 * The Surface map's readable page in Foundry's journal (FA4b, §5 of its plan; see JournalPage):
 * built here in the World studio from the map's data with its world's settings merged in, as the
 * Foundry store built it before (its summary page). Every row that page had is kept (§10, 3): the
 * sections a GM reads first (Made, Holds, Topography, Climate, Hydrology, Links, Biome palette),
 * then the generator's working values (its noise scales and offsets, the display's settings) in
 * one last plain section, Generator settings.
 */
import { FILRODENSWMB } from "../../../config.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { unitOf } from "../../../kernel/data/MapUnit.js";
import { platform } from "../../../platform/index.js";
import { JournalPage } from "../../../shell/JournalPage.js";
import { BiomePlacement } from "../generation/BiomePlacement.js";
import { TerrainVersion } from "../tools/TerrainVersion.js";

/** Pin types that mark river sources (added or removed) rather than points of interest. */
const SPRING_PIN_TYPES = Object.freeze({ ADDED: "spring", REMOVED: "block_spring" });
/** The localisation key naming each grid type (see FILRODENSWMB.GRID_TYPES). */
const GRID_LABELS = Object.freeze({
    none: "FILRODENSWMB.UI.GridNone",
    square: "FILRODENSWMB.UI.GridSquare",
    hexR: "FILRODENSWMB.UI.GridHexRows",
    hexC: "FILRODENSWMB.UI.GridHexCols",
});
/** Below this a sea level change reads as none. */
const AS_MADE = 0.005;

const t = (key) => platform.i18n.localize(key);
const f = (key, values) => platform.i18n.format(key, values);
/** A number by the one precision rule (Measure), blank when there is none. */
const num = (value) => (Number.isFinite(value) ? Measure.number(value) : "");
/** A number kept as typed, with the language's grouping (an octave count, a plate count). */
const raw = (value) => (Number.isFinite(value) ? Measure.number(value, Number.isInteger(value) ? 0 : undefined) : "");

export const SurfacePage = Object.freeze({
    /**
     * The page (see JournalPage.render).
     * @param {object} payload - The map's data with its world's settings merged in.
     * @param {{title: string, links?: string[]}} options - Its title (the page's name), and its
     *     links to the Underground maps, a line each.
     * @returns {{name: string, title: string, lede: string, sections: object[]}}
     */
    of(payload, { title, links = [] }) {
        const params = payload.params ?? {};
        const engine = payload.generationEngine;
        const state = { generationEngine: engine, terrainVersion: payload.terrainVersion, world: payload.world, windDistance: params.climate?.windDistance, mapWidth: payload.mapWidth, mapHeight: payload.mapHeight };
        const coastline = TerrainVersion.usesCurrentCoastline(state);
        const heights = SurfacePage.heights(payload);
        const scales = SurfacePage.scales(params.noise);
        const zoom = TerrainVersion.resolveWorld(state).zoom ?? 1;
        const gridLabel = platform.i18n.localize(GRID_LABELS[payload.gridType] ?? payload.gridType ?? "");
        const features = SurfacePage.features(payload);
        const sections = [
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionMade"), [
                [t("FILRODENSWMB.JOURNAL.Seed"), { text: payload.seed ?? "", mono: true }],
                [t("FILRODENSWMB.JOURNAL.Resolution"), f("FILRODENSWMB.JOURNAL.ResolutionValue", { width: payload.mapWidth, height: payload.mapHeight })],
                [t("FILRODENSWMB.JOURNAL.Grid"), payload.gridType === "none" ? gridLabel : f("FILRODENSWMB.JOURNAL.GridValue", { type: gridLabel, size: payload.gridSize })],
                [t("FILRODENSWMB.JOURNAL.GenerationEngine"), SurfacePage.engineLabel(state)],
                // Only regional maps (crops of another map) are magnified, relative to the top of their chain
                [t("FILRODENSWMB.JOURNAL.RegionalZoom"), zoom === 1 ? null : f("FILRODENSWMB.JOURNAL.ZoomValue", { zoom: num(zoom) })],
            ]),
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionHolds"), Object.entries(features).map(([key, count]) => [t(key), Measure.count(count)]), { columns: [t("FILRODENSWMB.JOURNAL.FeatureType"), t("FILRODENSWMB.JOURNAL.FeatureCount")] }),
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionTopography"), [
                // Standard and Flat generate round a sea level the user sets; Advanced fixes it, Guided leaves it unused
                [t("FILRODENSWMB.JOURNAL.SeaLevel"), engine === "standard" || engine === "flat" ? heights.seaLevel : null],
                [t("FILRODENSWMB.JOURNAL.FlatTexture"), engine === "flat" ? platform.i18n.localize(params.flatTexture ? "Yes" : "No") : null],
                ...(engine === "advanced" ? [[t("FILRODENSWMB.JOURNAL.TectonicPlates"), raw(params.tectonicPlates)], [t("FILRODENSWMB.JOURNAL.CoastlineFracture"), num(params.coastlineFracture)], [t("FILRODENSWMB.JOURNAL.ShelfRange"), num(params.shelfRange)], [t("FILRODENSWMB.JOURNAL.ContinentalGrouping"), num(params.continentalGrouping)]] : []),
                ...(engine === "guided" ? [[t("FILRODENSWMB.JOURNAL.CoastlineFracture"), num(params.coastlineFracture)], [t("FILRODENSWMB.JOURNAL.ShelfRange"), num(params.shelfRange)], [t("FILRODENSWMB.JOURNAL.ContinentScale"), num(params.continentScale)]] : []),
                // The engines' second versions shape the coast and seabed with these; their first had none
                ...(coastline && engine === "advanced" ? [[t("FILRODENSWMB.JOURNAL.CoastalPlain"), num(params.coastalPlain)], [t("FILRODENSWMB.JOURNAL.ContinentScale"), num(params.continentScale)], [t("FILRODENSWMB.JOURNAL.OceanScale"), num(params.oceanScale)], [t("FILRODENSWMB.JOURNAL.OceanRidges"), num(params.oceanRidges)]] : []),
                ...(coastline && engine === "guided" ? [[t("FILRODENSWMB.JOURNAL.CoastalPlain"), num(params.coastalPlain)], [t("FILRODENSWMB.JOURNAL.OceanScale"), num(params.oceanScale)], [t("FILRODENSWMB.JOURNAL.OceanRidges"), num(params.oceanRidges)]] : []),
            ]),
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionClimate"), [
                [t("FILRODENSWMB.JOURNAL.TempBase"), num(params.globalTemp)],
                [t("FILRODENSWMB.JOURNAL.MoistBase"), num(params.globalMoisture)],
                [t("FILRODENSWMB.JOURNAL.SeasonOffset"), num(params.seasonOffset)],
                [t("FILRODENSWMB.JOURNAL.Latitudes"), Number.isFinite(params.latTop) || Number.isFinite(params.latBottom) ? f("FILRODENSWMB.JOURNAL.LatitudesValue", { top: num(params.latTop), bottom: num(params.latBottom) }) : null],
            ]),
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionHydrology"), [
                [t("FILRODENSWMB.JOURNAL.RiverDensity"), Number.isFinite(params.riverDensity) ? f("FILRODENSWMB.JOURNAL.PercentValue", { value: num(params.riverDensity) }) : null],
                [t("FILRODENSWMB.JOURNAL.SpringAltOffset"), heights.springAltOffset],
                [t("FILRODENSWMB.JOURNAL.SpringMoistMin"), num(params.hydrology?.springMoistMin)],
                [t("FILRODENSWMB.JOURNAL.RiverWidth"), num(params.hydrology?.riverWidthScale)],
                [t("FILRODENSWMB.JOURNAL.RiverMeander"), num(params.hydrology?.riverMeander)],
                [t("FILRODENSWMB.JOURNAL.AltCooling"), num(params.climate?.altCooling)],
                [t("FILRODENSWMB.JOURNAL.FreezingThreshold"), num(params.climate?.freezingThreshold)],
            ]),
            JournalPage.list(platform.i18n.localize("FILRODENSWMB.UI.LinksOnThisMap"), links),
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionBiomePalette"), SurfacePage.colours(payload).map(({ label, hex, placement }) => [label, { text: hex, mono: true, swatch: hex }, placement]), { columns: [t("FILRODENSWMB.JOURNAL.BiomeClassification"), t("FILRODENSWMB.JOURNAL.HexValue"), t("FILRODENSWMB.JOURNAL.BiomePlacement")], empty: t("FILRODENSWMB.JOURNAL.StandardPalette") }),
            // The generator's working values, last (§10, 3): a plain section, as Foundry's editor may remove a collapsible one
            JournalPage.table(t("FILRODENSWMB.JOURNAL.SectionGenerator"), [
                ...(engine === "standard"
                    ? [
                          [t("FILRODENSWMB.JOURNAL.NoiseOffset"), Number.isFinite(params.noise?.offsetX) || Number.isFinite(params.noise?.offsetY) ? f("FILRODENSWMB.JOURNAL.NoiseOffsetValue", { x: num(params.noise?.offsetX), y: num(params.noise?.offsetY) }) : null],
                          [t("FILRODENSWMB.JOURNAL.ElevScale"), num(scales.elevation)],
                          [t("FILRODENSWMB.JOURNAL.ElevOctaves"), raw(params.noise?.elevation?.octaves)],
                          [t("FILRODENSWMB.JOURNAL.ElevStretch"), num(params.noise?.elevation?.stretch)],
                      ]
                    : []),
                ...(engine === "advanced" || engine === "guided" ? [[t("FILRODENSWMB.JOURNAL.SurfaceRoughness"), raw(params.noise?.elevation?.octaves)], [t("FILRODENSWMB.JOURNAL.ErosionScale"), num(scales.elevation)]] : []),
                [t("FILRODENSWMB.JOURNAL.MoistScale"), num(scales.moisture)],
                [t("FILRODENSWMB.JOURNAL.MoistOctaves"), raw(params.noise?.moisture?.octaves)],
                [t("FILRODENSWMB.JOURNAL.TempScale"), num(scales.temperature)],
                [t("FILRODENSWMB.JOURNAL.TempOctaves"), raw(params.noise?.temperature?.octaves)],
                [platform.i18n.localize("FILRODENSWMB.UI.ContourInterval"), heights.contourInterval],
                [t("FILRODENSWMB.JOURNAL.ReliefShading"), num(params.display?.reliefShading)],
                [t("FILRODENSWMB.JOURNAL.SeabedRelief"), num(params.display?.seabedRelief)],
                [t("FILRODENSWMB.JOURNAL.AlphaActive"), num(params.display?.biomeAlphaActive)],
                [t("FILRODENSWMB.JOURNAL.AlphaInactive"), num(params.display?.biomeAlphaInactive)],
                [t("FILRODENSWMB.JOURNAL.RegionOpacity"), num(params.display?.regionOpacity)],
                [t("FILRODENSWMB.JOURNAL.WaterHue"), Number.isFinite(params.display?.waterHue) ? f("FILRODENSWMB.JOURNAL.DegreesValue", { value: num(params.display.waterHue) }) : null],
                [t("FILRODENSWMB.JOURNAL.WaterSaturation"), num(params.display?.waterSaturation)],
                [t("FILRODENSWMB.JOURNAL.WaterClarity"), num(params.display?.waterClarity)],
            ]),
        ];
        return { name: title, title, lede: t("FILRODENSWMB.JOURNAL.LedeSurface"), sections: sections.filter(Boolean) };
    },

    /**
     * The settings that are heights, in the world's unit (the Units track): Sea level as the change
     * it makes from the land as made, the contour interval and the springs' least height above the
     * sea. The model keeps each as elevation (km = elevation × 10).
     * @param {object} payload
     * @returns {{seaLevel: string, contourInterval: string, springAltOffset: string}}
     */
    heights(payload) {
        const unit = unitOf(payload);
        const kmPer = FILRODENSWMB.MESH.METRES_PER_UNIT / 1000;
        const height = (elevation) => (Number.isFinite(elevation) ? Measure.distance(unit, elevation * kmPer) : "");
        const sea = Number.isFinite(payload.params?.seaLevel) ? payload.params.seaLevel : FILRODENSWMB.DEFAULTS.SEA_LEVEL;
        const change = ((sea - FILRODENSWMB.DEFAULTS.SEA_LEVEL) * kmPer) / unit.km;
        const words = Math.abs(change) < AS_MADE ? "FILRODENSWMB.UI.MeasureAsMade" : change > 0 ? "FILRODENSWMB.UI.MeasureRaisedBy" : "FILRODENSWMB.UI.MeasureLoweredBy";
        return {
            seaLevel: platform.i18n.format(words, { value: Measure.number(Math.abs(change)), unit: unit.name }),
            contourInterval: height(payload.params?.display?.contourInterval),
            springAltOffset: height(payload.params?.hydrology?.springAltOffset),
        };
    },

    /**
     * The noise scales as their sliders show them: the map keeps each as its reciprocal (the
     * frequency the engines multiply by), so a slider's 250 is saved as 0.004.
     * @param {object} [noise]
     */
    scales(noise) {
        const fromFrequency = (frequency) => (frequency > 0 ? 1 / frequency : null);
        return { elevation: fromFrequency(noise?.elevation?.scale), moisture: fromFrequency(noise?.moisture?.scale), temperature: fromFrequency(noise?.temperature?.scale) };
    },

    /**
     * How many of each kind of feature the map holds, by its row's key. Procedural rivers are not
     * counted: they are made from the terrain each time the map loads.
     * @param {object} payload
     * @returns {Object<string, number>}
     */
    features(payload) {
        const pins = payload.mapPins || [];
        const countPins = (type) => pins.filter((pin) => pin.type === type).length;
        // A map at vector schema version 4 keeps its regions in its layer sets' levels, each a region tier
        const layers = payload.regionLayers || (payload.layerSets || []).flatMap((set) => set.levels || []);
        const springs = countPins(SPRING_PIN_TYPES.ADDED);
        const blocked = countPins(SPRING_PIN_TYPES.REMOVED);
        return {
            "FILRODENSWMB.JOURNAL.FeatureCustomRivers": payload.manualRivers?.length ?? 0,
            "FILRODENSWMB.JOURNAL.FeatureSpringsAdded": springs,
            "FILRODENSWMB.JOURNAL.FeatureSpringsRemoved": blocked,
            "FILRODENSWMB.JOURNAL.FeatureTectonic": payload.tectonicFaults?.length ?? 0,
            "FILRODENSWMB.JOURNAL.FeaturePointsOfInterest": pins.length - springs - blocked,
            "FILRODENSWMB.JOURNAL.FeatureRoutes": payload.mapRoutes?.length ?? 0,
            "FILRODENSWMB.JOURNAL.FeatureRegionLayers": layers.length,
            "FILRODENSWMB.JOURNAL.FeatureRegions": layers.reduce((total, layer) => total + (layer.regions?.length ?? 0), 0),
            "FILRODENSWMB.JOURNAL.FeatureLabels": payload.mapLabels?.length ?? 0,
            "FILRODENSWMB.JOURNAL.FeatureDecorations": payload.mapDecorations?.length ?? 0,
        };
    },

    /** The engine's name as the engine list shows it, with its version where it has had more than one ("Guided v2"). */
    engineLabel(state) {
        const nameKey = TerrainVersion.ENGINE_NAMES[state.generationEngine] ?? null;
        if (!nameKey) return state.generationEngine ?? "";
        return platform.i18n.format("FILRODENSWMB.UI.EngineVersion", { name: platform.i18n.localize(nameKey), version: TerrainVersion.getDisplayVersion(state) });
    },

    /**
     * The biome palette's rows: every built-in biome whose colour was changed, then every custom
     * biome, each with its colour and placement.
     * @param {object} payload
     * @returns {Array<{label: string, hex: string, placement: string}>}
     */
    colours(payload) {
        const { i18n } = platform;
        const builtIn = Object.entries(payload.params?.customColors || {}).map(([key, rgb]) => ({ label: i18n.localize(`FILRODENSWMB.BIOMES.${key}`), hex: ColorMath.rgbToHex(rgb), placement: i18n.localize(BiomePlacement.labelOf(BiomePlacement.placementOfBuiltIn(key)) ?? "") }));
        const custom = (payload.customBiomes || []).map((biome) => ({ label: biome.name ?? "", hex: ColorMath.rgbToHex(biome.color), placement: i18n.localize(BiomePlacement.labelOf(BiomePlacement.placementOfCustom(biome)) ?? "") }));
        return [...builtIn, ...custom];
    },
});
