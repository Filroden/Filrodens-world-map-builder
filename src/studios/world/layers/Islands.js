import { Caverns } from "./Caverns.js";
import { Noise } from "./Noise.js";

/**
 * The Aerial map's islands (Layers 4, from P-layers Y4's engine/aerial.mjs; plan §8 question 2):
 * floating islands in a sea of cloud above the Surface map, each island and satellite **a Guided
 * land mask**, so the masks' own Select, Draw, Move and Resize edit them and the Surface map's
 * coast pipeline shapes them. Built apart from the Surface map's land masks, as the making of the
 * layer (rules.md: what makes a layer is its own; the rest is shared).
 *
 * - **Sites** on a jittered grid Island spacing km apart over the root world, each hashed by its
 *   grid cell (ids `i<i>_<j>`, a satellite `i<i>_<j>-<k>`), so the same settings give the same
 *   islands every time.
 * - **Kept** with a chance from the **lift field**: with Lift 0 every site has the same chance
 *   (KEEP); with Lift 1 the chance follows the field entirely. The field is root-world noise plus
 *   what the reader paints with the lift brush (`painted`). No other bias: over land and sea alike.
 * - **Size:** log-normal radius about Island size (spread SPREAD), 0.25 to 6 times it, never under
 *   MIN_RADIUS_PX of the map; two to five **satellites** beside each, under SATELLITE_KM, 1.3 to
 *   1.9 radii out.
 * - **Outlines** by Caverns' turning walk (8 to 18 points), sized so the outline's area is the
 *   disc's, so an island is quick to edit; the coast pipeline and the map's Coastline Fracture draw
 *   its coast.
 *
 * Every number here shapes saved maps, so it is fixed, and the hashes' purposes are never reused.
 * Pure: the frame and settings in, plain records out.
 */

/** Map setup's settings (Ken's Y4 decisions): Island spacing and Island size in km, Lift and Warmth 0 to 1. */
export const ISLAND_DEFAULTS = Object.freeze({ spacingKm: 450, sizeKm: 60, lift: 0.5, warmth: 0.1 });

/**
 * A new Aerial map's Island spacing and Island size as shares of the world's longer side (Ken, 4a's
 * checkpoint: 60 km islands 450 km apart on a world P0JBVA's size, about 4,300 km across). The
 * Coastline Fracture's warp and noise are sized to the map, not to km, so islands sized to the
 * world keep the same look against the coast at any world size (see Islands.defaultsFor).
 */
const DEFAULT_SHARES = Object.freeze({ spacingKm: 0.1045, sizeKm: 0.01393 });

/** The range each setting takes, and the step its control moves by. */
export const ISLAND_LIMITS = Object.freeze({
    spacingKm: Object.freeze({ min: 50, max: 2000, step: 10 }),
    sizeKm: Object.freeze({ min: 2, max: 400, step: 1 }),
    lift: Object.freeze({ min: 0, max: 1, step: 0.01 }),
    warmth: Object.freeze({ min: -0.5, max: 0.5, step: 0.01 }),
});

export const ISLAND_RULES = Object.freeze({
    /** A site's chance with no lift. */
    KEEP: 0.45,
    /** Radius spread (log-normal sigma) and its bounds as multiples of the median. */
    SPREAD: 0.6,
    MIN_SIZE: 0.25,
    MAX_SIZE: 6,
    /** No island smaller than this many pixels of the map across its radius: the coasts would lose it. */
    MIN_RADIUS_PX: 4.5,
    FEWEST_SATELLITES: 2,
    MOST_SATELLITES: 5,
    SATELLITE_KM: 12,
    /** The lift field's noise: features this many km across. */
    LIFT_KM: 900,
    /** How sharply the lift field rises and falls about its middle (0.5). */
    LIFT_CONTRAST: 3,
    /** How much painted lift (−1 to 1) moves the field. */
    PAINTED: 0.5,
});

/** Random mask's rules (Layers 4c): places tried, points round an island's rim kept off land, and a Sky shape's radius as a share of its island's. */
const ONE_RULES = Object.freeze({ TRIES: 32, RIM: 8, BITE: 1 / 3 });

