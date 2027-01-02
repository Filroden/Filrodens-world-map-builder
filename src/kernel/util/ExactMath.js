/**
 * The functions JavaScript lets each browser approximate in its own way (Math.sin, Math.pow,
 * Math.hypot and the like), worked out here in plain arithmetic: + - * / and the square root, which
 * every browser must do alike. So the same settings make the same map in every browser, and a map
 * made in one is not read as changed in another. Anything that makes or keeps something takes them
 * from here, and `**` too, as `pow` (but `x ** 2`, which is x times x in every browser); code that
 * only draws keeps the browser's own, which are quicker. eslint.config.js holds both.
 *
 * `hypot` is V8's own sums (vendor/v8/hypot.js), so it gives what Chromium gives. Every
 * other function gives the true answer rounded once to the nearest double, as Chromium's do from
 * version 150, whose maps these therefore keep.
 *
 * How they work: each answer is worked out as a pair of doubles (a large part and what it leaves
 * over), with a bound on its error. Where the answer rounds to the same double whichever way the
 * error goes, that is the answer. Where it might not, a more careful way is tried, and last of all
 * ExactMathSlow works it out in whole numbers, as about one call in 10,000 needs. `exp`, `tanh` and
 * `pow`, which the terrain asks for millions of times, try a quick way first.
 *
 * tests/kernel/exact-math.test.mjs checks them against the truth. The design folder's
 * scratch/browser-maths/ holds the measurements, and the script that writes the tables.
 */
import * as slow from "./ExactMathSlow.js";
import { ATAN, EXP, HALF_PI, INV_LN10, INV_LN2, LN2, LN2_128, LOG, PI, SIN, STEP, TANH } from "./ExactMathTables.js";

/** Math.hypot, the same in every browser. */
export { hypot } from "../../../vendor/v8/hypot.js";

const { sqrt, floor } = Math;

/** Splits a double into two halves whose products are exact (2^27 + 1). */
const SPLIT = 134217729;
/** A number's bits, to read or write its exponent. Little-endian, as every computer a browser runs on is. */
const f64 = new Float64Array(1);
const i32 = new Int32Array(f64.buffer);

/** The pair logPair and expPair give: the answer, and what it leaves over. */
let hi = 0;
let lo = 0;

/** What rounding lost in `product`, which is a * b: the two together are a * b exactly. */
function lost(a, b, product) {
    const s = a * SPLIT;
    const t = b * SPLIT;
    const aHigh = s - (s - a);
    const bHigh = t - (t - b);
    const aLow = a - aHigh;
    const bLow = b - bHigh;
    return aLow * bLow - (product - aHigh * bHigh - aLow * bHigh - aHigh * bLow);
}

/** 2^k, for a whole k from -1022 to 1023. */
function powerOfTwo(k) {
    i32[0] = 0;
    i32[1] = (k + 1023) << 20;
    return f64[0];
}

/** Whether logarithms can be taken by the ordinary way: above zero, and neither tiny nor huge. */
const ordinary = (x) => x > 2.3e-308 && x < 1.7e308;

// ------------------------------------------------------------------------------------------------
// Angles
// ------------------------------------------------------------------------------------------------

/** The sine of x plus `quarter` quarter turns, from the nearest of 1,024 steps to a turn. */
function turn(x, quarter, slowly) {
    const n = floor(x * 162.97466172610083 + 0.5);
    const a = x - n * STEP[0];
    const b = n * STEP[1];
    const r1 = a - b;
    const c = n * STEP[2];
    // What is left of the angle, as a pair
    const rh = r1 - c;
    const rl = r1 - rh - c + (a - r1 - b) - n * STEP[3];
    let j = (n + quarter * 256) & 1023;
    let sign = 1;
    if (j >= 512) {
        j -= 512;
        sign = -1;
    }
    const s = j <= 256 ? j : 512 - j;
    const k = 256 - s;
    const cosSign = j <= 256 ? 1 : -1;
    const sh = SIN[2 * s];
    const sl = SIN[2 * s + 1];
    const ch = cosSign * SIN[2 * k];
    const cl = cosSign * SIN[2 * k + 1];
    const z = rh * rh;
    const p = ch * rh;
    const pe = lost(ch, rh, p);
    const v = -0.5 * z * (1 - z * (0.08333333333333333 - z * 0.002777777777777778)) - rh * rl;
    const w = rh * z * (-0.16666666666666666 + z * (0.008333333333333333 - z * 0.0001984126984126984));
    const h = sh + p;
    const g = h - sh;
    const e = sh - (h - g) + (p - g);
    const l = e + (pe + sl + cl * rh + ch * rl + (sh * v + ch * w));
    const error = (h < 0 ? -h : h) * 3e-21 + 1e-22 * sh;
    const answer = h + (l - error);
    return answer === h + (l + error) ? sign * answer : slowly(x);
}

