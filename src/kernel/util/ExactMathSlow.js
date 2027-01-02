/**
 * ExactMath's last resort: each function worked out in whole numbers (BigInt) to far more places than
 * a double holds, then rounded once. Hundreds of times slower than the ordinary ways, and asked only
 * where they can't be sure which way an answer rounds (about one call in 10,000), and for the odd
 * numbers they leave out (the tiniest, the largest, infinities, NaN).
 *
 * A number here is a whole number times a power of two: "fixed at P" means n stands for n / 2^P.
 * Math.log and Math.atan are asked for a first guess only, which the steps after it correct to the
 * last place, so which guess a browser gives makes no difference to the answer.
 */
const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);

/** x as [whole number, power of two]. */
export function parts(x) {
    f64[0] = Math.abs(x);
    const exponent = Number(u64[0] >> 52n);
    const digits = u64[0] & 0xfffffffffffffn;
    const [n, e] = exponent ? [digits | 0x10000000000000n, exponent - 1075] : [digits, -1074];
    return [x < 0 ? -n : n, e];
}

/** How many binary places a whole number above zero takes. */
function bitsOf(n) {
    const text = n.toString(16);
    return (text.length - 1) * 4 + (32 - Math.clz32(parseInt(text[0], 16)));
}

/** n * 2^e as the nearest double, a tie going to the even one. */
export function toDouble(n, e) {
    if (n === 0n) return 0;
    const sign = n < 0n ? -1 : 1;
    if (n < 0n) n = -n;
    const low = Math.max(bitsOf(n) + e - 53, -1074);
    const drop = low - e;
    let digits;
    if (drop <= 0) digits = n << BigInt(-drop);
    else {
        const places = BigInt(drop);
        const half = 1n << (places - 1n);
        const rest = n & ((1n << places) - 1n);
        digits = n >> places;
        if (rest > half || (rest === half && digits & 1n)) digits++;
    }
    if (low > 971) return sign * Infinity;
    u64[0] = low >= -1022 ? BigInt(low + 1023) << 52n : 1n << BigInt(low + 1074);
    return sign * Number(digits) * f64[0];
}

/** [whole number, power of two] fixed at P. */
export const fix = ([n, e], P) => (e + P >= 0 ? n << BigInt(e + P) : n >> BigInt(-(e + P)));

/** The constants, each worked out once for a number of places. */
const known = new Map();
function once(key, work) {
    if (!known.has(key)) known.set(key, work());
    return known.get(key);
}

/** atan(1 / n), fixed at P. */
function atanOfOneOver(n, P) {
    const square = BigInt(n * n);
    let term = (1n << BigInt(P)) / BigInt(n);
    let sum = term;
    for (let k = 3n; ; k += 2n) {
        term = -term / square;
        const next = term / k;
        if (next === 0n) return sum;
        sum += next;
    }
}

/** Pi, fixed at P (Machin's sum). */
export const pi = (P) => once(`pi${P}`, () => (4n * (4n * atanOfOneOver(5, P + 20) - atanOfOneOver(239, P + 20))) >> 20n);

/** The natural logarithm of 2, fixed at P. */
export const ln2 = (P) =>
    once(`ln2${P}`, () => {
        let term = (1n << BigInt(P + 20)) / 3n;
        let sum = 0n;
        for (let k = 1n; term; k += 2n) {
            sum += term / k;
            term /= 9n;
        }
        return (2n * sum) >> 20n;
    });

/** e^r for an r fixed at P: [a value fixed at P, the power of two it is to be multiplied by]. */
export function expFixed(r, P) {
    const p = BigInt(P);
    const L = ln2(P);
    const shifted = r + (L >> 1n);
    let k = shifted / L;
    if (shifted < 0n && k * L > shifted) k--;
    r = (r - k * L) >> 8n;
    let sum = 1n << p;
    let term = sum;
    for (let n = 1n; ; n++) {
        term = ((term * r) >> p) / n;
        if (term === 0n || term === -1n) break;
        sum += term;
    }
    for (let i = 0; i < 8; i++) sum = (sum * sum) >> p;
    return [sum, Number(k)];
}

