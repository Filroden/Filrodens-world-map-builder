import { MAX_MAP_NAME, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Blobs } from "../../../kernel/data/Blobs.js";
import { RULES, clean, cleanContext } from "../data/MapRules.js";
import { MapSettings } from "../app/MapSettings.js";
import { LayerFile } from "./LayerFile.js";
import { UndergroundFile } from "./UndergroundFile.js";
import { ISLAND_DEFAULTS, ISLAND_ID, ISLAND_LIMITS } from "./Islands.js";

/**
 * The Aerial map's saved file (Layers 4). The Aerial map is a map of the Surface map's kind (its own
 * terrain from its land masks, strokes, rivers and faults; plan §3b), so its file holds the content
 * the Surface map's holds for those, read by the same rules (MapRules), with its own settings (the
 * keys MapSettings names as a map's own) and what makes the layer: its islands' settings, the
 * table of the islands the generator made, the lift painted, its band of height and the surface's
 * temperature it was made from.
 *
 *     {
 *       version: 1,
 *       name,                          // its name, or "" (then it is called "Aerial map")
 *       seed,                          // the text its islands' seed is made from (see Noise.seedOf)
 *       band: { base, top },           // km above the datum (WorldRecord.skyBand): heights are measured from its base
 *       settings: { spacingKm, sizeKm, lift, warmth },   // Map setup's (ISLAND_DEFAULTS)
 *       madeFrom, madeAt,              // the digest it was made from (its hash), and when
 *       own: { seaLevel, … },          // its own terrain settings (MapSettings.OWN; numbers, text and flags)
 *       islands: [{ id, kind, hash }], // the islands the generator made, each with its outline's hash
 *                                      // (an edited one's outline differs; a row with no mask was deleted)
 *       strokes: [stroke, …],          // the lift painted (PaintStrokes, `lift`: "raise" or "lower"); absent while none
 *       climate: { columns, rows, block, values } | null,  // the surface's temperature below, frozen (base64 bytes)
 *       masks: [landMask, …],          // its islands and the reader's own, as a Guided map's land masks
 *       history: [entry, …],           // its terrain and biome strokes (BrushEngine's)
 *       rivers: [river, …], faults: [fault, …],
 *       cartography: {}, decorations: [],      // its own, when it has them (LayerFile)
 *       mesh,                          // its mesh's block (Schema.createMeshBlock), from its terrain's first making (4b)
 *       pins, roads, labels, layerSets, owners, influences, run,   // its run's and Populate's (4b), only what it has
 *       homelands: { cultureId: [{x, y}] },   // its homelands for the cultures of the sky (4b)
 *       carried: true, parentRun,      // a regional world's (4b): its parent's sky carried at the cut, with a copy of its run (RunCells.forRegion)
 *       runSettings: { seed, nameBase, world, output },   // its own Peoples and realms settings, once changed or run (4b)
 *     }
 *
 * Its run and Populate content (4b) are read as the Underground map's are (UndergroundFile.content).
 * Read and written only here; reading checks every field, as files come from saved worlds,
 * backups and imported files.
 */
export const AERIAL_FILE_VERSION = 1;

/** The most land masks, islands' rows and the climate's samples a file keeps. */
const MAX_MASKS = 20000;
const MAX_SAMPLES = 1 << 20;
const LIFT_VALUES = Object.freeze(["raise", "lower"]);

export class AerialFile {
    /**
     * A new Aerial map's file, not made yet.
     * @param {{name?: string, seed: string, band: {base: number, top: number}, own?: object, settings?: object}} fields
     * @returns {object|null}
     */
    static create({ name = "", seed, band, own = {}, settings = {} }) {
        return AerialFile.read({ version: AERIAL_FILE_VERSION, name, seed, band, settings: { ...ISLAND_DEFAULTS, ...settings }, own, madeFrom: null, madeAt: null, islands: [], climate: null, masks: [], history: [], rivers: [], faults: [] });
    }

