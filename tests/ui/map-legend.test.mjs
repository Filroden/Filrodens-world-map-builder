// Every map's Report (see ReportSheet): its legend box (MapLegend: one column where the room
// allows, folded into columns where it doesn't, a title kept with its first entry), the sheet
// (the column's factor, the legend folding rather than the sheet growing taller, right to left),
// a World studio map's report (MapReport), what an area holds (AreaKinds), each studio's
// registration, and the Geology map's legend.

import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { FILRODENSWMB } = await import("../../src/config.js");
const { LEGEND, MapLegend } = await import("../../src/kernel/export/MapLegend.js");
const { ReportSheet } = await import("../../src/kernel/export/ReportSheet.js");
const { AreaKinds } = await import("../../src/kernel/export/AreaKinds.js");
const { defineStudio } = await import("../../src/shell/StudioRegistry.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { MapReport, REPORT_STYLE } = await import("../../src/studios/world/app/MapReport.js");

const SHEET = FILRODENSWMB.EXPORT_PNG.REPORT;

/** Every text measured as 9 px a letter, so the layout is the same everywhere. */
const measure = () => (text) => String(text).length * 9;

const swatches = (count, prefix = "Biome") => Array.from({ length: count }, (_, k) => ({ kind: "swatch", colour: "#336699", label: `${prefix} ${k + 1}` }));
const box = (description, room = Infinity) => MapLegend.layout(description, { heading: "Legend", room, measure });

test("an empty legend has no box", () => {
    assert.equal(MapLegend.isEmpty(null), true);
    assert.equal(MapLegend.isEmpty({ sections: [{ title: "Biomes", entries: [] }] }), true);
    assert.equal(box({ sections: [] }), null);
});

test("the legend box: as wide as the report's column, its entries one column where the room allows", () => {
    const one = box({ sections: [{ title: "Biomes", entries: swatches(8) }] });
    assert.equal(one.width, SHEET.SIDE_PX);
    assert.equal(one.columns.length, 1);
    assert.equal(one.columns[0].width, SHEET.SIDE_PX - 2 * SHEET.PAD_PX);
    const rows = one.columns[0].items;
    assert.equal(rows[0].type, "title");
    assert.equal(rows[0].text, "BIOMES", "a section's title in capitals, as the information block's");
    assert.equal(one.height, Math.ceil(SHEET.PAD_PX + LEGEND.HEADING_ROW + rows.at(-1).y + rows.at(-1).height + SHEET.PAD_PX));
    assert.equal(one.heading, "Legend");
});

test("without the room, the entries fold into columns, the box widening and never taller than its room", () => {
    const description = { sections: [{ title: "Biomes", entries: swatches(12) }, { title: "Population", entries: [{ kind: "ramp", colours: ["#fff", "#000"], ticks: [] }], note: "people per km²" }] };
    const room = 340;
    const folded = box(description, room);
    assert.ok(folded.columns.length >= 2);
    assert.ok(folded.height <= room, `${folded.height} in ${room}`);
    assert.ok(folded.width >= SHEET.SIDE_PX);
    for (const column of folded.columns) assert.notEqual(column.items.at(-1).type, "title", "no title last in a column");
    for (const column of folded.columns) assert.ok(column.width >= (SHEET.SIDE_PX - 2 * SHEET.PAD_PX - SHEET.PAD_PX) / 2, "a column at least half the box");
});

test("the sheet: the column grows with a large map part, and the legend folds rather than the sheet grow taller", () => {
    const legend = (n) => (room) => box({ sections: [{ title: "Biomes", entries: swatches(n) }] }, room);
    const heading = [{ id: "heading", height: 180 }];
    // A large map part: the column and all in it grown together, to SIDE_SHARE of the sheet
    const large = ReportSheet.layout({ width: 8000, height: 6000 }, { boxes: heading, legend: legend(10) });
    assert.ok(large.factor > 2);
    assert.ok(Math.abs(large.side / large.width - SHEET.SIDE_SHARE) < 0.002, `${large.side / large.width}`);
    assert.equal(large.legend.columns.length, 1);
    assert.equal(large.boxes.legend.y, large.boxes.heading.y + large.boxes.heading.height + Math.round(SHEET.GAP_PX * large.factor));
    // A short map part: folded, as tall as the map, wider
    const short = ReportSheet.layout({ width: 2000, height: 500 }, { boxes: heading, legend: legend(16) });
    assert.equal(short.factor, 1);
    assert.ok(short.legend.columns.length > 1);
    assert.equal(short.height, 500 + 2 * SHEET.MARGIN_PX, "no taller than the map part");
    assert.ok(short.side > SHEET.SIDE_PX, "wider instead");
    // Right to left: the column on the map's left
    const rtl = ReportSheet.layout({ width: 2000, height: 1500 }, { boxes: heading, legend: legend(4), rtl: true });
    assert.ok(rtl.boxes.legend.x < rtl.map.x);
    assert.equal(rtl.map.x + rtl.map.width + SHEET.MARGIN_PX, rtl.width);
});

/** A 2D context that keeps what is drawn. */
function recorder() {
    const calls = [];
    const ctx = {
        calls,
        measureText: (text) => ({ width: String(text).length * 9 }),
        createLinearGradient: (x0, y0, x1) => ({ x0, x1, addColorStop() {} }),
    };
    for (const name of ["save", "restore", "fillRect", "strokeRect", "fillText", "strokeText", "beginPath", "moveTo", "lineTo", "stroke", "setLineDash", "translate", "scale", "drawImage"]) ctx[name] = (...args) => calls.push([name, ...args, { fillStyle: ctx.fillStyle, textAlign: ctx.textAlign, font: ctx.font }]);
    return ctx;
}

test("the box drawn: its heading, each swatch before its name; right to left, mirrored", () => {
    const description = { sections: [{ title: "Rock", entries: [{ kind: "swatch", colour: "#c8b48a", label: "Granite" }, { kind: "symbol", glyph: "◆", colour: "#ffffff", label: "Ore" }] }] };
    const layout = box(description);
    const ltr = recorder();
    MapLegend.draw(ltr, layout, { x: 0, y: 0, width: layout.width, ink: "#2a2620" });
    assert.ok(ltr.calls.some((call) => call[0] === "fillText" && call[1] === "Legend"));
    const swatch = ltr.calls.find((call) => call[0] === "fillRect" && call.at(-1).fillStyle === "#c8b48a");
    const name = ltr.calls.find((call) => call[0] === "fillText" && call[1] === "Granite");
    assert.ok(swatch[1] < name[2], "the swatch before its name");
    assert.ok(ltr.calls.some((call) => call[0] === "strokeText" && call[1] === "◆"), "a symbol outlined in the ink, as the map draws it");
    const rtl = recorder();
    MapLegend.draw(rtl, layout, { x: 0, y: 0, width: layout.width, ink: "#2a2620", rtl: true });
    const rtlSwatch = rtl.calls.find((call) => call[0] === "fillRect" && call.at(-1).fillStyle === "#c8b48a");
    const rtlName = rtl.calls.find((call) => call[0] === "fillText" && call[1] === "Granite");
    assert.ok(rtlSwatch[1] > rtlName[2] - 1, "right to left, the swatch after its name");
    assert.equal(rtlName.at(-1).textAlign, "right");
});

test("a World map's report: the heading box (world, map, area and scale), then the legend of the area", () => {
    const report = new MapReport({ words: { heading: "Tutorial world", map: "Surface map", kmPerPx: 0.5, unit: "km" }, legend: { describe: (area) => ({ sections: [{ title: "Biomes", entries: swatches(area.width > 500 ? 6 : 2) }] }) } });
    const area = { x: 0, y: 0, width: 1000, height: 800 };
    const sheet = report.sheet({ width: 2000, height: 1600 }, area);
    assert.deepEqual(Object.keys(sheet.boxes), ["heading", "legend"]);
    assert.deepEqual(sheet.headingRows.map((row) => row.text), ["Tutorial world", "Surface map", "FILRODENSWMB.UI.ReportAreaLine"]);
    assert.equal(sheet.legend.columns[0].items.filter((item) => item.type === "entry").length, 6);
    const small = report.sheet({ width: 800, height: 600 }, { x: 0, y: 0, width: 400, height: 300 });
    assert.equal(small.legend.columns[0].items.filter((item) => item.type === "entry").length, 2, "only what the area shows");
    assert.equal(report.pixels(area, 2), sheet.width * sheet.height);
    const none = new MapReport({ words: { heading: "W", map: "Geology map", kmPerPx: 1, unit: "km" }, legend: { describe: () => ({ sections: [] }) } });
    assert.deepEqual(Object.keys(none.sheet({ width: 800, height: 600 }, area).boxes), ["heading"], "nothing with a key: no Legend box");
    assert.match(REPORT_STYLE.paper, /^#/);
});

test("what an area holds: exactly the kinds of the pixels inside it, through its blocks and its edges", () => {
    const map = { width: 70, height: 50 };
    // Stripes of kinds, one odd pixel, and water (null) in a corner
    const kindAt = (x, y) => (x === 33 && y === 21 ? "odd" : x < 5 && y < 5 ? null : `k${Math.floor(x / 10)}`);
    const index = new AreaKinds(map, kindAt);
    const brute = (area) => {
        const found = new Set();
        for (let y = area.y; y < area.y + area.height; y++) for (let x = area.x; x < area.x + area.width; x++) {
            const key = kindAt(x, y);
            if (key !== null) found.add(key);
        }
        return found;
    };
    for (const area of [
        { x: 0, y: 0, width: 70, height: 50 },
        { x: 3, y: 2, width: 40, height: 30 },
        { x: 33, y: 21, width: 1, height: 1 },
        { x: 34, y: 21, width: 20, height: 20 },
        { x: 0, y: 0, width: 5, height: 5 },
        { x: 18, y: 17, width: 33, height: 33 },
    ]) assert.deepEqual([...index.in(area)].sort(), [...brute(area)].sort(), JSON.stringify(area));
    const stepped = new AreaKinds(map, kindAt, { step: 4 });
    assert.ok(stepped.in({ x: 41, y: 41, width: 2, height: 2 }).size === 1, "an area narrower than the step reads one sample");
});

test("each map type registers its report's legend", () => {
    for (const type of ["surface", "geology", "underground", "aerial"]) assert.equal(typeof WORLD_DEFINITION.legendFor(type).open, "function");
    assert.notEqual(WORLD_DEFINITION.legendFor("aerial"), WORLD_DEFINITION.legendFor("surface"), "the Aerial map's its own: no sea biomes, Open sky (Layers 4c)");
    const base = { id: "t", label: "T", mapTypes: ["a"], stages: [{ id: "s", label: "S" }], tools: [] };
    assert.equal(defineStudio(base).legendFor("a"), null, "a map type left out has none");
    assert.throws(() => defineStudio({ ...base, legend: { b: { open() {} } } }), /map type/);
    assert.throws(() => defineStudio({ ...base, legend: { a: {} } }), /open/);
});

const { GEOLOGY_LEGEND } = await import("../../src/studios/world/app/MapLegends.js");
const { GeologyTypes } = await import("../../src/studios/world/layers/GeologyTypes.js");
const { UndergroundPaint } = await import("../../src/studios/world/layers/UndergroundPaint.js");

/** A 40 × 20 Geology map: its left half the first rock type, its right half the second, a strip of water. */
function geologyApp({ view = {}, filters = { all: true, gm: true, none: false } } = {}) {
    const [left, right] = GeologyTypes.current.rocks;
    const raster = new Uint8Array(40 * 20);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) raster[y * 40 + x] = y === 0 ? 0 : x < 20 ? left.code : right.code;
    const deposits = [
        { id: "d1", x: 5, y: 10, kind: "ore", richness: 0.9, made: "generated" },
        { id: "h1", x: 30, y: 10, kind: "gems", richness: 0.5, made: "hand" },
        { id: "h2", x: 32, y: 15, kind: "salt", richness: 0.5, made: "hand", visibility: "none" },
    ];
    return {
        mapWidth: 40,
        mapHeight: 20,
        geology: { made: { raster, deposits }, view: { rock: true, deposits: true, surface: false, ...view } },
        canvasEngine: { isDrawn: (visibility) => filters[visibility] },
        types: { left, right },
    };
}

test("the Geology map's legend: the rock types and the deposits drawn in the area, through Show and Visibility", () => {
    const app = geologyApp();
    const { left, right } = app.types;
    const opened = GEOLOGY_LEGEND.open(app);
    const whole = opened.describe({ x: 0, y: 0, width: 40, height: 20 });
    assert.deepEqual(whole.sections.map((section) => section.entries.map((entry) => entry.label)), [[left.name, right.name], [GeologyTypes.current.deposit("ore").name, GeologyTypes.current.deposit("gems").name]], "a hidden deposit's type is left out");
    const [ore, gems] = whole.sections[1].entries;
    assert.equal(ore.kind, "symbol");
    assert.equal(ore.glyph, GeologyTypes.current.deposit("ore").symbol);
    assert.equal(ore.colour, "#ffffff", "generated: white, as drawn");
    assert.equal(gems.colour, "#ffe08a", "placed by hand: gold, as drawn");
    const leftHalf = opened.describe({ x: 0, y: 0, width: 20, height: 20 });
    assert.deepEqual(leftHalf.sections.map((section) => section.entries.length), [1, 1], "only what the area shows");
    assert.deepEqual(GEOLOGY_LEGEND.open(geologyApp({ filters: { all: true, gm: true, none: true } })).describe({ x: 0, y: 0, width: 40, height: 20 }).sections[1].entries.length, 3, "Hidden shown: its deposit too");
    const noRock = GEOLOGY_LEGEND.open(geologyApp({ view: { rock: false } })).describe({ x: 0, y: 0, width: 40, height: 20 });
    assert.deepEqual(noRock.sections.map((section) => section.entries.length), [2], "rock not shown: no Rock section");
});

const { platform } = await import("../../src/platform/index.js");
const { UNDERGROUND_LEGEND } = await import("../../src/studios/world/app/MapLegends.js");
const { UndergroundFloor } = await import("../../src/studios/world/layers/UndergroundFloor.js");

/**
 * A 40 × 20 Underground map: a damp dry cavern on the left (Fungus forest), an underground sea on
 * the right deep enough to keep a shore inside its wall, rock between.
 */
function undergroundApp(view = {}) {
    const width = 40;
    const height = 20;
    const mask = new Int32Array(width * height).fill(-1);
    for (let y = 2; y < 18; y++) {
        for (let x = 2; x < 14; x++) mask[y * width + x] = 0;
        for (let x = 16; x < 20; x++) mask[y * width + x] = 2;
        for (let x = 22; x < 38; x++) mask[y * width + x] = 1;
    }
    // A dry cavern, a cavern part in the band's water (its dry floor fungus forest, its shore), a drowned one (Sub B2b1b)
    // Both dry floors painted Fungus forest (Sub B2b4; a cavern's floor otherwise varies across it)
    const record = (id, x0, x1) => ({ id, points: [x0, 2, x1, 2, x1, 18, x0, 18], heart: [(x0 + x1) / 2, 10] });
    const network = { nodes: [{ kind: "cavern", moisture: 0.8, record: record("c0_0", 2, 14) }, { kind: "sea", moisture: 0.8, water: { kind: "sea", source: "band", share: 0.6 }, record: record("c1_0", 22, 38) }, { kind: "drowned", water: { kind: "drowned", source: "band", share: 1.2 } }] };
    const ruled = UndergroundFloor.of({ mask, network, width, height });
    const floor = { ...ruled, base: ruled.classes, baseCaverns: ruled.caverns, classes: ruled.classes.slice(), caverns: ruled.caverns.slice() };
    const codes = UndergroundPaint.codes([{ biome: "fungusForest" }]);
    const paint = UndergroundPaint.blank(width, height);
    paint.floor.fill(1);
    UndergroundPaint.compose(floor, paint, UndergroundPaint.kindsOf(codes, floor.kinds), mask);
    return { mapWidth: width, mapHeight: height, undergroundShown: { floor: () => floor, view: { caverns: true, water: true, tunnels: true, ...view } } };
}

test("an Underground map's legend (Sub B2a2b2a): the floor's biomes and shores, then dark water (a drowned cavern among it since B2b1b), in the area and through Show; kinds of one colour one row (Sub B2b2)", () => {
    const { i18n } = platform;
    const whole = UNDERGROUND_LEGEND.open(undergroundApp()).describe({ x: 0, y: 0, width: 40, height: 20 });
    const labels = whole.sections.map((section) => [section.title, section.entries.map((entry) => entry.label)]);
    const name = (key) => i18n.localize(FILRODENSWMB.UNDERGROUND[key[0]][key[1]]?.label ?? key);
    const fungus = i18n.localize(FILRODENSWMB.UNDERGROUND.BIOMES.find((biome) => biome.key === "fungusForest").label);
    assert.deepEqual(labels, [
        [i18n.localize("FILRODENSWMB.UI.UndergroundFloorLegend"), [i18n.localize(FILRODENSWMB.UNDERGROUND.BIOMES.find((biome) => biome.key === "shore").label), fungus]],
        [i18n.localize("FILRODENSWMB.UI.UndergroundDarkWater"), [name(["WATER", "sea"]), name(["WATER", "drowned"])]],
    ]);
    assert.equal(whole.sections[0].entries[1].kind, "swatch");
    assert.equal(whole.sections[0].entries[1].colour, "#8f7bb8", "the built-in table's colour");
    const left = UNDERGROUND_LEGEND.open(undergroundApp()).describe({ x: 0, y: 0, width: 16, height: 20 });
    assert.deepEqual(left.sections.map((section) => section.entries.length), [1], "only what the area shows: the dry cavern");
    const noCaverns = UNDERGROUND_LEGEND.open(undergroundApp({ caverns: false })).describe({ x: 0, y: 0, width: 40, height: 20 });
    assert.deepEqual(noCaverns.sections.map((section) => section.entries.map((entry) => entry.label)), [[name(["WATER", "sea"]), name(["WATER", "drowned"])]], "Caverns off: no floor, its shores with it");
    const noWater = UNDERGROUND_LEGEND.open(undergroundApp({ water: false })).describe({ x: 0, y: 0, width: 40, height: 20 });
    assert.deepEqual(noWater.sections.map((section) => section.entries.length), [2], "Dark water off: only the floor and its shore");
    assert.deepEqual(UNDERGROUND_LEGEND.open({ mapWidth: 4, mapHeight: 4, undergroundShown: null }).describe({ x: 0, y: 0, width: 4, height: 4 }), { sections: [] }, "no Underground map in view, no legend");
});
