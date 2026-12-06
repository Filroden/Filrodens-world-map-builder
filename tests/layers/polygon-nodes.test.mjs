// A polygon's nodes edited (Sub B2b2; see PolygonNodes): the node or side under the pointer, a node
// moved, inserted or removed (never fewer than three), the whole moved or scaled about a point, its
// bounds and area, and a freehand stroke kept to a few nodes, as the Caverns tool's Draw makes them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_POLYGON_NODES, PolygonNodes } from "../../src/studios/world/layers/PolygonNodes.js";

const SQUARE = Object.freeze([0, 0, 10, 0, 10, 10, 0, 10]);

test("the node within reach of a point, the nearest; none beyond it", () => {
    assert.equal(PolygonNodes.nodeAt(SQUARE, 9.5, 0.5, 2), 1);
    assert.equal(PolygonNodes.nodeAt(SQUARE, 5, 5, 2), -1);
    assert.equal(PolygonNodes.nodeAt([0, 0, 1, 0, 0, 1], 0.6, 0, 1), 1, "the nearer of two within reach");
});

test("the side within reach, the closed polygon's last side too, with where a node there goes", () => {
    assert.deepEqual(PolygonNodes.sideAt(SQUARE, 5, 1, 2), { index: 1, x: 5, y: 0, distance: 1 });
    assert.equal(PolygonNodes.sideAt(SQUARE, 1, 5, 2).index, 4, "the side from the last node back to the first");
    assert.equal(PolygonNodes.sideAt(SQUARE, 5, 5, 2), null);
});

test("moved, inserted and removed nodes are new lists; a triangle keeps its three", () => {
    assert.deepEqual(PolygonNodes.move(SQUARE, 2, 12, 12), [0, 0, 10, 0, 12, 12, 0, 10]);
    assert.deepEqual(PolygonNodes.insert(SQUARE, 1, 5, -2), [0, 0, 5, -2, 10, 0, 10, 10, 0, 10]);
    assert.deepEqual(PolygonNodes.remove(SQUARE, 0), [10, 0, 10, 10, 0, 10]);
    assert.equal(PolygonNodes.remove([0, 0, 1, 0, 0, 1], 0), null);
    assert.equal(MIN_POLYGON_NODES, 3);
    assert.deepEqual(SQUARE, [0, 0, 10, 0, 10, 10, 0, 10], "the points given are left as they were");
});

test("the whole moved, scaled about a point (its area by the factor squared), its bounds and corners", () => {
    assert.deepEqual(PolygonNodes.translate(SQUARE, 2, -1), [2, -1, 12, -1, 12, 9, 2, 9]);
    const scaled = PolygonNodes.scale(SQUARE, 5, 5, 2);
    assert.deepEqual(scaled, [-5, -5, 15, -5, 15, 15, -5, 15]);
    assert.equal(PolygonNodes.area(SQUARE), 100);
    assert.equal(PolygonNodes.area(scaled), 400);
    assert.equal(PolygonNodes.area([...SQUARE].reverse()), 100, "unsigned, whichever way round");
    assert.deepEqual(PolygonNodes.bounds([3, 1, -2, 4, 5, -6]), [-2, -6, 5, 4]);
    assert.deepEqual(PolygonNodes.corners([3, 1, -2, 4, 5, -6]), [-2, -6, 5, -6, 5, 4, -2, 4]);
});

test("a stroke round a square comes back as about its four corners, closed without its end repeated", () => {
    const stroke = [];
    const along = (x0, y0, x1, y1) => {
        for (let k = 0; k < 20; k++) stroke.push(x0 + ((x1 - x0) * k) / 20 + (k % 2) * 0.1, y0 + ((y1 - y0) * k) / 20);
    };
    along(0, 0, 100, 0);
    along(100, 0, 100, 100);
    along(100, 100, 0, 100);
    along(0, 100, 0, 0);
    stroke.push(0.5, 0.5);
    const nodes = PolygonNodes.fromStroke(stroke, 2);
    assert.equal(nodes.length / 2, 4, `four corners, not ${nodes.length / 2}`);
    assert.ok(Math.abs(PolygonNodes.area(nodes) - 10000) < 300);
    assert.ok(PolygonNodes.fromStroke([0, 0, 5, 0, 10, 0], 1).length / 2 < MIN_POLYGON_NODES, "a straight stroke encloses nothing");
});
