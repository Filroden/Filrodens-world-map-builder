import { LinkSeats } from "../app/LinkSeats.js";
import { WorldLinks } from "../app/WorldLinks.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** How far (km) from a way's foot a settlement on the other map still stands at it. */
const AT_FOOT_KM = 5;
/** How far (map pixels) from a way's point its island's land is looked for: a landing may stand just off the coast as drawn. */
const COAST_PX = 3;
/** The most ways down a settlement names, the nearest first. */
const MOST = 8;

/**
 * An island town's ways down (Layers 2.5c; layers25-plan.md §4, 6): the sky anchors and landings on
 * its own island, whichever settlement they serve, for its settlement map's **Setting**. Each is
 * its kind, how far and on which bearing it stands from the town, and the settlement at its foot
 * on the map below (the one a link with a settlement at each end built there, else the nearest
 * within AT_FOOT_KM).
 *
 * Read from the links' points and the land as made, never from what is drawn (WaysOut reads the
 * icons in view), so it is the same whichever map is in view. A link or a settlement below not
 * shown to everyone is left out, since a report may be handed to the players.
 */
export const WaysDown = Object.freeze({
    /**
     * A map's settlement source with each of its settlements' ways down (`waysDown`, an empty list
     * where its island has none).
     * @param {object} app - The studio, reading that map (its document in place, MapStudio.onMap).
     * @param {object|null} source - SettlementSource.of's.
     * @returns {object|null} The source given.
     */
    into(app, source) {
        if (!source) return source;
        const here = LinkSeats.mapIdOf(app);
        const frame = WorldLinks.frame(app);
        const links = here ? WorldLinks.on(app, here).filter((link) => link.upper === here && isShown(link)) : [];
        const lands = links.length ? landsOf(source.map) : null;
        const ways = links.map((link) => {
            const at = WorldLinks.toMap(app, link, frame);
            return { link, at, land: lands(at, COAST_PX) };
        });
        for (const place of source.places) {
            const land = lands?.(place, COAST_PX) ?? 0;
            place.waysDown = ways
                .filter((way) => land && way.land === land)
                .map(({ link, at }) => {
                    const foot = footOf(app, link, at, source.map.kmPerPx);
                    return { kind: link.kind, bearing: bearingOf(at.x - place.x, at.y - place.y), km: +(ExactMath.hypot(at.x - place.x, at.y - place.y) * source.map.kmPerPx).toFixed(1), ...(foot ? { name: foot } : {}) };
                })
                .sort((a, b) => a.km - b.km || a.bearing - b.bearing || (a.kind < b.kind ? -1 : 1))
                .slice(0, MOST);
        }
        return source;
    },
});

/** Whether a link or pin is shown to everyone. */
const isShown = (item) => (item.visibility ?? "all") === "all";

/** The compass bearing (0 north, clockwise) of a step in map axes, whole degrees; 0 for no step. */
const bearingOf = (dx, dy) => (Math.round((ExactMath.atan2(dx, -dy || 0) * 180) / Math.PI) + 360) % 360;

/** The name of the settlement at a link's foot on the map below, or null. */
function footOf(app, link, at, kmPerPx) {
    const document = LinkSeats.documentOf(app, link.lower);
    if (!document) return null;
    const built = LinkSeats.built(app, link, document)?.pin;
    if (built) return isShown(built) ? built.name || null : null;
    let best = null;
    let nearest = AT_FOOT_KM / kmPerPx;
    for (const pin of document.mapPins ?? []) {
        const distance = ExactMath.hypot(pin.x - at.x, pin.y - at.y);
        if (distance > nearest || !pin.name || !isShown(pin) || !WorldLinks.isSettlementPin(app, pin)) continue;
        nearest = distance;
        best = pin;
    }
    return best?.name ?? null;
}

/**
 * A map's separate lands, numbered as they are asked for: `(point, reach)` gives the number of the
 * land at a point (or the nearest within `reach` pixels), 0 for none. A lake is part of its land.
 */
function landsOf({ width, height, elevation, waterMask, seaLevel }) {
    const numbers = new Int32Array(width * height);
    const isLand = (pixel) => elevation[pixel] >= seaLevel || waterMask?.[pixel] > 0;
    let count = 0;
    const fill = (start) => {
        numbers[start] = ++count;
        const open = [start];
        while (open.length) {
            const pixel = open.pop();
            const x = pixel % width;
            for (const next of [x > 0 ? pixel - 1 : -1, x < width - 1 ? pixel + 1 : -1, pixel - width, pixel + width]) {
                if (next < 0 || next >= numbers.length || numbers[next] || !isLand(next)) continue;
                numbers[next] = count;
                open.push(next);
            }
        }
    };
    return (point, reach) => {
        const [px, py] = [Math.floor(point.x), Math.floor(point.y)];
        let best = -1;
        let nearest = Infinity;
        for (let y = Math.max(0, py - reach); y <= Math.min(height - 1, py + reach); y++) {
            for (let x = Math.max(0, px - reach); x <= Math.min(width - 1, px + reach); x++) {
                const distance = (x - px) ** 2 + (y - py) ** 2;
                if (distance < nearest && isLand(y * width + x)) {
                    nearest = distance;
                    best = y * width + x;
                }
            }
        }
        if (best < 0) return 0;
        if (!numbers[best]) fill(best);
        return numbers[best];
    };
}
