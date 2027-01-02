import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { Frame } from "../layers/Frame.js";
import { GeologyReading } from "../layers/GeologyReading.js";
import { DepositText } from "../layers/DepositText.js";
import { Tunnels } from "../layers/Tunnels.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";
import { Water } from "../layers/Water.js";
import { rockOfCode } from "../layers/RockStrokes.js";
import { bandWords } from "./UndergroundStudio.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * What lies at a point of the Underground map in view (Sub B2a2b2b1), read once for both the
 * information bar (MapStudio's hover) and Inspect's ground (UndergroundKinds), so the two never
 * disagree (boards Sb4 and Sb5), as GroundReading is for the Surface map:
 *
 * - **here:** the floor as the map draws it now (Show's Caverns and Dark water decide): its biome,
 *   its shore, dark water (a dark lake, the underground sea, a drowned cavern), or the rock between
 *   the caverns;
 * - **rock over it:** in a cavern, the rock between its roof and the surface above it, in metres
 *   (the network's `rockM`: the band's top and the ground's low point over it);
 * - **rock above:** the Geology map's rock at the point (the rock at the surface);
 * - **the surface above:** the Surface map's biome there and its height (GeologyReading's line);
 * - **the band:** the map's depths.
 *
 * Also what Inspect's kinds read of the network: the cavern a point lies in (or near, within a
 * reach), the caverns' tunnels, and each tunnel's course in map pixels, kept for its network and
 * frame so a pointer's move reads them without making them again.
 */

/** Metres in a km. */
const M_PER_KM = 1000;

/** Each network's tunnels by cavern, and its courses at a frame, made once (see #indexOf, courses). */
const INDEX = new WeakMap();

/** Map pixels from root-world ones, and a cavern's radius in map pixels, at a frame. */
function toMap(frame, node, network) {
    const at = Frame.fromRoot(frame, node.x, node.y);
    return { x: at.x, y: at.y, radius: (node.radiusKm / network.kmPerPx) * frame.zoom };
}

export class UndergroundReading {
    /**
     * The point's reading on the Underground map in view, or null off the map, on another map or
     * before it is made.
     * @param {object} app
     * @param {number|null} x - Map pixels.
     * @param {number|null} y
     * @returns {{x: number, y: number, map: object, kind: object, cavern: object|null, here: string, rockOver: string|null, rockAbove: string, surface: string, band: string}|null}
     */
    static at(app, x, y) {
        const map = app.undergroundShown;
        if (x === null || y === null || !map?.exists) return null;
        const floor = map.floor();
        if (!floor) return null;
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (px < 0 || py < 0 || px >= floor.width || py >= floor.height) return null;
        const pixel = py * floor.width + px;
        const kinds = floor.kinds ?? UndergroundFloor.kinds;
        const kind = kinds[UndergroundFloor.shownKind(floor.classes[pixel], map.view, kinds)];
        // The cavern under the point, while the map draws it (a hidden part reads as the rock)
        const cavern = kind.group === "rock" ? null : (map.network.nodes[map.mask[pixel]] ?? null);
        return {
            x: px,
            y: py,
            map,
            kind,
            cavern,
            // A biome painted with the Biomes tool says so (Sub B2b4), as painted rock does on the Geology map
            here: kind.group === "floor" && map.paintedAt(px, py) ? platform.i18n.format("FILRODENSWMB.UI.UndergroundPaintedHere", { biome: UndergroundReading.kindName(kind) }) : UndergroundReading.kindName(kind),
            rockOver: cavern ? UndergroundReading.metres(app, cavern.rockM) : null,
            rockAbove: UndergroundReading.rockAbove(app, px, py),
            surface: app.geology ? GeologyReading.surfaceText(app, px, py) : "–",
            band: bandWords(app, map.band),
        };
    }

    /**
     * The realm holding a point of the band (B3c): its Political set's first tier, as the run made
     * it or the Regions tool painted it, its rock included (realms claim the rock along tunnels).
     * @returns {string|null} Its name ("an unnamed region" for none), or null where none holds it.
     */
    static realmAt(app, x, y) {
        const session = app.meshSession;
        const level = session?.layerSets?.find((set) => set.kind === "political")?.levels?.[0];
        const region = level && x !== null && y !== null ? session.regionAt(level.id, x, y) : null;
        return region ? region.name || platform.i18n.localize("FILRODENSWMB.UI.InspectUnnamedRegion") : null;
    }

    /** A floor kind's name ("Fungus forest", "Dark lake"), or the rock's. */
    static kindName(kind) {
        // A world's own underground biome by the name the reader gave it (Sub B2b2)
        if (kind.custom) return kind.name || platform.i18n.localize("FILRODENSWMB.UI.UndergroundBiomeUnnamed");
        return kind.label ? platform.i18n.localize(kind.label) : platform.i18n.localize("FILRODENSWMB.UI.UndergroundRockHere");
    }

    /** A depth or thickness given in metres, in the world's unit ("1.86 km"), as every height is written. */
    static metres(app, value) {
        return Measure.metres(mapUnitOf(app.uiState), value);
    }

    /** The Geology map's rock at a point ("Granite", or "Water" under the sea), or a dash. */
    static rockAbove(app, x, y) {
        const code = app.geology?.exists ? app.geology.rockAt(x, y) : null;
        if (code === null || code === undefined) return "–";
        const rock = rockOfCode(code);
        return rock ? DepositText.rockName(rock) : platform.i18n.localize("FILRODENSWMB.UI.GeologyWater");
    }

    /** A cavern's kind in words, by its water (Sub B2b1b): a dry cavern, one with a dark lake, one in the underground sea, or drowned. */
    static cavernKind(node) {
        const keys = { cavern: "FILRODENSWMB.UI.UndergroundDryCavern", lake: "FILRODENSWMB.UI.UndergroundCavernLake", sea: "FILRODENSWMB.UI.UndergroundCavernSea", drowned: "FILRODENSWMB.UI.UndergroundDrowned" };
        return platform.i18n.localize(keys[node.kind] ?? keys.cavern);
    }

    /** A cavern's dark water in words, as Inspect names it apart from the cavern: a dark lake, the underground sea, a drowned cavern. */
    static waterKind(node) {
        const keys = { lake: "FILRODENSWMB.UI.UndergroundDarkLake", sea: "FILRODENSWMB.UI.UndergroundDarkSea", drowned: "FILRODENSWMB.UI.UndergroundDrowned" };
        return platform.i18n.localize(keys[node.kind] ?? keys.lake);
    }

    /** A depth below the datum in the world's unit ("1.24 km below the datum"), as heights are shown (a label only). */
    static depth(app, metres) {
        return Measure.height(mapUnitOf(app.uiState), -metres);
    }

    /**
     * A height in the band in words, measured up from the band's bottom ("0.4 km above the band's
     * bottom"; Ken, 2026-12-05: as Water level and the cavern's inspector measure it), or below the
     * datum where no Underground map is in view.
     * @param {object} app
     * @param {number} metres - Below the datum.
     */
    static aboveBottom(app, metres) {
        const band = app.undergroundShown?.file?.band;
        if (!band) return UndergroundReading.depth(app, metres);
        return platform.i18n.format("FILRODENSWMB.UI.UndergroundAboveBottom", { height: Measure.metres(mapUnitOf(app.uiState), Math.max(0, band.bottom * M_PER_KM - metres)) });
    }

    /** A cavern's lowest point above the band's bottom, or null where it keeps no heights. */
    static floorDepth(app, node) {
        return Number.isFinite(node.record?.floorM) ? UndergroundReading.aboveBottom(app, node.record.floorM) : null;
    }

    /**
     * How a cavern or tunnel was made, in words: generated (made again by a remake), generated and
     * edited or locked (kept as it is), or drawn by hand (Sub B2b2).
     * @param {object|null} generated - Its record's `generated`.
     * @param {boolean} [tunnel]
     */
    static made(generated, tunnel = false) {
        const { i18n } = platform;
        if (!generated) return i18n.localize(tunnel ? "FILRODENSWMB.UI.UndergroundMadeTunnelByHand" : "FILRODENSWMB.UI.UndergroundMadeByHand");
        if (generated.locked) return i18n.localize("FILRODENSWMB.UI.UndergroundMadeLocked");
        return i18n.localize(generated.edited ? "FILRODENSWMB.UI.UndergroundMadeEdited" : "FILRODENSWMB.UI.UndergroundMadeGenerated");
    }

    /**
     * A cavern's water in words: none, its own dark lake, the band's water (the underground sea),
     * or drowned; with where its surface stands below the datum.
     */
    static waterWords(app, node) {
        const record = node.record;
        const water = node.water;
        if (!water || !Number.isFinite(record?.floorM) || !(water.share > 0)) return platform.i18n.localize("FILRODENSWMB.UI.UndergroundWaterNone");
        const surface = UndergroundReading.aboveBottom(app, record.floorM - water.share * (record.floorM - record.ceilingM));
        const keys = { lake: "FILRODENSWMB.UI.UndergroundWaterPool", sea: "FILRODENSWMB.UI.UndergroundWaterBand", drowned: "FILRODENSWMB.UI.UndergroundWaterDrowned" };
        if (water.kind === "drowned") return platform.i18n.format(keys.drowned, { depth: UndergroundReading.aboveBottom(app, Water.levelM(app.undergroundShown?.band ?? { top: 0, bottom: 0 }, app.undergroundShown?.file.settings.waterLevel ?? 0)) });
        return platform.i18n.format(keys[water.kind] ?? keys.lake, { depth: surface });
    }

    /** A cavern's width ("9 km"), in the world's unit (a label only). */
    static across(app, node) {
        return Measure.distance(mapUnitOf(app.uiState), 2 * node.radiusKm);
    }

    /** A tunnel's length ("118 km"), in the world's unit. */
    static length(app, tunnel) {
        return Measure.distance(mapUnitOf(app.uiState), tunnel.lengthKm);
    }

    /** A cavern's place and radius in the map's pixels. */
    static place(map, node) {
        return toMap(map.frame(), node, map.network);
    }

    /**
     * The caverns at or near a point, nearest first: the one under it, and those whose middle lies
     * within their radius and `reach` (map pixels), so one a pixel or two across can still be
     * pointed at. Each with its index in the network and its distance from the point to its wall.
     * @param {object} map - An UndergroundMap.
     * @param {number} x
     * @param {number} y
     * @param {number} reach
     * @returns {Array<{node: object, index: number, distance: number}>}
     */
    static cavernsAt(map, x, y, reach) {
        const frame = map.frame();
        const { network, mask } = map;
        const found = new Map();
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (px >= 0 && py >= 0 && px < frame.width && py < frame.height) {
            const under = mask[py * frame.width + px];
            if (under >= 0) found.set(under, 0);
        }
        network.nodes.forEach((node, index) => {
            const place = toMap(frame, node, network);
            const distance = Math.max(0, ExactMath.hypot(place.x - x, place.y - y) - place.radius);
            if (distance <= reach && !found.has(index)) found.set(index, distance);
        });
        return [...found].map(([index, distance]) => ({ node: network.nodes[index], index, distance })).sort((a, b) => a.distance - b.distance || a.index - b.index);
    }

    /** A cavern's tunnels by class ({main, side}) and the tunnels themselves. */
    static tunnelsOf(network, index) {
        return UndergroundReading.#indexOf(network).byCavern[index] ?? { main: 0, side: 0, tunnels: [] };
    }

    /**
     * Every tunnel's course in the map's pixels at a frame, as the canvas draws it (see
     * UndergroundLayer: refined for the frame's zoom), each with its bounds. Made once for the
     * network and the frame.
     * @returns {Array<{tunnel: object, points: Array<{x: number, y: number}>, box: {minX: number, minY: number, maxX: number, maxY: number}}>}
     */
    static courses(map) {
        const frame = map.frame();
        const index = UndergroundReading.#indexOf(map.network);
        const key = `${frame.originX},${frame.originY},${frame.zoom}`;
        if (index.coursesKey !== key) {
            // Each tunnel's line on the band's mesh (Sub B2b1: a route), as the canvas draws it far out
            const mesh = map.meshSession?.mesh;
            index.courses = map.network.tunnels.map((tunnel) => {
                const points = mesh ? Tunnels.drawnLine(tunnel.route, mesh, { seed: map.network.seed }).map(([x, y]) => ({ x, y })) : [];
                const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
                for (const point of points) {
                    box.minX = Math.min(box.minX, point.x);
                    box.minY = Math.min(box.minY, point.y);
                    box.maxX = Math.max(box.maxX, point.x);
                    box.maxY = Math.max(box.maxY, point.y);
                }
                return { tunnel, points, box };
            });
            index.coursesKey = key;
        }
        return index.courses;
    }

    /** A network's tunnels by cavern, made once for it. */
    static #indexOf(network) {
        let index = INDEX.get(network);
        if (!index) {
            const byCavern = network.nodes.map(() => ({ main: 0, side: 0, tunnels: [] }));
            for (const tunnel of network.tunnels) {
                for (const end of [tunnel.a, tunnel.b]) {
                    const entry = byCavern[end];
                    if (!entry) continue;
                    entry[tunnel.class === "main" ? "main" : "side"]++;
                    entry.tunnels.push(tunnel);
                }
            }
            index = { byCavern, courses: null, coursesKey: null };
            INDEX.set(network, index);
        }
        return index;
    }
}
