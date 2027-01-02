import { FILRODENSWMB } from "../../../config.js";
import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** Degrees in a half turn, for bearings. */
const HALF_TURN_DEG = 180;
/** Degrees in a whole turn. */
const TURN_DEG = 360;

/**
 * Whether a point lies inside a polygon (flat `[x0, y0, x1, y1, …]`), by the even-odd rule.
 * @param {number[]} points
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function insidePolygon(points, x, y) {
    let inside = false;
    const n = points.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = points[i * 2];
        const yi = points[i * 2 + 1];
        const xj = points[j * 2];
        const yj = points[j * 2 + 1];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

/** The turns tried from the way to a cavern's heart, nearest first, in degrees. */
const INSET_TURNS = Object.freeze([0, 45, -45, 90, -90, 135, -135, 180]);
/** How many times the step in is halved where no turn lies inside. */
const INSET_HALVINGS = 4;

/**
 * A point of a polygon's outline moved in by a step: the step itself wherever that lies inside,
 * else turned aside, else a shorter one, so a wall that bends back never leaves the point in rock.
 * @param {number[]} points - The polygon, flat.
 * @param {{x: number, y: number}} from - The point on its outline.
 * @param {number} dx - The step in.
 * @param {number} dy
 * @returns {{x: number, y: number}}
 */
export function insetPoint(points, from, dx, dy) {
    for (let k = 0, share = 1; k <= INSET_HALVINGS; k++, share /= 2) {
        for (const turn of INSET_TURNS) {
            const a = (turn * Math.PI) / HALF_TURN_DEG;
            // No turn: the step as given, to the last digit
            const [ux, uy] = turn ? [dx * ExactMath.cos(a) - dy * ExactMath.sin(a), dx * ExactMath.sin(a) + dy * ExactMath.cos(a)] : [dx, dy];
            const point = { x: from.x + ux * share, y: from.y + uy * share };
            if (insidePolygon(points, point.x, point.y)) return point;
        }
    }
    return { x: from.x + dx, y: from.y + dy };
}

/** A polygon's bounds `[x0, y0, x1, y1]`. */
function boundsOf(points) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < points.length; k += 2) {
        x0 = Math.min(x0, points[k]);
        x1 = Math.max(x1, points[k]);
        y0 = Math.min(y0, points[k + 1]);
        y1 = Math.max(y1, points[k + 1]);
    }
    return [x0, y0, x1, y1];
}

/** The bearing from one point to another, in degrees clockwise from north (map up), 0 to 360. */
export function bearingOf(fromX, fromY, toX, toY) {
    const deg = (ExactMath.atan2(toX - fromX, -(toY - fromY)) * HALF_TURN_DEG) / Math.PI;
    return Math.round((deg + TURN_DEG) % TURN_DEG);
}

/**
 * The world's links between its maps (Sub B2b3; plan §2.3 and §5.1): what the generator places,
 * and the light reading a cave mouth keeps of the surface above it. Pure: every map's records, the
 * surface's digest and its places come in as plain data and functions, all in root-world pixels.
 *
 * - **Cave mouths** (Y2's entrances): where a top-band cavern comes up under steep dry land. For
 *   each generated cavern of the top band, the point of its wall under the steepest dry ground,
 *   moved a little in towards its heart so the mouth lies in the cavern (turned aside where a bay
 *   of the wall lies that way; see insetPoint); kept where that ground
 *   is at least STEEP_DEG and CLEAR_OF_SURFACE_KM clear of every settlement on the Surface map; the
 *   steepest ENTRANCE_SHARE of the top band's caverns get one. Id `m<cavern id>`.
 * - **Shafts:** where a cavern of one band lies over a cavern of the band right below, at a point
 *   inside both (the lower cavern's heart, the upper's, or the middle of their boxes' overlap),
 *   the largest overlaps first, SHAFTS_PER_PAIR a pair of bands. Id `s<upper number>-<upper
 *   cavern>-<lower cavern>`.
 *
 * Ids come from their caverns, so a remake that keeps the caverns keeps the links, and the
 * reader's own (hand-placed, edited or locked) are kept by the module's rule (see merge).
 */
