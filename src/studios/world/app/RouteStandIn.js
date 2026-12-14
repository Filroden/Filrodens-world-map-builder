import { platform } from "../../../platform/index.js";

/** A route's kind as its stand-in says it, by its transport (a tunnel has its own: see MapStudio's list). */
const KINDS = Object.freeze({ road: "FILRODENSWMB.UI.RouteStandInRoad", river: "FILRODENSWMB.UI.RouteStandInRiver", sea: "FILRODENSWMB.UI.RouteStandInSea" });
/** How near an end a named pin must be to name it, as a share of the map's longer side. */
const END_REACH = 0.03;

/**
 * What an unnamed route is called where a name would be (FA5c, the visual audit's unnamed routes
 * shown as dashes): its kind and the named places at its ends, "Road from “Ashby” to “Castford”",
 * "Road near “Ashby”" with one, or "Road, unnamed" with none. Shown muted, so it never reads as a
 * name the user gave it, and never written into the route.
 */
export class RouteStandIn {
    /**
     * @param {object} app
     * @param {object} route
     * @returns {string}
     */
    static of(app, route) {
        const i18n = platform.i18n;
        const kind = i18n.localize(route.generated?.oldRoad ? "FILRODENSWMB.UI.RouteStyleOldRoad" : (KINDS[route.transport] ?? KINDS.road));
        const unnamed = i18n.format("FILRODENSWMB.UI.RouteStandInUnnamed", { kind });
        const line = app.meshSession?.routeLine?.(route) ?? [];
        if (line.length < 2) return unnamed;
        const start = this.#placeAt(app, line[0], line[1]);
        const end = this.#placeAt(app, line[line.length - 2], line[line.length - 1]);
        if (start && end && start !== end) return i18n.format("FILRODENSWMB.UI.RouteStandInFromTo", { kind, start, end });
        const near = start ?? end;
        return near ? i18n.format("FILRODENSWMB.UI.RouteStandInNear", { kind, place: near }) : unnamed;
    }

    /** The name of the named pin nearest a point, within reach of it, or null. */
    static #placeAt(app, x, y) {
        const reach = Math.max(app.mapWidth ?? 0, app.mapHeight ?? 0) * END_REACH;
        let best = null;
        let bestDistance = reach;
        for (const pin of app.mapPins ?? []) {
            if (!pin.name || !Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue;
            const distance = Math.hypot(pin.x - x, pin.y - y);
            if (distance <= bestDistance) {
                best = pin.name;
                bestDistance = distance;
            }
        }
        return best;
    }
}
