/**
 * A mine: drifts along an ore seam, crosscuts off them to its edges, stopes where the ore is won,
 * and the shafts (or an adit from the mountainside) by which it is reached. It is a level of a
 * hold or of a surface mining town (Underground.js), reached by the shafts from the level above, or
 * a map of its own, a mine pin's, reached from the surface. From P-towns' `mine.mjs` (L-under a).
 *
 * Deterministic for its seed; pure: the input in, the mine's ways, chambers and tests out.
 */
import { compass, dist, exitPoint, lerp, makeNoise, pointInPolygon, polygonArea, stageRandom } from "./Geometry.js";
import { chamber, corridor, wayIndex } from "./town/Cave.js";
import { rect } from "./town/Walls.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

export const MINE = Object.freeze({
    /** The seam's width across (m), and how far its line wanders (m). */
    SEAM_WIDTH: [120, 200],
    SEAM_WANDER: 60,
    /** Half widths (m): haulage drifts and the adit, crosscuts. */
    DRIFT_HALF: 3.5,
    CROSSCUT_HALF: 3,
    /** The two drifts run along the seam this share of its width either side of its middle (the
     * footwall and hanging-wall drifts); crosscuts join them this far apart (m), some running on
     * to the seam's edge. */
    DRIFT_SPREAD: 0.32,
    CROSSCUT_SPACING: [45, 75],
    CROSSCUT_ON: [0.3, 20, 60],
    /** Stopes between crosscuts, from drift to drift: this share of the gap between crosscuts, and
     * the chance a block is worked. */
    STOPE_SHARE: 0.55,
    STOPE_CHANCE: 0.6,
    /** Drives out into the rock to prove it, off the drifts: how many, and how far (m). */
    DRIVES: [2, 5],
    DRIVE_LENGTH: [80, 250],
    /** A shaft's landing, the pit bottom (m²). */
    LANDING_M2: 1200,
    /** The main drift runs this far (m) past the furthest shaft along the seam, each way. */
    DRIFT_BEYOND: [500, 900],
    /** Raises for air at the drift's ends and every so far (m) along it. */
    RAISE_SPACING: 400,
    /** Ore won a year (tonnes) per stope worked, for the figures. */
    TONNES_PER_STOPE: 400,
});

/**
 * @param {object} source
 * @param {string} source.seed
 * @param {string} source.name
 * @param {{width: number, height: number, widthPx: number, heightPx: number}} source.frame
 * @param {number[][]} [source.landings] - The shafts down from the level above (metres from the frame's middle).
 * @param {number} [source.seamBearing] - The seam's run (degrees); seeded when not given.
 * @param {number} [source.extentM] - The mine's reach along the seam, at most.
 * @param {{bearing: number}} [source.adit] - An adit in from the mountainside on this bearing, for a mine of its own.
 * @param {number} [source.shafts] - Shafts to the surface, for a mine of its own with no level above.
 */
export function mineInput({ seed, name, frame, landings = [], seamBearing = null, extentM = 3000, adit = null, shafts = 0, stopes = null }) {
    // `stopes`: how many stopes the parent says are worked (its deposit's richness), if it says
    return { seed, name, frame, landings, seamBearing, extentM, adit, shafts, stopes };
}

