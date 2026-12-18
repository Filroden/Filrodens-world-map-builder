/**
 * Which of the studio's settings are a map's own and which the world's (Layers 4, plan §3b 1).
 *
 * The UI state (`app.uiState`) has always held the world's settings and its Surface map's terrain
 * settings together, as one object saved in the Surface map's file. A second map with terrain of its
 * own (the Aerial map) needs its own seed, sea level, coast, relief, rivers and water look, while
 * reading the world's cultures, biomes, styles, climate, unit and grid as every map does. So a map
 * of the Surface map's kind other than the Surface map holds a **settings view** (`view`): an object
 * read and written as the UI state is, whose own keys (OWN) live in the map's own settings and
 * whose every other key passes through to the world's UI state. The studio's `uiState` is the map in
 * view's (MapStudio: the document's `settings`, else the world's), so the 652 places that read
 * `app.uiState` read the right map without changing; the Surface map's settings are the world's UI
 * state itself, so its file is written exactly as before.
 *
 * Climate is the world's (decision 29, the UI decision record's checkpoint 4): every climate
 * setting passes through, read by the Aerial map from the Surface map's.
 */
export class MapSettings {
    /**
     * A map's own settings: how its terrain is made (engine, rules, seed, sea level, noise of its
     * ground, coast, relief, rivers and springs), how its terrain and water are drawn, and its run's
     * state. Its Peoples and realms settings are the world's (their ages are always the world's): a
     * map with its own keeps its own in its file over them, as a band does (Layers 4b; see
     * AerialGeneration.settings), so the world pages reading the ages read the world's on any map.
     */
    static OWN = Object.freeze([
        "generationEngine", "terrainVersion", "terrainUpgradeDismissed", "mapSeed", "flatTexture", "seaLevel",
        "noise.offsetX", "noise.offsetY", "noise.elevation.scale", "noise.elevation.octaves", "noise.elevation.stretch",
        "tectonicPlates", "coastlineFracture", "continentalGrouping", "shelfRange", "coastalPlain", "continentScale", "oceanScale", "oceanRidges",
        "riverDensity", "springsBaked", "maxLakeSize", "springAltOffset", "springMoistMin", "meanderJitter", "riverMeander", "riverWidthScale",
        "contourInterval", "reliefShading", "reliefEmphasis", "seabedRelief", "waterClarity", "waterHue", "waterSaturation",
        "generatorStale", "generatorRevision",
        // A terrain map's own beyond the Surface map's (none of them in the Surface map's settings):
        // a sea drawn as a sea of cloud, and the temperature beneath it (the Aerial map's)
        "cloudSea", "climateBase",
    ]);

    static #own = new Set(MapSettings.OWN);

    /** Whether a setting is a map's own (else the world's). */
    static isOwn(key) {
        return MapSettings.#own.has(key);
    }

    /**
     * A map's own settings taken from another map's (a new Aerial map starts from the Surface
     * map's, as a layer map's Cartography does), copied so neither changes the other.
     * @param {object} settings - The settings to start from (the world's UI state).
     * @param {object} [over] - Own settings to set over them.
     * @returns {object}
     */
    static ownFrom(settings, over = {}) {
        const own = {};
        for (const key of MapSettings.OWN) if (key in settings) own[key] = structuredClone(settings[key]);
        for (const [key, value] of Object.entries(over)) if (MapSettings.isOwn(key)) own[key] = value;
        return own;
    }

    /**
     * A map's settings view: its own keys from `own`, every other key the world's UI state's, both
     * read and written through it, and listed (Object.keys) as one object.
     * @param {object} own - The map's own settings (kept and written by the view).
     * @param {function(): object} world - The world's UI state now (read each time: a world opened
     *     replaces it).
     * @returns {object}
     */
    static view(own, world) {
        const mine = (key) => typeof key === "string" && MapSettings.#own.has(key);
        // A key the map doesn't hold reads the world's (an Aerial map saved in Foundry before 4b's fix lost its noise settings)
        const held = (target, key) => mine(key) && key in target;
        return new Proxy(own, {
            get: (target, key) => (held(target, key) ? target[key] : world()[key]),
            set: (target, key, value) => {
                if (mine(key)) target[key] = value;
                else world()[key] = value;
                return true;
            },
            has: (target, key) => key in target || key in world(),
            deleteProperty: (target, key) => (mine(key) ? delete target[key] : delete world()[key]),
            ownKeys: (target) => [...new Set([...Reflect.ownKeys(world()).filter((key) => !held(target, key)), ...Reflect.ownKeys(target)])],
            getOwnPropertyDescriptor: (target, key) => {
                const source = held(target, key) ? target : world();
                if (!Object.prototype.hasOwnProperty.call(source, key)) return undefined;
                return { value: source[key], writable: true, enumerable: true, configurable: true };
            },
            defineProperty: (target, key, descriptor) => {
                if (mine(key)) return Reflect.defineProperty(target, key, descriptor);
                world()[key] = descriptor.value;
                return true;
            },
        });
    }
}
