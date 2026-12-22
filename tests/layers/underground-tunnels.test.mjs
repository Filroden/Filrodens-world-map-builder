// The Underground map's tunnels as routes and its export (Sub B2a2b2b2): the reserved Tunnel
// styles (Main tunnel and Side tunnel among a new world's route styles, their transport fixed and
// accepted by the map's rules, reserved with their own reason, offered to no route of the Surface
// map, gained by a world holding an Underground map and not by one without, nor by a held
// regional world; the lines each class is drawn with, from the world's style or its seed; how
// many tunnels each draws); the canvas layer drawing every tunnel in its style, outlines first,
// in map pixels as routes are, and drawing again only when a style's line changes; Inspect's
// tunnel naming its style; and the export (the Export tool on every map type, the Underground
// map's remembered kind, the map it draws named for its heading, and its Report's heading and
// legend); and since its follow-up, the floor in two parts with the tunnels between them, and the
// Report saying when the Surface map is drawn faded beneath. Since Sub B2b1 the tunnels are the
// map's routes, each drawn in its own style with a meander for the camera's scale, and the
// reserved Flooded tunnel style is gained with the others.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
    notify: { info() {}, warn() {}, error() {} },
    settings: { register() {}, get: () => "ask", set: async () => {} },
    utils: { ...platform.utils, randomID: () => "g000000000000001", deepClone: (value) => structuredClone(value) },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { TunnelStyles } = await import("../../src/studios/world/app/TunnelStyles.js");
