import { CLASSES, KINDS, ROCK } from "./Geology.js";

/**
 * How the Geology map's rock and deposit types are named and coded, with nothing else: so the file
 * reader, the rules and the generation worker can read a type's key without the world's types (see
 * GeologyTypes, which builds on these).
 *
 * A built-in type is named by its class or kind ("granite", "ore"); a custom type by `c<id>`
 * ("c17"). A custom rock type's id is its code in the rock raster (CUSTOM_ROCK: 16 to 255, so it
 * fits the raster's byte and never meets a built-in class's index, 0 to 6).
 */

/** A custom rock type's ids: its codes in the rock raster. */
export const CUSTOM_ROCK = Object.freeze({ FIRST_ID: 16, MAX_ID: 255 });
/** A custom deposit type's ids. */
export const CUSTOM_DEPOSIT = Object.freeze({ FIRST_ID: 1, MAX_ID: 9999 });
/** The most custom types of each a world keeps. */
export const MAX_CUSTOM_TYPES = 200;

/**
 * The rock classes' colours, in CLASSES' order after water (the Geology map's palette): warm,
 * earthy and distinct from the biome colours, so the Geology map never reads as the Surface map.
 */
export const ROCK_COLOURS = Object.freeze({
    sedimentary: "#c8b48a",
    limestone: "#e0d4b2",
    metamorphic: "#968ca5",
    granite: "#b07a6a",
    volcanic: "#7a4a3a",
    alluvium: "#a8b07a",
});

/** The shapes a deposit's symbol may take, and the glyph that stands for each in text. */
export const DEPOSIT_SHAPES = Object.freeze({ diamond: "◆", triangle: "▲", sparkle: "✦", square: "■", circle: "●", pentagon: "⬟", star: "★", cross: "✚", hexagon: "⬢" });
/** The built-in deposit kinds' shapes: ◆ ore, ▲ stone, ✦ gems, ■ salt. */
export const KIND_SHAPES = Object.freeze({ ore: "diamond", stone: "triangle", gems: "sparkle", salt: "square" });
/** A built-in kind's glyph, by kind (the map's key and the lists). */
export const DEPOSIT_SYMBOLS = Object.freeze(Object.fromEntries(KINDS.map((kind) => [kind, DEPOSIT_SHAPES[KIND_SHAPES[kind]]])));
/** The rock classes a custom rock type may behave like: every class but water. */
export const ROCK_CLASSES = Object.freeze(CLASSES.filter((name) => name !== "water"));

/** The rock raster's codes: one byte each. */
const CODES = 256;

/** A table from raster code to class with the built-in classes alone: each class its own, every other code none. */
export function builtInBehaves() {
    const table = new Uint8Array(CODES);
    for (let code = 1; code < CLASSES.length; code++) table[code] = code;
    return table;
}

/** The built-in classes' table, shared by every set of types that adds none (read only by convention). */
export const BUILT_IN_BEHAVES = builtInBehaves();

/** A custom type's key: "c" and its id. */
const CUSTOM_KEY = /^c(\d{1,4})$/;

export class GeologyKeys {
    /** A custom type's key from its id ("c17"). */
    static customKey(id) {
        return `c${id}`;
    }

    /** A custom type's id from its key, or null when the key is not a custom type's. */
    static idOfKey(key) {
        const match = typeof key === "string" ? CUSTOM_KEY.exec(key) : null;
        return match ? Number(match[1]) : null;
    }

    /** Whether a key names a custom rock type (whether or not the world still has it). */
    static isCustomRockKey(key) {
        const id = GeologyKeys.idOfKey(key);
        return id !== null && id >= CUSTOM_ROCK.FIRST_ID && id <= CUSTOM_ROCK.MAX_ID;
    }

    /** Whether a key names a custom deposit type (whether or not the world still has it). */
    static isCustomDepositKey(key) {
        const id = GeologyKeys.idOfKey(key);
        return id !== null && id >= CUSTOM_DEPOSIT.FIRST_ID && id <= CUSTOM_DEPOSIT.MAX_ID;
    }

    /**
     * The code a rock key paints into the raster: a built-in class's index, a custom type's id, or 0
     * (Erase, or a key that names no rock). A custom key is painted whether or not the world still
     * has its type, so a stroke keeps its pixels when the type returns (Revert changes).
     */
    static codeOf(key) {
        if (typeof key !== "string" || key === "water") return 0;
        if (Object.hasOwn(ROCK, key)) return ROCK[key];
        return GeologyKeys.isCustomRockKey(key) ? GeologyKeys.idOfKey(key) : 0;
    }

    /** A raster code's rock key: a class's name, a custom type's key, or null for water and none. */
    static keyOfCode(code) {
        if (!Number.isInteger(code) || code <= 0) return null;
        if (code < CLASSES.length) return CLASSES[code];
        return code >= CUSTOM_ROCK.FIRST_ID && code <= CUSTOM_ROCK.MAX_ID ? GeologyKeys.customKey(code) : null;
    }
}
