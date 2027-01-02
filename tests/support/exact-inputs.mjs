// Seeded inputs for ExactMath's functions (src/kernel/util/ExactMath.js), the same in Node and in every
// browser: each from a random double's own bits, so nothing here rests on a browser's Math.

/** Each function's inputs: how many it takes, and the sizes they have, as powers of two. */
export const KINDS = Object.freeze({
    sin: { takes: 1, from: -30, to: 30 },
    cos: { takes: 1, from: -30, to: 30 },
    atan: { takes: 1, from: -30, to: 30 },
    atan2: { takes: 2, from: -20, to: 20 },
    exp: { takes: 1, from: -30, to: 9 },
    tanh: { takes: 1, from: -30, to: 5 },
    log: { takes: 1, from: -1000, to: 1000, positive: true },
    log2: { takes: 1, from: -40, to: 40, positive: true },
    log10: { takes: 1, from: -40, to: 40, positive: true },
    pow: { takes: 2, from: -12, to: 6, positive: true },
    hypot: { takes: 2, from: -20, to: 20 },
});

/** Powers the maps are made with, tried as often as any other number. */
const POWERS = [0.5, 0.6, 0.75, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

const bits = new DataView(new ArrayBuffer(8));

/**
 * @param {keyof typeof KINDS} name
 * @param {number} count
 * @returns {number[][]} Each call's arguments.
 */
export function inputsFor(name, count) {
    const { takes, from, to, positive = false } = KINDS[name];
    let state = [...name].reduce((sum, letter) => Math.imul(sum, 31) + letter.charCodeAt(0), 7) >>> 0;
    const word = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), state | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
    };
    const double = () => {
        const exponent = 1023 + from + (word() % (to - from));
        const sign = positive || word() % 2 ? 0 : 0x80000000;
        bits.setUint32(0, (sign | (exponent << 20) | (word() & 0xfffff)) >>> 0);
        bits.setUint32(4, word());
        return bits.getFloat64(0);
    };
    return Array.from({ length: count }, (_, i) => {
        const given = Array.from({ length: takes }, double);
        if (name === "pow") given[1] = i % 2 ? POWERS[word() % POWERS.length] : given[1] * (word() % 2 ? 1 : -1);
        return given;
    });
}
