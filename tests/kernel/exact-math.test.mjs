// ExactMath (src/kernel/util/ExactMath.js): the functions browsers work out each in their own way, in
// plain arithmetic, so that every browser gives the same answer. Each answer is the true one rounded
// once: the quick ways agree with the slow one (ExactMathSlow, in whole numbers) over seeded inputs,
// hypot agrees with V8's own, whose sums it copies, and the odd cases are JavaScript's.
// That every browser gives these answers too is checked in tests/browser/three-browsers.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as ExactMath from "../../src/kernel/util/ExactMath.js";
import * as Slow from "../../src/kernel/util/ExactMathSlow.js";
import { inputsFor, KINDS } from "../support/exact-inputs.mjs";

const COUNT = 4000;

/** The slow way to each function: an angle whose tangent is x is the one to the point (1, x). */
const slowly = { ...Slow, atan: (x) => Slow.atan2(x, 1) };

/** Calls whose answers are not the same number (a zero's sign counts). */
const differing = (name, mine, theirs, inputs) =>
    inputs.filter((given) => !Object.is(mine(...given), theirs(...given))).map((given) => `${name}(${given.join(", ")}) is ${mine(...given)}, not ${theirs(...given)}`);

for (const name of Object.keys(KINDS).filter((each) => each !== "hypot")) {
    test(`${name}: the quick way gives what whole numbers give`, () => {
        assert.deepEqual(differing(name, ExactMath[name], slowly[name], inputsFor(name, COUNT)).slice(0, 3), []);
    });
}

test("hypot: V8's own sums, with two parts, three and more", () => {
    const pairs = inputsFor("hypot", COUNT);
    const threes = pairs.map(([a, b], i) => [a, b, pairs[(i + 1) % COUNT][0]]);
    const fours = pairs.map(([a, b], i) => [a, b, ...pairs[(i + 1) % COUNT]]);
    for (const given of [pairs, threes, fours]) assert.deepEqual(differing("hypot", ExactMath.hypot, Math.hypot, given).slice(0, 3), []);
    assert.equal(ExactMath.hypot(3, 4), 5);
    assert.equal(ExactMath.hypot(), 0);
    assert.equal(ExactMath.hypot(-7), 7);
});

test("answers that are whole come out whole", () => {
    for (let n = 0; n <= 52; n++) {
        assert.equal(ExactMath.log2(2 ** n), n, `log2(2 ** ${n})`);
        assert.equal(ExactMath.pow(2, n), 2 ** n, `pow(2, ${n})`);
    }
    for (let n = 0; n <= 15; n++) assert.equal(ExactMath.log10(Number(`1e${n}`)), n, `log10(1e${n})`);
    for (let n = 1; n <= 300; n++) {
        assert.equal(ExactMath.pow(n, 2), n * n);
        assert.equal(ExactMath.pow(n, 3), n * n * n);
        assert.equal(ExactMath.pow(n * n, 0.5), n);
        assert.equal(ExactMath.pow(n * n, 1.5), n * n * n);
    }
});

test("zeros, infinities and what is not a number give what JavaScript says they must", () => {
    const odd = [0, -0, 1, -1, 2, -2, 0.5, -0.5, 3, Infinity, -Infinity, NaN];
    // Only the answers the language lays down: a zero, an infinity, one, or not a number
    const laidDown = (value) => value === 0 || Math.abs(value) === 1 || !Number.isFinite(value);
    for (const [name, { takes }] of Object.entries(KINDS)) {
        const cases = takes === 1 ? odd.map((x) => [x]) : odd.flatMap((x) => odd.map((y) => [x, y]));
        for (const given of cases.filter((each) => laidDown(Math[name](...each)))) assert.ok(Object.is(ExactMath[name](...given), Math[name](...given)), `${name}(${given.map((v) => (Object.is(v, -0) ? "-0" : v)).join(", ")})`);
    }
});

test("the largest and the smallest numbers", () => {
    assert.equal(ExactMath.exp(709.782712893384), 1.7976931348622732e308);
    assert.equal(ExactMath.exp(710), Infinity);
    assert.equal(ExactMath.exp(-746), 0);
    assert.equal(ExactMath.exp(-745), 5e-324);
    assert.equal(ExactMath.pow(Number.MIN_VALUE, 1), Number.MIN_VALUE);
    assert.equal(ExactMath.pow(Number.MAX_VALUE, 1), Number.MAX_VALUE);
    assert.equal(ExactMath.pow(10, 309), Infinity);
    assert.equal(ExactMath.hypot(1e200, 1e200), 1e200 * Math.SQRT2);
    assert.equal(ExactMath.sin(5e-324), 5e-324);
});