/** The hashes' purposes (Y4's, kept). */
const DRAW = Object.freeze({ SITE_X: 1, SITE_Y: 2, KEEP: 3, SIZE_A: 4, SIZE_B: 5, SATELLITES: 6, ANGLE: 10, OUT: 20, SATELLITE_SIZE: 30, WALK: 101 });
const TAU = Math.PI * 2;
/** Coordinates are kept to this many map pixels (as caverns). */
const QUANTUM = 1 / 16;
const q = (value) => Math.round(value / QUANTUM) * QUANTUM;

/** A generated island's id (`i3_4`) or satellite's (`i3_4-2`). */
export const ISLAND_ID = /^i\d{1,7}_\d{1,7}(-\d)?$/;

export class Islands {
    /**
     * A new Aerial map's settings for a world: Island spacing and Island size from its longer side
     * (DEFAULT_SHARES), within their limits and on their steps; the rest ISLAND_DEFAULTS.
     * @param {{width: number, height: number, kmPerPx: number}} frame
     * @returns {object}
     */
    static defaultsFor(frame) {
        const sideKm = Math.max(frame?.width ?? 0, frame?.height ?? 0) * (frame?.kmPerPx ?? 0);
        if (!(sideKm > 0)) return { ...ISLAND_DEFAULTS };
        const of = (key) => {
            const { min, max, step } = ISLAND_LIMITS[key];
            return Math.min(max, Math.max(min, Math.round((sideKm * DEFAULT_SHARES[key]) / step) * step));
        };
        return { ...ISLAND_DEFAULTS, spacingKm: of("spacingKm"), sizeKm: of("sizeKm") };
    }

    /**
     * The islands over a root map: each island and satellite as `{id, kind, site, x, y, radiusKm,
     * island, points}`, `points` its outline in map pixels ([{x, y}], a Guided mask's).
     * @param {object} spec
     * @param {{width: number, height: number, kmPerPx: number}} spec.frame - The root map's size and scale.
     * @param {string} spec.seed - The map's island seed (text; see Noise.seedOf).
     * @param {object} [spec.settings] - Island spacing, Island size and Lift (ISLAND_DEFAULTS).
     * @param {function(number, number): number} [spec.painted] - Painted lift at a map point, −1 to 1 (0 none).
     * @returns {object[]}
     */
    static build({ frame, seed, settings = {}, painted = null }) {
        const s = { ...ISLAND_DEFAULTS, ...settings };
        const key = Noise.seedOf(String(seed ?? ""));
        const kmPerPx = frame.kmPerPx;
        const spacingPx = s.spacingKm / kmPerPx;
        const columns = Math.ceil(frame.width / spacingPx);
        const rows = Math.ceil(frame.height / spacingPx);
        const smallest = ISLAND_RULES.MIN_RADIUS_PX * kmPerPx;
        const out = [];
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < columns; i++) {
                const x = (i + 0.1 + 0.8 * Noise.hash01(i, j, key, DRAW.SITE_X)) * spacingPx;
                const y = (j + 0.1 + 0.8 * Noise.hash01(i, j, key, DRAW.SITE_Y)) * spacingPx;
                if (x >= frame.width || y >= frame.height) continue;
                const field = Islands.liftAt(x, y, kmPerPx, key, painted);
                const chance = (1 - s.lift) * ISLAND_RULES.KEEP + s.lift * field;
                if (Noise.hash01(i, j, key, DRAW.KEEP) > chance) continue;
                const u1 = Math.max(1e-9, Noise.hash01(i, j, key, DRAW.SIZE_A));
                const u2 = Noise.hash01(i, j, key, DRAW.SIZE_B);
                const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(TAU * u2);
                const radiusKm = Math.max(smallest, s.sizeKm * Math.min(ISLAND_RULES.MAX_SIZE, Math.max(ISLAND_RULES.MIN_SIZE, Math.exp(ISLAND_RULES.SPREAD * normal))));
                const id = `i${i}_${j}`;
                out.push(Islands.#record({ id, kind: "island", site: [i, j], x, y, radiusKm, island: id, key, kmPerPx }));
                const satellites = ISLAND_RULES.FEWEST_SATELLITES + Math.floor(Noise.hash01(i, j, key, DRAW.SATELLITES) * (ISLAND_RULES.MOST_SATELLITES - ISLAND_RULES.FEWEST_SATELLITES + 1));
                for (let k = 0; k < satellites; k++) {
                    const angle = Noise.hash01(i, j, key, DRAW.ANGLE + k) * TAU;
                    const reach = (1.3 + 0.6 * Noise.hash01(i, j, key, DRAW.OUT + k)) * (radiusKm / kmPerPx);
                    const sx = x + Math.sin(angle) * reach;
                    const sy = y - Math.cos(angle) * reach;
                    const satelliteKm = Math.min(ISLAND_RULES.SATELLITE_KM, Math.max(smallest, radiusKm * (0.2 + 0.15 * Noise.hash01(i, j, key, DRAW.SATELLITE_SIZE + k))));
                    // A satellite as large as its island would be no satellite
                    if (sx < 0 || sy < 0 || sx >= frame.width || sy >= frame.height || satelliteKm > 0.6 * radiusKm) continue;
                    out.push(Islands.#record({ id: `${id}-${k + 1}`, kind: "satellite", site: [i, j, k + 1], x: sx, y: sy, radiusKm: satelliteKm, island: id, key, kmPerPx }));
                }
            }
        }
        return out;
    }

