import { platform } from "../../../platform/index.js";
import { CLASSES, KINDS, ROCK } from "./Geology.js";
import { BUILT_IN_BEHAVES, CUSTOM_DEPOSIT, CUSTOM_ROCK, DEPOSIT_SHAPES, DEPOSIT_SYMBOLS, GeologyKeys, KIND_SHAPES, MAX_CUSTOM_TYPES, ROCK_COLOURS, builtInBehaves } from "./GeologyKeys.js";

export { BUILT_IN_BEHAVES, CUSTOM_DEPOSIT, CUSTOM_ROCK, DEPOSIT_SHAPES, DEPOSIT_SYMBOLS, KIND_SHAPES, MAX_CUSTOM_TYPES, ROCK_COLOURS };

/**
 * The world's rock and deposit types: the built-in ones (the engine's six rock classes and four
 * deposit kinds) and the world's own, kept in its settings (World › Rocks and deposits; the
 * `geology` group of WorldSettings) as custom biomes are.
 *
 * **Keys.** A built-in type is named by its class or kind ("granite", "ore"). A custom type is
 * named `c<id>` ("c17"), its id a whole number that is never given out twice in a world (the
 * settings keep the next free one), so a stroke or deposit naming a type deleted since never
 * names another type made later.
 *
 * **A custom rock type's id is its code in the rock raster** (CUSTOM_ROCK: 16 to 255, so it fits the
 * raster's byte and never meets a built-in class's index, 0 to 6). Painted with it, the raster
 * holds its id; everything that reads rock by class (which deposits it holds, their richness) reads
 * it through `behaves`, a table from code to the built-in class it behaves like. A code the table
 * gives no class (a custom type deleted since) is not shown: the rock made from the surface shows
 * there instead (see RockStrokes.compose), so deleting a type never leaves a hole in the map.
 *
 * **A custom deposit type** is placed by hand only; its Behaves like is kept for what later reads
 * deposits by kind (the surface's mines). A deposit of a type no longer known is left out of the
 * map, and out of the file at its next save.
 *
 * The types in use are `GeologyTypes.current`, made from the studio's settings by a source the
 * studio gives (`GeologyTypes.from`), and made again only when the settings' lists are replaced:
 * every editor writes a new list rather than changing one in place. With no source (a test, the
 * worker), the built-in types alone.
 */

/** The colour a type has when it has none that can be read. */
const FALLBACK_HEX = "#808080";
const CHANNEL_MAX = 255;
const HEX_RADIX = 16;
const HEX_PAD = 2;

const localize = (key) => platform.i18n.localize(key);

/** An [r, g, b] colour as "#rrggbb", or null when it is not one. */
function hexOf(rgb) {
    if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every((c) => Number.isInteger(c) && c >= 0 && c <= CHANNEL_MAX)) return null;
    return `#${rgb.map((c) => c.toString(HEX_RADIX).padStart(HEX_PAD, "0")).join("")}`;
}

/**
 * A deposit symbol's radius in screen pixels, as the map draws it: one made from the surface, and
 * one placed by hand, drawn larger so its fill (gold, or a custom type's colour) shows past the
 * outline and the user's own deposits stand out (see GeologyLayer).
 */
export const DEPOSIT_SYMBOL_PX = Object.freeze({ RADIUS: 4.5, PLACED_RADIUS: 6.5 });

/**
 * A deposit's symbol radius in screen pixels, for drawing it and for finding it under the pointer.
 * @param {object} deposit
 * @returns {number}
 */
export function depositSymbolPx(deposit) {
    return deposit?.made === "hand" ? DEPOSIT_SYMBOL_PX.PLACED_RADIUS : DEPOSIT_SYMBOL_PX.RADIUS;
}

export class GeologyTypes {
    /** A custom type's key from its id ("c17"). */
    static customKey(id) {
        return GeologyKeys.customKey(id);
    }

    /** A custom type's id from its key, or null when the key is not a custom type's. */
    static idOfKey(key) {
        return GeologyKeys.idOfKey(key);
    }

    /** Whether a key names a custom rock type (whether or not the world still has it). */
    static isCustomRockKey(key) {
        return GeologyKeys.isCustomRockKey(key);
    }

    /** Whether a key names a custom deposit type (whether or not the world still has it). */
    static isCustomDepositKey(key) {
        return GeologyKeys.isCustomDepositKey(key);
    }

    /** The code a rock key paints into the raster (see GeologyKeys.codeOf). */
    static codeOf(key) {
        return GeologyKeys.codeOf(key);
    }

    /** A raster code's rock key, or null for water and none (see GeologyKeys.keyOfCode). */
    static keyOfCode(code) {
        return GeologyKeys.keyOfCode(code);
    }

    /**
     * A world's types, from its settings.
     * @param {object} [settings]
     * @param {object[]} [settings.rocks] - Its custom rock types: {id, name, color: [r, g, b], behavesLike}.
     * @param {object[]} [settings.deposits] - Its custom deposit types: {id, name, symbol, color, behavesLike}.
     * @param {Object<string, number[]>} [settings.colors] - The built-in rock types' colours it changed, by class.
     * @returns {GeologyTypeSet}
     */
    static of({ rocks = [], deposits = [], colors = {} } = {}) {
        return new GeologyTypeSet({ rocks, deposits, colors });
    }

    static #builtIn = null;
    static #source = null;
    static #held = null;

