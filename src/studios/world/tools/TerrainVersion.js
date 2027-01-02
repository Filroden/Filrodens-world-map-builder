import { FILRODENSWMB } from "../../../config.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Everything that differs between revisions of the terrain generation rules, in one place.
 *
 * A map's terrain is never stored: it is regenerated from the saved settings each time the map is
 * opened. Improving the generation rules would therefore change every map already saved, so each
 * map records the revision it was made with (`terrainVersion`, see FILRODENSWMB.TERRAIN_VERSION)
 * and this class turns that number into the plain values the rest of the module works with.
 *
 * The generation engines never read the version themselves. They are handed ordinary parameters
 * (such as a number of extra noise octaves) whose legacy value reproduces the old behaviour
 * exactly, so supporting an older revision costs a default value rather than a second code path.
 * If support for an old revision is ever dropped, the change is confined to this file.
 *
 * Nothing here touches Foundry globals, so it can be exercised directly from Node.
 */
export class TerrainVersion {
    /**
     * The revision a saved map (or a map's uiState) was built with. Anything saved before the
     * revision number existed carries no value and is revision 1.
     *
     * @param {object|null} source - A saved map payload or a uiState object.
     * @returns {number} The terrain revision.
     */
    static getVersion(source) {
        return source?.terrainVersion ?? FILRODENSWMB.TERRAIN_VERSION.LEGACY;
    }