    /**
     * The lift field at a map point, 0 to 1: noise about 0.5, moved by painted lift.
     * @returns {number}
     */
    static liftAt(x, y, kmPerPx, key, painted = null) {
        const noise = Noise.fbm(x, y, ISLAND_RULES.LIFT_KM / kmPerPx, 3, key + 3);
        return Math.max(0, Math.min(1, 0.5 + ISLAND_RULES.LIFT_CONTRAST * noise + ISLAND_RULES.PAINTED * (painted ? painted(x, y) : 0)));
    }

    /**
     * **Random map** on the Aerial map (Layers 4c, Ken's answer 1): a scatter of islands as Remake
     * islands… would make them with another seed (`seed`, drawn afresh by the caller), but added to
     * the map, never in place of its islands: an island whose heart lies on land the map's masks
     * already make is left out with its satellites, and a satellite on land too, so nothing piles
     * on an island that is there.
     * @param {object} spec - As build's, with `masks`, the map's land masks now.
     * @returns {object[]} build's records, those left.
     */
    static scatter({ frame, seed, settings = {}, painted = null, masks = [] }) {
        const onLand = Islands.#landOf(masks);
        const skipped = new Set();
        return Islands.build({ frame, seed, settings, painted }).filter((record) => {
            if (record.kind === "satellite" && skipped.has(record.island)) return false;
            if (!onLand(record.x, record.y)) return true;
            if (record.kind === "island") skipped.add(record.id);
            return false;
        });
    }

    /**
     * **Random mask** on the Aerial map with Land chosen (Layers 4c, Ken's answer 2): one island in
     * open sky, no satellites, its size drawn as build draws an island's (about Island size), its
     * outline the generated islands' turning walk. Its heart and its rim are kept off the land the
     * masks make; after `TRIES` places with no room, null.
     * @param {object} spec - As build's (no `painted`), with `masks`.
     * @returns {object|null} One record, as build's.
     */
    static one({ frame, seed, settings = {}, masks = [] }) {
        const s = { ...ISLAND_DEFAULTS, ...settings };
        const key = Noise.seedOf(String(seed ?? ""));
        const kmPerPx = frame.kmPerPx;
        const onLand = Islands.#landOf(masks);
        const smallest = ISLAND_RULES.MIN_RADIUS_PX * kmPerPx;
        for (let t = 0; t < ONE_RULES.TRIES; t++) {
            const u1 = Math.max(1e-9, Noise.hash01(t, 0, key, DRAW.SIZE_A));
            const u2 = Noise.hash01(t, 0, key, DRAW.SIZE_B);
            const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(TAU * u2);
            const radiusKm = Math.max(smallest, s.sizeKm * Math.min(ISLAND_RULES.MAX_SIZE, Math.max(ISLAND_RULES.MIN_SIZE, Math.exp(ISLAND_RULES.SPREAD * normal))));
            const radiusPx = radiusKm / kmPerPx;
            // Wholly on the map where it fits, so an island is never mostly off its edge
            const margin = Math.min(radiusPx, frame.width / 2, frame.height / 2);
            const x = margin + Noise.hash01(t, 0, key, DRAW.SITE_X) * (frame.width - 2 * margin);
            const y = margin + Noise.hash01(t, 0, key, DRAW.SITE_Y) * (frame.height - 2 * margin);
            const rim = Array.from({ length: ONE_RULES.RIM }, (_, k) => [x + Math.cos((TAU * k) / ONE_RULES.RIM) * radiusPx, y + Math.sin((TAU * k) / ONE_RULES.RIM) * radiusPx]);
            if (onLand(x, y) || rim.some(([rx, ry]) => onLand(rx, ry))) continue;
            return Islands.#record({ id: "one", kind: "island", site: [t, 0], x, y, radiusKm, island: "one", key, kmPerPx });
        }
        return null;
    }

