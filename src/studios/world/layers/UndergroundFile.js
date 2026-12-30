import { BAND_LIMITS, MAX_MAP_NAME, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { RULES, clean, cleanContext } from "../data/MapRules.js";
import { MapImport } from "../data/MapImport.js";
import { createRoute } from "../mesh/Schema.js";
import { LayerFile } from "./LayerFile.js";
import { FRACTURE } from "./Caverns.js";
import { Frame } from "./Frame.js";
import { REALM_DEFAULTS, REALM_VERSION } from "./Realm.js";
import { WATER_CHOICES, WATER_DEFAULTS, Water } from "./Water.js";

/**
 * An Underground map's saved file. Since Sub B2b1 it holds the map's **records**: its caverns as
 * polygons (see Caverns), the generated caverns the reader deleted, and its tunnels as routes on the
 * band's own mesh (see Tunnels), with the mesh's block, made once when the map is made. Generated
 * and hand-made records are the same, told apart by `generated`, so Remake caverns and Refresh from
 * surface keep the reader's own (see CavernRemake).
 *
 *     {
 *       version: 1,
 *       number,                        // its number in the world (1, 2, …), kept when others are added or removed
 *       name,                          // its name, or "" (then it is called "Underground <number>")
 *       seed,                          // the text its caverns' seed is made from (see Noise.seedOf)
 *       band: { top, bottom },         // km below the datum (see BAND_LIMITS)
 *       settings: { spacingKm, sizeKm, loops,       // Map setup's (REALM_DEFAULTS), which remake its caverns
 *                   fracture, waterLevel, lakes },  // and its Terrain card's, 0 to 1, applied at once
 *       madeFrom,                      // the hash of the digest it was made from, or null (a held regional world's)
 *       madeAt,                        // when (an ISO date), or null
 *       mesh,                          // the band mesh's block (Schema.createMeshBlock), made once
 *       network,                       // what the records were made with: { version, seed, band, settings,
 *                                      // kmPerPx, spacingPx, rootW, rootH, stats } (Realm.build's, less its nodes and tunnels)
 *       caverns: [record, …],          // see Caverns, each with its heights in the band (see Water)
 *       removed: [cavernId, …],        // generated caverns the reader deleted
 *       routes: [route, …],            // its tunnels (Schema.createRoute, transport "tunnel"), each field
 *                                      // that is createRoute's default left out
 *       strokes: [stroke, …],          // its painted biomes (Sub B2b4; see UndergroundPaint), in order, in
 *                                      // map pixels: {biome: key | null (Erase), size, points}; absent while none
 *       cartography: {},               // its scale bar and border, when it has its own (FA4d; see LayerFile)
 *       decorations: [],               // its decorations, when it has any (FA4d)
 *       // Its run's content and settings (B3b; see BandGeneration), each absent while it has none:
 *       pins: [pin, …],                // its places, mines and the reader's own pins (MapRules' pin)
 *       roads: [route, …],             // the run's roads across its floors and the reader's own (not tunnels)
 *       labels: [label, …],
 *       layerSets: [set, …],           // its region sets (the run's Political set), and
 *       owners: { levelId: base64 },   // each level's owner array on the band's mesh, as the Surface map's
 *       run: modelRun,                 // its run (ModelRun), with its fingerprint, band revision and report
 *       homelands: { cultureId: [{x, y}, …] },  // its homelands by culture, in map pixels
 *       runSettings: {},               // its own Peoples and realms settings over the Surface map's
 *       influences: { capacity?, security? },  // the influences painted on it (B3c), as the Surface map's params hold them
 *     }
 *
 * **Still version 1** (Ken, 2026-12-04): no Underground map was released, so the file took its new
 * shape without a new version. A file in B2a2's shape (a network of nodes and tunnels, no mesh or
 * caverns) reads as a map not made yet, and is made again from the surface as it opens. A cavern
 * saved by B2b1, before water came from heights (Sub B2b1b), has a kind and no heights: its kind is
 * left behind and it is given its heights as it is read (Water.fit), so the reader's caverns are
 * kept, their water now following from those heights. A cavern's whole-floor choice (`floor`,
 * B2b2's, given way to painting in B2b4) is left behind as it is read, so that cavern's floor takes
 * the world's rules again.
 *
 * Its header (version, `madeFrom`, `madeAt`, `seed`, `strokes`) is every layer map's, read by
 * LayerFile (FA4b, 13.5); the rest is the Underground map's own.
 *
 * The file is read and written only here, and reading checks every field, since files come from
 * saved worlds, backups and imported world files: a setting out of range takes its default, a
 * cavern or tunnel that isn't one is left out alone (records name no other record by place), and
 * a mesh block or network that isn't one leaves the map to be made again.
 */
export const UNDERGROUND_FILE_VERSION = 1;

/**
 * The range each setting in Map setup takes (Cavern spacing and size in km, Loops as a share;
 * the Terrain card's Cavern fracture, Water level and Lakes from none to full), and the step its
 * control moves by.
 */
export const SETTING_LIMITS = Object.freeze({
    spacingKm: Object.freeze({ min: 20, max: 1000, step: 5 }),
    sizeKm: Object.freeze({ min: 0.5, max: 40, step: 0.1 }),
    loops: Object.freeze({ min: 0, max: 1, step: 0.01 }),
    fracture: Object.freeze({ min: 0, max: 1, step: 0.01 }),
    waterLevel: Object.freeze({ min: 0, max: 1, step: 0.01 }),
    lakes: Object.freeze({ min: 0, max: 1, step: 0.01 }),
});

/**
 * A new Underground map's Cavern spacing and Cavern size as shares of the world's longer side (Ken,
 * 2026-12-30: 150 km and 8.2 km on P0JBVA, about 4,300 km across), so its caverns read at any
 * world size (see UndergroundFile.defaultsFor).
 */
const DEFAULT_SHARES = Object.freeze({ spacingKm: 0.035, sizeKm: 0.0019 });

/** Every setting's default: the network's, Medium fracture, and the water's (Ken, 2026-12-05). What a saved setting that can't be read takes; a new map's spacing and size are its world's (defaultsFor). */
export const SETTING_DEFAULTS = Object.freeze({ ...REALM_DEFAULTS, fracture: FRACTURE.DEFAULT, ...WATER_DEFAULTS });

/** The Terrain card's settings (Sub B2b1b): how the caverns are drawn and their water, applied at once, never remaking them. */
export const TERRAIN_SETTINGS = Object.freeze(["fracture", "waterLevel", "lakes"]);

/** The most caverns a map keeps (a root world at the closest spacing has a few thousand), and tunnels per cavern. */
const MAX_CAVERNS = 50000;
const MAX_TUNNELS_PER_CAVERN = 4;
/** A cavern's outline: 3 to this many nodes. */
const MAX_NODES = 200;
const MIN_NODES = 3;
/** The largest root-world size or coordinate a map can have (well past the largest map). */
const MAX_COORDINATE = 1e6;
/** The deepest rock over a cavern, in metres (past any surface). */
const MAX_ROCK_M = 1e5;
/** A painted biome's key: a built-in underground biome's, or a world's own ("u<id>"). */
const BIOME_KEY = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
/** A generated cavern's id is its grid cell (see Realm); a hand-drawn one's is "h" and its own id. */
const CAVERN_ID = /^(c\d{1,7}_\d{1,7}|h[0-9A-Za-z_-]{1,40})$/;
const UINT32 = 0xffffffff;
/** A culture's id, as a homeland's key (see Sanitize.isId). */
const CULTURE_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A culture's homelands on one map, at most. */
const MAX_HOMELANDS = 50;
/** The mesh block's numbers that must be positive (the rest whole numbers of zero or more). */
const MESH_POSITIVE = Object.freeze(["spacing", "modelSpacingKm", "modelSpacingPx", "width", "height"]);
const MESH_WHOLE = Object.freeze(["seed", "cells", "version"]);

export class UndergroundFile {
    /**
     * A new Underground map's settings for a world: Cavern spacing and Cavern size from its longer
     * side (DEFAULT_SHARES), within their limits and on their steps; the rest SETTING_DEFAULTS.
     * @param {{width: number, height: number, kmPerPx: number}|null} frame
     * @returns {object}
     */
    static defaultsFor(frame) {
        return { ...SETTING_DEFAULTS, ...Frame.sharesOf(frame, DEFAULT_SHARES, SETTING_LIMITS) };
    }

    /**
     * A new Underground map's file, not made yet.
     * @param {object} fields
     * @param {number} fields.number
     * @param {string} [fields.name]
     * @param {string} fields.seed
     * @param {{top: number, bottom: number}} fields.band
     * @param {object} [fields.settings]
     * @returns {object}
     */
    static create({ number, name = "", seed, band, settings = {} }) {
        return UndergroundFile.read({ version: UNDERGROUND_FILE_VERSION, number, name, seed, band, settings, madeFrom: null, madeAt: null, mesh: null, network: null, caverns: [], removed: [], routes: [] });
    }

    /**
     * The seed a new Underground map is given: the world's Surface map's seed and its number
     * ("P0JBVA-1", as board Sb4 shows it), so the first Underground map of a world is the same every
     * time (plan §4). Not its name: renaming a map never moves its caverns.
     * @param {string} mapSeed
     * @param {number} number
     * @returns {string}
     */
    static seedFor(mapSeed, number) {
        return `${mapSeed ?? ""}-${number}`;
    }

    /**
     * A saved or imported file, checked (see the class comment), or null when it is not an
     * Underground map's file this version can read (another version, one without a number or a
     * band, or not one at all).
     * @param {*} raw
     * @returns {object|null}
     */
    static read(raw) {
        return UndergroundFile.check(raw).file ?? null;
    }

    /**
     * A saved or imported file checked, saying why it can't be read when it can't (FA2): saved by
     * a newer version of the module, or not an Underground map's file this version can read. A file
     * of this version or an older one is read.
     * @param {*} raw
     * @returns {{file: object}|{refused: "newer", version: number}|{refused: "unreadable"}}
     */
    static check(raw) {
        const unreadable = { refused: "unreadable" };
        const refusal = LayerFile.refusal(raw, UNDERGROUND_FILE_VERSION);
        if (refusal) return refusal;
        if (!Number.isInteger(raw.number) || raw.number < 1 || raw.number > MAX_UNDERGROUND) return unreadable;
        const band = WorldRecord.band(raw.band);
        if (!band) return unreadable;
        const network = UndergroundFile.network(raw.network);
        const mesh = UndergroundFile.mesh(raw.mesh);
        // Made only with both, and its caverns (a file in B2a2's shape has neither mesh nor caverns)
        const made = !!network && !!mesh && Array.isArray(raw.caverns);
        const caverns = made ? UndergroundFile.caverns(raw.caverns, network) : [];
        const ids = new Set(caverns.map((cavern) => cavern.id));
        const { madeFrom, madeAt, seed } = LayerFile.header(raw);
        const out = {
            version: UNDERGROUND_FILE_VERSION,
            number: raw.number,
            name: typeof raw.name === "string" ? raw.name.trim().slice(0, MAX_MAP_NAME) : "",
            seed,
            band,
            settings: UndergroundFile.settings(raw.settings),
            madeFrom,
            madeAt,
            mesh: made ? mesh : null,
            network: made ? network : null,
            caverns,
            removed: made ? UndergroundFile.#removed(raw.removed, ids) : [],
            routes: made ? UndergroundFile.routes(raw.routes, caverns.length) : [],
        };
        // Its painted biomes (Sub B2b4), absent while none, so a map never painted reads and saves as before
        const strokes = UndergroundFile.strokes(raw.strokes);
        if (strokes.length) out.strokes = strokes;
        // Its Cartography (FA4d), absent while it has none, as its strokes are
        Object.assign(out, LayerFile.cartographyOf(raw));
        // Its run's content (B3b), each field absent while it has none, so a band never run reads and saves as before
        if (made) Object.assign(out, UndergroundFile.content(raw));
        return { file: out };
    }

    /**
     * Its run's content and settings read safely (B3b): its pins, roads, labels, region sets and
     * owners and its run by the rules a map's are read by (MapImport.layerContent), its homelands
     * (points by culture id) and its own Peoples and realms settings; only those it has.
     * @param {*} raw
     * @returns {object}
     */
    static content(raw) {
        const out = {};
        const content = MapImport.layerContent(raw);
        for (const field of ["pins", "roads", "labels", "layerSets"]) if (content[field].length) out[field] = content[field];
        if (Object.keys(content.owners).length) out.owners = content.owners;
        if (content.run) out.run = content.run;
        const homelands = UndergroundFile.homelands(raw.homelands);
        if (Object.keys(homelands).length) out.homelands = homelands;
        // Its influences (B3c), each kind as the Surface map's are read; one that does not fit its cells is left unpainted as its mesh opens (see Influences)
        const influences = raw.influences && typeof raw.influences === "object" ? clean(raw.influences, RULES.influences, cleanContext(() => null)) : null;
        const painted = Object.fromEntries(Object.entries(influences ?? {}).filter(([, value]) => typeof value === "string" && value));
        if (Object.keys(painted).length) out.influences = painted;
        if (raw.runSettings && typeof raw.runSettings === "object") {
            const settings = clean({ seed: raw.runSettings.seed, nameBase: raw.runSettings.nameBase, world: raw.runSettings.world, output: raw.runSettings.output }, RULES.generatorPanel, cleanContext(() => null));
            const kept = Object.fromEntries(Object.entries(settings ?? {}).filter(([, value]) => value !== undefined));
            if (Object.keys(kept).length) out.runSettings = kept;
        }
        return out;
    }

    /**
     * Its homelands read safely: by culture id, each a list of map points (at most MAX_HOMELANDS a culture).
     * @param {*} raw
     * @returns {Object<string, {x: number, y: number}[]>}
     */
    static homelands(raw) {
        const out = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
        for (const [id, points] of Object.entries(raw)) {
            if (!CULTURE_ID.test(id) || !Array.isArray(points)) continue;
            const kept = points
                .filter((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y) && Math.abs(point.x) <= MAX_COORDINATE && Math.abs(point.y) <= MAX_COORDINATE)
                .slice(0, MAX_HOMELANDS)
                .map((point) => ({ x: point.x, y: point.y }));
            if (kept.length) out[id] = kept;
        }
        return out;
    }

    /**
     * A map's painted biomes' strokes read safely (see PaintStrokes.read): each naming a biome by
     * key (one the world no longer has is kept, and simply not drawn), or null to erase.
     * @param {*} raw
     * @returns {object[]}
     */
    static strokes(raw) {
        return LayerFile.strokes(raw, "biome", (key) => typeof key === "string" && BIOME_KEY.test(key));
    }

    /**
     * The file as it is written: a copy of the checked file, each tunnel without the fields that are
     * createRoute's defaults.
     * @param {object} file
     * @returns {object}
     */
    static write(file) {
        const checked = UndergroundFile.read(file);
        if (!checked) throw new Error("not an Underground map's file");
        const out = { ...structuredClone(checked), routes: checked.routes.map((route) => UndergroundFile.#lean(route)) };
        if (checked.roads) out.roads = checked.roads.map((route) => UndergroundFile.#lean(route));
        return out;
    }

    /** A route with each field equal to createRoute's default left out (its id kept). */
    static #lean(route) {
        const blank = createRoute({ id: route.id });
        const out = {};
        for (const [field, value] of Object.entries(route)) {
            if (field !== "id" && JSON.stringify(value) === JSON.stringify(blank[field])) continue;
            out[field] = structuredClone(value);
        }
        return out;
    }

    /**
     * Map setup's settings read safely: each in its range (SETTING_LIMITS), else its default.
     * @param {*} raw
     * @returns {{spacingKm: number, sizeKm: number, loops: number, fracture: number}}
     */
    static settings(raw) {
        const out = {};
        for (const [key, limits] of Object.entries(SETTING_LIMITS)) {
            const value = Number(raw?.[key]);
            out[key] = Number.isFinite(value) && value >= limits.min && value <= limits.max ? value : SETTING_DEFAULTS[key];
        }
        return out;
    }

    /**
     * The band mesh's block read safely (Schema.createMeshBlock's fields), or null.
     * @param {*} raw
     * @returns {object|null}
     */
    static mesh(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
        if (!MESH_POSITIVE.every((field) => Number.isFinite(raw[field]) && raw[field] > 0 && raw[field] <= MAX_COORDINATE)) return null;
        if (!MESH_WHOLE.every((field) => Number.isInteger(raw[field]) && raw[field] >= 0 && raw[field] <= UINT32)) return null;
        return Object.fromEntries([...MESH_POSITIVE, ...MESH_WHOLE].map((field) => [field, raw[field]]));
    }

    /**
     * What a map's records were made with, read safely (Realm.build's record less its caverns and
     * tunnels), or null.
     * @param {*} raw
     * @returns {object|null}
     */
    static network(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.version !== REALM_VERSION) return null;
        if (!Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > UINT32) return null;
        const positive = (value) => Number.isFinite(value) && value > 0 && value <= MAX_COORDINATE;
        if (![raw.kmPerPx, raw.spacingPx, raw.rootW, raw.rootH].every(positive)) return null;
        const band = WorldRecord.band(raw.band);
        if (!band) return null;
        const count = (value) => (Number.isInteger(value) && value >= 0 && value <= MAX_CAVERNS * 4 ? value : 0);
        return { version: REALM_VERSION, seed: raw.seed, band, settings: UndergroundFile.settings(raw.settings), kmPerPx: raw.kmPerPx, spacingPx: raw.spacingPx, rootW: raw.rootW, rootH: raw.rootH, stats: { sites: count(raw.stats?.sites), breached: count(raw.stats?.breached) } };
    }

    /**
     * A map's caverns read safely: each that isn't one left out, ids unique, at most MAX_CAVERNS;
     * each with its heights in the band, given them where it has none that can be read (Water.fit).
     * @param {*} raw
     * @param {object} network - What they were made with (the root world's size, the band, the seed).
     * @returns {object[]}
     */
    static caverns(raw, network) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        const ids = new Set();
        for (const record of raw.slice(0, MAX_CAVERNS)) {
            const checked = UndergroundFile.#cavern(record, network);
            if (!checked || ids.has(checked.id)) continue;
            ids.add(checked.id);
            out.push(checked);
        }
        return Water.fit(out, network);
    }

    /** One cavern, checked, or null. */
    static #cavern(record, { rootW, rootH, band }) {
        if (!record || typeof record !== "object" || !CAVERN_ID.test(record.id ?? "")) return null;
        if (!Number.isFinite(record.rockM) || Math.abs(record.rockM) > MAX_ROCK_M) return null;
        const points = record.points;
        if (!Array.isArray(points) || points.length % 2 || points.length < MIN_NODES * 2 || points.length > MAX_NODES * 2) return null;
        // Within the root world, with a margin of the world's own size (a cavern at its edge may reach past it)
        const inWorld = (value, size) => Number.isFinite(value) && value >= -size && value <= 2 * size;
        for (let k = 0; k < points.length; k += 2) if (!inWorld(points[k], rootW) || !inWorld(points[k + 1], rootH)) return null;
        const heart = Array.isArray(record.heart) && record.heart.length === 2 && inWorld(record.heart[0], rootW) && inWorld(record.heart[1], rootH) ? [record.heart[0], record.heart[1]] : null;
        // A kind and a water table (B2b1's) are left behind: a cavern's water follows its heights
        const out = { id: record.id, points: [...points], heart, rockM: Math.round(record.rockM), generated: UndergroundFile.#generated(record.generated) };
        if (Number.isFinite(record.moisture) && record.moisture >= 0 && record.moisture <= 1) out.moisture = record.moisture;
        // Its heights where they can be read in the band (finite, in order, within it), else given them by caverns()
        if (Water.hasHeights(record, band)) Object.assign(out, Water.fieldsOf(record));
        // A name is plain text (markup kept as it was typed, never read as markup)
        if (typeof record.name === "string" && record.name.trim()) out.name = record.name.trim().slice(0, MAX_MAP_NAME);
        // The reader's choice of its water in its inspector (Sub B2b2). Its floor's biome, chosen there
        // until B2b4, is left behind: biomes are painted now (see UndergroundPaint)
        if (WATER_CHOICES.includes(record.water)) out.water = record.water;
        return out;
    }

    /** A cavern's generated marker, or null (hand-made; also for one that can't be read). */
    static #generated(raw) {
        if (!raw || typeof raw !== "object" || raw.kind !== "cavern") return null;
        const site = Array.isArray(raw.site) && raw.site.length === 2 && raw.site.every((n) => Number.isInteger(n) && n >= 0 && n <= UINT32) ? [raw.site[0], raw.site[1]] : null;
        if (!site) return null;
        return { kind: "cavern", site, edited: raw.edited === true, locked: raw.locked === true };
    }

    /** The removed generated caverns' ids: unique, of a generated cavern's form, none still kept. */
    static #removed(raw, kept) {
        if (!Array.isArray(raw)) return [];
        return [...new Set(raw.filter((id) => typeof id === "string" && /^c\d{1,7}_\d{1,7}$/.test(id) && !kept.has(id)))].slice(0, MAX_CAVERNS);
    }

    /**
     * A map's tunnels read safely: each through MapRules' tunnel rule (transport `tunnel` alone,
     * names and descriptions plain text), filled out to createRoute's shape, a tunnel whose legs
     * don't run from waypoint to waypoint left out, ids unique.
     * @param {*} raw
     * @param {number} caverns - The map's caverns' count (tunnels are at most MAX_TUNNELS_PER_CAVERN a cavern).
     * @returns {object[]}
     */
    static routes(raw, caverns) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        const ids = new Set();
        const context = cleanContext(() => null);
        for (const route of raw.slice(0, MAX_TUNNELS_PER_CAVERN * Math.max(1, caverns) + MAX_CAVERNS)) {
            if (!route || typeof route !== "object") continue;
            const cleaned = clean({ ...createRoute({ id: route.id }), ...route }, RULES.undergroundRoute, context);
            if (!cleaned?.id || ids.has(cleaned.id)) continue;
            // Every route of an Underground map is a tunnel (another transport is dropped by the rule, not kept as createRoute's road)
            const full = createRoute({ ...cleaned, transport: "tunnel" });
            if (!UndergroundFile.#chained(full)) continue;
            ids.add(full.id);
            out.push(full);
        }
        return out;
    }

    /** Whether a route's legs run from waypoint to waypoint, one fewer than its waypoints. */
    static #chained(route) {
        const { waypoints, legs } = route;
        if (waypoints.length < 2 || legs.length !== waypoints.length - 1) return false;
        return legs.every((leg, k) => leg.length > 0 && leg[0] === waypoints[k] && leg.at(-1) === waypoints[k + 1]);
    }

    /**
     * The name an Underground map goes by: its own, or "Underground <number>" (plan §4).
     * @param {{name?: string, number: number}} file
     * @param {function(string, object): string} format - i18n.format.
     * @returns {{short: string, full: string}}
     */
    static names(file, format) {
        const name = file?.name?.trim();
        const short = name || format("FILRODENSWMB.UI.LayerUndergroundNumbered", { number: file?.number ?? 1 });
        return { short, full: name ? format("FILRODENSWMB.UI.LayerUndergroundNamed", { name }) : format("FILRODENSWMB.UI.LayerUndergroundFullNumbered", { number: file?.number ?? 1 }) };
    }

    /** The limits a band keeps (see BAND_LIMITS), for the panels. */
    static get BAND_LIMITS() {
        return BAND_LIMITS;
    }
}
