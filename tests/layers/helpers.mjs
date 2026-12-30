// Shared loading for the layers tests (Layers 1): the P0JBVA surface as the studio holds it after a
// load (from the rasters tests/mesh/fixtures/build-p0jbva.mjs builds), and a short fingerprint of
// any plain data, typed arrays by their bytes, for comparing results byte for byte.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FILRODENSWMB } from "../../src/config.js";
import { effectiveKmPerPx } from "../../src/studios/world/mesh/Schema.js";

const here = dirname(fileURLToPath(import.meta.url));
const MESH_FIXTURES = join(here, "..", "mesh", "fixtures");
const RASTERS = join(MESH_FIXTURES, "p0jbva", "p0");

/** Present when the P0JBVA rasters have been built; tests that need them skip otherwise. */
export const SURFACE_SKIP = ["elev.f32", "water.f32", "river.u8", "moist.f32", "temp.f32"].every((name) => existsSync(`${RASTERS}.${name}`))
    ? false
    : "P0JBVA rasters missing: run node tests/mesh/fixtures/build-p0jbva.mjs";

let p0 = null;
/** The P0JBVA map as saved, and its surface in the shape Digest.build reads (built once per test file). */
export function loadP0Surface() {
    if (p0) return p0;
    const mapData = JSON.parse(readFileSync(join(MESH_FIXTURES, "p0jbva.json"), "utf8"));
    const meta = JSON.parse(readFileSync(`${RASTERS}.meta.json`, "utf8"));
    const f32 = (name) => new Float32Array(readFileSync(`${RASTERS}.${name}.f32`).buffer.slice(0));
    const surface = {
        width: meta.W,
        height: meta.H,
        kmPerPx: effectiveKmPerPx(mapData),
        seaLevel: meta.seaLevel,
        metresPerUnit: FILRODENSWMB.MESH.METRES_PER_UNIT,
        elevation: f32("elev"),
        waterMask: f32("water"),
        riverMap: new Uint8Array(readFileSync(`${RASTERS}.river.u8`).buffer.slice(0)),
        moisture: f32("moist"),
        temperature: f32("temp"),
    };
    p0 = { mapData, surface };
    return p0;
}

/** A short hash of any plain data, typed arrays by their bytes and object keys in order. */
export function fingerprintOf(value) {
    const hash = createHash("sha256");
    const walk = (v) => {
        if (ArrayBuffer.isView(v)) {
            hash.update(`${v.constructor.name}:${v.length}:`);
            hash.update(Buffer.from(v.buffer, v.byteOffset, v.byteLength));
        } else if (Array.isArray(v)) {
            hash.update("[");
            v.forEach(walk);
            hash.update("]");
        } else if (v && typeof v === "object") {
            hash.update("{");
            for (const key of Object.keys(v).sort()) {
                hash.update(key);
                walk(v[key]);
            }
            hash.update("}");
        } else hash.update(`${typeof v}:${String(v)};`);
    };
    walk(value);
    return hash.digest("hex").slice(0, 16);
}

let p0Digest = null;
/** P0JBVA's surface digest as the Geology map gives it ({record, hash}), made once per test file. */
export async function loadP0Digest() {
    if (p0Digest) return p0Digest;
    const { Digest } = await import("../../src/studios/world/layers/Digest.js");
    const { Geology } = await import("../../src/studios/world/layers/Geology.js");
    const { mapData, surface } = loadP0Surface();
    const record = Digest.record(Digest.build(surface, surface.seaLevel), { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    p0Digest = { record, hash: await Digest.hash(record) };
    return p0Digest;
}

/**
 * A stand-in studio over P0JBVA's frame (its Geology map holding the digest the Surface map gives
 * now) with its Underground maps (Sub B2b1). The caller installs the platform first. No worker
 * here, so the jobs run on the main thread, as GenerationWorkers falls back to.
 * @param {{world?: object|null}} [options]
 */
export async function p0Studio({ world = null } = {}) {
    const { UndergroundMaps } = await import("../../src/studios/world/layers/UndergroundMaps.js");
    const { mapData } = loadP0Surface();
    const surface = await loadP0Digest();
    const app = { mapWidth: mapData.mapWidth, mapHeight: mapData.mapHeight, uiState: { latTop: mapData.params?.latTop, latBottom: mapData.params?.latBottom, mapSeed: mapData.seed, world }, geology: { surface, ready: async () => {} }, told: 0, undergroundChanged() { this.told++; } };
    app.underground = new UndergroundMaps(app);
    return app;
}

/** The Cavern spacing and Cavern size the P0JBVA baselines were made with (a new map's until 2026-12-30; now sized to the world). */
export const BASELINE_CAVERNS = Object.freeze({ spacingKm: 110, sizeKm: 2.6 });

let p0Map = null;
/** P0JBVA's first Underground map (band 0.5 to 2 km, BASELINE_CAVERNS), made once per test file: {app, map}. */
export async function loadP0Underground() {
    if (p0Map) return p0Map;
    const app = await p0Studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 }, settings: BASELINE_CAVERNS });
    p0Map = { app, map };
    return p0Map;
}
