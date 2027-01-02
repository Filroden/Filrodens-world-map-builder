// The length of a line, as V8 works out Math.hypot (src/builtins/math.tq, FastMathHypot and MathHypot),
// rewritten from Torque in JavaScript so that every browser gives V8's answer to the last digit.
// Copyright 2019 the V8 project authors. All rights reserved. Use of this source code is governed by a
// BSD-style licence, in licence-v8.md beside this file.

const { sqrt } = Math;

/**
 * The square root of the sum of the squares: scaled by the largest part, and carrying what each
 * addition loses (Kahan's sum). With two parts nothing is carried.
 */
export function hypot(a, b, c) {
    if (arguments.length !== 2) return arguments.length === 3 ? hypot3(a, b, c) : hypotMany(arguments);
    a = a < 0 ? -a : +a;
    b = b < 0 ? -b : +b;
    const most = a > b ? a : b;
    if (most > 0 && most < Infinity && a === a && b === b) {
        a /= most;
        b /= most;
        return sqrt(a * a + b * b) * most;
    }
    return hypotMany([a, b]);
}

function hypot3(a, b, c) {
    a = a < 0 ? -a : +a;
    b = b < 0 ? -b : +b;
    c = c < 0 ? -c : +c;
    let most = a > b ? a : b;
    if (c > most) most = c;
    if (most > 0 && most < Infinity && a === a && b === b && c === c) {
        const p = (a / most) * (a / most);
        const q = (b / most) * (b / most);
        const sum = p + q;
        return sqrt(sum + ((c / most) * (c / most) - (sum - p - q))) * most;
    }
    return hypotMany([a, b, c]);
}

function hypotMany(values) {
    let most = 0;
    let bad = false;
    for (let i = 0; i < values.length; i++) {
        const size = Math.abs(values[i]);
        if (size !== size) bad = true;
        else if (size > most) most = size;
    }
    if (most === Infinity) return most;
    if (bad) return NaN;
    if (most === 0) return 0;
    let sum = 0;
    let carried = 0;
    for (let i = 0; i < values.length; i++) {
        const share = Math.abs(values[i]) / most;
        const term = share * share - carried;
        const next = sum + term;
        carried = next - sum - term;
        sum = next;
    }
    return sqrt(sum) * most;
}