export function buildMine(input) {
    const started = performance.now();
    const random = stageRandom(input.seed, "mine");
    const noise = makeNoise(`${input.seed}:mine`);
    const W = input.frame.width;
    const H = input.frame.height;
    const half = [W / 2, H / 2];
    const inFrame = (p, by = 0) => Math.abs(p[0]) < W / 2 - by && Math.abs(p[1]) < H / 2 - by;

    // The seam: a band across the frame on its bearing, wandering a little
    const bearing = input.seamBearing ?? Math.round(random.range(0, 180));
    const u = compass(bearing);
    const n = [-u[1], u[0]];
    const width = random.range(MINE.SEAM_WIDTH[0], MINE.SEAM_WIDTH[1]);
    const offset = random.range(-0.06, 0.06) * Math.min(W, H);
    const seamAt = (t) => {
        const off = offset + MINE.SEAM_WANDER * (noise.fbm(t / 700 + 3.3, 1.7, 3) - 0.5) * 2;
        return [u[0] * t + n[0] * off, u[1] * t + n[1] * off];
    };
    const along = (p) => p[0] * u[0] + p[1] * u[1];
    const reachT = ExactMath.hypot(W, H) / 2;
    const seamLine = [];
    for (let t = -reachT; t <= reachT; t += 20) seamLine.push(seamAt(t));

    // The shafts: those down from the level above, or for a mine of its own, shafts sunk near the seam
    let landings = input.landings.slice();
    if (!landings.length) {
        for (let tries = 0; tries < 200 && landings.length < Math.max(1, input.shafts); tries++) {
            const t = random.range(-0.3, 0.3) * Math.min(W, H);
            const s = seamAt(t);
            const p = [s[0] + n[0] * random.range(-1, 1) * width * 1.5, s[1] + n[1] * random.range(-1, 1) * width * 1.5];
            if (inFrame(p, 150) && landings.every((q) => dist(q, p) > 300)) landings.push(p);
        }
    }
    const pits = landings.map((c, k) => chamber(c, MINE.LANDING_M2, random, noise, 30 + k * 1.9, { elongate: false }));

    // The two drifts along the seam, footwall and hanging wall, across the frame (to the mine's reach)
    const ts = landings.map(along);
    const from = Math.max(-input.extentM / 2, Math.min(...ts, 0) - random.range(MINE.DRIFT_BEYOND[0], MINE.DRIFT_BEYOND[1]));
    const to = Math.min(input.extentM / 2, Math.max(...ts, 0) + random.range(MINE.DRIFT_BEYOND[0], MINE.DRIFT_BEYOND[1]));
    const driftAt = (t, side) => {
        const p = seamAt(t);
        return [p[0] + n[0] * side * width * MINE.DRIFT_SPREAD, p[1] + n[1] * side * width * MINE.DRIFT_SPREAD];
    };
    const span = [];
    for (let t = from; t <= to; t += 20) if (inFrame(driftAt(t, 1), 60) && inFrame(driftAt(t, -1), 60)) span.push(t);
    const foot = span.map((t) => driftAt(t, -1));
    const hanging = span.map((t) => driftAt(t, 1));
    const main = span.map((t) => seamAt(t));
    const ways = [{ points: foot, half: MINE.DRIFT_HALF, kind: "drift" }, { points: hanging, half: MINE.DRIFT_HALF, kind: "drift" }];
    const nearestDrift = (c) => [...foot, ...hanging].reduce((a, b) => (dist(b, c) < dist(a, c) ? b : a), foot[0]);
    // Haulage drifts from each shaft's pit bottom to the nearer drift, winding a little
    for (const [k, c] of landings.entries()) {
        const target = nearestDrift(c);
        const steps = Math.max(2, Math.ceil(dist(c, target) / 20));
        const m = [-(target[1] - c[1]) / (dist(c, target) || 1), (target[0] - c[0]) / (dist(c, target) || 1)];
        const points = [];
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const p = lerp(c, target, t);
            const off = 18 * (noise.fbm(t * 2 + k * 5.1, 7.7, 2) - 0.5) * 2 * ExactMath.sin(Math.PI * t);
            points.push([p[0] + m[0] * off, p[1] + m[1] * off]);
        }
        ways.push({ points, half: MINE.DRIFT_HALF, kind: "haulage" });
    }
    // An adit in from the mountainside, for a mine of its own
    let outside = null;
    if (input.adit) {
        const v = compass(input.adit.bearing);
        const edge = exitPoint([0, 0], v, half, 0);
        const reach = edge[0] * v[0] + edge[1] * v[1] - 110;
        outside = { bearing: input.adit.bearing, u: v, reach, contains: (p) => p[0] * v[0] + p[1] * v[1] > reach };
        const start = exitPoint([0, 0], v, half, -20);
        const target = nearestDrift(start);
        const steps = Math.ceil(dist(start, target) / 20);
        const points = [];
        for (let s = 0; s <= steps; s++) points.push(lerp(start, target, s / steps));
        ways.push({ points, half: MINE.DRIFT_HALF + 1, kind: "adit" });
    }
    // Crosscuts from drift to drift, some running on to the seam's edge; stopes between them
    const stopes = [];
    const cuts = [];
    let next = random.range(MINE.CROSSCUT_SPACING[0], MINE.CROSSCUT_SPACING[1]) / 2;
    for (let k = 0; k < span.length; k++) {
        if (span[k] - span[0] < next) continue;
        next = span[k] - span[0] + random.range(MINE.CROSSCUT_SPACING[0], MINE.CROSSCUT_SPACING[1]);
        let a = foot[k];
        let b = hanging[k];
        if (random.chance(MINE.CROSSCUT_ON[0])) {
            const on = random.range(MINE.CROSSCUT_ON[1], MINE.CROSSCUT_ON[2]);
            const d = [b[0] - a[0], b[1] - a[1]];
            const l = ExactMath.hypot(d[0], d[1]) || 1;
            if (random.chance(0.5)) b = [b[0] + (d[0] / l) * on, b[1] + (d[1] / l) * on];
            else a = [a[0] - (d[0] / l) * on, a[1] - (d[1] / l) * on];
        }
        if (!inFrame(a, 30) || !inFrame(b, 30)) continue;
        ways.push({ points: [a, b], half: MINE.CROSSCUT_HALF, kind: "crosscut" });
        cuts.push(span[k]);
    }
    for (let k = 1; k < cuts.length; k++) {
        if (!random.chance(MINE.STOPE_CHANCE)) continue;
        const t = (cuts[k] + cuts[k - 1]) / 2;
        const length = (cuts[k] - cuts[k - 1]) * MINE.STOPE_SHARE;
        const across = 2 * width * MINE.DRIFT_SPREAD;
        const c = seamAt(t);
        const poly = rect(c, ExactMath.atan2(u[1], u[0]), length, across);
        if (!poly.every((q) => inFrame(q, 20)) || pits.some((pit) => pit.contains(c))) continue;
        stopes.push({ c, poly, contains: (q) => pointInPolygon(q, poly) });
    }
    // Where the parent says how many stopes are worked, those nearest the shafts are (the rest of
    // the seam stays to be won); a seam with fewer room for them is worked as far as it allows
    if (input.stopes != null && stopes.length > input.stopes) {
        // (a mine of its own has only the shafts sunk above; one below a town, its middle too)
        const from = input.landings.length || !landings.length ? [[0, 0], ...landings] : landings;
        const near = (st) => Math.min(...from.map((l) => dist(st.c, l)));
        stopes.sort((a, b) => near(a) - near(b));
        stopes.length = Math.max(1, input.stopes);
    }
    // Drives out into the rock off the drifts, proving it
    const drives = Math.floor(random.range(MINE.DRIVES[0], MINE.DRIVES[1] + 1));
    for (let d = 0; d < drives; d++) {
        const k = Math.floor(random.range(2, span.length - 2));
        const side = random.chance(0.5) ? 1 : -1;
        let p = side > 0 ? hanging[k] : foot[k];
        let heading = ExactMath.atan2(n[1] * side, n[0] * side) + random.range(-0.7, 0.7);
        const points = [p];
        const length = random.range(MINE.DRIVE_LENGTH[0], MINE.DRIVE_LENGTH[1]);
        for (let s = 0; s < length; s += 15) {
            heading += 0.12 * (noise.fbm(s / 60 + d * 4.4, 2.2, 2) - 0.5) * 2;
            const q = [p[0] + ExactMath.cos(heading) * 15, p[1] + ExactMath.sin(heading) * 15];
            if (!inFrame(q, 40)) break;
            points.push(q);
            p = q;
        }
        if (points.length > 3) ways.push({ points, half: MINE.CROSSCUT_HALF, kind: "drive" });
    }
    // Raises for air: at the main drift's ends and along it
    const raises = [main[0], main[main.length - 1]];
    let r = 0;
    for (let k = 1; k < main.length; k++) {
        r += dist(main[k], main[k - 1]);
        if (r >= MINE.RAISE_SPACING) {
            raises.push(main[k]);
            r = 0;
        }
    }
    const index = wayIndex(ways);
    const openAt = (p) => index.inside(p) || pits.some((pit) => pit.contains(p)) || stopes.some((st) => st.contains(p)) || (outside ? outside.contains(p) : false);
    const length = ways.reduce((a, w) => a + w.points.reduce((b, p, k) => b + (k ? dist(p, w.points[k - 1]) : 0), 0), 0);
    return {
        kind: "mine",
        name: input.name,
        seed: input.seed,
        frame: input.frame,
        seam: { bearing, width, line: seamLine, u, n, offset },
        ways: ways.map((w) => ({ ...w, poly: corridor(w.points, w.half) })),
        stopes,
        pits,
        landings,
        raises,
        outside,
        openAt,
        rockAt: (p) => !openAt(p),
        stats: {
            seamBearing: bearing,
            seamWidthM: Math.round(width),
            waysKm: +(length / 1000).toFixed(2),
            crosscuts: ways.filter((w) => w.kind === "crosscut").length,
            stopes: stopes.length,
            stopesHa: +(stopes.reduce((a, st) => a + polygonArea(st.poly), 0) / 10000).toFixed(2),
            shafts: landings.length,
            raises: raises.length,
            oreTonnes: stopes.length * MINE.TONNES_PER_STOPE,
        },
        ms: Math.round(performance.now() - started),
    };
}
