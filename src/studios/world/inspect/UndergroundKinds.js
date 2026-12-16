import { platform } from "../../../platform/index.js";
import { lineDistance, lineReach } from "../app/LineReach.js";
import { TunnelStyles } from "../app/TunnelStyles.js";
import { UndergroundReading } from "../app/UndergroundReading.js";
import { CavernTool } from "../layers/CavernTool.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";
import { InspectEdits } from "./InspectEdits.js";
import { LINKS_INSPECT } from "./LinkKinds.js";
import { SHARED_KINDS, regionsAt } from "./SurfaceKinds.js";

/**
 * What Inspect reads on an Underground map (Sub B2a2b2b1; board Sb5), registered with the shell in
 * the World studio's definition (`inspect.underground`): its caverns, its dark water and its
 * tunnels, as the map draws them (Show's Caverns, Dark water and Tunnels decide, as they decide
 * what the canvas draws), then the ground. Nothing here writes to the map: a cavern (its dark water
 * too) is edited in the Caverns tool and a tunnel in Routes and pins, which **Edit** opens (FA4d,
 * 10.6). A cavern and a tunnel are read by their names, as the inspector gives them (10.7).
 *
 * - **A cavern** (any but a drowned one, which has no floor to stand on) reads, on the map card,
 *   its floor's biome and how wide it is; in its fold its kind (by its water, Sub B2b1b), its
 *   floor, how deep its lowest point lies, its water, how wide it is, the rock over it and its
 *   tunnels by class.
 * - **Dark water** (a cavern's dark lake, the underground sea in it, or a drowned cavern; see
 *   Water) reads its kind and how wide the cavern is; in its fold its water, where it stands, the
 *   cavern's lowest point, how wide it is, the rock over it and its tunnels. A cavern with water
 *   and dry floor is found as both where the point lies on its water or beside it.
 * - **A tunnel** reads its class and length; in its fold the two caverns it joins (or the rock,
 *   where its cavern was deleted), the Tunnel style it is drawn with (see TunnelStyles) and how it
 *   was made.
 * - Since Sub B2b2, a cavern's lowest point and its water stand measured up from the band's bottom
 *   (as Water level and the Caverns tool's inspector measure them), and its fold says how it was made.
 * - Since B3c, the band's pins, the run's roads on its floors and its regions are read as the
 *   Surface map's are (SurfaceKinds' SHARED_KINDS), and a cavern's fold names its settlements and
 *   the realm holding it.
 * - **The ground** reads what the floor is at the point (UndergroundReading, the information
 *   bar's reading) with the Geology map's rock above; in its fold the surface above and the band.
 *
 * A cavern at world scale is often a pixel or two across, so a point finds the caverns within
 * a line's reach of their wall too (see UndergroundReading.cavernsAt).
 */

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

/** A cavern's name as the inspector, the bar and the panel give it (its own, or by how it was made; FA4d, 10.7). */
function cavernName(node) {
    return node.record ? CavernTool.nameOf(node.record) : localize("FILRODENSWMB.UI.UndergroundCavern");
}

/** Edit for a cavern (its dark water's too): the Caverns tool, the cavern chosen (FA4d, 10.6). */
function cavernEdit(node) {
    return node.record?.id ? InspectEdits.cavern(node.record.id) : null;
}

/** The Underground map in view, while it is made. */
function shown(app) {
    const map = app.undergroundShown;
    return map?.exists ? map : null;
}

/** A cavern's tunnels in words ("3 main, 1 side", or "none"). */
function tunnelWords(map, index) {
    const { main, side } = UndergroundReading.tunnelsOf(map.network, index);
    if (!main && !side) return localize("FILRODENSWMB.UI.UndergroundTunnelsNone");
    return format("FILRODENSWMB.UI.UndergroundTunnelsAt", { main: main.toLocaleString(platform.i18n.lang), side: side.toLocaleString(platform.i18n.lang) });
}

/** A cavern's ring on the map while its fold is hovered, and what Show on map frames. */
function ringOf(map, node) {
    const place = UndergroundReading.place(map, node);
    return { ring: { x: place.x, y: place.y, radius: place.radius } };
}