    /**
     * **Random mask** on the Aerial map with Sky or Coast only chosen (Layers 4c, Ken's answer 2):
     * an outline over one of the islands the masks make, as the Surface map's Ocean shape is made
     * over land, a third of that island's radius (by its outline's area) about a point inside it, so
     * it cuts a bay or a lake. Null with no island.
     * @param {{seed: string, masks: object[]}} spec
     * @returns {Array<{x: number, y: number}>|null}
     */
    static bite({ seed, masks = [] }) {
        const islands = masks.filter((mask) => mask.operation === "add" && mask.points?.length >= 3);
        if (!islands.length) return null;
        const key = Noise.seedOf(String(seed ?? ""));
        const island = islands[Math.floor(Noise.hash01(0, 0, key, DRAW.KEEP) * islands.length)];
        const radiusPx = Math.sqrt(Math.abs(Islands.#area(island.points)) / Math.PI) * ONE_RULES.BITE;
        const xs = island.points.map((point) => point.x);
        const ys = island.points.map((point) => point.y);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        let at = Islands.heartOf(island.points);
        for (let t = 0; t < ONE_RULES.TRIES; t++) {
            const x = x0 + Noise.hash01(t, 1, key, DRAW.SITE_X) * (x1 - x0);
            const y = y0 + Noise.hash01(t, 1, key, DRAW.SITE_Y) * (y1 - y0);
            if (!Islands.inside(island.points, x, y)) continue;
            at = { x, y };
            break;
        }
        let k = 0;
        const random = () => Noise.hash01(0, 2, key, DRAW.WALK, k++);
        return Caverns.turningWalk(random, Caverns.nodeCount(radiusPx)).map(([ux, uy]) => ({ x: q(at.x + ux * radiusPx), y: q(at.y + uy * radiusPx) }));
    }

    /** Whether a map point is land by the masks (the last that holds it decides, as the terrain reads them; Coast only shapes none). */
    static #landOf(masks) {
        const shaping = (masks ?? []).filter((mask) => mask.operation !== "settings" && mask.points?.length >= 3);
        return (x, y) => {
            let land = false;
            for (const mask of shaping) if (Islands.inside(mask.points, x, y)) land = mask.operation !== "subtract";
            return land;
        };
    }

    /** An outline's signed area, in map pixels squared. */
    static #area(points) {
        let sum = 0;
        for (let a = 0, b = points.length - 1; a < points.length; b = a++) sum += points[b].x * points[a].y - points[a].x * points[b].y;
        return sum / 2;
    }

