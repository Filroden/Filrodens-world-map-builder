import { FILRODENSWMB } from "../../../config.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";

/**
 * The world's underground biomes (Sub B2b2; boards Sb7b and Sb7d): the table an Underground map's
 * floor is read against, and the rule by which each part of it takes its biome.
 *
 * **Three axes, as the surface's biome rules** (Ken, 2026-12-05), each 0 to 1:
 * - **Depth**: the cavern's lowest point below the datum, as a share of DEPTH_KM;
 * - **Wetness**: the seepage above the cavern, varied across its floor, wetter near dark water;
 * - **Floor height**: 0 at the cavern's lowest floor, 1 at its highest (rising to its walls; see Water.relief).
 *
 * and **where** it lies: **floor** (dry floor away from water) or **shore** (dry floor beside dark
 * water; a built-in shore names the water too, a dark lake or the underground sea).
 *
 * **The rule:** the first biome down the table that holds the point takes it: the world's own
 * underground biomes first, in the order they were added, then the built-in ones
 * (FILRODENSWMB.UNDERGROUND.BIOMES). A biome holds a point when it lies where the biome does and
 * one of its rule rows holds it: each axis's ranges (segments as BiomeRuleEngine's: `[min, max,
 * openMin, openMax]`, any one of them holding) and every axis together; an axis a row leaves out
 * holds every value. A world's biome with no rules is never placed by the table, only chosen as a
 * cavern's floor.
 *
 * **Saved:** the world's own underground biomes in `undergroundBiomes` (`{id, name, color: [r, g,
 * b], where, rules}`, id 1 to MAX_CUSTOM_BIOMES, named `u<id>` as a key) and the built-in ones'
 * changed colours in `undergroundBiomeColors` (`{key: [r, g, b]}`), both world settings of the
 * biomes group, absent until the reader adds one.
 *
 * Pure: plain data in and out.
 */

/** The axes, in the order the rule editor shows them. */
export const UNDERGROUND_AXES = Object.freeze(["depth", "wetness", "height"]);
/** Each axis's name, as the rule editor and the inspector show it. */
export const UNDERGROUND_AXIS_LABELS = Object.freeze({ depth: "FILRODENSWMB.UI.UndergroundAxisDepth", wetness: "FILRODENSWMB.UI.UndergroundAxisWetness", height: "FILRODENSWMB.UI.UndergroundAxisHeight" });
/** Where a biome may lie. */
export const UNDERGROUND_WHERE = Object.freeze(["floor", "shore"]);
/** A world's own underground biome's key: "u" and its id. */
const CUSTOM_KEY = /^u(\d{1,3})$/;