/**
 * The caverns a part of Show draws, at a point (see UndergroundReading.cavernsAt): with a floor
 * (Caverns: any but a drowned one), or with water (Dark water: its water under the point, or the
 * cavern beside the point rather than under it).
 */
function cavernsOfKind(app, x, y, wet) {
    const map = shown(app);
    if (!map || !(wet ? map.view.water : map.view.caverns)) return [];
    const floor = wet ? map.floor() : null;
    const waterUnder = (index) => {
        if (!floor) return false;
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (px < 0 || py < 0 || px >= floor.width || py >= floor.height) return false;
        const pixel = py * floor.width + px;
        return map.mask[pixel] !== index || (floor.kinds ?? UndergroundFloor.kinds)[floor.classes[pixel]]?.group === "water";
    };
    return UndergroundReading.cavernsAt(map, x, y, lineReach(app))
        .filter(({ node, index }) => (wet ? node.kind !== "cavern" && waterUnder(index) : node.kind !== "drowned"))
        .map(({ node, index, distance }) => ({ key: `${wet ? "water" : "cavern"}:${node.id}`, node, index, distance }));
}

/** The places the run made in a cavern (the band's pins whose record names it), in words, or null. */
function placesIn(app, node) {
    const id = node.record?.id;
    if (!id) return null;
    const names = (app.document?.mapPins ?? []).filter((pin) => pin.generated?.cavern === id && pin.generated.kind !== "mine" && pin.name).map((pin) => pin.name);
    return names.length ? new Intl.ListFormat(platform.i18n.lang, { type: "conjunction" }).format(names) : null;
}

/** The realm holding a cavern's middle, as the map draws it (its political set's first tier), or null. */
function realmOf(app, map, node) {
    const place = UndergroundReading.place(map, node);
    const found = regionsAt(app, place.x, place.y).find((entry) => entry.set.kind === "political" && entry.depth === 0);
    return found ? found.region.name || localize("FILRODENSWMB.UI.InspectUnnamedRegion") : null;
}

/** The floor a dry cavern holds (its biome, as the floor was made with it; see UndergroundFloor.of). */
function floorOf(map, index) {
    const floor = map.floor();
    const kind = (floor?.kinds ?? UndergroundFloor.kinds)[floor?.caverns?.[index] ?? 0];
    return kind?.group === "floor" ? UndergroundReading.kindName(kind) : null;
}

const CAVERNS = Object.freeze({
    id: "caverns",
    icon: "underground",
    at(app, x, y) {
        return cavernsOfKind(app, x, y, false);
    },
    row(app, { node, index }) {
        const map = shown(app);
        const floor = map ? floorOf(map, index) : null;
        return {
            name: cavernName(node),
            kind: [floor, format("FILRODENSWMB.UI.UndergroundAcrossShort", { across: UndergroundReading.across(app, node) })].filter(Boolean).join(" · "),
        };
    },
    fold(app, { node, index }) {
        const map = shown(app);
        const row = (label, value) => (value ? { label: localize(label), value } : null);
        return {
            rows: [
                row("FILRODENSWMB.UI.UndergroundKind", UndergroundReading.cavernKind(node)),
                row("FILRODENSWMB.UI.UndergroundFloor", map ? floorOf(map, index) : null),
                row("FILRODENSWMB.UI.UndergroundFloorDepth", UndergroundReading.floorDepth(app, node)),
                row("FILRODENSWMB.UI.UndergroundWater", UndergroundReading.waterWords(app, node)),
                row("FILRODENSWMB.UI.UndergroundAcross", format("FILRODENSWMB.UI.UndergroundAcrossValue", { across: UndergroundReading.across(app, node) })),
                row("FILRODENSWMB.UI.UndergroundRockOver", UndergroundReading.metres(app, node.rockM)),
                row("FILRODENSWMB.UI.UndergroundTunnels", map ? tunnelWords(map, index) : null),
                row("FILRODENSWMB.UI.UndergroundPlaces", placesIn(app, node)),
                row("FILRODENSWMB.UI.UndergroundRealm", map ? realmOf(app, map, node) : null),
                row("FILRODENSWMB.UI.UndergroundMade", node.record ? UndergroundReading.made(node.record.generated) : null),
            ].filter(Boolean),
            description: null,
            edit: cavernEdit(node),
        };
    },
    outline(app, { node }) {
        const map = shown(app);
        return map ? ringOf(map, node) : null;
    },
});

