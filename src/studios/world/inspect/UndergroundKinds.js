import { platform } from "../../../platform/index.js";
import { lineDistance, lineReach } from "../app/LineReach.js";
import { TunnelStyles } from "../app/TunnelStyles.js";
import { UndergroundReading } from "../app/UndergroundReading.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";

/**
 * What Inspect reads on an Underground map (Sub B2a2b2b1; board Sb5), registered with the shell in
 * the World studio's definition (`inspect.underground`): its caverns, its dark water and its
 * tunnels, as the map draws them (Show's Caverns, Dark water and Tunnels decide, as they decide
 * what the canvas draws), then the ground. Nothing here writes to the map; tunnels are read only
 * until the Routes tool reaches the Underground map (B2b).
 *
 * - **A cavern** (a dry one) reads, on the map card, its floor's biome and how wide it is; in its
 *   fold its kind, its floor, how wide it is, the rock over it and its tunnels by class.
 * - **Dark water** (a cavern flooded under a lake, the water table or the sea) reads its kind and
 *   what it lies under; in its fold the same, how wide it is, the rock over it and its tunnels.
 * - **A tunnel** reads its class and length; in its fold the two caverns it joins and the Tunnel
 *   style it is drawn with (see TunnelStyles).
 * - **The ground** reads what the floor is at the point (UndergroundReading, the information
 *   bar's reading) with the Geology map's rock above; in its fold the surface above and the band.
 *
 * A cavern at world scale is often a pixel or two across, so a point finds the caverns within
 * a line's reach of their wall too (see UndergroundReading.cavernsAt).
 */

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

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

/** The caverns of the kinds a part of Show draws, at a point (see UndergroundReading.cavernsAt). */
function cavernsOfKind(app, x, y, wet) {
    const map = shown(app);
    if (!map || !(wet ? map.view.water : map.view.caverns)) return [];
    return UndergroundReading.cavernsAt(map, x, y, lineReach(app))
        .filter(({ node }) => (node.kind !== "cavern") === wet)
        .map(({ node, index, distance }) => ({ key: `cavern:${node.id}`, node, index, distance }));
}

/** The floor a dry cavern holds (its biome, as the floor was made with it; see UndergroundFloor.of). */
function floorOf(map, index) {
    const kind = UndergroundFloor.kinds[map.floor()?.caverns?.[index] ?? 0];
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
            name: localize("FILRODENSWMB.UI.UndergroundCavern"),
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
                row("FILRODENSWMB.UI.UndergroundAcross", format("FILRODENSWMB.UI.UndergroundAcrossValue", { across: UndergroundReading.across(app, node) })),
                row("FILRODENSWMB.UI.UndergroundRockOver", UndergroundReading.metres(node.rockM)),
                row("FILRODENSWMB.UI.UndergroundTunnels", map ? tunnelWords(map, index) : null),
            ].filter(Boolean),
            description: null,
            edit: null,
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
            name: UndergroundReading.cavernKind(node),
            kind: [format("FILRODENSWMB.UI.UndergroundUnderShort", { what: UndergroundReading.liesUnder(node) }), format("FILRODENSWMB.UI.UndergroundAcrossShort", { across: UndergroundReading.across(app, node) })].join(" · "),
        };
    },
    fold(app, { node, index }) {
        const map = shown(app);
        const row = (label, value) => (value ? { label: localize(label), value } : null);
        return {
            rows: [
                row("FILRODENSWMB.UI.UndergroundKind", UndergroundReading.cavernKind(node)),
                row("FILRODENSWMB.UI.UndergroundLiesUnder", UndergroundReading.liesUnder(node)),
                row("FILRODENSWMB.UI.UndergroundAcross", format("FILRODENSWMB.UI.UndergroundAcrossValue", { across: UndergroundReading.across(app, node) })),
                row("FILRODENSWMB.UI.UndergroundRockOver", UndergroundReading.metres(node.rockM)),
                row("FILRODENSWMB.UI.UndergroundTunnels", map ? tunnelWords(map, index) : null),
            ].filter(Boolean),
            description: null,
            edit: null,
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
});

/** A tunnel's ends in words ("a dry cavern and a dark lake", "two dry caverns"). */
function joins(network, tunnel) {
    const kindOf = (index) => JOINS[network.nodes[index]?.kind] ?? JOINS.cavern;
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
        return {
            name: localize(tunnel.class === "main" ? "FILRODENSWMB.UI.UndergroundMainTunnel" : "FILRODENSWMB.UI.UndergroundSideTunnel"),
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
                // The Tunnel style it is drawn with (Sub B2a2b2b2), restyled in Styles and icons
                { label: localize("FILRODENSWMB.UI.InspectorStyle"), value: TunnelStyles.of(app, tunnel.class).name },
            ],
            description: null,
            edit: null,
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

/** Inspect's registration for an Underground map (see StudioRegistry's InspectKind). */
export const UNDERGROUND_INSPECT = Object.freeze({
    kinds: [CAVERNS, DARK_WATER, TUNNELS],
    ground: GROUND,
});