export const Links = Object.freeze({
    /**
     * The generated cave mouths for the top band.
     * @param {object} input
     * @param {object[]} input.caverns - The top band's cavern records (points, heart, id, generated).
     * @param {(x: number, y: number) => object|null} input.digestAt - The surface's digest at a root point (see Digest.sample).
     * @param {{x: number, y: number}[]} input.settlements - The Surface map's settlements, root points.
     * @param {number} input.kmPerRootPx
     * @returns {object[]} Link fields (no ends: see placeEnds).
     */
    caveMouths({ caverns, digestAt, settlements = [], kmPerRootPx }) {
        const { STEEP_DEG, CLEAR_OF_SURFACE_KM, ENTRANCE_SHARE, INSET } = FILRODENSWMB.LINKS;
        const clearPx = CLEAR_OF_SURFACE_KM / kmPerRootPx;
        const generated = (caverns ?? []).filter((cavern) => cavern.generated && Array.isArray(cavern.points) && cavern.points.length >= 6);
        const found = [];
        for (const cavern of generated) {
            let best = null;
            for (let k = 0; k < cavern.points.length; k += 2) {
                const [px, py] = [cavern.points[k], cavern.points[k + 1]];
                const ground = digestAt(px, py);
                if (!ground || !ground.land || ground.sea || ground.lake) continue;
                if (!best || ground.slopeDeg > best.slope) best = { x: px, y: py, slope: ground.slopeDeg };
            }
            if (!best || best.slope < STEEP_DEG) continue;
            const [hx, hy] = cavern.heart ?? [best.x, best.y];
            const { x, y } = insetPoint(cavern.points, best, (hx - best.x) * INSET, (hy - best.y) * INSET);
            if (settlements.some((place) => ExactMath.hypot(place.x - x, place.y - y) < clearPx)) continue;
            found.push({ cavern: cavern.id, x, y, slope: best.slope });
        }
        const wanted = Math.round(generated.length * ENTRANCE_SHARE);
        return found
            .sort((a, b) => b.slope - a.slope || (a.cavern < b.cavern ? -1 : 1))
            .slice(0, wanted)
            .map((mouth) => ({ id: `m${mouth.cavern}`, kind: LINK_KINDS.CAVE_MOUTH, x: mouth.x, y: mouth.y, generated: { kind: "link", key: mouth.cavern, edited: false, locked: false } }));
    },

    /**
     * The generated shafts between two neighbouring bands.
     * @param {object} input
     * @param {object[]} input.upper - The upper band's cavern records.
     * @param {object[]} input.lower - The band right below's.
     * @param {number} input.upperNumber - The upper map's number, so ids stay unique over bands.
     * @returns {object[]}
     */
    shafts({ upper, lower, upperNumber }) {
        const { SHAFTS_PER_PAIR } = FILRODENSWMB.LINKS;
        const boxed = (records) => (records ?? []).filter((cavern) => cavern.generated && Array.isArray(cavern.points) && cavern.points.length >= 6).map((cavern) => ({ cavern, box: boundsOf(cavern.points) }));
        const below = boxed(lower);
        const pairs = [];
        for (const top of boxed(upper)) {
            for (const bottom of below) {
                const x0 = Math.max(top.box[0], bottom.box[0]);
                const y0 = Math.max(top.box[1], bottom.box[1]);
                const x1 = Math.min(top.box[2], bottom.box[2]);
                const y1 = Math.min(top.box[3], bottom.box[3]);
                if (x1 <= x0 || y1 <= y0) continue;
                const both = (x, y) => insidePolygon(top.cavern.points, x, y) && insidePolygon(bottom.cavern.points, x, y);
                const candidates = [bottom.cavern.heart, top.cavern.heart, [(x0 + x1) / 2, (y0 + y1) / 2]].filter((point) => Array.isArray(point));
                const point = candidates.find(([x, y]) => both(x, y));
                if (!point) continue;
                pairs.push({ upper: top.cavern.id, lower: bottom.cavern.id, x: point[0], y: point[1], overlap: (x1 - x0) * (y1 - y0) });
            }
        }
        const used = new Set();
        const out = [];
        for (const pair of pairs.sort((a, b) => b.overlap - a.overlap || (a.upper + a.lower < b.upper + b.lower ? -1 : 1))) {
            if (out.length >= SHAFTS_PER_PAIR) break;
            // One shaft a cavern, so they spread over the band
            if (used.has(`u${pair.upper}`) || used.has(`l${pair.lower}`)) continue;
            used.add(`u${pair.upper}`);
            used.add(`l${pair.lower}`);
            const key = `${upperNumber}-${pair.upper}-${pair.lower}`;
            out.push({ id: `s${key}`, kind: LINK_KINDS.SHAFT, x: pair.x, y: pair.y, generated: { kind: "link", key, edited: false, locked: false } });
        }
        return out;
    },

    /**
     * The world's links after the generator has placed them again: the reader's own (by hand,
     * edited or locked) kept as they are; the generator's untouched ones replaced by those it
     * places now (the same ids where their caverns stay); a generated link the reader deleted
     * (its id in `removed`) not placed again.
     * @param {object[]} links - The world's links now.
     * @param {object[]} made - The generator's links for the maps it made them for.
     * @param {(link: object) => boolean} covers - Whether a link is one the generator made them for (its maps).
     * @param {Set<string>|string[]} [removed]
     * @returns {object[]}
     */
    merge(links, made, covers, removed = []) {
        const gone = new Set(removed);
        const kept = (links ?? []).filter((link) => !covers(link) || Links.isKept(link));
        const taken = new Set(kept.map((link) => link.id));
        return [...kept, ...made.filter((link) => !taken.has(link.id) && !gone.has(link.id))];
    },

    /** Whether a link is the reader's to keep through the generator: placed by hand, edited or locked. */
    isKept(link) {
        return !link.generated || link.generated.edited === true || link.generated.locked === true;
    },

    /**
     * The light reading of the surface above a cave mouth (plan §2.3): the ground there (height
     * above the datum, slope, land, sea or lake), the way the mouth faces (towards the nearest road
     * within NEAREST_KM, else downhill) and the road's name, up to three of the Surface map's
     * places within NEAREST_KM with their distance and bearing, and the run's main culture there;
     * stamped with the digest's hash, so it goes out of date with the surface.
     * @param {{x: number, y: number}} point - Root-world pixels.
     * @param {object} surface
     * @param {string} surface.hash - The digest's hash.
     * @param {(x: number, y: number) => object|null} surface.digestAt
     * @param {number} surface.kmPerRootPx
     * @param {{name: string, x: number, y: number}[]} [surface.places]
     * @param {{name: string, points: number[]}[]} [surface.roads] - Each road's line, root points flat.
     * @param {(x: number, y: number) => string|null} [surface.cultureAt]
     * @returns {object|null}
     */
    reading(point, { hash, digestAt, kmPerRootPx, places = [], roads = [], cultureAt = null }) {
        const { NEAREST_KM, NEAREST_PLACES, DOWNHILL_STEP_KM } = FILRODENSWMB.LINKS;
        const ground = hash ? digestAt(point.x, point.y) : null;
        if (!ground) return null;
        const reachPx = NEAREST_KM / kmPerRootPx;
        // The nearest road's nearest point within reach
        let road = null;
        for (const each of roads) {
            for (let k = 0; k < each.points.length; k += 2) {
                const distance = ExactMath.hypot(each.points[k] - point.x, each.points[k + 1] - point.y);
                if (distance <= reachPx && (!road || distance < road.distance)) road = { name: each.name ?? null, x: each.points[k], y: each.points[k + 1], distance };
            }
        }
        let faces;
        if (road && road.distance > 0) faces = bearingOf(point.x, point.y, road.x, road.y);
        else {
            // Downhill: the lowest of eight neighbours a step away
            const step = DOWNHILL_STEP_KM / kmPerRootPx;
            let low = null;
            for (let k = 0; k < 8; k++) {
                const angle = (k * Math.PI) / 4;
                const [x, y] = [point.x + ExactMath.sin(angle) * step, point.y - ExactMath.cos(angle) * step];
                const there = digestAt(x, y);
                if (there && (!low || there.heightM < low.height)) low = { x, y, height: there.heightM };
            }
            faces = low && low.height < ground.heightM ? bearingOf(point.x, point.y, low.x, low.y) : null;
        }
        const nearest = places
            .map((place) => ({ name: place.name, distance: ExactMath.hypot(place.x - point.x, place.y - point.y), x: place.x, y: place.y }))
            .filter((place) => place.name && place.distance <= reachPx)
            .sort((a, b) => a.distance - b.distance)
            .slice(0, NEAREST_PLACES)
            .map((place) => ({ name: place.name, km: Math.round(place.distance * kmPerRootPx * 10) / 10, bearing: bearingOf(point.x, point.y, place.x, place.y) }));
        return {
            digest: hash,
            height: Math.round(ground.heightM),
            slope: Math.round(ground.slopeDeg * 10) / 10,
            land: ground.sea ? "sea" : ground.lake ? "lake" : "land",
            faces,
            road: road?.name ?? null,
            nearest,
            culture: cultureAt?.(point.x, point.y) ?? null,
        };
    },

    /** Whether a cave mouth's (or a sky anchor's; Layers 4) reading is out of date: read from another digest than the one given now (none read, none to compare: never). */
    stale(link, hash) {
        return (link?.kind === LINK_KINDS.CAVE_MOUTH || link?.kind === LINK_KINDS.SKY_ANCHOR) && !!link.reading && !!hash && link.reading.digest !== hash;
    },
});