const DARK_WATER = Object.freeze({
    id: "darkWater",
    icon: "water",
    at(app, x, y) {
        return cavernsOfKind(app, x, y, true);
    },
    row(app, { node }) {
        return {
            name: UndergroundReading.waterKind(node),
            kind: format("FILRODENSWMB.UI.UndergroundAcrossShort", { across: UndergroundReading.across(app, node) }),
        };
    },
    fold(app, { node, index }) {
        const map = shown(app);
        const row = (label, value) => (value ? { label: localize(label), value } : null);
        return {
            rows: [
                row("FILRODENSWMB.UI.UndergroundKind", UndergroundReading.cavernKind(node)),
                row("FILRODENSWMB.UI.UndergroundWater", UndergroundReading.waterWords(app, node)),
                row("FILRODENSWMB.UI.UndergroundFloorDepth", UndergroundReading.floorDepth(app, node)),
                row("FILRODENSWMB.UI.UndergroundAcross", format("FILRODENSWMB.UI.UndergroundAcrossValue", { across: UndergroundReading.across(app, node) })),
                row("FILRODENSWMB.UI.UndergroundRockOver", UndergroundReading.metres(app, node.rockM)),
                row("FILRODENSWMB.UI.UndergroundTunnels", map ? tunnelWords(map, index) : null),
            ].filter(Boolean),
            description: null,
            edit: cavernEdit(node),
        };
    },
    outline(app, { node }) {
        const map = shown(app);
        return map ? ringOf(map, node) : null;
    },
});

/** The words for a tunnel's end by its cavern's kind: one of it, and two. */
const JOINS = Object.freeze({
    cavern: Object.freeze({ one: "FILRODENSWMB.UI.UndergroundJoinsCavern", two: "FILRODENSWMB.UI.UndergroundJoinsTwoCaverns" }),
    lake: Object.freeze({ one: "FILRODENSWMB.UI.UndergroundJoinsLake", two: "FILRODENSWMB.UI.UndergroundJoinsTwoLakes" }),
    sea: Object.freeze({ one: "FILRODENSWMB.UI.UndergroundJoinsSea", two: "FILRODENSWMB.UI.UndergroundJoinsTwoSeas" }),
    drowned: Object.freeze({ one: "FILRODENSWMB.UI.UndergroundJoinsDrowned", two: "FILRODENSWMB.UI.UndergroundJoinsTwoDrowned" }),
    // An end whose cavern was deleted (Sub B2b2): the tunnel ends in the rock
    rock: Object.freeze({ one: "FILRODENSWMB.UI.UndergroundJoinsRock", two: "FILRODENSWMB.UI.UndergroundJoinsTwoRock" }),
});

/** A tunnel's ends in words ("a dry cavern and a dark lake", "two dry caverns"). */
function joins(network, tunnel) {
    const kindOf = (index) => (index < 0 || !network.nodes[index] ? JOINS.rock : (JOINS[network.nodes[index].kind] ?? JOINS.cavern));
    const a = kindOf(tunnel.a);
    const b = kindOf(tunnel.b);
    if (a === b) return localize(a.two);
    return format("FILRODENSWMB.UI.UndergroundJoinsValue", { a: localize(a.one), b: localize(b.one) });
}

