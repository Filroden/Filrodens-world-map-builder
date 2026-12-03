import { BAND_LIMITS, MAX_MAP_NAME, MAX_UNDERGROUND, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { REALM, REALM_DEFAULTS, REALM_VERSION } from "./Realm.js";

/**
 * An Underground map's saved file (Sub B2a2). Its network (its caverns and tunnels) is saved whole,
 * so its caverns never move until Refresh from surface or Remake caverns, whatever changes in the
 * engine, and a cut copies them exactly (plan §3, question 6). Tunnel courses are not saved: each
 * is made again from its key (see Realm.course).
 *
 *     {
 *       version: 1,
 *       number,                        // its number in the world (1, 2, …), kept when others are added or removed
 *       name,                          // its name, or "" (then it is called "Underground <number>")
 *       seed,                          // the text its network's seed is made from (see Noise.seedOf)
 *       band: { top, bottom },         // km below the datum (see BAND_LIMITS)
 *       settings: { spacingKm, sizeKm, loops },   // Cavern spacing, Cavern size, Loops (REALM_DEFAULTS)
 *       madeFrom,                      // the hash of the digest the network was made from, or null
 *                                      // (a held regional world's, carried from its parent at the cut)
 *       madeAt,                        // when (an ISO date), or null
 *       network,                       // the network record (see Realm.build), or null before it is made
 *       edits: {},                     // Dig and Fill (B2b); empty until then
 *     }
 *
 * The file is read and written only here. Reading one checks every field, since files come from
 * saved worlds, backups and imported world files: a setting that is not what it should be takes its
 * default, and a network with any part that is not one is dropped whole (its tunnels name caverns by
 * their place in the list, so none can be left out alone), the map being made again from the surface.
 */
export const UNDERGROUND_FILE_VERSION = 1;

/**
 * The range each setting in Map setup takes (Cavern spacing and size in km, Loops as a share), and
 * the step its control moves by.
 */
export const SETTING_LIMITS = Object.freeze({
    spacingKm: Object.freeze({ min: 20, max: 400, step: 5 }),
    sizeKm: Object.freeze({ min: 0.5, max: 12, step: 0.1 }),
    loops: Object.freeze({ min: 0, max: 1, step: 0.01 }),
});

/** The most caverns a network keeps (a root world at the closest spacing has a few thousand), and tunnels per cavern. */
const MAX_CAVERNS = 50000;
const MAX_TUNNELS_PER_CAVERN = 4;
/** The longest seed text kept, and the longest date. */
const MAX_TEXT = 200;
const MAX_DATE = 40;
/** The largest root-world size or coordinate a network can have (well past the largest map). */
const MAX_COORDINATE = 1e6;
/** The deepest rock over a cavern, in metres (past any surface). */
const MAX_ROCK_M = 1e5;
/** A blob's hash (see Blobs): 32 hex. */
const HASH = /^[0-9a-f]{32}$/;
/** A cavern's id is its grid cell (see Realm), a tunnel's the two caverns it joins. */
const CAVERN_ID = /^c\d{1,7}_\d{1,7}$/;
const TUNNEL_ID = /^tc\d{1,7}_\d{1,7}-c\d{1,7}_\d{1,7}$/;
const KINDS = Object.freeze(new Set(["cavern", "lake", "sea"]));
const CLASSES = Object.freeze(new Set(["main", "side"]));
const UINT32 = 0xffffffff;

export class UndergroundFile {
    /**
     * A new Underground map's file, with no network yet.
     * @param {object} fields
     * @param {number} fields.number
     * @param {string} [fields.name]
     * @param {string} fields.seed
     * @param {{top: number, bottom: number}} fields.band
     * @param {object} [fields.settings]
     * @returns {object}
     */
    static create({ number, name = "", seed, band, settings = {} }) {
        return UndergroundFile.read({ version: UNDERGROUND_FILE_VERSION, number, name, seed, band, settings, madeFrom: null, madeAt: null, network: null, edits: {} });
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
     * A new seed for Randomize (Map setup): six letters and digits, as the Surface map's.
     * @returns {string}
     */
    static randomSeed() {
        // Math.random() is enough here: a seed only needs to differ from map to map, and nothing
        // depends on it being unpredictable (as MapStudio's own)
        return Math.random().toString(36).substring(2, 8).toUpperCase(); // NOSONAR
    }

    /**
     * A saved or imported file, checked (see the class comment), or null when it is not an
     * Underground map's file this version can read (a newer one, one without a number or a band,
     * or not one at all).
     * @param {*} raw
     * @returns {object|null}
     */
    static read(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
        if (raw.version !== UNDERGROUND_FILE_VERSION) return null;
        if (!Number.isInteger(raw.number) || raw.number < 1 || raw.number > MAX_UNDERGROUND) return null;
        const band = WorldRecord.band(raw.band);
        if (!band) return null;
        const settings = UndergroundFile.settings(raw.settings);
        const madeFrom = HASH.test(raw.madeFrom ?? "") ? raw.madeFrom : null;
        return {
            version: UNDERGROUND_FILE_VERSION,
            number: raw.number,
            name: typeof raw.name === "string" ? raw.name.trim().slice(0, MAX_MAP_NAME) : "",
            seed: typeof raw.seed === "string" ? raw.seed.trim().slice(0, MAX_TEXT) : "",
            band,
            settings,
            madeFrom,
            madeAt: typeof raw.madeAt === "string" && raw.madeAt.length <= MAX_DATE && Number.isFinite(Date.parse(raw.madeAt)) ? raw.madeAt : null,
            network: UndergroundFile.network(raw.network),
            edits: {},
        };
    }

    /**
     * The file as it is written: a copy of the checked file.
     * @param {object} file
     * @returns {object}
     */
    static write(file) {
        const checked = UndergroundFile.read(file);
        if (!checked) throw new Error("not an Underground map's file");
        return structuredClone(checked);
    }

    /**
     * Cavern spacing, size and Loops read safely: each in its range (SETTING_LIMITS), else its default.
     * @param {*} raw
     * @returns {{spacingKm: number, sizeKm: number, loops: number}}
     */
    static settings(raw) {
        const out = {};
        for (const [key, limits] of Object.entries(SETTING_LIMITS)) {
            const value = Number(raw?.[key]);
            out[key] = Number.isFinite(value) && value >= limits.min && value <= limits.max ? value : REALM_DEFAULTS[key];
        }
        return out;
    }

    /**
     * A network record read safely (see Realm.build), or null when any part of it is not one.
     * @param {*} raw
     * @returns {object|null}
     */
    static network(raw) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.version !== REALM_VERSION) return null;
        const seed = raw.seed;
        if (!Number.isInteger(seed) || seed < 0 || seed > UINT32) return null;
        const positive = (value, most) => Number.isFinite(value) && value > 0 && value <= most;
        if (![raw.kmPerPx, raw.spacingPx].every((value) => positive(value, MAX_COORDINATE)) || !positive(raw.rootW, MAX_COORDINATE) || !positive(raw.rootH, MAX_COORDINATE)) return null;
        const band = WorldRecord.band(raw.band);
        if (!band || !Array.isArray(raw.nodes) || !Array.isArray(raw.tunnels)) return null;
        if (raw.nodes.length > MAX_CAVERNS || raw.tunnels.length > MAX_TUNNELS_PER_CAVERN * Math.max(1, raw.nodes.length)) return null;
        const nodes = [];
        for (const node of raw.nodes) {
            const checked = UndergroundFile.#cavern(node, raw.rootW, raw.rootH);
            if (!checked) return null;
            nodes.push(checked);
        }
        const tunnels = [];
        for (const tunnel of raw.tunnels) {
            const checked = UndergroundFile.#tunnel(tunnel, nodes.length);
            if (!checked) return null;
            tunnels.push(checked);
        }
        const count = (value) => (Number.isInteger(value) && value >= 0 && value <= MAX_CAVERNS * 4 ? value : 0);
        return {
            version: REALM_VERSION,
            seed,
            band,
            settings: UndergroundFile.settings(raw.settings),
            kmPerPx: raw.kmPerPx,
            spacingPx: raw.spacingPx,
            rootW: raw.rootW,
            rootH: raw.rootH,
            nodes,
            tunnels,
            stats: { sites: count(raw.stats?.sites), breached: count(raw.stats?.breached) },
        };
    }

    /** One cavern, checked, or null. */
    static #cavern(node, rootW, rootH) {
        if (!node || typeof node !== "object" || !CAVERN_ID.test(node.id ?? "")) return null;
        if (!Number.isInteger(node.i) || !Number.isInteger(node.j) || node.i < 0 || node.j < 0) return null;
        if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || node.x < 0 || node.y < 0 || node.x > rootW || node.y > rootH) return null;
        if (!Number.isFinite(node.radiusKm) || node.radiusKm < REALM.MIN_RADIUS_KM - 1e-6 || node.radiusKm > REALM.MAX_RADIUS_KM + 1e-6) return null;
        if (!KINDS.has(node.kind) || !Number.isFinite(node.rockM) || Math.abs(node.rockM) > MAX_ROCK_M) return null;
        const out = { id: node.id, i: node.i, j: node.j, x: node.x, y: node.y, radiusKm: node.radiusKm, kind: node.kind, rockM: Math.round(node.rockM) };
        if (node.waterTable === true && node.kind === "lake") out.waterTable = true;
        // The seepage above a dry cavern (Sub B2a2b2a), 0 to 1; a cavern saved before it has none
        if (node.kind === "cavern" && Number.isFinite(node.moisture) && node.moisture >= 0 && node.moisture <= 1) out.moisture = node.moisture;
        return out;
    }

    /** One tunnel, checked against the caverns' count, or null. */
    static #tunnel(tunnel, caverns) {
        if (!tunnel || typeof tunnel !== "object" || !TUNNEL_ID.test(tunnel.id ?? "")) return null;
        const index = (value) => Number.isInteger(value) && value >= 0 && value < caverns;
        if (!index(tunnel.a) || !index(tunnel.b) || tunnel.a === tunnel.b || !CLASSES.has(tunnel.class)) return null;
        if (!Number.isInteger(tunnel.key) || tunnel.key < 0 || tunnel.key > UINT32) return null;
        if (!Number.isFinite(tunnel.lengthKm) || tunnel.lengthKm < 0 || tunnel.lengthKm > MAX_COORDINATE) return null;
        return { id: tunnel.id, a: tunnel.a, b: tunnel.b, class: tunnel.class, key: tunnel.key, lengthKm: tunnel.lengthKm };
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
