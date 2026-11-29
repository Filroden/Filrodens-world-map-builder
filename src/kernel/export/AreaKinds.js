/**
 * Which kinds of thing (biomes, rock types, cultures) a map shows inside an area, for a legend
 * that lists only what the area shows.
 *
 * The map is read once, when the index is made: each sampled point's kind is kept as a small code,
 * and each block of BLOCK samples a side keeps the codes it holds. An area is then answered from
 * the blocks wholly inside it, and only the samples of the blocks along its edges are read one by
 * one. So the answer is exact for the samples read (every pixel, at a step of 1), and fast enough
 * to be asked again on every move of the export dialogue's area.
 */

/** Samples a block's side. */
const BLOCK = 16;

/** The code for "nothing here" (water on a rock map, no culture). */
const NONE = 0;

/** The most kinds an index tells apart (codes are kept in 16 bits). */
const MAX_KINDS = 65535;

export class AreaKinds {
    #step;
    #across;
    #down;
    #codes;
    #keys = [null];
    #blocks;
    #blocksAcross;

    /**
     * @param {{width: number, height: number}} map - The map's size in pixels.
     * @param {(x: number, y: number) => (string|number|null)} kindAt - The kind at a map pixel, or
     *     null for nothing a legend lists.
     * @param {{step?: number}} [options] - Read every `step` pixels (1: every pixel).
     */
    constructor(map, kindAt, { step = 1 } = {}) {
        this.#step = Math.max(1, Math.floor(step));
        this.#across = Math.ceil(map.width / this.#step);
        this.#down = Math.ceil(map.height / this.#step);
        this.#codes = new Uint16Array(this.#across * this.#down);
        this.#blocksAcross = Math.ceil(this.#across / BLOCK);
        this.#blocks = Array.from({ length: this.#blocksAcross * Math.ceil(this.#down / BLOCK) }, () => new Set());
        const codeOf = new Map();
        for (let row = 0; row < this.#down; row++) {
            for (let column = 0; column < this.#across; column++) {
                const key = kindAt(column * this.#step, row * this.#step);
                if (key === null || key === undefined) continue;
                let code = codeOf.get(key);
                if (code === undefined) {
                    if (this.#keys.length > MAX_KINDS) continue;
                    code = this.#keys.length;
                    this.#keys.push(key);
                    codeOf.set(key, code);
                }
                this.#codes[row * this.#across + column] = code;
                this.#blocks[Math.floor(row / BLOCK) * this.#blocksAcross + Math.floor(column / BLOCK)].add(code);
            }
        }
    }

    /**
     * The kinds inside an area, each once.
     * @param {{x: number, y: number, width: number, height: number}} area - In map pixels.
     * @returns {Set<string|number>}
     */
    in(area) {
        const [c0, c1] = this.#span(area.x, area.width, this.#across);
        const [r0, r1] = this.#span(area.y, area.height, this.#down);
        const found = new Set();
        if (c1 < c0 || r1 < r0) return found;
        // Blocks wholly inside the area are answered by their sets; the rest sample by sample
        const bc0 = Math.ceil(c0 / BLOCK);
        const bc1 = Math.floor((c1 + 1) / BLOCK) - 1;
        const br0 = Math.ceil(r0 / BLOCK);
        const br1 = Math.floor((r1 + 1) / BLOCK) - 1;
        for (let br = br0; br <= br1; br++) {
            for (let bc = bc0; bc <= bc1; bc++) for (const code of this.#blocks[br * this.#blocksAcross + bc]) found.add(code);
        }
        const inner = (row, column) => br0 <= br1 && bc0 <= bc1 && row >= br0 * BLOCK && row < (br1 + 1) * BLOCK && column >= bc0 * BLOCK && column < (bc1 + 1) * BLOCK;
        for (let row = r0; row <= r1; row++) {
            for (let column = c0; column <= c1; column++) {
                if (inner(row, column)) {
                    // Jump over the inner blocks' samples on this row
                    column = (bc1 + 1) * BLOCK - 1;
                    continue;
                }
                const code = this.#codes[row * this.#across + column];
                if (code !== NONE) found.add(code);
            }
        }
        return new Set([...found].map((code) => this.#keys[code]));
    }

    /** The first and last samples of a span of map pixels, kept on the map. */
    #span(start, length, count) {
        const first = Math.max(0, Math.ceil(start / this.#step));
        const last = Math.min(count - 1, Math.ceil((start + length) / this.#step) - 1);
        // An area narrower than the step still reads the sample it starts on
        return [Math.min(first, count - 1), Math.max(last, Math.min(first, count - 1))];
    }
}