/** Math.sin, the same in every browser. */
export function sin(x) {
    const a = x < 0 ? -x : x;
    if (a < 1e-9) return x;
    return a < 1e5 ? turn(x, 0, slow.sin) : slow.sin(x);
}

/** Math.cos, the same in every browser. */
export function cos(x) {
    const a = x < 0 ? -x : x;
    if (a < 1e-9) return 1;
    return a < 1e5 ? turn(x, 1, slow.cos) : slow.cos(x);
}

/** Math.atan2, the same in every browser. */
export function atan2(y, x) {
    const ay = y < 0 ? -y : y;
    const ax = x < 0 ? -x : x;
    if (!(ay > 1e-100 && ax > 1e-100 && ay < 1e100 && ax < 1e100)) return y === 0 && x > 0 ? y : slow.atan2(y, x);
    const over = ay > ax;
    const a = over ? ax : ay;
    const b = over ? ay : ax;
    const q = a / b;
    if (q < 1e-9) return slow.atan2(y, x);
    const k = floor(q * 256 + 0.5);
    const c = k / 256;
    // The tangent of what is left past the table's angle, (a - c b) / (b + c a), as a pair
    const m = c * b;
    const nh = a - m;
    const d = c * a;
    const dh = b + d;
    const dl = b - dh + d + lost(c, a, d);
    const t = nh / dh;
    const p = t * dh;
    const tl = (nh - p - lost(t, dh, p) - lost(c, b, m) - t * dl) / dh;
    const z = t * t;
    const w = tl + t * z * (-0.3333333333333333 + z * (0.2 - z * 0.14285714285714285));
    const T = ATAN[2 * k];
    let h = T + t;
    let l = T - h + t + (ATAN[2 * k + 1] + w);
    if (k === 0) {
        h = t;
        l = w;
    }
    if (over) {
        const g = HALF_PI[0] - h;
        l = HALF_PI[0] - g - h + (HALF_PI[1] - l);
        h = g;
    }
    if (x < 0) {
        const g = PI[0] - h;
        l = PI[0] - g - h + (PI[1] - l);
        h = g;
    }
    const error = h * 3e-21;
    const answer = h + (l - error);
    if (answer !== h + (l + error)) return slow.atan2(y, x);
    return y < 0 ? -answer : answer;
}

/** Math.atan, the same in every browser. */
export const atan = (x) => (x < 1e-9 && x > -1e-9 ? x : atan2(x, 1));

// ------------------------------------------------------------------------------------------------
// Powers of e
// ------------------------------------------------------------------------------------------------

/**
 * e^(x + y), y small beside x, by the quick way: from the nearest of 128 steps to a doubling and a
 * short sum. NaN (never an answer here) where its rounding isn't sure.
 * @param {number} x - From -700 to 709.
 * @param {number} y
 * @param {number} spread - The error of x + y itself.
 */
function quickExp(x, y, spread) {
    const n = floor(x * 184.6649652337873 + 0.5);
    const r = x - n * LN2_128[0] - n * LN2_128[1] - n * LN2_128[2] + y;
    const i = n & 127;
    const q = r + r * r * (0.5 + r * (0.16666666666666666 + r * (0.041666666666666664 + r * (0.008333333333333333 + r * 0.001388888888888889))));
    const T = EXP[2 * i];
    const more = T * q + EXP[2 * i + 1];
    const error = T * ((q < 0 ? -q : q) * 6e-16 + 8e-19 + spread);
    const answer = T + (more - error);
    return answer === T + (more + error) ? answer * powerOfTwo((n - i) / 128) : NaN;
}

/**
 * e^(x + y), y small beside x, as the pair (hi, lo) times 2 to the power returned. Near a whole
 * doubling, where the pair leaves out the 1 (which small answers of tanh take away again), the power
 * returned is less a quarter; see wholeDoubling.
 */
function expPair(x, y) {
    const n = floor(x * 184.6649652337873 + 0.5);
    const a = x - n * LN2_128[0];
    const b = n * LN2_128[1];
    const r1 = a - b;
    const c = n * LN2_128[2];
    const rh = r1 - c;
    const rl = r1 - rh - c + (a - r1 - b) - n * LN2_128[3] + y;
    const i = n & 127;
    const z = rh * rh;
    const h = rh + 0.5 * z;
    const l = rh - h + 0.5 * z + (0.5 * lost(rh, rh, z) + rl + rh * rl + rh * z * (0.16666666666666666 + rh * (0.041666666666666664 + rh * (0.008333333333333333 + rh * (0.001388888888888889 + rh * 0.0001984126984126984)))));
    if (i === 0) {
        hi = h;
        lo = l;
        return -(n / 128) - 0.25;
    }
    const T = EXP[2 * i];
    const p = T * h;
    hi = T + p;
    lo = T - hi + p + (lost(T, h, p) + T * l + EXP[2 * i + 1] * (1 + h));
    return (n - i) / 128;
}

