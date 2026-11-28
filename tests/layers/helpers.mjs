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
