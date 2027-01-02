import { platform } from "../../../platform/index.js";
import { InspectorFields } from "./InspectorFields.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** A route's kind as its stand-in says it, by its transport (a tunnel has its own: see MapStudio's list). */
const KINDS = Object.freeze({ road: "FILRODENSWMB.UI.RouteStandInRoad", river: "FILRODENSWMB.UI.RouteStandInRiver", sea: "FILRODENSWMB.UI.RouteStandInSea", air: "FILRODENSWMB.UI.RouteStandInAir" });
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
     * @param {{at: function(number, number): (string|null)}} [places] - The named pins, found by
     *   point (see places); a list naming many routes makes it once and passes it to each.
     * @returns {string}
     */
    static of(app, route, places = RouteStandIn.places(app)) {
        const i18n = platform.i18n;
        const kind = i18n.localize(route.generated?.oldRoad ? "FILRODENSWMB.UI.RouteStyleOldRoad" : InspectorFields.transportKey(app, route.transport, KINDS));
        const unnamed = i18n.format("FILRODENSWMB.UI.RouteStandInUnnamed", { kind });
        const line = app.meshSession?.routeLine?.(route) ?? [];
        if (line.length < 2) return unnamed;
        const start = places.at(line[0], line[1]);
        const end = places.at(line[line.length - 2], line[line.length - 1]);
        if (start && end && start !== end) return i18n.format("FILRODENSWMB.UI.RouteStandInFromTo", { kind, start, end });
        const near = start ?? end;
        return near ? i18n.format("FILRODENSWMB.UI.RouteStandInNear", { kind, place: near }) : unnamed;
    }

    /**
     * The map's named pins, kept in a grid of cells as wide as the reach (PF: the routes list names
     * thousands of routes, and looking through every pin for each end froze the studio), and
     * `at(x, y)`: the name of the named pin nearest a point, within reach of it, or null. A tie
     * goes to the pin later in the map's list, as looking through them all in order gave it.
     * @param {object} app
     * @returns {{at: function(number, number): (string|null)}}
     */
    static places(app) {
        const reach = Math.max(app.mapWidth ?? 0, app.mapHeight ?? 0) * END_REACH;
        const size = reach > 0 ? reach : 1;
        const cells = new Map();
        (app.mapPins ?? []).forEach((pin, order) => {
            if (!pin.name || !Number.isFinite(pin.x) || !Number.isFinite(pin.y)) return;
            const key = `${Math.floor(pin.x / size)},${Math.floor(pin.y / size)}`;
            const cell = cells.get(key);
            if (cell) cell.push({ pin, order });
            else cells.set(key, [{ pin, order }]);
        });
        return {
            at(x, y) {
                const cx = Math.floor(x / size);
                const cy = Math.floor(y / size);
                const near = [];
                for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) near.push(...(cells.get(`${cx + dx},${cy + dy}`) ?? []));
                near.sort((a, b) => a.order - b.order);
                let best = null;
                let bestDistance = reach;
                for (const { pin } of near) {
                    const distance = ExactMath.hypot(pin.x - x, pin.y - y);
                    if (distance <= bestDistance) {
                        best = pin.name;
                        bestDistance = distance;
                    }
                }
                return best;
            },
        };
    }
}