/** The power expPair meant, where it left out the 1 (every such power has a fraction), else null. */
const wholeDoubling = (k) => (k % 1 ? -(k + 0.25) : null);

/** Puts the 1 expPair left out back in the pair. */
function addOne() {
    const h = 1 + hi;
    lo = 1 - h + hi + lo;
    hi = h;
}

/** e^(x + y) by the careful way, given how far off its pair may be; NaN where even that isn't sure. */
function carefulExp(x, y, spread) {
    let k = expPair(x, y);
    const whole = wholeDoubling(k);
    if (whole !== null) {
        k = whole;
        addOne();
    }
    const error = hi * (1e-21 + spread);
    const answer = hi + (lo - error);
    return answer === hi + (lo + error) ? answer * powerOfTwo(k) : NaN;
}

/** Math.exp, the same in every browser. */
export function exp(x) {
    if (!(x < 709 && x > -700)) return slow.exp(x);
    let answer = quickExp(x, 0, 0);
    if (answer === answer) return answer;
    answer = carefulExp(x, 0, 0);
    return answer === answer ? answer : slow.exp(x);
}

/** Math.tanh, the same in every browser. */
export function tanh(x) {
    const a = x < 0 ? -x : x;
    if (a < 4 && a > 0.0078125) {
        // The quick way: from the nearest of 64 steps to a unit, tanh(a + r) = T + (1 - T^2) t / (1 + T t)
        const k = floor(a * 64 + 0.5);
        const T = TANH[3 * k];
        const r = a - k / 64;
        const z = r * r;
        const t = r + r * z * (-0.3333333333333333 + z * (0.13333333333333333 - z * 0.05396825396825397));
        const more = (TANH[3 * k + 2] * t) / (1 + T * t) + TANH[3 * k + 1];
        const error = (more < 0 ? -more : more) * 8e-16;
        const answer = T + (more - error);
        if (answer === T + (more + error)) return x < 0 ? -answer : answer;
    }
    return carefulTanh(x, a);
}

/** tanh from e^2a: (e^2a - 1) / (e^2a + 1), in pairs. */
function carefulTanh(x, a) {
    if (!(a < 20)) return a > 30 ? (x < 0 ? -1 : 1) : slow.tanh(x);
    if (a < 1e-9) return x;
    const k = expPair(2 * a, 0);
    const whole = wholeDoubling(k);
    let nh;
    let nl;
    if (whole === 0) {
        nh = hi;
        nl = lo;
    } else {
        if (whole !== null) addOne();
        const scale = powerOfTwo(whole ?? k);
        hi *= scale;
        lo *= scale;
        nh = hi - 1;
        nl = hi - nh - 1 + lo;
    }
    const sum = nh + nl;
    nl = nh - sum + nl;
    nh = sum;
    const m = nh + 2;
    const g = m - nh;
    const ml = nh - (m - g) + (2 - g) + nl;
    const q = nh / m;
    const p = q * m;
    const ql = (nh - p - lost(q, m, p) + nl - q * ml) / m;
    const error = q * 4e-21;
    const answer = q + (ql - error);
    if (answer !== q + (ql + error)) return slow.tanh(x);
    return x < 0 ? -answer : answer;
}

// ------------------------------------------------------------------------------------------------
// Logarithms and powers
// ------------------------------------------------------------------------------------------------