    /** One island's record, its outline a turning walk with the disc's area. */
    static #record({ id, kind, site, x, y, radiusKm, island, key, kmPerPx }) {
        const radiusPx = radiusKm / kmPerPx;
        let k = 0;
        const random = () => Noise.hash01(...site, key, DRAW.WALK, k++);
        const unit = Caverns.turningWalk(random, Caverns.nodeCount(radiusPx));
        const points = unit.map(([ux, uy]) => ({ x: q(x + ux * radiusPx), y: q(y + uy * radiusPx) }));
        return { id, kind, site, x, y, radiusKm: Math.round(radiusKm * 100) / 100, island, points };
    }

    /**
     * A mask's outline as a short hash, so a generated island edited by hand is told apart from
     * one as it was made (its points changed).
     * @param {Array<{x: number, y: number}>} points
     * @returns {number}
     */
    static pointsHash(points) {
        return Noise.seedOf((points ?? []).map((point) => `${q(point.x)},${q(point.y)}`).join(";"));
    }

    /**
     * Whether a point lies inside an outline (even-odd).
     * @param {Array<{x: number, y: number}>} points
     */
    static inside(points, x, y) {
        let inside = false;
        for (let a = 0, b = points.length - 1; a < points.length; b = a++) {
            const pa = points[a];
            const pb = points[b];
            if (pa.y > y !== pb.y > y && x < ((pb.x - pa.x) * (y - pa.y)) / (pb.y - pa.y) + pa.x) inside = !inside;
        }
        return inside;
    }

    /**
     * The middle of an outline, where an island's anchor stands (Y4's `heartOf`, on the mask's own
     * outline): the inside point of a grid across its box nearest its middle, with the most inside
     * points round it (so not on a thin neck).
     * @param {Array<{x: number, y: number}>} points
     * @returns {{x: number, y: number}}
     */
    static heartOf(points) {
        const GRID = 24;
        const xs = points.map((point) => point.x);
        const ys = points.map((point) => point.y);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const inside = [];
        for (let gy = 0; gy <= GRID; gy++) {
            for (let gx = 0; gx <= GRID; gx++) {
                const x = x0 + ((x1 - x0) * gx) / GRID;
                const y = y0 + ((y1 - y0) * gy) / GRID;
                if (Islands.inside(points, x, y)) inside.push([x, y]);
            }
        }
        if (!inside.length) return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
        const mx = inside.reduce((sum, p) => sum + p[0], 0) / inside.length;
        const my = inside.reduce((sum, p) => sum + p[1], 0) / inside.length;
        const step = Math.max((x1 - x0) / GRID, (y1 - y0) / GRID, 1e-6);
        let best = inside[0];
        let score = -Infinity;
        for (const [x, y] of inside) {
            let around = 0;
            for (const [ax, ay] of inside) if (Math.abs(ax - x) <= 1.01 * step && Math.abs(ay - y) <= 1.01 * step) around++;
            const value = around * 4 - Math.hypot(x - mx, y - my) / step;
            if (value > score) {
                score = value;
                best = [x, y];
            }
        }
        return { x: q(best[0]), y: q(best[1]) };
    }

    /**
     * The masks after Remake islands… or a first making (plan §8 question 2, CavernRemake's rule):
     * the reader's own kept (a hand-drawn mask, one with no row in the table; a generated island
     * whose outline was edited), then the new generated islands that neither repeat a kept id, nor
     * stand inside a kept mask, nor were deleted (a table row with no mask). The table keeps a row
     * for every generated island made, with its outline's hash.
     * @param {object[]} masks - The map's land masks now.
     * @param {object[]} table - The islands table now: `{id, kind, hash}` per generated island.
     * @param {object[]} made - Islands.build's records.
     * @param {function(object): object} toMask - A record as a land mask.
     * @returns {{masks: object[], table: object[], report: {kept: number, replaced: number, made: number, held: number}}}
     */
    static remake(masks, table, made, toMask) {
        const rows = new Map(table.map((row) => [row.id, row]));
        const present = new Set(masks.map((mask) => mask.id));
        const deleted = new Set(table.filter((row) => !present.has(row.id)).map((row) => row.id));
        const kept = masks.filter((mask) => {
            const row = rows.get(mask.id);
            return !row || row.hash !== Islands.pointsHash(mask.points);
        });
        const keptIds = new Set(kept.map((mask) => mask.id));
        let held = 0;
        const fresh = [];
        for (const record of made) {
            if (deleted.has(record.id)) continue;
            if (keptIds.has(record.id) || kept.some((mask) => mask.operation !== "subtract" && Islands.inside(mask.points, record.x, record.y))) {
                held++;
                continue;
            }
            fresh.push(record);
        }
        const freshMasks = fresh.map(toMask);
        const nextTable = [
            // A kept generated island keeps its row (its edit stays told apart); a deleted one's row stays, so it stays deleted
            ...table.filter((row) => keptIds.has(row.id) || deleted.has(row.id)),
            ...fresh.map((record, index) => ({ id: record.id, kind: record.kind, hash: Islands.pointsHash(freshMasks[index].points) })),
        ];
        return { masks: [...kept, ...freshMasks], table: nextTable, report: { kept: kept.length, replaced: masks.length - kept.length, made: fresh.length, held } };
    }
}
