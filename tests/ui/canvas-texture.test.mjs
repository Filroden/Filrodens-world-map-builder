// A picture on the map that can't be loaded (moved or deleted) is named once in the console and
// raises no page error (the RF review; 4.3's Aethoria).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CanvasTexture } from "../../src/studios/world/canvas/CanvasTexture.js";

/** PIXI's texture cache, each picture's load started as its texture is made, as PIXI does. */
function pixiWith(outcome) {
    const cache = new Map();
    const from = (url) => {
        if (!cache.has(url)) {
            const loading = outcome(url);
            cache.set(url, { baseTexture: { resource: { load: () => loading } } });
        }
        return cache.get(url);
    };
    return { Texture: { from } };
}

/** Runs a piece of work and gives the warnings and the unheard rejections it caused. */
async function heardIn(work) {
    const warnings = [];
    const unheard = [];
    const warn = console.warn;
    const note = (reason) => unheard.push(reason);
    console.warn = (text) => warnings.push(text);
    process.on("unhandledRejection", note);
    try {
        work();
        await new Promise((done) => setTimeout(done, 20));
    } finally {
        console.warn = warn;
        process.off("unhandledRejection", note);
    }
    return { warnings, unheard };
}

test("a missing picture is named once however often it is drawn, with no unheard failure", async () => {
    const pixi = pixiWith(() => Promise.reject(new Event("error")));
    const { warnings, unheard } = await heardIn(() => {
        const first = CanvasTexture.of(pixi, "/pictures/gone.png");
        assert.equal(CanvasTexture.of(pixi, "/pictures/gone.png"), first);
    });
    assert.deepEqual(unheard, []);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\/pictures\/gone\.png/);
});

test("a picture that loads says nothing, and one with nothing to load is given as it is", async () => {
    const { warnings, unheard } = await heardIn(() => {
        CanvasTexture.of(pixiWith(() => Promise.resolve()), "/pictures/here.png");
        const plain = { baseTexture: { resource: null } };
        assert.equal(CanvasTexture.of({ Texture: { from: () => plain } }, "x"), plain);
    });
    assert.deepEqual([warnings, unheard], [[], []]);
});

test("the canvas makes its pictures' textures only through CanvasTexture", () => {
    const source = readFileSync(new URL("../../src/studios/world/canvas/StudioCanvas.js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /PIXI\.Texture\.from\(/);
    assert.match(source, /CanvasTexture\.of\(PIXI, /);
});