/** The natural logarithm of an ordinary x, as the pair (hi, lo). */
function logPair(x) {
    f64[0] = x;
    let k = (i32[1] >>> 20) - 1023;
    i32[1] = (i32[1] & 0xfffff) | 0x3ff00000;
    const m = f64[0];
    const i = floor((m - 1) * 512 + 0.5);
    // m times the table's short 1/m, less 1: exact as a pair, as the short 1/m has few digits
    const c = LOG[3 * i];
    const s = m * SPLIT;
    const mHigh = s - (s - m);
    const a = mHigh * c - 1;
    const b = (m - mHigh) * c;
    const z = a + b;
    const ze = a - z + b;
    let base = LOG[3 * i + 1];
    let baseLow = LOG[3 * i + 2];
    if (i > 212) {
        // Nearer the next doubling
        k++;
        const e = base - LN2[0];
        const g = e - LN2[1];
        baseLow += e - g - LN2[1] - LN2[2];
        base = g;
    }
    const q = z * z;
    const y = k * LN2[0];
    const h1 = y + base;
    const l1 = y - h1 + base;
    const h2 = h1 + z;
    const l2 = (h1 < 0 ? -h1 : h1) >= (z < 0 ? -z : z) ? h1 - h2 + z : z - h2 + h1;
    const h3 = h2 - 0.5 * q;
    const l3 = h2 - h3 - 0.5 * q;
    const l = l1 + l2 + l3 + k * LN2[1] + (k * LN2[2] + baseLow + ze - 0.5 * lost(z, z, q) - z * ze + z * q * (0.3333333333333333 - z * (0.25 - z * (0.2 - z * (0.16666666666666666 - z * 0.14285714285714285)))));
    hi = h3 + l;
    lo = h3 - hi + l;
}

/** Math.log, the same in every browser. */
export function log(x) {
    if (x === 1) return 0;
    if (!ordinary(x)) return slow.log(x);
    logPair(x);
    const error = (hi < 0 ? -hi : hi) * 6e-21;
    const answer = hi + (lo - error);
    return answer === hi + (lo + error) ? answer : slow.log(x);
}

/** A logarithm to another base, given 1 over the base's own logarithm as a pair. */
function logTo(x, inverse, slowly) {
    if (x === 1) return 0;
    if (!ordinary(x)) return slowly(x);
    logPair(x);
    const p = hi * inverse[0];
    const l = lost(hi, inverse[0], p) + lo * inverse[0] + hi * inverse[1];
    const error = (p < 0 ? -p : p) * 7e-21;
    const answer = p + (l - error);
    return answer === p + (l + error) ? answer : slowly(x);
}

/** Math.log2, the same in every browser. */
export const log2 = (x) => logTo(x, INV_LN2, slow.log2);

/** Math.log10, the same in every browser. */
export const log10 = (x) => logTo(x, INV_LN10, slow.log10);

/**
 * x to a power of whole quarters up to 4 (0.75, 1.75, 3), for an x of ordinary size: from its square
 * and fourth roots, and multiplying. The stretch of the land's heights is such a power unless it has
 * been changed, and is taken for every pixel. NaN where its rounding isn't sure.
 */
function quarterPower(x, y) {
    const whole = floor(y);
    const part = y - whole;
    let h = 1;
    let l = 0;
    if (part > 0) {
        const s = sqrt(x);
        const square = s * s;
        const sl = (x - square - lost(s, s, square)) / (2 * s);
        if (part === 0.5) {
            h = s;
            l = sl;
        } else {
            const q = sqrt(s);
            const again = q * q;
            const ql = (s - again - lost(q, q, again) + sl) / (2 * q);
            if (part === 0.25) {
                h = q;
                l = ql;
            } else {
                h = s * q;
                l = lost(s, q, h) + (s * ql + sl * q);
            }
        }
    }
    for (let i = 0; i < whole; i++) {
        const p = h * x;
        l = lost(h, x, p) + l * x;
        h = p;
    }
    const error = h * 1e-30;
    const answer = h + (l - error);
    return answer === h + (l + error) ? answer : NaN;
}

/** Math.pow, and `**`, the same in every browser. */
export function pow(x, y) {
    if (y === 2) return x * x;
    if (y === 1) return x;
    if (y === 0) return 1;
    if (x > 1e-60 && x < 1e60 && y > 0 && y <= 4 && (y * 4) % 1 === 0) {
        const answer = quarterPower(x, y);
        if (answer === answer) return answer;
    }
    if (x === 1) return y - y === 0 ? 1 : NaN;
    if (!ordinary(x) || !(y < 1e10 && y > -1e10)) return unusualPow(x, y);
    logPair(x);
    const p = y * hi;
    const e = lost(y, hi, p) + y * lo;
    if (p < 700 && p > -700) {
        const spread = (p < 0 ? -p : p) * 7e-21;
        let answer = quickExp(p, e, spread);
        if (answer === answer) return answer;
        answer = carefulExp(p, e, spread);
        if (answer === answer) return answer;
    }
    return slow.pow(x, y);
}

/** Powers of zero, of negative numbers and of the tiniest and largest, and powers too great to take quickly. */
function unusualPow(x, y) {
    if (x === 0 && y > 0 && y % 2 !== 1) return 0;
    if (x < 0 && floor(y) === y && x > -1.7e308) {
        const size = pow(-x, y);
        return y % 2 ? -size : size;
    }
    return slow.pow(x, y);
}
