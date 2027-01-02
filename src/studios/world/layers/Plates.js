import { Frame } from "./Frame.js";
import { Noise } from "./Noise.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Plate boundaries for the Geology map, from the plates a current Advanced (tectonics) map's
 * terrain was drawn with: which plates meet, how they move against each other, and the rock that
 * motion makes.
 *
 * The terrain engine places plates as the nearest-seed cells of a coarse mesh over the root world,
 * raising ranges where two neighbours close (the dot product of their relative position and
 * relative drift is negative) and opening rifts where they part. The same test is used here, so the
 * rock agrees with the relief. Each boundary keeps its motion, not just a kind:
 * - **kind:** convergent, divergent or transform (where the drift runs mostly along the boundary,
 *   |cos| below TRANSFORM_COS; the terrain engine itself still raises or lowers it by sign);
 * - **setting:** for convergent boundaries, collision (two buoyant plates), subduction (one sinks
 *   under a buoyant one) or islandArc (two oceanic plates, the less buoyant sinking);
 * - **rate** (relative drift in mesh units) and **cos** (the share of it across the boundary,
 *   negative closing).
 *
 * The rock each setting makes, as bands measured in km from the boundary line (signed: positive
 * into the overriding plate):
 * - subduction and island arcs: a volcanic arc ARC_FROM_KM to ARC_TO_KM into the overriding
 *   plate, with granite roots behind it;
 * - collision: granite at the suture and metamorphic either side;
 * - divergent: volcanic rock along a rift;
 * - transform: a narrow metamorphic shear zone.
 *
 * Pure: the plate model and the digest in; bands per digest sample out, in the same units as
 * drawn faults (0 on the band's middle line, 1 at its edge), so Geology treats both alike.
 */

export const PLATES = Object.freeze({
    /** Below this |cos| of relative drift against relative position, a boundary is a transform. */
    TRANSFORM_COS: 0.25,
    /** Buoyancy above this is continental, below its negative oceanic (the engine's buoyancy, -1 to 1). */
    CONTINENTAL: 0.15,
    /** Subduction when the two plates' buoyancy differs by more than this. */
    SUBDUCTION_GAP: 0.4,
    ARC_FROM_KM: 60,
    ARC_TO_KM: 260,
    ROOTS_TO_KM: 420,
    SUTURE_KM: 120,
    COLLISION_KM: 320,
    RIFT_KM: 70,
    SHEAR_KM: 45,
    /** Bands wander from the plates' straight edges by noise this many km, over features WANDER_CELL_KM across. */
    WANDER_KM: 90,
    WANDER_CELL_KM: 400,
    /** A boundary is listed when it passes this close (km) to at least one sample. */
    LISTED_KM: 20,
});

/** Where a band's values start: far beyond any band. */
const FAR = 1e9;
/** Collision bands: granite up to this share of the band, then metamorphic over the next COLLISION_SPREAD. */
const SUTURE_SHARE = 0.4;
const COLLISION_SPREAD = 0.5;
/** The arc's roots and the trench side, as band values (see Geology's thresholds). */
const ROOTS_BAND = 0.35;
const TRENCH_START = 0.4;
const TRENCH_SPREAD = 0.4;
/** The plates' wander noise: octaves and seed offsets. */
const WANDER_OCTAVES = 3;
const WANDER_SEED_X = 61;
const WANDER_SEED_Y = 62;
/** A foot of the bisector nearer a third plate by more than this is not on this boundary. */
const FOOT_EPSILON = 1e-6;
/** Rate, cos and buoyancy are kept to this many decimal places. */
const PLACES = 3;

export const BOUNDARY_KINDS = Object.freeze(["convergent", "divergent", "transform"]);
export const SETTINGS = Object.freeze(["collision", "subduction", "islandArc"]);

export class Plates {
    /**
     * The plate model as the Geology map keeps it, from the terrain engine's tectonic detail job
     * (ProceduralEngine.prepareTectonicV2Detail): every plate's centre in root-world pixels, its
     * drift in mesh units a step, and its buoyancy (the blurred mesh read at its centre: above 0
     * continental, below 0 oceanic). Plain data, so it can be frozen in a digest.
     * @param {{frame: {rootW: number, rootH: number}, plates: {meshWidth: number, meshHeight: number, plateCount: number, plates: Float32Array, buoyancy: Float32Array}}} job
     * @returns {{rootW: number, rootH: number, meshWidth: number, meshHeight: number, plates: object[]}}
     */
    static modelOf({ frame, plates: model }) {
        const { meshWidth, meshHeight, plateCount } = model;
        const sx = frame.rootW / (meshWidth - 1);
        const sy = frame.rootH / (meshHeight - 1);
        const plates = [];
        for (let p = 0; p < plateCount; p++) {
            const mx = model.plates[p * 4];
            const my = model.plates[p * 4 + 1];
            const buoyancy = model.buoyancy[Math.min(meshHeight - 1, Math.round(my)) * meshWidth + Math.min(meshWidth - 1, Math.round(mx))];
            plates.push({ id: p, x: mx * sx, y: my * sy, dx: model.plates[p * 4 + 2], dy: model.plates[p * 4 + 3], buoyancy: +buoyancy.toFixed(PLACES) });
        }
        return { rootW: frame.rootW, rootH: frame.rootH, meshWidth, meshHeight, plates };
    }

    /**
     * How two plates meet: kind, setting, which plate overrides, and the motion across the boundary.
     * @param {object} a - A plate with its mesh position (mx, my).
     * @param {object} b
     * @returns {object}
     */
    static boundaryOf(a, b) {
        const px = b.mx - a.mx;
        const py = b.my - a.my;
        const vx = b.dx - a.dx;
        const vy = b.dy - a.dy;
        const rate = ExactMath.hypot(vx, vy);
        const cos = rate > 0 ? (px * vx + py * vy) / (ExactMath.hypot(px, py) * rate) : 0;
        let kind = cos < 0 ? "convergent" : "divergent";
        if (Math.abs(cos) < PLATES.TRANSFORM_COS) kind = "transform";
        const convergent = kind === "convergent";
        return {
            a: Math.min(a.id, b.id),
            b: Math.max(a.id, b.id),
            kind,
            setting: convergent ? Plates.#settingOf(a.buoyancy, b.buoyancy) : null,
            over: convergent ? Plates.#overriding(a, b) : null,
            rate: +rate.toFixed(PLACES),
            cos: +cos.toFixed(PLACES),
        };
    }

    /**
     * Bands per digest sample from the plates, and the boundaries found.
     * @param {object} spec
     * @param {ReturnType<typeof Plates.modelOf>} spec.model
     * @param {object} spec.digest
     * @param {object} spec.frame
     * @param {number} [spec.seed] - The geology's seed, for the bands' wander.
     * @returns {{volcanic: Float32Array, range: Float32Array, shear: Float32Array, plateOf: Uint16Array, boundaries: object[]}}
     */
    static bands({ model, digest, frame, seed = 0 }) {
        const { columns, rows, block } = digest;
        const count = columns * rows;
        const sx = model.rootW / (model.meshWidth - 1);
        const sy = model.rootH / (model.meshHeight - 1);
        const rootKm = frame.kmPerPx * frame.zoom;
        const context = {
            plates: model.plates.map((p) => ({ ...p, mx: p.x / sx, my: p.y / sy })),
            pairs: new Map(),
            sx,
            sy,
            rootKm,
            reach: Math.max(PLATES.ROOTS_TO_KM, PLATES.COLLISION_KM),
            out: { volcanic: new Float32Array(count).fill(FAR), range: new Float32Array(count).fill(FAR), shear: new Float32Array(count).fill(FAR), plateOf: new Uint16Array(count) },
        };
        for (let s = 0; s < count; s++) {
            const root = Frame.toRoot(frame, ((s % columns) + 0.5) * block, (Math.floor(s / columns) + 0.5) * block);
            Plates.#bandSample(context, s, Plates.#wandered(root, context, seed));
        }
        const boundaries = [...context.pairs.values()].filter((b) => b.samples > 0).sort((p, q) => p.a - q.a || p.b - q.b);
        return { ...context.out, boundaries };
    }

    /** The convergent setting of two plates by their buoyancy. */
    static #settingOf(ba, bb) {
        if (Math.abs(ba - bb) > PLATES.SUBDUCTION_GAP) return "subduction";
        if (Math.min(ba, bb) > PLATES.CONTINENTAL) return "collision";
        if (Math.max(ba, bb) < -PLATES.CONTINENTAL) return "islandArc";
        return (ba + bb) / 2 > 0 ? "collision" : "subduction";
    }

    /** The overriding plate's id: the more buoyant (the first on a tie). */
    static #overriding(a, b) {
        return a.buoyancy >= b.buoyancy ? a.id : b.id;
    }

    /**
     * A sample's position in mesh units, read where root-world noise wanders it, so bands bend
     * where the plates' edges run straight.
     */
    static #wandered(root, { sx, sy, rootKm }, seed) {
        const cell = PLATES.WANDER_CELL_KM / rootKm;
        const wander = PLATES.WANDER_KM / rootKm;
        return {
            mx: (root.x + wander * Noise.fbm(root.x, root.y, cell, WANDER_OCTAVES, seed + WANDER_SEED_X)) / sx,
            my: (root.y + wander * Noise.fbm(root.x, root.y, cell, WANDER_OCTAVES, seed + WANDER_SEED_Y)) / sy,
        };
    }

    /** The nearest plate to a mesh position (the first on a tie). */
    static #nearest(plates, { mx, my }) {
        let own = null;
        let best = Infinity;
        for (const p of plates) {
            const d = (mx - p.mx) ** 2 + (my - p.my) ** 2;
            if (d < best) {
                best = d;
                own = p;
            }
        }
        return own;
    }

    /** One sample's bands from every boundary of its plate that lies within reach. */
    static #bandSample(context, s, at) {
        const own = Plates.#nearest(context.plates, at);
        context.out.plateOf[s] = own.id;
        for (const other of context.plates) {
            if (other === own) continue;
            const reach = Plates.#reachOf(context, own, other, at);
            if (!reach) continue;
            const boundary = Plates.#pairOf(context.pairs, own, other);
            if (reach.km < PLATES.LISTED_KM) boundary.samples++;
            Plates.#applyBoundary(context.out, s, boundary, reach.km, boundary.over === own.id ? reach.km : -reach.km);
        }
    }

    /**
     * How far (km) a mesh position lies from the bisector between its plate and another, or null
     * when that is beyond reach or the two plates don't meet there (the foot of the bisector is
     * nearer some third plate).
     */
    static #reachOf({ plates, sx, sy, rootKm, reach }, own, other, { mx, my }) {
        const ax = other.mx - own.mx;
        const ay = other.my - own.my;
        const length = ExactMath.hypot(ax, ay);
        // Distance in mesh units from the position to the bisector, then in km along the normal
        const meshGap = ((mx - own.mx) * -ax + (my - own.my) * -ay) / length + length / 2;
        const kmPerMesh = ExactMath.hypot((ax / length) * sx, (ay / length) * sy) * rootKm;
        const km = meshGap * kmPerMesh;
        if (km > reach) return null;
        const fx = mx + (meshGap * ax) / length;
        const fy = my + (meshGap * ay) / length;
        const footOwn = (fx - own.mx) ** 2 + (fy - own.my) ** 2;
        const thirdNearer = plates.some((q) => q !== own && q !== other && (fx - q.mx) ** 2 + (fy - q.my) ** 2 < footOwn - FOOT_EPSILON);
        return thirdNearer ? null : { km };
    }

    /** The boundary between two plates, made the first time they are met. */
    static #pairOf(pairs, a, b) {
        const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
        if (!pairs.has(key)) pairs.set(key, { ...Plates.boundaryOf(a, b), samples: 0 });
        return pairs.get(key);
    }

    /**
     * Lowers a sample's bands by one boundary.
     * @param {object} out - The bands.
     * @param {number} s - The sample.
     * @param {object} boundary
     * @param {number} km - Distance from the boundary.
     * @param {number} into - Signed distance: positive into the overriding plate.
     */
    static #applyBoundary(out, s, boundary, km, into) {
        if (boundary.kind === "divergent") out.volcanic[s] = Math.min(out.volcanic[s], km / PLATES.RIFT_KM);
        else if (boundary.kind === "transform") out.shear[s] = Math.min(out.shear[s], km / PLATES.SHEAR_KM);
        else if (boundary.setting === "collision") out.range[s] = Math.min(out.range[s], Plates.#collisionBand(km));
        else Plates.#applyArc(out, s, into);
    }

    /** Granite at the suture (0 to 0.4 of the band), metamorphic out to the collision's edge (0.4 to 0.9). */
    static #collisionBand(km) {
        if (km < PLATES.SUTURE_KM) return (SUTURE_SHARE * km) / PLATES.SUTURE_KM;
        return SUTURE_SHARE + (COLLISION_SPREAD * (km - PLATES.SUTURE_KM)) / (PLATES.COLLISION_KM - PLATES.SUTURE_KM);
    }

    /**
     * Subduction and island arcs: the volcanic arc in the overriding plate with granite roots behind
     * it; on the trench side, crumpled sediment, metamorphic close to the boundary.
     */
    static #applyArc(out, s, into) {
        if (into <= 0) {
            out.range[s] = Math.min(out.range[s], TRENCH_START + (TRENCH_SPREAD * -into) / PLATES.ARC_FROM_KM);
            return;
        }
        const middle = (PLATES.ARC_FROM_KM + PLATES.ARC_TO_KM) / 2;
        const half = (PLATES.ARC_TO_KM - PLATES.ARC_FROM_KM) / 2;
        out.volcanic[s] = Math.min(out.volcanic[s], Math.abs(into - middle) / half);
        if (into > PLATES.ARC_TO_KM && into < PLATES.ROOTS_TO_KM) out.range[s] = Math.min(out.range[s], ROOTS_BAND);
    }
}