/** The natural logarithm of n * 2^e, fixed at P: a first guess, then steps towards the y whose e^y is the number. */
export function logFixed([n, e], P) {
    const p = BigInt(P);
    const bits = bitsOf(n);
    let k = e + bits;
    let v = P - bits >= 0 ? n << BigInt(P - bits) : n >> BigInt(bits - P);
    if (v < 3n << (p - 2n)) {
        v <<= 1n;
        k--;
    }
    // eslint-disable-next-line no-restricted-syntax -- a first guess only, corrected below
    let y = fix(parts(Math.log(toDouble(v, -P))), P);
    for (let i = 0; i < 4; i++) {
        const [sum, power] = expFixed(y, P);
        const E = power >= 0 ? sum << BigInt(power) : sum >> BigInt(-power);
        const step = ((2n * (v - E)) << p) / (v + E);
        y += step;
        if (step > -4n && step < 4n) break;
    }
    return y + BigInt(k) * ln2(P);
}

/** The sine and cosine of an r fixed at P, up to an eighth of a turn. */
export function sinCosFixed(r, P) {
    const p = BigInt(P);
    const z = (r * r) >> p;
    let s = r;
    let c = 1n << p;
    let sTerm = r;
    let cTerm = c;
    for (let n = 1n; n <= 200n; n++) {
        sTerm = -((sTerm * z) >> p) / (2n * n * (2n * n + 1n));
        cTerm = -((cTerm * z) >> p) / ((2n * n - 1n) * 2n * n);
        if (sTerm === 0n && cTerm === 0n) break;
        s += sTerm;
        c += cTerm;
    }
    return [s, c];
}

/** The sine and cosine of any x, fixed at P. */
function sinCosOf(x, P) {
    const a = fix(parts(x), P);
    const quarter = pi(P) >> 1n;
    let n = (2n * a + quarter) / (2n * quarter);
    if (2n * a + quarter < 0n) n--;
    const [s, c] = sinCosFixed(a - n * quarter, P);
    return [[s, c], [c, -s], [-s, -c], [-c, s]][Number(((n % 4n) + 4n) % 4n)];
}

/** atan of a t fixed at P, from 0 to 1. */
export function atanFixed(t, P) {
    const p = BigInt(P);
    // eslint-disable-next-line no-restricted-syntax -- a first guess only, corrected below
    let y = fix(parts(Math.atan(toDouble(t, -P))), P);
    for (let i = 0; i < 4; i++) {
        const [s, c] = sinCosFixed(y, P);
        const step = ((((t * c) >> p) - s) << p) / (c + ((t * s) >> p));
        y += step;
        if (step > -4n && step < 4n) break;
    }
    return y;
}

/** The places to work an angle or tanh to: more of them for an x near zero, or a large one. */
function placesFor(x) {
    const e = parts(x)[1];
    return 260 + Math.max(0, -Math.floor((e + 52) * 3), e + 53);
}

export function sin(x) {
    if (x === 0 || Math.abs(x) < 1e-160) return x;
    if (!Number.isFinite(x)) return NaN;
    const P = placesFor(x);
    return toDouble(sinCosOf(x, P)[0], -P);
}

export function cos(x) {
    if (!Number.isFinite(x)) return NaN;
    if (Math.abs(x) < 1e-160) return 1;
    const P = placesFor(x);
    return toDouble(sinCosOf(x, P)[1], -P);
}

