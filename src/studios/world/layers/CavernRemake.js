import { isKept } from "../app/Regeneration.js";
import { Caverns } from "./Caverns.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Remake caverns and Refresh from surface on an Underground map's records (Sub B2b1, from P-layers
 * Y6), keeping the reader's own by the module's rule for Generate (Regeneration.isKept): an item is
 * kept when it is hand-made, or generated and edited or locked.
 *
 * - **Caverns.** The new network's caverns replace the untouched generated ones. A kept cavern holds
 *   its place: a new generated cavern with its id, or whose heart lies inside a kept cavern's
 *   outline, isn't made. A generated cavern the reader deleted stays deleted: its id is in the
 *   map's `removed`, so neither a refresh nor a remake brings it back.
 * - **Tunnels.** Kept tunnels stay as they are, and their caverns start joined when the tree is
 *   made, so the generator adds only what is missing. A kept tunnel's end follows **the cavern now
 *   at its end**: its own while that cavern's heart is near (within END_REACH of its radius), else
 *   whichever cavern holds the end's point (ids are grid cells, so a new spacing gives an id to a
 *   cavern elsewhere). Its end waypoint moves to that heart and that end's leg is found again; the
 *   reader's waypoints between stay. With no cavern at an end it keeps its line and is **reported
 *   as ending in rock** (Ken, 2026-12-04: the reader deletes it if they wish).
 * - **A hand-drawn cavern is never joined by the generator** (Ken, 2026-12-04): the tree is made over
 *   the generated caverns only, so it has only the tunnels the reader draws.
 */

/** A kept tunnel's end stays with its own cavern while that cavern's heart is within this many of its radii. */
export const END_REACH = 2;

export class CavernRemake {
    /**
     * The caverns after a remake: the kept ones, then the new generated ones that neither repeat a
     * kept id, nor stand inside a kept cavern, nor were removed.
     * @param {object[]} old - The map's caverns as they are.
     * @param {object[]} made - The new network's caverns (Caverns.fromNetwork).
     * @param {string[]} removed - Generated caverns the reader deleted.
     * @returns {{caverns: object[], report: {kept: number, replaced: number, made: number, held: number}}}
     */
    static caverns(old, made, removed = []) {
        const kept = old.filter(isKept);
        const keptIds = new Set(kept.map((record) => record.id));
        const gone = new Set(removed);
        let held = 0;
        const fresh = made.filter((record) => {
            if (gone.has(record.id)) return false;
            if (keptIds.has(record.id)) {
                held++;
                return false;
            }
            const [hx, hy] = Caverns.heartOf(record);
            if (kept.some((k) => Caverns.signedDistance(k.points, hx, hy) > 0)) {
                held++;
                return false;
            }
            return true;
        });
        return { caverns: [...kept, ...fresh], report: { kept: kept.length, replaced: old.length - kept.length, made: fresh.length, held } };
    }

    /**
     * The caverns a tunnel joins, by id: a generated one's `from` and `to`; a hand-drawn one's the
     * caverns its two ends lie in (or null where an end lies in rock).
     * @param {object} route
     * @param {object[]} caverns
     * @param {object} mesh
     * @param {object} frame
     * @returns {Array<string|null>}
     */
    static endsOf(route, caverns, mesh, frame) {
        if (route.generated?.from) return [route.generated.from, route.generated.to];
        return [route.waypoints[0], route.waypoints.at(-1)].map((cell) => CavernRemake.cavernAt(caverns, frame.originX + mesh.siteX(cell) / frame.zoom, frame.originY + mesh.siteY(cell) / frame.zoom, mesh.spacing / frame.zoom)?.id ?? null);
    }

    /**
     * The cavern a root-world point lies in (the one it lies deepest in), or within `slack` of one.
     * @returns {object|null}
     */
    static cavernAt(caverns, x, y, slack = 0) {
        let best = null;
        let bestD = -slack;
        for (const cavern of caverns) {
            const d = Caverns.signedDistance(cavern.points, x, y);
            if (d > bestD) {
                best = cavern;
                bestD = d;
            }
        }
        return best;
    }