    /** The built-in types alone. */
    static get builtIn() {
        GeologyTypes.#builtIn ??= GeologyTypes.of();
        return GeologyTypes.#builtIn;
    }

    /**
     * Gives the source of the types in use: a function returning the settings' lists ({rocks,
     * deposits, colors}, as `of` takes them), or null for the built-in types alone.
     * @param {(() => object)|null} source
     */
    static from(source) {
        GeologyTypes.#source = typeof source === "function" ? source : null;
        GeologyTypes.#held = null;
    }

    /**
     * The types in use, made again when one of the source's lists is a new one (see the class
     * comment), else the set made last.
     * @returns {GeologyTypeSet}
     */
    static get current() {
        const source = GeologyTypes.#source?.();
        if (!source) return GeologyTypes.builtIn;
        const held = GeologyTypes.#held;
        if (held && held.rocks === source.rocks && held.deposits === source.deposits && held.colors === source.colors) return held.types;
        const types = GeologyTypes.of({ rocks: source.rocks ?? [], deposits: source.deposits ?? [], colors: source.colors ?? {} });
        GeologyTypes.#held = { rocks: source.rocks, deposits: source.deposits, colors: source.colors, types };
        return types;
    }
}

/**
 * One world's types (see GeologyTypes.of): each listed with its key, name, colour and what it
 * behaves like, built-in first, and looked up by key.
 */
export class GeologyTypeSet {
    constructor({ rocks, deposits, colors }) {
        const changed = colors && typeof colors === "object" ? colors : {};
        const behaves = builtInBehaves();
        const builtInRocks = CLASSES.slice(1).map((klass, k) => ({
            key: klass,
            code: k + 1,
            custom: false,
            name: localize(`FILRODENSWMB.UI.Rock.${klass}`),
            hex: hexOf(changed[klass]) ?? ROCK_COLOURS[klass],
            defaultHex: ROCK_COLOURS[klass],
            behavesLike: klass,
        }));
        const customRocks = [];
        for (const rock of Array.isArray(rocks) ? rocks.slice(0, MAX_CUSTOM_TYPES) : []) {
            const id = rock?.id;
            if (!Number.isInteger(id) || id < CUSTOM_ROCK.FIRST_ID || id > CUSTOM_ROCK.MAX_ID || behaves[id]) continue;
            const like = CLASSES.includes(rock.behavesLike) && rock.behavesLike !== "water" ? rock.behavesLike : "sedimentary";
            behaves[id] = ROCK[like];
            customRocks.push({ key: GeologyTypes.customKey(id), id, code: id, custom: true, name: String(rock.name ?? ""), hex: hexOf(rock.color) ?? FALLBACK_HEX, behavesLike: like });
        }
        const builtInDeposits = KINDS.map((kind) => ({ key: kind, custom: false, name: localize(`FILRODENSWMB.UI.Deposit.${kind}`), typeName: localize(`FILRODENSWMB.UI.DepositOf.${kind}`), shape: KIND_SHAPES[kind], symbol: DEPOSIT_SYMBOLS[kind], hex: null, behavesLike: kind }));
        const customDeposits = [];
        const seen = new Set();
        for (const deposit of Array.isArray(deposits) ? deposits.slice(0, MAX_CUSTOM_TYPES) : []) {
            const id = deposit?.id;
            if (!Number.isInteger(id) || id < CUSTOM_DEPOSIT.FIRST_ID || id > CUSTOM_DEPOSIT.MAX_ID || seen.has(id)) continue;
            seen.add(id);
            const shape = Object.hasOwn(DEPOSIT_SHAPES, deposit.symbol) ? deposit.symbol : "circle";
            const name = String(deposit.name ?? "");
            customDeposits.push({ key: GeologyTypes.customKey(id), id, custom: true, name, typeName: name, shape, symbol: DEPOSIT_SHAPES[shape], hex: hexOf(deposit.color) ?? FALLBACK_HEX, behavesLike: KINDS.includes(deposit.behavesLike) ? deposit.behavesLike : "ore" });
        }
        /** Every rock type, built-in first, then the world's own in the order it keeps them. */
        this.rocks = Object.freeze([...builtInRocks, ...customRocks]);
        /** Every deposit type, built-in first. */
        this.deposits = Object.freeze([...builtInDeposits, ...customDeposits]);
        /** From a raster code to the built-in class it behaves like (0: water, or a code no type has). */
        this.behaves = behaves;
        this.#rocks = new Map(this.rocks.map((rock) => [rock.key, rock]));
        this.#deposits = new Map(this.deposits.map((deposit) => [deposit.key, deposit]));
        Object.freeze(this);
    }

    #rocks;
    #deposits;

    /** A rock type by key, or null when the world has none by that key. */
    rock(key) {
        return this.#rocks.get(key) ?? null;
    }

    /** The rock type a raster code shows, or null (water, or a code no type has). */
    rockOfCode(code) {
        return this.rock(GeologyTypes.keyOfCode(code));
    }

    /** A deposit type by key, or null when the world has none by that key. */
    deposit(key) {
        return this.#deposits.get(key) ?? null;
    }

    /** Whether the world has a deposit type by this key (a deposit of any other is left out). */
    hasDeposit(key) {
        return this.#deposits.has(key);
    }

    /** The custom rock types alone. */
    get customRocks() {
        return this.rocks.filter((rock) => rock.custom);
    }

    /** The custom deposit types alone. */
    get customDeposits() {
        return this.deposits.filter((deposit) => deposit.custom);
    }
}