    /** The seed a new Aerial map is given: the world's Surface map's seed and "sky" ("P0JBVA-sky"). */
    static seedFor(mapSeed) {
        return `${mapSeed ?? ""}-sky`;
    }

    /** Its names (as the Underground map's): its own name, else "Aerial map". */
    static names(file, format) {
        const name = typeof file?.name === "string" ? file.name.trim() : "";
        const fallback = format("FILRODENSWMB.UI.LayerAerialFull", {});
        return { short: name || fallback, full: name || fallback };
    }

    /**
     * A saved or imported file, checked, or null when it is not an Aerial map's file this version reads.
     * @param {*} raw
     * @returns {object|null}
     */
    static read(raw) {
        return AerialFile.check(raw).file ?? null;
    }

    /**
     * A file read safely, or why it can't be (LayerFile.refusal): `{file}` or `{refused, version?}`.
     * @param {*} raw
     */
    static check(raw) {
        const refusal = LayerFile.refusal(raw, AERIAL_FILE_VERSION);
        if (refusal) return refusal;
        const band = WorldRecord.skyBand(raw.band);
        if (!band) return { refused: "unreadable" };
        const { madeFrom, madeAt, seed } = LayerFile.header(raw);
        const context = cleanContext(() => null);
        const list = (value, rule, max = MAX_MASKS) => (Array.isArray(value) ? (clean(value.slice(0, max), { t: "list", of: rule }, context) ?? []) : []);
        const masks = list(raw.masks, RULES.landMask).filter((mask) => typeof mask.id === "string" && Array.isArray(mask.points) && mask.points.length >= 3);
        const out = {
            version: AERIAL_FILE_VERSION,
            name: typeof raw.name === "string" ? raw.name.trim().slice(0, MAX_MAP_NAME) : "",
            seed,
            band,
            settings: AerialFile.settings(raw.settings),
            madeFrom,
            madeAt,
            own: AerialFile.own(raw.own),
            islands: AerialFile.islands(raw.islands),
            climate: AerialFile.climate(raw.climate),
            masks: AerialFile.#unique(masks),
            history: list(raw.history, RULES.historyEntry, 100000),
            rivers: AerialFile.#unique(list(raw.rivers, RULES.river)),
            faults: AerialFile.#unique(list(raw.faults, RULES.fault)),
        };
        const strokes = AerialFile.strokes(raw.strokes);
        if (strokes.length) out.strokes = strokes;
        // Its mesh's block (4b), made the first time its terrain is made, and its run's content and
        // Populate's, each read as an Underground map's (UndergroundFile.content)
        const mesh = UndergroundFile.mesh(raw.mesh);
        if (mesh) out.mesh = mesh;
        Object.assign(out, UndergroundFile.content(raw));
        // A regional world's (4b): carried from its parent, never made, remade or run here, with its parent's run on its area
        if (raw.carried === true) {
            out.carried = true;
            const parentRun = raw.parentRun && typeof raw.parentRun === "object" ? clean(raw.parentRun, RULES.parentRun, cleanContext(() => null)) : null;
            if (parentRun) out.parentRun = parentRun;
        }
        Object.assign(out, LayerFile.cartographyOf(raw));
        return { file: out };
    }

    /** Items with an id, each id once. */
    static #unique(items) {
        const seen = new Set();
        return items.filter((item) => {
            if (typeof item?.id !== "string" || seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
        });
    }

    /** The file as it is written: a copy of the checked file. */
    static write(file) {
        const checked = AerialFile.read(file);
        if (!checked) throw new Error("not an Aerial map's file");
        // The climate's bytes as text, as a file is kept as JSON; its own settings nested (see ownOut)
        return { ...structuredClone({ ...checked, climate: null, own: AerialFile.ownOut(checked.own) }), climate: AerialFile.climateOut(checked.climate) };
    }

    /** Map setup's settings read safely: each in its range (ISLAND_LIMITS), else its default. */
    static settings(raw) {
        const out = {};
        for (const [key, limits] of Object.entries(ISLAND_LIMITS)) {
            const value = Number(raw?.[key]);
            out[key] = Number.isFinite(value) && value >= limits.min && value <= limits.max ? value : ISLAND_DEFAULTS[key];
        }
        return out;
    }