    /**
     * How many noise octaves to add to the elevation, moisture and temperature noise, on top of
     * their own octave counts, so a regional map fills in finer terrain and biome detail instead
     * of simply magnifying its parent.
     *
     * Each octave doubles the noise frequency, so a map zoomed in by a factor of Z needs log2(Z)
     * more octaves to keep the same amount of detail per pixel as its parent. The extra octaves
     * are normalised against the slider's octave count (see ProceduralEngine#fbm), so they add
     * small-scale variation without shifting the coarse shape the parent map already shows.
     *
     * Revision 1 maps always get 0, which reproduces their original terrain exactly.
     *
     * @param {object} state - The map's uiState (reads terrainVersion and world).
     * @returns {number} A whole number of extra octaves, 0 or more.
     */
    static getExtraOctaves(state) {
        if (this.getVersion(state) < FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return 0;

        const zoom = state.world?.zoom ?? 1;
        if (zoom <= 1) return 0;

        return Math.round(ExactMath.log2(zoom));
    }

    /**
     * Whether a map uses the current coastline rules (see
     * FILRODENSWMB.TERRAIN_VERSION.COASTLINE_ENGINES): coastline settings measured relative to
     * the map's size, and the current coastal profile, with Continental Shelf and Coastal Plains
     * as bands of set width along the coast. Only from revision 2 on; a legacy map
     * keeps the fixed pixel sizes and the coastal profile it was made with.
     *
     * @param {object} state - A uiState object (reads terrainVersion and generationEngine).
     * @returns {boolean}
     */
    static usesCurrentCoastline(state) {
        if (this.getVersion(state) < FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return false;
        return FILRODENSWMB.TERRAIN_VERSION.COASTLINE_ENGINES.includes(state.generationEngine);
    }

    /**
     * How many times larger than the baseline map (FILRODENSWMB.LIMITS.BASELINE_DIMENSION pixels
     * across its longer side) the map at the top of this map's chain of crops is. Pixel-sized
     * coastline settings are multiplied by this, so they cover the same fraction of the world on
     * a map of any size; 1 for any map that does not normalise its settings.
     *
     * The top map's size, not this map's, decides it: a regional map shows part of the same
     * world, so it must use the same settings as the map it was cropped from.
     *
     * @param {object} state - A uiState object.
     * @returns {number} The scale, 1 for a baseline-sized map.
     */
    static getResolutionScale(state) {
        if (!this.usesCurrentCoastline(state)) return 1;

        const world = this.resolveWorld(state);
        const rootW = world.rootW ?? state.mapWidth / world.zoom;
        const rootH = world.rootH ?? state.mapHeight / world.zoom;
        return Math.max(rootW, rootH) / FILRODENSWMB.LIMITS.BASELINE_DIMENSION;
    }

    /**
     * How many octaves to add to the coastline and land-detail noise of an engine using the current
     * coastline rules (see usesCurrentCoastline). Like getExtraOctaves, but it counts every doubling
     * of pixels per unit of the world, whether it comes from zooming into a regional map or from the
     * top map simply being larger than the baseline: a 2000 pixel map is the baseline world drawn at
     * twice the density, and gets the same extra detail a x2 regional map of a baseline map would.
     *
     * For any other engine this is the same as getExtraOctaves.
     *
     * @param {object} state - A uiState object.
     * @returns {number} A whole number of extra octaves, 0 or more.
     */
    static getDetailOctaves(state) {
        if (this.getVersion(state) < FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return 0;

        const density = this.resolveWorld(state).zoom * this.getResolutionScale(state);
        if (density <= 1) return 0;

        return Math.round(ExactMath.log2(density));
    }

    /**
     * Everything that depends on a map's terrain revision, resolved into the plain values the
     * generation engines read from `params.terrain` (see MapStateManager.getDerivedMapParameters).
     *
     * `world` always has every field filled in: a map that was never cropped is its own top map,
     * and for a legacy regional map, whose position and top map are unknown, the engines treat
     * it as starting at the top map's corner and use its own size divided by its zoom. The
     * terrain engines that read `world` (guided and current tectonic terrain) can never be on a
     * legacy regional map, since regional maps could not be made from them before the current
     * revision. Relief shading reads only its zoom and size, which are right for any map.
     *
     * `fillEnclosedCoast` fixes a coastline distance that the legacy revision left at zero when no
     * coastline fell inside the map (a map entirely inside, or entirely outside, its land masks);
     * see ProceduralEngine.generateGuidedTopography.
     *
     * `coastalBuffers` selects the current coastal profile (see
     * FILRODENSWMB.GENERATION.COASTAL_PROFILE) rather than the legacy one.
     *
     * `faultFrame` is where fault lines read their noise and space their hotspot volcanoes (see
     * TectonicEngine.applyTectonicFaults). From revision 2 on it is the map's place in
     * the top map, so a regional map's faults match its parent's. A legacy map keeps its own
     * pixels, so its faults stay exactly as they were; for a map that was never cropped the two
     * are the same anyway.
     *
     * `currentRivers` selects the current river rules (see usesCurrentRivers).
     *
     * `currentHotspots` gives hotspot islands the look of the map's land (see usesCurrentHotspots).
     *
     * `guidedRivers` traces custom rivers within a corridor round the line drawn (see
     * usesGuidedRivers).
     *
     * `centripetalLines` builds tectonic features along the centripetal curve through their points
     * (see usesCentripetalLines).
     *
     * `symbolRivers` draws a regional map's rivers as a map symbol, at its own pixel size rather
     * than magnified by the zoom (see usesSymbolRivers).
     *
     * `exactDistances` finds each point's nearest coastline (and ridge line) exactly, from
     * revision 2 on; a legacy map keeps the jump flood, whose rare near misses are part of
     * its terrain.
     *
     * @param {object} state - A uiState object.
     * @returns {{extraOctaves: number, detailOctaves: number, resolutionScale: number, fillEnclosedCoast: boolean, coastalBuffers: boolean, world: object, faultFrame: object, currentRivers: boolean, currentHotspots: boolean, guidedRivers: boolean, centripetalLines: boolean, symbolRivers: boolean, exactDistances: boolean}}
     */
    static getTerrainParams(state) {
        const world = this.resolveWorld(state);
        const zoom = world.zoom;
        const isCurrent = this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_2;

        return {
            extraOctaves: this.getExtraOctaves(state),
            detailOctaves: this.getDetailOctaves(state),
            resolutionScale: this.getResolutionScale(state),
            fillEnclosedCoast: isCurrent,
            coastalBuffers: this.usesCurrentCoastline(state),
            world: {
                zoom,
                originX: world.originX ?? 0,
                originY: world.originY ?? 0,
                rootW: world.rootW ?? state.mapWidth / zoom,
                rootH: world.rootH ?? state.mapHeight / zoom,
            },
            faultFrame: isCurrent ? { zoom, originX: world.originX ?? 0, originY: world.originY ?? 0 } : { zoom: 1, originX: 0, originY: 0 },
            currentRivers: this.usesCurrentRivers(state),
            currentHotspots: this.usesCurrentHotspots(state),
            guidedRivers: this.usesGuidedRivers(state),
            centripetalLines: this.usesCentripetalLines(state),
            symbolRivers: this.usesSymbolRivers(state),
            exactDistances: isCurrent,
        };
    }

    /**
     * Whether a legacy map, not a regional one, uses an engine whose coastline rules have changed
     * (see usesCurrentCoastline). Every such map comes out differently under the current rules,
     * whatever its size, since its coastal profile changes.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static isLegacyCoastline(state) {
        if (this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return false;
        if (this.isLegacyRegional(state)) return false;

        return FILRODENSWMB.TERRAIN_VERSION.COASTLINE_ENGINES.includes(state.generationEngine);
    }

    /**
     * Whether updating a legacy coastline map (see isLegacyCoastline) also scales its
     * pixel-sized coastline settings, because it is not the baseline size.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static isLegacyResized(state) {
        return this.isLegacyCoastline(state) && Math.max(state.mapWidth, state.mapHeight) !== FILRODENSWMB.LIMITS.BASELINE_DIMENSION;
    }

    /**
     * Whether updating this map to the current rules could change it at all: a legacy regional
     * map (see isLegacyRegional), a legacy map whose engine's coastline rules have changed (see
     * isLegacyCoastline), a legacy map with fault lines, which the update replaces with
     * tectonic features (see hasLegacyFaults), or a map made before the current river rules
     * (see isLegacyRivers; whether it actually has rivers to change is measured on the open map,
     * see TerrainUpgrade.assess), or a revision 2 map with a tectonic feature or a custom river
     * (see hasRevision3Changes), or a revision 3 regional map (see hasRevision4Changes). No other
     * map can change, so no other map is offered an update.
     *
     * @param {object} state - A uiState object.
     * @param {object[]} [faults] - The map's fault lines and tectonic features.
     * @param {object[]} [rivers] - The map's custom rivers.
     * @returns {boolean}
     */
    static isUpgradeCandidate(state, faults = [], rivers = []) {
        return this.isLegacyRegional(state) || this.isLegacyCoastline(state) || this.hasLegacyFaults(state, faults) || this.isLegacyRivers(state) || this.hasRevision3Changes(state, faults, rivers) || this.hasRevision4Changes(state);
    }

    /**
     * What revision 3 changes on a revision 2 map: its hotspot chains (`hotspots`), its other
     * tectonic features (`features`: ranges, rifts and subduction zones, built along the
     * centripetal curve, see usesCentripetalLines) and its custom rivers (`rivers`), the only
     * things revision 3 builds differently (see usesCurrentHotspots and usesGuidedRivers). All
     * false on a map at any other revision: a revision 1 map's update reports its own changes,
     * which take in these (see TerrainUpgrade.assess).
     *
     * @param {object} state - A uiState object.
     * @param {object[]} [faults] - The map's tectonic features.
     * @param {object[]} [rivers] - The map's custom rivers.
     * @returns {{hotspots: boolean, features: boolean, rivers: boolean}}
     */
    static revision3Changes(state, faults = [], rivers = []) {
        if (this.getVersion(state) !== FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return { hotspots: false, features: false, rivers: false };
        const types = FILRODENSWMB.TECTONICS.FEATURES.TYPES;
        const lined = new Set([types.RANGE, types.RIFT, types.SUBDUCTION]);
        return {
            hotspots: (faults ?? []).some((fault) => fault.type === types.HOTSPOT),
            features: (faults ?? []).some((fault) => lined.has(fault.type) && fault.points?.length >= 3),
            rivers: (rivers ?? []).length > 0,
        };
    }

    /**
     * Whether updating a revision 2 map to revision 3 changes it (see revision3Changes).
     *
     * @param {object} state - A uiState object.
     * @param {object[]} [faults] - The map's tectonic features.
     * @param {object[]} [rivers] - The map's custom rivers.
     * @returns {boolean}
     */
    static hasRevision3Changes(state, faults = [], rivers = []) {
        const changes = this.revision3Changes(state, faults, rivers);
        return changes.hotspots || changes.features || changes.rivers;
    }

    /**
     * Whether a map draws its rivers as a map symbol (from revision 4 on): a regional map's river
     * is as wide as the same river would be on a top map of its pixel size, rather than its
     * parent's width magnified by the zoom (see RiverNetwork). A top map draws its rivers exactly
     * as before. A regional map from an earlier revision keeps its wider rivers until it is
     * updated or cut again.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static usesSymbolRivers(state) {
        return this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_4;
    }

    /**
     * What revision 4 changes on a revision 3 map: its rivers' drawn widths (`rivers`), on a
     * regional map only (see usesSymbolRivers); whether it has any rivers to change is measured on
     * the open map (see TerrainUpgrade.assess). False on a map at any other revision, and on a top
     * map, which revision 4 does not change at all.
     *
     * @param {object} state - A uiState object.
     * @returns {{rivers: boolean}}
     */
    static revision4Changes(state) {
        if (this.getVersion(state) !== FILRODENSWMB.TERRAIN_VERSION.REVISION_3) return { rivers: false };
        return { rivers: this.resolveWorld(state).zoom > 1 };
    }

    /**
     * Whether updating a revision 3 map to revision 4 could change it (see revision4Changes).
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static hasRevision4Changes(state) {
        return this.revision4Changes(state).rivers;
    }

    /**
     * The revision a regional map cut from this map is made with: from revision 2 on, its
     * parent's, so its tectonic features and custom rivers are built as its parent's are. A legacy
     * parent's regional map gets the current revision, since revision 1's rules cannot make a
     * regional map match its parent anyway (see canCreateRegionalMap). A parent still at
     * revision 2 has a tectonic feature or a custom river (any other moved to revision 3 as it
     * opened, see settledVersion), so its regional map is offered the update too, or moves to
     * revision 3 as it opens if the crop leaves none in it.
     *
     * A revision 3 parent's regional map is made at revision 4: revision 4 changes only how a
     * regional map draws its own rivers, nothing a regional map must match its parent in, so a
     * cut from a revision 3 regional map that was never updated draws its rivers as a map symbol
     * too.
     *
     * @param {object} parentState - The parent map's uiState.
     * @returns {number}
     */
    static getRegionalVersion(parentState) {
        const { REVISION_2, REVISION_3, REVISION_4, CURRENT } = FILRODENSWMB.TERRAIN_VERSION;
        const version = this.getVersion(parentState);
        if (version === REVISION_3) return REVISION_4;
        return version >= REVISION_2 ? version : CURRENT;
    }

    /**
     * The revision whose rules decide what a regional map cut at `version` takes from its parent,
     * which the crop fingerprint records (see CropFingerprint): `version` itself, but for
     * revision 4, which changes only how a regional map draws its own rivers, so it reads as
     * revision 3. A held regional world cut at revision 3 is then not marked Out of date only
     * because its parent's cut is now made at revision 4 (see getRegionalVersion).
     *
     * @param {number} version - The revision a cut is made at.
     * @returns {number}
     */
    static cutContentRevision(version) {
        const { REVISION_3, REVISION_4 } = FILRODENSWMB.TERRAIN_VERSION;
        return version === REVISION_4 ? REVISION_3 : version;
    }

    /**
     * The revision a map moves to as it opens, without being asked, or null if it stays where it
     * is: the latest revision that changes nothing about it, so it looks exactly as it did. A
     * revision 2 map that revision 3 does not change (see hasRevision3Changes) moves to revision 3,
     * and a revision 3 map that revision 4 does not change (a top map, see hasRevision4Changes) on
     * to revision 4. The move is kept with the map's next save, and from then on anything added to
     * it is built by the rules of the revision it moved to.
     *
     * @param {object} state - A uiState object.
     * @param {object[]} [faults] - The map's tectonic features.
     * @param {object[]} [rivers] - The map's custom rivers.
     * @returns {number|null}
     */
    static settledVersion(state, faults = [], rivers = []) {
        const { REVISION_2, REVISION_3, REVISION_4 } = FILRODENSWMB.TERRAIN_VERSION;
        const version = this.getVersion(state);
        let settled = version;
        if (settled === REVISION_2 && !this.hasRevision3Changes(state, faults, rivers)) settled = REVISION_3;
        if (settled === REVISION_3 && !this.hasRevision4Changes({ ...state, terrainVersion: REVISION_3 })) settled = REVISION_4;
        return settled === version ? null : settled;
    }

    /**
     * Whether a map moves to a later revision as it opens, without being asked (see
     * settledVersion).
     *
     * @param {object} state - A uiState object.
     * @param {object[]} [faults] - The map's tectonic features.
     * @param {object[]} [rivers] - The map's custom rivers.
     * @returns {boolean}
     */
    static settlesOnLoad(state, faults = [], rivers = []) {
        return this.settledVersion(state, faults, rivers) !== null;
    }

    /**
     * Whether a legacy map has any fault line of an original type. Maps from revision 2 on
     * draw tectonic features instead (see TectonicFeatureEngine), so updating the map converts
     * them. A fault is an original one unless it was saved at the feature revision.
     *
     * @param {object} state - A uiState object.
     * @param {object[]} faults - The map's fault lines.
     * @returns {boolean}
     */
    static hasLegacyFaults(state, faults) {
        if (this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_2) return false;
        return (faults ?? []).some((fault) => (fault.revision ?? 0) < FILRODENSWMB.TECTONICS.FEATURES.REVISION);
    }

    /**
     * Whether a regional map can be cut from this map.
     *
     * Standard and flat maps always can. A guided or tectonic map can from revision 2
     * on, since its terrain is then worked out in the top map's pixels, which is what lets a
     * regional map match it. A legacy one has to be updated first: a regional map uses at least
     * revision 2's rules, so it would not match a map still using the legacy ones.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static canCreateRegionalMap(state) {
        const engine = state.generationEngine;
        if (engine === "standard" || engine === "flat") return true;
        if (!FILRODENSWMB.TERRAIN_VERSION.COASTLINE_ENGINES.includes(engine)) return false;

        return !this.isLegacyCoastline(state);
    }

    /**
     * Whether a legacy map uses an engine revision 2 replaced outright (see
     * FILRODENSWMB.TERRAIN_VERSION.REPLACED_ENGINES), so an update gives it new terrain.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static isLegacyReplacedEngine(state) {
        return this.isLegacyCoastline(state) && FILRODENSWMB.TERRAIN_VERSION.REPLACED_ENGINES.includes(state.generationEngine);
    }

    /**
     * The version number to show beside a map's engine name, on every engine ("Guided v2", "Flat
     * v2", "Legacy terrain v1"): the map's terrain version, the rules its terrain is made with.
     * A version changes how maps look with every engine (tectonic features and rivers apply to all
     * of them), so every engine shows it, Legacy terrain included.
     *
     * @param {object} state - A uiState object (reads terrainVersion).
     * @returns {number}
     */
    static getDisplayVersion(state) {
        return this.getVersion(state);
    }

    /** Each engine's name in the engine list, in the list's order (the default first). */
    static ENGINE_NAMES = Object.freeze({
        advanced: "FILRODENSWMB.UI.EngineNameTectonics",
        guided: "FILRODENSWMB.UI.EngineNameGuided",
        flat: "FILRODENSWMB.UI.EngineNameFlat",
        standard: "FILRODENSWMB.UI.EngineNameLegacy",
    });

    /**
     * Whether a map uses the current river rules (from revision 2 on): rivers that follow
     * the slope's own direction and join a river they run beside, and custom rivers carved with
     * wide, gentle banks. A map from an earlier revision keeps the routes, lakes and carved
     * channels it was made with, and the River Meander value it saved still nudges its rivers'
     * routes as it always did.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static usesCurrentRivers(state) {
        return this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_2;
    }

    /**
     * Whether a map was made before the current river rules (see usesCurrentRivers).
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static isLegacyRivers(state) {
        return !this.usesCurrentRivers(state);
    }

    /**
     * Whether a map builds its hotspot chains by the revision 3 rules: each island stays where
     * the chain puts it, but takes the look of the map's own land above the sea (a coastal plain,
     * the engine's detail noise, a coast that wanders with Coastline Fracture), keeps a smooth
     * seabed with only a narrow shelf, and no summit rises far above the map's land (see
     * IslandLook). A map from an earlier revision keeps the chains it was made with.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static usesCurrentHotspots(state) {
        return this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_3;
    }

    /**
     * Whether a map's custom rivers follow the land within a corridor round the line drawn (from
     * revision 3 on), rather than running exactly along it. A map from an earlier revision keeps
     * the custom rivers it was made with.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static usesGuidedRivers(state) {
        return this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_3;
    }

    /**
     * Whether the lines a user places (fault lines and tectonic features, custom rivers) follow the
     * centripetal Catmull-Rom curve through their points (from revision 3 on), rather than the
     * uniform one, which can loop where two points lie close together beside long stretches (see
     * CatmullRom). The canvas draws them, and a click hits them, along the same curve their
     * terrain follows, so an older map keeps the uniform curve everywhere.
     *
     * @param {object} state - A uiState object.
     * @returns {boolean}
     */
    static usesCentripetalLines(state) {
        return this.getVersion(state) >= FILRODENSWMB.TERRAIN_VERSION.REVISION_3;
    }

    /**
     * The total zoom of a revision 1 regional map relative to the map at the top of its chain of
     * crops, recovered from its saved wind distance.
     *
     * Revision 1 never saved the zoom itself, but the regional extractor multiplied the wind
     * distance by each crop's zoom, and the wind distance has no control of its own anywhere in
     * the interface. So a saved wind distance divided by the baseline is exactly the product of
     * every crop's zoom, including crops of crops. A map that was never cropped reads as 1.
     *
     * The result can be below 1: a regional map may be generated at fewer pixels than the crop
     * it was cut from (a 2000 pixel wide crop saved as a 1000 pixel wide map is x0.5), and it is
     * still a regional map whose wind distance was scaled.
     *
     * @param {object} state - A uiState object (reads windDistance).
     * @returns {number} The cumulative zoom (1 for a map that was never cropped).
     */
    static getLegacyZoom(state) {
        const baseline = FILRODENSWMB.CLIMATE.WIND_DISTANCE;
        const windDistance = state.windDistance ?? baseline;
        return windDistance > 0 ? windDistance / baseline : 1;
    }

    /**
     * Whether a map was built with the legacy terrain revision and is a regional map (a crop of
     * another map). Apart from maps whose engine's coastline rules changed (see
     * isLegacyCoastline), these are the only maps revision 2 changes; any other legacy
     * map that was never cropped regenerates identically under either revision.
     *
     * @param {object} state - A uiState object or saved payload's equivalent fields.
     * @returns {boolean}
     */
    static isLegacyRegional(state) {
        return this.getVersion(state) < FILRODENSWMB.TERRAIN_VERSION.REVISION_2 && this.getLegacyZoom(state) !== 1;
    }

    /**
     * The wind distance setting that gives a map exactly the wind reach of the map at the top of
     * its chain of crops, enlarged by the map's zoom.
     *
     * ProceduralEngine.getWindDistance turns the setting into pixels using the map's width and
     * the span of latitude it covers (its height, in degrees). A crop enlarges the width and the
     * pixels-per-degree of latitude by the same zoom, so a crop with the top map's shape needs
     * the baseline setting unchanged. A crop of a different shape does not: its width grows with
     * the crop's width but its latitude span shrinks with its height, so a crop twice as wide
     * (relative to its height) as the top map would reach twice too far downwind. Scaling the
     * baseline by the top map's shape divided by this map's shape cancels that out exactly, and
     * the zoom itself cancels too, so it does not appear here.
     *
     * @param {number} rootShape - Width divided by height of the map at the top of the chain.
     * @param {number} mapShape - Width divided by height of this map (or of the crop that made it).
     * @returns {number} The wind distance setting.
     */
    static getWindDistanceFor(rootShape, mapShape) {
        return FILRODENSWMB.CLIMATE.WIND_DISTANCE * (rootShape / mapShape);
    }

    /**
     * The width divided by height of the map at the top of a map's chain of crops, if known.
     *
     * A map's own world description carries the top map's size (revision 2 regional maps), and a
     * map that was never cropped is its own top map. A revision 1 regional map knows neither, so
     * the caller may supply the size found by walking its chain of parent maps (see
     * TerrainUpgrade.resolveLegacyRootSize).
     *
     * @param {object} state - A uiState object.
     * @param {{width: number, height: number}|null} [rootSize] - The top map's size, if found elsewhere.
     * @returns {number|null} The top map's shape, or null if it cannot be known.
     */
    static getRootShape(state, rootSize = null) {
        const world = this.resolveWorld(state);
        const width = world.rootW ?? rootSize?.width ?? null;
        const height = world.rootH ?? rootSize?.height ?? null;
        return width && height ? width / height : null;
    }

    /**
     * The wind distance setting to store on a regional map cropped out of a parent map (see
     * getWindDistanceFor for why it depends on shape rather than zoom).
     *
     * If the shape of the map at the top of the chain cannot be known (a crop of a revision 1
     * regional map whose chain of parents could not be followed), the parent's own shape stands
     * in for it, which is exact whenever the parent was cropped to the top map's proportions.
     *
     * @param {object} parentState - The parent map's uiState, before any regional scaling.
     * @param {{width: number, height: number}} cropBox - The crop, in the parent's pixels.
     * @param {{width: number, height: number}|null} [rootSize] - The top map's size, if known.
     * @returns {number} The wind distance setting for the regional map.
     */
    static getRegionalWindDistance(parentState, cropBox, rootSize = null) {
        const parentShape = parentState.mapWidth / parentState.mapHeight;
        const rootShape = this.getRootShape(parentState, rootSize) ?? parentShape;
        return this.getWindDistanceFor(rootShape, cropBox.width / cropBox.height);
    }

    /**
     * What a legacy map's settings become when it is updated to the current terrain revision.
     *
     * A legacy regional map gets the current revision number, the corrected wind distance, and a
     * world description carrying its zoom (so it gains the extra detail octaves) and, if known, the size
     * of the map at the top of its chain. Its fault lines are widened by the same zoom
     * (`faultScale`): legacy crops kept each fault's thickness in pixels, so it was narrower in
     * the world than on the parent, whereas a current crop scales it (see RegionalExtractor).
     *
     * Its position within that top map cannot be recovered and is left unknown; nothing in the
     * current revision needs it for a map of this kind.
     *
     * A legacy map that is not a regional map keeps its wind distance and has no world
     * description. Its revision changes, which is enough for its engine to switch to the current
     * coastline rules (see isLegacyCoastline). If that also scales its coastline settings to its
     * size (see isLegacyResized), its Coastline Fracture is lowered to match, so its coastline
     * keeps its familiar shape (see #equivalentFracture). A legacy map that is none of these
     * (a standard or flat map that was never cropped) only changes revision, which is what moves
     * it to the current river rules (see usesCurrentRivers). A revision 2 map also only changes
     * revision, which is what moves its tectonic features and custom rivers to the revision 3 rules,
     * and a revision 3 regional map, which is what draws its rivers as a map symbol (see
     * usesSymbolRivers).
     *
     * @param {object} state - The legacy map's uiState.
     * @param {{width: number, height: number}|null} [rootSize] - The top map's size, if found.
     * @returns {{terrainVersion: number, windDistance: number, world: object|null, coastlineFracture?: number, faultScale?: number}}
     *   The settings to apply.
     */
    static planUpgrade(state, rootSize = null) {
        if (!this.isLegacyRegional(state)) {
            const plan = {
                terrainVersion: FILRODENSWMB.TERRAIN_VERSION.CURRENT,
                windDistance: state.windDistance ?? FILRODENSWMB.CLIMATE.WIND_DISTANCE,
                world: state.world ?? null,
            };
            if (this.isLegacyResized(state) && !this.isLegacyReplacedEngine(state)) plan.coastlineFracture = this.#equivalentFracture(state, plan);
            return plan;
        }

        const mapShape = state.mapWidth / state.mapHeight;
        const rootShape = this.getRootShape(state, rootSize) ?? mapShape;
        const zoom = this.getLegacyZoom(state);

        return {
            terrainVersion: FILRODENSWMB.TERRAIN_VERSION.CURRENT,
            windDistance: this.getWindDistanceFor(rootShape, mapShape),
            faultScale: zoom,
            world: {
                zoom,
                originX: null,
                originY: null,
                rootW: rootSize?.width ?? null,
                rootH: rootSize?.height ?? null,
            },
        };
    }

    /**
     * The Coastline Fracture that makes a legacy map's coastline look as it did, once its
     * coastline settings are scaled to its size.
     *
     * Both things Coastline Fracture drives (the domain warp and the noise that moves the
     * coastline off the drawn edge) are multiplied by the map's resolution scale under the current
     * rules, so dividing Fracture by the same scale gives them back exactly the pixel sizes they
     * had. Because the noise is still read from the same place (see
     * ProceduralEngine#applyGuidedDetail), the bays and inlets come back where they were. The
     * rest of the map still changes: the coastal profile is rebuilt and the extra detail octaves
     * are added, neither of which a slider value can undo.
     *
     * The match is exact only while Continent Scale is at its default. The noise that moves the
     * coastline off the drawn edge used to grow with Continent Scale and now stays at the size
     * the default gives, so a map with any other Continent Scale gets a coastline of the same
     * character but with its bays and headlands a little larger or smaller.
     *
     * The result is rounded to the slider's step, and never rounded all the way down to zero if
     * the map had some fracture to begin with.
     */
    static #equivalentFracture(state, plan) {
        const current = state.coastlineFracture ?? FILRODENSWMB.GENERATION.COASTLINE_FRACTURE;
        const scale = this.getResolutionScale({ ...state, ...plan });
        const step = FILRODENSWMB.GENERATION.COASTLINE_FRACTURE_STEP;

        const rounded = Math.round(current / scale / step) * step;
        const floored = current > 0 ? Math.max(step, rounded) : 0;
        return Math.min(1, Number(floored.toFixed(3)));
    }

    /**
     * Describes where a map sits in the world of the map at the top of its chain of crops, in
     * that top map's pixels: how far it is zoomed in (`zoom`), where its top-left corner is
     * (`originX`, `originY`) and how large the top map is (`rootW`, `rootH`).
     *
     * A map that has never been cropped has no stored world; it is its own top map, so this
     * returns zoom 1 at the origin with its own size. A revision 1 regional map has no stored
     * world either. Only its zoom can be recovered (see getLegacyZoom), so its position and the
     * top map's size are reported as null rather than guessed.
     *
     * @param {object} state - A uiState object (reads world, terrainVersion, windDistance,
     *   mapWidth and mapHeight).
     * @returns {{zoom: number, originX: number|null, originY: number|null, rootW: number|null, rootH: number|null}}
     */
    static resolveWorld(state) {
        // A top map's world may hold only its area factor (see Schema.effectiveKmPerPx); the
        // rest of a top map's description is implied by the map itself
        if (state.world) return { zoom: 1, originX: 0, originY: 0, rootW: state.mapWidth, rootH: state.mapHeight, ...state.world };

        // Only a revision 1 map encodes its zoom in the wind distance; from revision 2 on the
        // wind distance also depends on the crop's shape, so it must not be read as a zoom.
        if (this.isLegacyRegional(state)) {
            return { zoom: this.getLegacyZoom(state), originX: null, originY: null, rootW: null, rootH: null };
        }

        return { zoom: 1, originX: 0, originY: 0, rootW: state.mapWidth, rootH: state.mapHeight };
    }

    /**
     * The world description of a regional map cropped out of a parent map.
     *
     * Zoom compounds (a x2 crop of a x4 regional map is x8 of the top map). The crop box is in
     * the parent's own pixels, so it is divided by the parent's zoom to place the child's corner
     * in the top map's pixels. Anything the parent does not know (see resolveWorld) stays null,
     * except the top map's size, which the caller may supply if it found it another way.
     *
     * @param {object} parentState - The parent map's uiState, before any regional scaling.
     * @param {{x: number, y: number}} cropBox - The crop's top-left corner, in the parent's pixels.
     * @param {number} zoomScale - How much the crop is enlarged to fill the regional map.
     * @param {{width: number, height: number}|null} [rootSize] - The top map's size, if known.
     * @returns {{zoom: number, originX: number|null, originY: number|null, rootW: number|null, rootH: number|null}}
     */
    static deriveChildWorld(parentState, cropBox, zoomScale, rootSize = null) {
        const parent = this.resolveWorld(parentState);
        const offsetInRoot = (origin, cropOffset) => (origin === null ? null : origin + cropOffset / parent.zoom);

        return {
            zoom: parent.zoom * zoomScale,
            originX: offsetInRoot(parent.originX, cropBox.x),
            originY: offsetInRoot(parent.originY, cropBox.y),
            rootW: parent.rootW ?? rootSize?.width ?? null,
            rootH: parent.rootH ?? rootSize?.height ?? null,
        };
    }
}