export const UndergroundBiomes = Object.freeze({
    /** A world's own underground biome's key. */
    keyOf(id) {
        return `u${id}`;
    },

    /** A world's own underground biome's id from its key, or null. */
    idOf(key) {
        const match = CUSTOM_KEY.exec(String(key ?? ""));
        return match ? Number(match[1]) : null;
    },

    /**
     * The built-in biome a world's own underground biome behaves like for the run (B3b): its
     * `behavesLike` when that names a built-in one, else the fallback biome (Bare floor).
     * @param {object} biome - A world's own biome (undergroundBiomes).
     * @returns {string}
     */
    behavesLike(biome) {
        const key = biome?.behavesLike;
        return FILRODENSWMB.UNDERGROUND.BIOMES.some((row) => row.key === key) ? key : FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME;
    },

    /** The numbers an Underground map's run reads of a built-in biome by key (the fallback's for one it doesn't know). */
    numbersOf(key) {
        const rows = FILRODENSWMB.UNDERGROUND.BIOMES;
        return (rows.find((row) => row.key === key) ?? rows.find((row) => row.key === FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME)).numbers;
    },

    /**
     * The world's underground biome table, in the order its rows are tried: the world's own, then
     * the built-in ones with their changed colours.
     * @param {{custom?: object[], colors?: object}} [world] - `undergroundBiomes` and `undergroundBiomeColors`.
     * @returns {Array<{key: string, name: string|null, label: string|null, colour: string, where: string, beside: string|null, rules: object[], custom: boolean, id?: number, numbers: object, behavesLike?: string}>}
     *     `name` a world's own biome's name, `label` a built-in's string key; `numbers` what an
     *     Underground map's run reads of it (B3b): a built-in's own, a world's own biome's those of
     *     the built-in biome it behaves like (`behavesLike`, Bare floor's until chosen).
     */
    table({ custom = [], colors = {} } = {}) {
        const own = (Array.isArray(custom) ? custom : []).map((biome) => ({
            key: UndergroundBiomes.keyOf(biome.id),
            id: biome.id,
            name: biome.name ?? "",
            label: null,
            colour: hexOf(biome.color) ?? FILRODENSWMB.UNDERGROUND.ROCK,
            where: UNDERGROUND_WHERE.includes(biome.where) ? biome.where : "floor",
            beside: null,
            rules: Array.isArray(biome.rules) ? biome.rules : [],
            custom: true,
            behavesLike: UndergroundBiomes.behavesLike(biome),
            numbers: UndergroundBiomes.numbersOf(UndergroundBiomes.behavesLike(biome)),
        }));
        const builtIn = FILRODENSWMB.UNDERGROUND.BIOMES.map((biome) => ({
            key: biome.key,
            name: null,
            label: biome.label,
            colour: hexOf(colors?.[biome.key]) ?? biome.colour,
            builtInColour: biome.colour,
            where: biome.where,
            beside: biome.beside ?? null,
            rules: biome.rules,
            custom: false,
            numbers: biome.numbers,
        }));
        return [...own, ...builtIn];
    },

    /**
     * Compiles a table for reading many points (see pick).
     * @param {object[]} table - UndergroundBiomes.table.
     * @returns {object}
     */
    compile(table) {
        const fallback = Math.max(0, table.findIndex((row) => row.key === FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME));
        return {
            rows: table.map((row) => ({ where: row.where, beside: row.beside, rules: row.rules.map((rule) => UNDERGROUND_AXES.map((axis) => (Array.isArray(rule?.[axis]) && rule[axis].length ? rule[axis] : null))) })),
            fallback,
        };
    },

    /**
     * The row of the table that holds a point: the first whose place and one of whose rules hold it.
     * @param {object} compiled - UndergroundBiomes.compile.
     * @param {{where: string, beside: string|null, depth: number, wetness: number, height: number}} at
     *     `where` floor or shore; `beside` the water a shore lies by (lake or sea).
     * @returns {number} Its index in the table (the fallback biome's where none holds it).
     */
    pick(compiled, at) {
        const values = [at.depth, at.wetness, at.height];
        const rows = compiled.rows;
        for (let k = 0; k < rows.length; k++) {
            const row = rows[k];
            if (row.where !== at.where) continue;
            if (row.beside && row.beside !== at.beside) continue;
            if (row.rules.some((axes) => axes.every((segments, a) => !segments || segments.some((segment) => holds(segment, values[a]))))) return k;
        }
        return compiled.fallback;
    },

    /** Whether a range holds a value (an open end holds everything past it). */
    holds,
});

/** Whether a segment `[min, max, openMin, openMax]` holds a value. */
function holds(segment, value) {
    const [min, max, openMin, openMax] = segment;
    return (openMin || value >= min) && (openMax || value <= max);
}

/** A colour as "#rrggbb", from that or [r, g, b]; null when neither. */
function hexOf(colour) {
    if (typeof colour === "string" && /^#[0-9a-fA-F]{6}$/.test(colour)) return colour.toLowerCase();
    if (Array.isArray(colour) && colour.length === 3 && colour.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)) return ColorMath.rgbToHex(colour);
    return null;
}