const { ReservedStyles } = await import("../../src/studios/world/app/StyleLists.js");
const { InspectorFields } = await import("../../src/studios/world/app/InspectorFields.js");
const { FieldSpecs } = await import("../../src/studios/world/app/FieldSpecs.js");
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { MapReport } = await import("../../src/studios/world/app/MapReport.js");
const { UNDERGROUND_LEGEND } = await import("../../src/studios/world/app/MapLegends.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { UNDERGROUND_INSPECT } = await import("../../src/studios/world/inspect/UndergroundKinds.js");
const { UndergroundLayer } = await import("../../src/studios/world/canvas/UndergroundLayer.js");
const { UndergroundFloor } = await import("../../src/studios/world/layers/UndergroundFloor.js");
const { typed } = await import("../../src/studios/world/data/MapRules.js");

const { TUNNEL_STYLES, TUNNEL_TRANSPORT, DEFAULT_STYLES } = FILRODENSWMB.ROUTES;
const seed = (id) => DEFAULT_STYLES.find((style) => style.id === id);
/** The world's route styles as a new world starts with them (see MapStateManager.buildDefaultUiState). */
const newWorldStyles = () => DEFAULT_STYLES.map(({ nameKey, ...style }) => ({ ...style, name: nameKey }));
const withoutTunnels = () => newWorldStyles().filter((style) => !TunnelStyles.is(style.id));

test("the Tunnel styles: Main tunnel and Side tunnel, among a new world's route styles, their transport tunnel", () => {
    assert.deepEqual(TUNNEL_STYLES, { main: "route-style-main-tunnel", side: "route-style-side-tunnel" });
    for (const id of Object.values(TUNNEL_STYLES)) {
        assert.equal(seed(id)?.transport, TUNNEL_TRANSPORT, id);
        assert.equal(seed(id).outline, true, "outlined, so it reads over the floor and the rock");
        assert.equal(TunnelStyles.is(id), true);
    }
    assert.equal(TunnelStyles.classOf(TUNNEL_STYLES.main), "main");
    assert.equal(TunnelStyles.classOf(TUNNEL_STYLES.side), "side");
    assert.equal(TunnelStyles.classOf("route-style-main-road"), null);
    assert.ok(seed(TUNNEL_STYLES.main).thickness > seed(TUNNEL_STYLES.side).thickness, "a main tunnel wider than a side one");
    const fresh = MapStateManager.buildDefaultUiState(1000, 800).customRouteStyles;
    assert.ok(Object.values(TUNNEL_STYLES).every((id) => fresh.some((style) => style.id === id)), "a new world starts with both");
});

test("a Tunnel style's transport is kept by the map's rules, as a route style's is", () => {
    const style = { id: TUNNEL_STYLES.main, name: "Main tunnel", transport: "tunnel", color: "#e9dcc0", thickness: 2, style: "solid", outline: true, smoothing: false };
    assert.equal(typed("routeStyle", style, style).transport, "tunnel");
    assert.equal(typed("routeStyle", { ...style, transport: "canal" }, { ...style, transport: "road" }).transport, "road", "an unknown transport keeps the style's own");
});

test("the Tunnel styles are reserved, saying they set how every tunnel of their class is drawn", () => {
    for (const id of Object.values(TUNNEL_STYLES)) assert.equal(ReservedStyles.reason("Route", { id }), "FILRODENSWMB.UI.ReservedTunnel");
    assert.equal(ReservedStyles.reason("Route", { id: "route-style-main-road" }), "FILRODENSWMB.UI.ReservedRoute", "a generated route's style keeps its reason");
    assert.equal(ReservedStyles.reason("Route", { id: "mine" }), null);
});

test("no route of the Surface map is offered a Tunnel style: the bar's and the inspector's pickers, and mass edit", () => {
    const styles = newWorldStyles();
    for (const transport of ["road", "sea", "river"]) {
        const offered = styles.filter(InspectorFields.forTransport(transport)).map((style) => style.id);
        assert.ok(!offered.some((id) => TunnelStyles.is(id)), transport);
        assert.ok(offered.length > 0);
    }
    const app = { uiState: { customRouteStyles: styles } };
    const quickStyle = FieldSpecs.KINDS.route.fields.find((field) => field.key === "quickStyle");
    const values = FieldSpecs.options(app, quickStyle).map((option) => option.value);
    assert.ok(values.includes("route-style-main-road"));
    assert.ok(!values.some((value) => TunnelStyles.is(value)), "mass edit offers none either");
});

/** A studio holding Underground maps, as TunnelStyles reads one. */
function studio({ maps = 1, held = false, styles = withoutTunnels() } = {}) {
    const routes = [{ class: "main", quickStyle: TUNNEL_STYLES.main }, { class: "main", quickStyle: TUNNEL_STYLES.main }, { class: "side", quickStyle: TUNNEL_STYLES.side }, { class: "side", quickStyle: TunnelStyles.FLOODED }];
    const made = Array.from({ length: maps }, () => ({ routes }));
    return { uiState: { customRouteStyles: styles }, world: { held }, underground: { maps: made, made } };
}

test("a world holding an Underground map gains the Tunnel styles it lacks; one without, or a held regional world, does not", () => {
    const app = studio();
    assert.equal(TunnelStyles.ensure(app), true);
    const ids = app.uiState.customRouteStyles.map((style) => style.id);
    assert.equal(ids.filter((id) => TunnelStyles.is(id)).length, 3, "Main tunnel, Side tunnel and Flooded tunnel");
    assert.ok(ids.includes(TunnelStyles.FLOODED));
    assert.equal(app.uiState.customRouteStyles.find((style) => style.id === TUNNEL_STYLES.main).name, "FILRODENSWMB.UI.RouteStyleMainTunnel", "named from its seed");
    assert.equal(TunnelStyles.ensure(app), false, "once only");
    assert.equal(app.uiState.customRouteStyles.length, ids.length);

    const none = studio({ maps: 0 });
    assert.equal(TunnelStyles.ensure(none), false);
    assert.ok(!none.uiState.customRouteStyles.some((style) => TunnelStyles.is(style.id)), "a world with no Underground map is left as it was");

    const held = studio({ held: true });
    assert.equal(TunnelStyles.ensure(held), false, "a held regional world's styles are its parent's");

    // A renamed, restyled Tunnel style is kept as it is
    const own = studio({ styles: [...withoutTunnels(), { id: TUNNEL_STYLES.main, name: "Deep ways", transport: "tunnel", color: "#ff0000", thickness: 4, style: "dashed", outline: false }] });
    TunnelStyles.ensure(own);
    assert.equal(own.uiState.customRouteStyles.find((style) => style.id === TUNNEL_STYLES.main).name, "Deep ways");
});

test("the lines each class of tunnel is drawn with: the world's Tunnel style, or its seed while it has none", () => {
    const bare = TunnelStyles.lines(studio());
    assert.deepEqual(bare.main, { color: seed(TUNNEL_STYLES.main).color, thickness: seed(TUNNEL_STYLES.main).thickness, style: "solid", outline: true });
    assert.deepEqual(bare.side, { color: seed(TUNNEL_STYLES.side).color, thickness: seed(TUNNEL_STYLES.side).thickness, style: "solid", outline: true });
    const app = studio({ styles: [{ id: TUNNEL_STYLES.side, name: "Crawls", transport: "tunnel", color: "#123456", thickness: 0.5, style: "dotted", outline: false }] });
    assert.deepEqual(TunnelStyles.lines(app).side, { color: "#123456", thickness: 0.5, style: "dotted", outline: false });
    assert.equal(TunnelStyles.lines(app).main.color, seed(TUNNEL_STYLES.main).color);
    assert.equal(TunnelStyles.of(app, "side").name, "Crawls");
    assert.equal(TunnelStyles.of(app, "main").name, "FILRODENSWMB.UI.RouteStyleMainTunnel");
});

test("a Tunnel style is used by every tunnel drawn in it over the world's Underground maps", () => {
    const app = studio({ maps: 2 });
    assert.equal(TunnelStyles.usageCount(app, TUNNEL_STYLES.main), 4);
    assert.equal(TunnelStyles.usageCount(app, TUNNEL_STYLES.side), 2);
    assert.equal(TunnelStyles.usageCount(app, TunnelStyles.FLOODED), 2, "a side tunnel restyled Flooded tunnel is counted there");
    assert.equal(TunnelStyles.usageCount(app, "route-style-main-road"), 0);
});

/** A PIXI stand-in that records the tunnels' strokes. */
function pixi() {
    class Graphics {
        calls = [];
        visible = true;
        clear() {
            this.calls = [];
        }
        lineStyle(options) {
            this.calls.push({ op: "line", width: options.width, color: options.color });
        }
        moveTo(x, y) {
            this.calls.push({ op: "move", x, y });
        }
        lineTo(x, y) {
            this.calls.push({ op: "to", x, y });
        }
    }
    class Sprite {
        texture = null;
    }
    const EMPTY = { destroy() {} };
    return { Graphics, Sprite, Texture: { EMPTY, fromBuffer: () => ({ destroy() {} }) }, LINE_CAP: { ROUND: "round" }, LINE_JOIN: { ROUND: "round" } };
}

/** Two caverns joined by a main tunnel and a side one, on a 64 × 48 frame with a stand-in mesh of two cells (the same routes each time). */
let small = null;
function smallMap(lines) {
    small ??= smallBase();
    const lineOf = lines ? (route) => lines[route.class] : undefined;
    return { ...small, frame: { ...small.frame }, surface: false, show: { caverns: true, water: true, tunnels: true }, lineOf };
}
function smallBase() {
    const frame = { width: 64, height: 48, originX: 0, originY: 0, zoom: 1 };
    const sites = [
        [8, 8],
        [56, 40],
    ];
    const mesh = { siteX: (cell) => sites[cell][0], siteY: (cell) => sites[cell][1] };
    const routes = [
        { id: "t0", class: "main", legs: [[0, 1]], smoothing: false, generated: { kind: "tunnel", key: 11 } },
        { id: "t1", class: "side", legs: [[1, 0]], smoothing: false, generated: { kind: "tunnel", key: 12 } },
    ];
    const network = { seed: 7, kmPerPx: 1, nodes: [], tunnels: [] };
    const mask = new Int32Array(frame.width * frame.height).fill(-1);
    const floor = UndergroundFloor.of({ mask, network, width: frame.width, height: frame.height });
    return { floor, frame, routes, mesh, seed: 7, stamp: 1, version: 0 };
}

test("the layer draws every tunnel in its class's style, in map pixels as routes are, outlines first", () => {
    const strokes = [];
    const PIXI = pixi();
    const container = { addChild() {} };
    const layer = new UndergroundLayer(PIXI, container, (graphics, points, stroke, thickness) => {
        strokes.push({ stroke, thickness, from: points[0], to: points.at(-1) });
        graphics.moveTo(points[0].x, points[0].y);
        for (const point of points.slice(1)) graphics.lineTo(point.x, point.y);
    });
    const lines = { main: { color: "#ff0000", thickness: 3, style: "dashed", outline: true }, side: { color: "#00ff00", thickness: 1, style: "dotted", outline: false } };
    layer.draw(smallMap(lines));
    // The main tunnel's outline only (the side style has none), then both lines
    assert.deepEqual(
        strokes.map(({ stroke, thickness }) => [stroke, thickness]),
        [
            ["dashed", 3],
            ["dashed", 3],
            ["dotted", 1],
        ],
    );
    // Each course runs cavern to cavern, in map pixels at the frame, meandering between
    assert.deepEqual(strokes[0].from, { x: 8, y: 8 });
    assert.deepEqual(strokes[0].to, { x: 56, y: 40 });
    assert.deepEqual(strokes[2].from, { x: 56, y: 40 });

    // Drawn again only when a style's line changes, never for the camera
    strokes.length = 0;
    layer.draw(smallMap(lines));
    assert.equal(strokes.length, 0, "the same lines: nothing drawn again");
    layer.draw(smallMap({ ...lines, side: { ...lines.side, thickness: 2 } }));
    assert.equal(strokes.length, 3, "a style restyled: every tunnel drawn again");
    assert.equal(strokes[2].thickness, 2);
    // Widths in map pixels scale with the map; the meander is drawn again only as the zoom crosses a power of two (Sub B2b1)
    strokes.length = 0;
    layer.setScale(1.3);
    assert.equal(strokes.length, 0, "the same power of two");
    layer.setScale(4);
    assert.equal(strokes.length, 3, "zoomed in: drawn again, finer");
});

test("the layer's strokes: an outline one pixel wider in black beneath, then the line in its colour", () => {
    const PIXI = pixi();
    let tunnelsGraphics = null;
    const container = {
        addChild(...children) {
            tunnelsGraphics = children.find((child) => child instanceof PIXI.Graphics);
        },
    };
    const layer = new UndergroundLayer(PIXI, container, (graphics, points) => graphics.moveTo(points[0].x, points[0].y));
    layer.draw(smallMap({ main: { color: "#ff0000", thickness: 3, style: "solid", outline: true }, side: { color: "#00ff00", thickness: 1, style: "solid", outline: true } }));
    const strokes = tunnelsGraphics.calls.filter((call) => call.op === "line");
    assert.deepEqual(
        strokes.map(({ width, color }) => [width, color]),
        [
            [4, 0x000000],
            [2, 0x000000],
            [3, 0xff0000],
            [1, 0x00ff00],
        ],
    );
    // A map drawn with no styles given uses the Tunnel styles' seeds
    layer.draw(null);
    layer.draw(smallMap(undefined));
    const seeded = tunnelsGraphics.calls.filter((call) => call.op === "line").at(-2);
    assert.equal(seeded.width, seed(TUNNEL_STYLES.main).thickness);
});

test("Inspect's tunnel names the Tunnel style it is drawn with", () => {
    const TUNNELS = UNDERGROUND_INSPECT.kinds.find((kind) => kind.id === "tunnels");
    const app = { undergroundShown: null, uiState: { mapUnit: "km", customRouteStyles: [{ id: TUNNEL_STYLES.main, name: "Deep ways" }] } };
    const style = (tunnel) => TUNNELS.fold(app, { tunnel }).rows.find((row) => row.label === "FILRODENSWMB.UI.InspectorStyle")?.value;
    assert.equal(style({ class: "main", lengthKm: 10 }), "Deep ways");
    assert.equal(style({ class: "side", lengthKm: 10 }), "FILRODENSWMB.UI.RouteStyleSideTunnel", "its seed's name while the world has none");
});

test("Export is on every map type, the Underground map's kind remembered apart from the others'", () => {
    const tool = WORLD_DEFINITION.tools.find((each) => each.id === "export");
    assert.deepEqual([...tool.mapTypes].sort(), ["aerial", "geology", "surface", "underground"]);
    // Each map type's kind names its setting (FA4d; the kernel's WHAT_SETTINGS until then), the keys as they were
    const what = Object.fromEntries(["surface", "geology", "underground"].map((type) => [type, WORLD_DEFINITION.mapKindFor(type).export.what]));
    assert.deepEqual(what, { surface: "exportWhatSurface", geology: "exportWhatGeology", underground: "exportWhatUnderground" });
    assert.equal(FILRODENSWMB.EXPORT_PNG.WHAT_SETTINGS, undefined, "the kernel names none");
    assert.equal(WORLD_DEFINITION.legendFor("underground").open, UNDERGROUND_LEGEND.open, "its Report's legend registered");
    // Each kind's scene (Layers 25a): the maps with terrain carry grid data (the Aerial map's with its
    // open sky), a band's scene none, and the Geology map's picture is a page, not a scene
    const scenes = Object.fromEntries(["surface", "geology", "underground", "aerial"].map((type) => [type, WORLD_DEFINITION.mapKindFor(type).export.scene]));
    assert.deepEqual(scenes, { surface: { gridData: "terrain" }, geology: { page: true }, underground: { gridData: null }, aerial: { gridData: "sky" } });
});

test("the map an export draws: the Underground map in view by its full name, the Geology map, else the Surface map", () => {
    const deeps = { exists: true, names: { full: "Underground map: the Deeps", short: "the Deeps" }, view: { surface: true } };
    assert.deepEqual(MapReport.exportedMap({ mapType: "underground", undergroundShown: deeps, geology: { exists: true } }), { type: "underground", name: "Underground map: the Deeps", surfaceBeneath: true });
    assert.equal(MapReport.exportedMap({ mapType: "underground", undergroundShown: { ...deeps, view: { surface: false } } }).surfaceBeneath, false, "Show the surface off: none beneath");
    assert.deepEqual(MapReport.exportedMap({ mapType: "geology", undergroundShown: null, geology: { exists: true, view: { surface: false } } }), { type: "geology", name: "FILRODENSWMB.UI.LayerGeologyFull", surfaceBeneath: false });
    assert.deepEqual(MapReport.exportedMap({ mapType: "surface", undergroundShown: null, geology: { exists: true } }), { type: "surface", name: "FILRODENSWMB.UI.LayerSurfaceFull", surfaceBeneath: false });
    assert.equal(MapReport.exportedMap({ mapType: "underground", undergroundShown: { exists: false }, geology: null }).type, "surface", "an Underground map not made yet: the Surface map");
    // The Aerial map in view (Layers 25a), by its own name, the surface's picture beneath it with Show the surface
    const sky = { names: { full: "Aerial map", short: "Aerial map" }, view: { surface: true } };
    assert.deepEqual(MapReport.exportedMap({ mapType: "aerial", undergroundShown: null, aerialShown: sky, geology: { exists: true } }), { type: "aerial", name: "Aerial map", surfaceBeneath: true });
});

test("the Underground map's Report: its heading names the world and the map, its legend the floor and dark water the area shows", () => {
    const width = 40;
    const height = 20;
    // The left half a dry cavern's floor, the right half dark water (see UndergroundFloor.kinds)
    const kinds = UndergroundFloor.kinds;
    const dry = kinds.findIndex((kind) => kind.group === "floor");
    const wet = kinds.findIndex((kind) => kind.group === "water");
    const classes = new Uint8Array(width * height).map((_, pixel) => (pixel % width < width / 2 ? dry : wet));
    const map = { exists: true, view: { caverns: true, water: true, tunnels: true }, floor: () => ({ width, height, classes }), names: { full: "Underground map: the Deeps" } };
    const app = { undergroundShown: map };
    const legend = UNDERGROUND_LEGEND.open(app);
    const report = new MapReport({ words: { heading: "Tutorial world", map: MapReport.exportedMap({ mapType: "underground", undergroundShown: map }).name, kmPerPx: 2, unit: "km" }, legend });
    const sheet = report.sheet({ width: 800, height: 400 }, { x: 0, y: 0, width, height });
    assert.deepEqual(sheet.headingRows.map((row) => row.text).slice(0, 2), ["Tutorial world", "Underground map: the Deeps"]);
    const titlesOf = (layout) => layout.legend.columns.flatMap((column) => column.items.filter((item) => item.type === "title").map((item) => item.text.toLowerCase()));
    const titles = titlesOf(sheet);
    assert.ok(titles.includes("filrodenswmb.ui.undergroundfloorlegend") && titles.includes("filrodenswmb.ui.undergrounddarkwater"), titles.join(", "));
    // Only what the area shows: the floor's half alone
    const half = report.sheet({ width: 400, height: 400 }, { x: 0, y: 0, width: width / 2, height });
    assert.deepEqual(titlesOf(half), ["filrodenswmb.ui.undergroundfloorlegend"]);
    // The Surface map drawn faded beneath (Show the surface): the heading says so, under the area's line
    const beneath = new MapReport({ words: { heading: "Tutorial world", map: "Underground map: the Deeps", kmPerPx: 2, unit: "km", beneath: "With the Surface map faded beneath" }, legend });
    const rows = beneath.sheet({ width: 800, height: 400 }, { x: 0, y: 0, width, height }).headingRows.map((row) => row.text);
    assert.equal(rows.at(-1), "With the Surface map faded beneath");
    assert.equal(rows.length, sheet.headingRows.length + 1);
});

test("the floor in two parts, the rock and the caverns, each clear where the other is drawn", () => {
    const width = 4;
    const height = 1;
    const kinds = UndergroundFloor.kinds;
    const dry = kinds.findIndex((kind) => kind.group === "floor");
    const wet = kinds.findIndex((kind) => kind.group === "water");
    const floor = { width, height, classes: Uint8Array.from([0, dry, wet, 0]), wall: new Uint16Array(width) };
    const alpha = (pixels) => [0, 1, 2, 3].map((k) => pixels[k * 4 + 3]);
    const all = UndergroundFloor.pixels(floor);
    const rock = UndergroundFloor.pixels(floor, { part: "rock" });
    const caverns = UndergroundFloor.pixels(floor, { part: "caverns" });
    assert.deepEqual(alpha(all), [255, 255, 255, 255]);
    assert.deepEqual(alpha(rock), [255, 0, 0, 255], "the rock alone");
    assert.deepEqual(alpha(caverns), [0, 255, 255, 0], "the caverns and dark water alone");
    for (const k of [1, 2]) assert.deepEqual([...caverns.slice(k * 4, k * 4 + 3)], [...all.slice(k * 4, k * 4 + 3)], "in their own colours");
    // Caverns hidden in Show: drawn as the rock, so in the rock's part
    assert.deepEqual(alpha(UndergroundFloor.pixels(floor, { part: "caverns", caverns: false })), [0, 0, 255, 0]);
});

test("the layer draws the rock, then the tunnels, then the caverns over them, and the Caverns tool's overlay over all", () => {
    const PIXI = pixi();
    const children = [];
    const layer = new UndergroundLayer(PIXI, { addChild: (...added) => children.push(...added) }, () => {});
    assert.deepEqual(
        children.map((child) => child.constructor.name),
        ["Sprite", "Graphics", "Sprite", "Graphics"],
    );
    layer.draw(smallMap(undefined));
    assert.ok(children[0].texture && children[2].texture && children[0].texture !== children[2].texture, "each part its own image");
});
