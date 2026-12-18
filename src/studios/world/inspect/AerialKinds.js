import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";
import { kmPerPxOf, mapUnitOf } from "../data/MapScale.js";
import { Islands } from "../layers/Islands.js";
import { WorldLinks } from "../app/WorldLinks.js";
import { InspectEdits } from "./InspectEdits.js";
import { SURFACE_INSPECT } from "./SurfaceKinds.js";

/**
 * What Inspect reads on the Aerial map (Layers 4c): the Surface map's kinds (its ground two
 * heights or Open sky, its routes' sea lanes air lanes; see SurfaceKinds), and its **islands**, the
 * layer's own (built apart, as the making of the layer: rules.md): the island under the point, its
 * area, whether the generator made it (and whether it was edited since) or the reader did, and its
 * sky anchor. Edit opens it in Map setup's Move, chosen.
 */

const localize = (key) => platform.i18n.localize(key);

/** An outline's area in map pixels squared. */
function areaOf(points) {
    let sum = 0;
    for (let a = 0, b = points.length - 1; a < points.length; b = a++) sum += points[b].x * points[a].y - points[a].x * points[b].y;
    return Math.abs(sum) / 2;
}

/** How an island was made: generated (as made, or edited since) or the reader's own. */
function madeOf(map, mask) {
    const row = (map.file.islands ?? []).find((entry) => entry.id === mask.id);
    if (!row) return { kind: "FILRODENSWMB.UI.InspectIslandOwn", made: "FILRODENSWMB.UI.InspectIslandMadeOwn" };
    const kind = row.kind === "satellite" ? "FILRODENSWMB.UI.InspectIslet" : "FILRODENSWMB.UI.InspectIsland";
    return { kind, made: row.hash === Islands.pointsHash(mask.points) ? "FILRODENSWMB.UI.InspectIslandMadeGenerated" : "FILRODENSWMB.UI.InspectIslandMadeEdited" };
}

const ISLANDS = Object.freeze({
    id: "islands",
    icon: "cloud",
    at(app, x, y) {
        const mask = app.aerialShown?.islandAt?.(x, y);
        return mask ? [{ key: `island:${mask.id}`, mask, distance: 0 }] : [];
    },
    row(app, { mask }) {
        const map = app.aerialShown;
        const km2 = areaOf(mask.points) * kmPerPxOf(app.uiState, app.mapHeight) ** 2;
        return { name: mask.name || localize("FILRODENSWMB.UI.InspectIsland"), kind: localize(madeOf(map, mask).kind), figure: Measure.area(mapUnitOf(app.uiState), km2) };
    },
    fold(app, { mask }) {
        const map = app.aerialShown;
        const anchor = WorldLinks.find(app, `a${mask.id}`);
        return {
            rows: [
                { label: localize("FILRODENSWMB.UI.InspectIslandMade"), value: localize(madeOf(map, mask).made) },
                { label: localize("FILRODENSWMB.UI.InspectIslandAnchor"), value: anchor?.kind === LINK_KINDS.SKY_ANCHOR ? WorldLinks.nameOf(anchor) : localize("FILRODENSWMB.UI.InspectIslandNoAnchor") },
            ],
            description: null,
            edit: InspectEdits.island(mask.id),
        };
    },
    outline(_app, { mask }) {
        return { lines: [[...mask.points.flatMap((point) => [point.x, point.y]), mask.points[0].x, mask.points[0].y]] };
    },
});

/** Inspect's registration for the Aerial map (see StudioRegistry's InspectKind): the Surface map's kinds, then its islands, then the ground. */
export const AERIAL_INSPECT = Object.freeze({ ...SURFACE_INSPECT, kinds: [...SURFACE_INSPECT.kinds, ISLANDS] });