const TUNNELS = Object.freeze({
    id: "tunnels",
    icon: "timeline",
    at(app, x, y) {
        const map = shown(app);
        if (!map?.view.tunnels) return [];
        const reach = lineReach(app);
        const found = [];
        for (const { tunnel, points, box } of UndergroundReading.courses(map)) {
            if (x < box.minX - reach || x > box.maxX + reach || y < box.minY - reach || y > box.maxY + reach) continue;
            const distance = lineDistance(points, x, y);
            if (distance <= reach) found.push({ key: `tunnel:${tunnel.id}`, tunnel, points, distance });
        }
        // Main tunnels first where both are as near (they meet at a cavern)
        return found.sort((a, b) => a.distance - b.distance || (a.tunnel.class === "main" ? -1 : 0) - (b.tunnel.class === "main" ? -1 : 0));
    },
    row(app, { tunnel }) {
        // Its own name where it has one, else its class (FA4d, 10.7)
        return {
            name: tunnel.route?.name || localize(tunnel.class === "main" ? "FILRODENSWMB.UI.UndergroundMainTunnel" : "FILRODENSWMB.UI.UndergroundSideTunnel"),
            kind: UndergroundReading.length(app, tunnel),
        };
    },
    fold(app, { tunnel }) {
        const map = shown(app);
        return {
            rows: [
                { label: localize("FILRODENSWMB.UI.UndergroundTunnelClass"), value: localize(tunnel.class === "main" ? "FILRODENSWMB.UI.UndergroundClassMain" : "FILRODENSWMB.UI.UndergroundClassSide") },
                { label: localize("FILRODENSWMB.UI.UndergroundLength"), value: UndergroundReading.length(app, tunnel) },
                ...(map ? [{ label: localize("FILRODENSWMB.UI.UndergroundJoins"), value: joins(map.network, tunnel) }] : []),
                // The style it is drawn with (Sub B2a2b2b2): its class's, Flooded tunnel by the band's water (Sub B2b1b), or one the reader gave it
                { label: localize("FILRODENSWMB.UI.InspectorStyle"), value: TunnelStyles.ofRoute(app, tunnel.route ?? { class: tunnel.class }).name },
                ...(tunnel.route ? [{ label: localize("FILRODENSWMB.UI.UndergroundMade"), value: UndergroundReading.made(tunnel.route.generated, true) }] : []),
            ],
            description: null,
            // Edit: Routes and pins on this map, the tunnel open (FA4d, 10.6)
            edit: tunnel.route?.id ? InspectEdits.route(tunnel.route.id) : null,
        };
    },
    outline(_app, { points }) {
        return { lines: [points.flatMap((point) => [point.x, point.y])] };
    },
});

const GROUND = Object.freeze({
    icon: "strata",
    at(app, x, y) {
        const reading = UndergroundReading.at(app, x, y);
        return reading ? { key: "ground", ...reading } : null;
    },
    row(_app, reading) {
        return {
            name: reading.here,
            kind: format("FILRODENSWMB.UI.GeologyUnder", { surface: reading.rockAbove }),
            ground: true,
        };
    },
    fold(_app, reading) {
        const row = (label, value) => (value && value !== "–" ? { label: localize(label), value } : null);
        return {
            rows: [
                row("FILRODENSWMB.UI.UndergroundGround", reading.here),
                row("FILRODENSWMB.UI.UndergroundRockOver", reading.rockOver),
                row("FILRODENSWMB.UI.UndergroundRockAbove", reading.rockAbove),
                row("FILRODENSWMB.UI.GeologySurfaceAboveLabel", reading.surface),
                row("FILRODENSWMB.UI.UndergroundBand", reading.band),
            ].filter(Boolean),
            description: null,
            edit: null,
        };
    },
});

/** The Underground map's parts Show draws now, in words ("Caverns, Dark water and Tunnels"), or a dash. */
function shownParts(app) {
    const { i18n } = platform;
    const view = app.undergroundShown?.view ?? {};
    const parts = [view.caverns && "FILRODENSWMB.UI.UndergroundCaverns", view.water && "FILRODENSWMB.UI.UndergroundDarkWater", view.tunnels && "FILRODENSWMB.UI.UndergroundTunnels"].filter(Boolean).map((key) => i18n.localize(key));
    return parts.length ? new Intl.ListFormat(i18n.lang, { type: "conjunction" }).format(parts) : "–";
}

/** Inspect's registration for an Underground map (see StudioRegistry's InspectKind). */
export const UNDERGROUND_INSPECT = Object.freeze({
    // Links first: they are drawn over everything on an Underground map (Sub B2b3b); then its pins, over the caverns (B3c)
    kinds: [LINKS_INSPECT, SHARED_KINDS.pins, CAVERNS, DARK_WATER, TUNNELS, SHARED_KINDS.routes, SHARED_KINDS.regions],
    ground: GROUND,
    // What it reads with nothing held (FA4d, 10.3): no Visibility filters, Show's parts decide (Sub B2a2b2b1)
    reads: (app) => [{ label: platform.i18n.localize("FILRODENSWMB.UI.InspectShown"), value: shownParts(app) }],
});
