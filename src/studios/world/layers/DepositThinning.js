import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Fewer generated deposits drawn when the map is zoomed out, so their symbols never crowd. Deposits
 * placed by hand are always drawn: they were put there on purpose.
 *
 * **Nested cells, so a deposit drawn stays drawn as the map zooms in.** The map is divided into
 * square cells whose sides are powers of two in map pixels (1, 2, 4, 8 …), each level's cells
 * splitting into four at the level below. In each cell only its richest generated deposit is drawn
 * (ties by id). The richest deposit in a cell is also the richest in the smaller cell it lies in, so
 * the deposits drawn at one level are always among those drawn at every finer level. Each deposit
 * therefore has one number, the coarsest level it is drawn at (its `level`), worked out once for a
 * set of deposits; at a zoom, a deposit is drawn when the zoom's level is no coarser than its own.
 *
 * Cells sized to the zoom directly (a cell a fixed number of screen pixels wide) are not nested:
 * their edges move at every zoom step, so a deposit could share a cell with a richer one at one
 * zoom and not at the next, and the symbols flickered on and off while zooming. Nesting costs only
 * evenness: the level drawn is the one whose cells are nearest the wanted size (between about 0.7
 * and 1.4 times it), so the gap between symbols varies by up to double between one level and the
 * next. Nearest rather than never smaller keeps about as many deposits drawn as even cells would.
 *
 * The cells are laid on the map, not the screen, so a pan never changes which deposits are drawn.
 * An image export thins the same way at its own scale.
 */

/** No deposit is ever thinned beyond this level (cells of 2^30 map pixels hold any map whole). */
const MAX_LEVEL = 30;
/** The level of a deposit that loses at the finest cells (a richer one on the same map pixel). */
const NEVER = -1;

export class DepositThinning {
    /**
     * Each generated deposit's level: the coarsest level it is drawn at (see the class comment).
     * The deposit alone in its cell at every level (the richest of all) has MAX_LEVEL.
     * @param {object[]} deposits - Each with x, y, richness, id and `made` ("generated" or "hand").
     * @returns {Map<object, number>} Each generated deposit's level; hand-placed ones are not in it.
     */
    static levels(deposits) {
        const levels = new Map();
        let candidates = (deposits ?? []).filter((deposit) => deposit.made !== "hand");
        for (const deposit of candidates) levels.set(deposit, NEVER);
        for (let level = 0; level <= MAX_LEVEL && candidates.length; level++) {
            candidates = DepositThinning.#winners(candidates, ExactMath.pow(2, level));
            for (const deposit of candidates) levels.set(deposit, level);
            if (candidates.length === 1) {
                levels.set(candidates[0], MAX_LEVEL);
                break;
            }
        }
        return levels;
    }

    /**
     * The level drawn at a zoom: the one whose cells are nearest the wanted size on screen (by ratio).
     * @param {number} scale - Screen pixels per map pixel.
     * @param {number} cellPx - The wanted side of a cell in screen pixels.
     * @returns {number}
     */
    static levelAt(scale, cellPx) {
        return Math.min(MAX_LEVEL, Math.round(ExactMath.log2(cellPx / scale)));
    }

    /**
     * The deposits to draw.
     * @param {object[]} deposits - Each with x, y, richness, id and `made` ("generated" or "hand").
     * @param {number} scale - Screen pixels per map pixel.
     * @param {number} cellPx - The wanted side of a cell in screen pixels.
     * @param {Map<object, number>} [levels] - The deposits' levels (see levels), when already worked out.
     * @returns {object[]} The hand-placed deposits and the generated ones drawn at this zoom, in the order given.
     */
    static thin(deposits, scale, cellPx, levels = null) {
        if (!deposits?.length || !(scale > 0) || !(cellPx > 0)) return deposits ?? [];
        const at = DepositThinning.levelAt(scale, cellPx);
        const known = levels ?? DepositThinning.levels(deposits);
        return deposits.filter((deposit) => deposit.made === "hand" || (known.get(deposit) ?? NEVER) >= at);
    }

    /** The richest of the deposits in each cell of this side (in map pixels). */
    static #winners(deposits, side) {
        const best = new Map();
        for (const deposit of deposits) {
            const cell = `${Math.floor(deposit.x / side)},${Math.floor(deposit.y / side)}`;
            const held = best.get(cell);
            if (!held || DepositThinning.#richer(deposit, held)) best.set(cell, deposit);
        }
        return [...best.values()];
    }

    /** Whether one deposit is richer than another, the lower id first on a tie. */
    static #richer(a, b) {
        if (a.richness !== b.richness) return a.richness > b.richness;
        return a.id < b.id;
    }
}