    /**
     * The tunnels after a remake: the kept ones (their moved ends found again, their lost ends
     * reported), and the new network's other tunnels as routes.
     * @param {object[]} oldRoutes - The map's tunnels as they are.
     * @param {object[]} caverns - CavernRemake.caverns' caverns.
     * @param {object} context
     * @param {object} context.mesh - The band mesh.
     * @param {object} context.frame - The world's frame.
     * @param {function(object[], Array): Array} context.makePairs - Tunnels.pairs over the generated caverns with the kept pairs.
     * @param {function(object[], Array): object[]} context.makeRoutes - Tunnels.routes.
     * @param {function(number, number): number[]} context.leg - A tunnel leg between two cells.
     * @returns {{routes: object[], report: {kept: number, moved: number, endsInRock: string[], made: number, replaced: number}}}
     */
    static tunnels(oldRoutes, caverns, { mesh, frame, makePairs, makeRoutes, leg }) {
        const byId = new Map(caverns.map((cavern) => [cavern.id, cavern]));
        const toCell = ([x, y]) => mesh.cellAt((x - frame.originX) * frame.zoom, (y - frame.originY) * frame.zoom);
        const kept = [];
        const keptPairs = [];
        const report = { kept: 0, moved: 0, endsInRock: [], made: 0, replaced: 0 };
        const slack = mesh.spacing / frame.zoom;
        const endCavern = (id, cell) => {
            const ex = frame.originX + mesh.siteX(cell) / frame.zoom;
            const ey = frame.originY + mesh.siteY(cell) / frame.zoom;
            const own = id ? byId.get(id) : null;
            if (own) {
                const [hx, hy] = Caverns.heartOf(own);
                if (ExactMath.hypot(hx - ex, hy - ey) <= END_REACH * Caverns.radiusOf(own) + slack) return own.id;
            }
            return CavernRemake.cavernAt(caverns, ex, ey, slack)?.id ?? null;
        };
        for (const route of oldRoutes) {
            if (!isKept(route)) {
                report.replaced++;
                continue;
            }
            const ids = CavernRemake.endsOf(route, caverns, mesh, frame);
            const ends = ids.map((id, side) => endCavern(id, route.waypoints[side ? route.waypoints.length - 1 : 0]));
            let next = route;
            // Its caverns as they are now (an end that followed another cavern names it)
            if (next.generated && (ends[0] !== ids[0] || ends[1] !== ids[1])) next = { ...next, generated: { ...next.generated, from: ends[0], to: ends[1] } };
            for (const side of [0, 1]) {
                const cavern = ends[side] ? byId.get(ends[side]) : null;
                if (!cavern) {
                    report.endsInRock.push(route.id);
                    continue;
                }
                const cell = toCell(Caverns.heartOf(cavern));
                const at = side ? next.waypoints.length - 1 : 0;
                if (next.waypoints[at] === cell) continue;
                const waypoints = [...next.waypoints];
                waypoints[at] = cell;
                const legs = [...next.legs];
                if (side) legs[legs.length - 1] = leg(waypoints.at(-2), cell);
                else legs[0] = leg(cell, waypoints[1]);
                next = { ...next, waypoints, legs };
                report.moved++;
            }
            kept.push(next);
            if (ends[0] && ends[1] && byId.get(ends[0])?.generated && byId.get(ends[1])?.generated) keptPairs.push([ends[0], ends[1]]);
        }
        report.kept = kept.length;
        report.endsInRock = [...new Set(report.endsInRock)];
        const keptIds = new Set(kept.map((route) => route.id));
        // The generator's tree and loops over the generated caverns only (a hand cavern is the reader's to join)
        const generated = caverns.filter((cavern) => cavern.generated);
        const pairs = makePairs(generated, keptPairs).filter((pair) => !keptIds.has(pair.id));
        const fresh = makeRoutes(generated, pairs);
        report.made = fresh.length;
        return { routes: [...kept, ...fresh], report };
    }
}