    /**
     * Its own terrain settings read safely: only the keys a map owns (MapSettings.OWN), each a
     * finite number, text (within a seed's length) or a flag; anything else left out (the map then
     * takes the Surface map's value as it is made).
     */
    static own(raw) {
        const out = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
        for (const key of MapSettings.OWN) {
            // A key with dots ("noise.offsetX") as written before 4b's fix, or nested as written now
            const value = key in raw ? raw[key] : key.split(".").reduce((at, part) => (at && typeof at === "object" ? at[part] : undefined), raw);
            if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
            else if (typeof value === "boolean") out[key] = value;
            else if (typeof value === "string") out[key] = value.slice(0, LayerFile.MAX_SEED);
        }
        return out;
    }

    /**
     * Its own settings as a file holds them: a key with dots ("noise.elevation.scale", as the UI
     * state names it) nested by its parts. Foundry's store expands a key with dots into nested
     * objects as it saves, so one written flat came back without it (Ken's 4b tests: a reopened
     * Aerial map's terrain made flat, its noise settings gone); `own` reads either form.
     * @param {object} own - Its own settings, keys as MapSettings.OWN names them.
     * @returns {object}
     */
    static ownOut(own) {
        const out = {};
        for (const [key, value] of Object.entries(own ?? {})) {
            const parts = key.split(".");
            let at = out;
            for (const part of parts.slice(0, -1)) at = at[part] = at[part] && typeof at[part] === "object" ? at[part] : {};
            at[parts.at(-1)] = value;
        }
        return out;
    }

    /** The islands table read safely: a generated island's id, its kind and its outline's hash, each id once. */
    static islands(raw) {
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const row of raw.slice(0, MAX_MASKS)) {
            if (!row || typeof row.id !== "string" || !ISLAND_ID.test(row.id) || seen.has(row.id)) continue;
            if (!Number.isInteger(row.hash) || row.hash < 0 || row.hash > 0xffffffff) continue;
            seen.add(row.id);
            out.push({ id: row.id, kind: row.kind === "satellite" ? "satellite" : "island", hash: row.hash });
        }
        return out;
    }

    /** The lift painted, read safely (PaintStrokes): each raising or lowering it. */
    static strokes(raw) {
        return LayerFile.strokes(raw, "lift", (value) => LIFT_VALUES.includes(value));
    }

    /**
     * The surface's temperature below, frozen, read safely: a grid of bytes (0 to 255 for 0 to 1),
     * `block` map pixels a sample; null when it isn't one (the map then reads it again from the
     * surface as it opens).
     * @returns {{columns: number, rows: number, block: number, values: Uint8Array}|null}
     */
    static climate(raw) {
        if (!raw || typeof raw !== "object") return null;
        const { columns, rows, block } = raw;
        if (![columns, rows, block].every((n) => Number.isInteger(n) && n > 0) || columns * rows > MAX_SAMPLES) return null;
        const values = raw.values instanceof Uint8Array ? raw.values : typeof raw.values === "string" ? Blobs.fromBase64(raw.values) : AerialFile.#bytes(raw.values);
        if (!values || values.length !== columns * rows) return null;
        return { columns, rows, block, values: new Uint8Array(values) };
    }

    /**
     * Bytes written as a list or as an object of numbers (a typed array through JSON, as a world
     * file exported before 4b's fix wrote them), or null when any is not a byte.
     */
    static #bytes(raw) {
        if (!raw || typeof raw !== "object") return null;
        const list = Array.isArray(raw) ? raw : Object.values(raw);
        return list.every((value) => Number.isInteger(value) && value >= 0 && value <= 255) ? Uint8Array.from(list) : null;
    }

    /** The climate grid as it is saved (its bytes as base64). */
    static climateOut(climate) {
        return climate ? { columns: climate.columns, rows: climate.rows, block: climate.block, values: Blobs.toBase64(climate.values) } : null;
    }
}