export function atan2(y, x) {
    if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
    const P = 400;
    const sign = y < 0 || Object.is(y, -0) ? -1 : 1;
    const signed = (n) => sign * toDouble(n, -P);
    const behind = x < 0 || Object.is(x, -0);
    if (y === 0) return behind ? signed(pi(P)) : y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
        if (Number.isFinite(x)) return signed(pi(P) >> 1n);
        if (Number.isFinite(y)) return behind ? signed(pi(P)) : sign * 0;
        return signed(behind ? (3n * pi(P)) >> 2n : pi(P) >> 2n);
    }
    if (x === 0) return signed(pi(P) >> 1n);
    const [yn, ye] = parts(Math.abs(y));
    const [xn, xe] = parts(Math.abs(x));
    const d = ye - xe;
    const Q = P + Math.max(0, -3 * (d + bitsOf(yn) - bitsOf(xn)));
    if (Q > 4000 && behind) return signed(pi(P));
    const q = BigInt(Q);
    const ratio = (above, below, e) => (e >= 0 ? (above << BigInt(e)) << q : (above << q) >> BigInt(-e)) / below;
    const steep = d >= 0 ? yn << BigInt(d) > xn : yn > xn << BigInt(-d);
    let angle = steep ? (pi(Q) >> 1n) - atanFixed(ratio(xn, yn, -d), Q) : atanFixed(ratio(yn, xn, d), Q);
    if (behind) angle = pi(Q) - angle;
    return sign * toDouble(angle, -Q);
}

export function exp(x) {
    if (Number.isNaN(x)) return x;
    if (x > 710) return Infinity;
    if (x < -746) return 0;
    const P = 260;
    const [n, k] = expFixed(fix(parts(x), P), P);
    return toDouble(n, k - P);
}

export function tanh(x) {
    if (x === 0 || Number.isNaN(x) || Math.abs(x) < 1e-100) return x;
    if (Math.abs(x) > 30) return Math.sign(x);
    const P = placesFor(x);
    const one = 1n << BigInt(P);
    const [n, k] = expFixed(2n * fix(parts(Math.abs(x)), P), P);
    const E = k >= 0 ? n << BigInt(k) : n >> BigInt(-k);
    return Math.sign(x) * toDouble(((E - one) << BigInt(P)) / (E + one), -P);
}

/** An answer that is a whole double, or half way between two, but for the last places is that. */
function settled(n, P) {
    const places = BigInt(P - 200);
    return ((n + (1n << (places - 1n))) >> places) << places;
}

/** The logarithm of x to the base whose own logarithm, fixed at P, `base` gives (none for the natural one). */
function logTo(x, base = null) {
    if (Number.isNaN(x) || x < 0) return NaN;
    if (x === 0) return -Infinity;
    if (x === Infinity) return x;
    if (x === 1) return 0;
    const P = 320;
    const n = logFixed(parts(x), P);
    return toDouble(base ? settled((n << BigInt(P)) / base(P), P) : n, -P);
}

/** The natural logarithm of 10, fixed at P. */
export const ln10 = (P) => once(`ln10${P}`, () => logFixed(parts(10), P));

export const log = (x) => logTo(x);
export const log2 = (x) => logTo(x, ln2);
export const log10 = (x) => logTo(x, ln10);

export function pow(x, y) {
    if (Number.isNaN(y)) return NaN;
    if (y === 0) return 1;
    if (Number.isNaN(x)) return NaN;
    const size = Math.abs(x);
    const negative = x < 0 || Object.is(x, -0);
    const whole = Number.isInteger(y);
    const sign = negative && whole && Math.abs(y) < Number.MAX_SAFE_INTEGER && Math.abs(y) % 2 === 1 ? -1 : 1;
    if (Math.abs(y) === Infinity) {
        if (size === 1) return NaN;
        return size > 1 === y > 0 ? Infinity : 0;
    }
    if (size === 0 || size === Infinity) return sign * ((size === 0) === y > 0 ? 0 : Infinity);
    if (negative && !whole) return NaN;
    if (size === 1) return sign;
    const P = 420;
    const [yn, ye] = parts(y);
    const n = logFixed(parts(size), P) * yn;
    const r = ye >= 0 ? n << BigInt(ye) : n >> BigInt(-ye);
    const most = 1100n << BigInt(P);
    if (r > most) return sign * Infinity;
    if (r < -most) return sign * 0;
    const [e, k] = expFixed(r, P);
    return sign * toDouble(settled(e, P), k - P);
}
