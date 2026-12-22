// A settlement map's levels in its export and report (L-under c): the parts the export dialogue
// lists (ticked, never none, each file named by its part, several in one zip), the Town view as the
// union of the levels' own, the report's sections and its block with no households, and the
// **Setting** rows by the place each input is (never by the map type).
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform } = await import("../../src/platform/index.js");
installPlatform({ i18n: { localize: (key) => key, format: (key, data) => `${key}${data ? JSON.stringify(data) : ""}`, lang: "en" } });
const { ExportParts } = await import("../../src/kernel/export/ExportParts.js");
const { unzipSync, strFromU8, strToU8 } = await import("../../vendor/fflate/fflate.js");
const { LocalExport } = await import("../../src/studios/local/app/LocalExport.js");
const { Report } = await import("../../src/studios/local/app/Report.js");
const { SettingRows } = await import("../../src/studios/local/app/SettingRows.js");
const { FILRODENSWMB } = await import("../../src/config.js");

test("the parts ticked keep their order, and the last one ticked stays ticked", () => {
    const parts = [{ id: "0" }, { id: "1" }, { id: "2" }];
    let on = new Set(["0", "1", "2"]);
    on = ExportParts.toggle(on, "1", false);
    assert.deepEqual(ExportParts.ticked(parts, on), ["0", "2"]);
    on = ExportParts.toggle(on, "0", false);
    on = ExportParts.toggle(on, "2", false);
    assert.deepEqual(ExportParts.ticked(parts, on), ["2"], "never none");
    on = ExportParts.toggle(on, "0", true);
    assert.deepEqual(ExportParts.ticked(parts, on), ["0", "2"]);
    assert.deepEqual(ExportParts.ticked(null, on), []);
});

test("each part's file is named by its part; several go into one zip, a name met twice numbered", () => {
    assert.equal(ExportParts.fileName("fwmb_hollowdeep_town-view_1x", " Upper hall ", "png"), "fwmb_hollowdeep_town-view_1x - Upper hall.png");
    assert.equal(ExportParts.fileName("map", 'A/B: "C"', "png"), "map - A_B_ _C_.png", "no character a file name can't hold");
    const zip = ExportParts.zip([
        { name: "town - Entrance.png", bytes: strToU8("entrance") },
        { name: "town - Hall.png", bytes: strToU8("hall") },
        { name: "town - Hall.png", bytes: strToU8("hall again") },
    ]);
    const files = unzipSync(zip);
    assert.deepEqual(Object.keys(files), ["town - Entrance.png", "town - Hall.png", "town - Hall (2).png"]);
    assert.equal(strFromU8(files["town - Hall (2).png"]), "hall again");
    // The same files make the same zip (its times fixed)
    assert.deepEqual(ExportParts.zip([{ name: "a.png", bytes: strToU8("a") }]), ExportParts.zip([{ name: "a.png", bytes: strToU8("a") }]));
});

test("the Town view of a place with levels is the union of the levels' own", () => {
    assert.deepEqual(LocalExport.union([[-300, -200, 300, 200], [-100, -400, 500, 100]]), [-300, -400, 500, 200]);
    assert.deepEqual(LocalExport.union([[-1, -2, 3, 4]]), [-1, -2, 3, 4]);
});

const measure = (font) => (text) => String(text).length * parseFloat(/(\d+)px/.exec(font)[1]) * 0.5;
const titles = { totals: "Totals", cultures: "Cultures", trades: "Trades", supply: "Supply" };

test("the report's sections: the levels before, the current one bold; a level with no households says so", () => {
    const levels = { title: "Levels", rows: [{ label: "Entrance", value: "400" }, { label: "Mine", value: "None", current: true }] };
    const ways = { title: "Ways up and down", rows: [{ label: "Stairs up", value: "2" }] };
    const rows = Report.blockRows({ heading: "Hollowdeep", sub: "Mine · Cavern town", panel: null, titles, none: "No one lives in the mine.", before: [levels], after: [ways, { title: "Empty", rows: [] }], foot: "Seed abc" }, "serif", measure);
    assert.deepEqual(
        rows.map((row) => row.kind),
        ["heading", "text", "title", "pair", "pair", "title", "text", "title", "pair", "rule", "text"],
        "the levels, the totals' none line, the ways; a section with nothing left out",
    );
    assert.match(rows[3].font, /^\d+px/);
    assert.match(rows[4].font, /^bold /, "the level shown in bold");
    assert.equal(rows[6].text, "No one lives in the mine.");
});

const tools = { localize: (key) => key, format: (key, data) => `${key}${JSON.stringify(data)}`, height: (m) => `${m} m` };
const ids = (rows) => rows.map((row) => row.id);

test("a town's Setting: its land, height, climate, water and roads", () => {
    const rows = SettingRows.of({ biome: "temperateForest", relief: { lie: "valley", heightM: 120 }, climate: { temperature: 0.5, moisture: 0.62 }, river: { from: 0, to: 180 }, roads: [{ bearing: 90 }, { bearing: 92 }] }, tools);
    assert.deepEqual(ids(rows), ["land", "height", "climate", "water", "roads"]);
    assert.equal(rows[0].value, "FILRODENSWMB.BIOMES.temperateForest, FILRODENSWMB.UI.FromPinLie.valley");
    assert.equal(rows[2].value, 'FILRODENSWMB.UI.SettingClimate{"temperature":"50%","moisture":"62%"}');
    assert.equal(rows[4].value, 'FILRODENSWMB.UI.FromPinRoads{"count":2,"ways":"E"}');
    assert.equal(rows[0].label, "FILRODENSWMB.UI.Setting.land");
});

test("an island town's Setting: its height above the cloud, open sky and air lanes, no land or roads", () => {
    const rows = SettingRows.of({ biome: "grassland", relief: { heightM: 900 }, climate: { temperature: 0.3, moisture: 0.4 }, shore: { body: "sky", side: 270 }, waterRoutes: [{ bearing: 0 }] }, tools);
    assert.deepEqual(ids(rows), ["height", "climate", "openSky", "airLanes"]);
    assert.match(rows[0].value, /SettingHeightSky/);
    assert.equal(rows[2].value, 'FILRODENSWMB.UI.SettingOpenSky{"side":"W"}');
    // Its ways down (Layers 2.5c), after Open sky
    const sky = { shore: { body: "sky", side: 270 }, waterRoutes: [] };
    const ways = SettingRows.of({ ...sky, waysDown: [{ kind: "skyAnchor", bearing: 45, km: 2.4, name: "Ambergarde" }, { kind: "landing", bearing: 0, km: 0.2 }] }, tools);
    assert.deepEqual(ids(ways), ["openSky", "waysDown", "airLanes"]);
    assert.equal(ways[1].value, `FILRODENSWMB.UI.FromPinWayDownTo${JSON.stringify({ way: 'FILRODENSWMB.UI.FromPinWayDown{"kind":"FILRODENSWMB.UI.LinkKindSkyAnchor","distance":"2400 m","side":"NE"}', name: "Ambergarde" })}; FILRODENSWMB.UI.FromPinWayDownHere{"kind":"FILRODENSWMB.UI.LinkKindLanding"}`);
    assert.equal(SettingRows.of({ ...sky, waysDown: [] }, tools)[1].value, "FILRODENSWMB.UI.FromPinNoWaysDown");
});

test("a place below's Setting: depth, ground, dark water only in a cavern, ways out, the surface above", () => {
    const cavern = SettingRows.of({ kind: "underground", rockM: 400, cavern: { water: null }, tunnels: [{ bearing: 90 }], gateBearing: 180, surface: { biome: "hills", lie: "ridge" } }, tools);
    assert.deepEqual(ids(cavern), ["depth", "ground", "darkWater", "waysOut", "surfaceAbove"]);
    assert.equal(cavern[3].value, 'FILRODENSWMB.UI.FromPinTunnels{"count":1,"ways":"E"}; FILRODENSWMB.UI.FromPinGate{"side":"S"}');
    const rock = SettingRows.of({ kind: "underground", rockM: 40, cavern: null, tunnels: [] }, tools);
    assert.deepEqual(ids(rock), ["depth", "ground", "waysOut"], "case B: no cavern, so no dark water");
    assert.equal(rock[2].value, "FILRODENSWMB.UI.FromPinNoTunnels");
    // Its band's heat (Layers 2.5c), after Depth; none for case B
    const heat = (value) => SettingRows.of({ kind: "underground", rockM: 400, cavern: { water: null }, heat: value }, tools);
    assert.deepEqual(ids(heat(0.5625)), ["depth", "heat", "ground", "darkWater", "waysOut"]);
    assert.deepEqual([0.51, 0.5625, 0.9].map((value) => heat(value)[1].value), ["Mild", "Warm", "Hot"].map((word, k) => `FILRODENSWMB.UI.SettingHeat{"warmth":"FILRODENSWMB.UI.Warmth${word}","temperature":"${["51%", "56%", "90%"][k]}"}`));
});

test("a long value in the report's sections runs on under itself, clear of its label (Layers 2.5c)", () => {
    const measure = () => (text) => text.length * 10;
    const value = Array.from({ length: 6 }, (_, k) => `Sky anchor, ${k},300 m to the NE`).join("; ");
    const rows = Report.blockRows({ heading: "Aloft", sub: "Town", panel: null, titles: { totals: "Totals" }, after: [{ title: "Setting", rows: [{ label: "Ways down", value }, { label: "Air lanes", value: "None" }] }], foot: "Seed" }, "serif", measure).filter((row) => row.kind === "pair");
    assert.ok(rows.length > 2);
    assert.deepEqual([rows[0].cells[0][0], rows[1].cells[0][0], rows.at(-1).cells[0]], ["Ways down", "", ["Air lanes", "None"]]);
    assert.equal(rows.slice(0, -1).map((row) => row.cells[0][1]).join(" "), value, "every word kept");
    const longest = Math.max(...rows.map((row) => measure()(row.cells[0][1])));
    assert.ok(longest + measure()("Ways down") < FILRODENSWMB.LOCAL.EXPORT.REPORT.SIDE_PX, `${longest} px`);
});

test("a mine's Miners (Layers 2.5c): how many and where they live; none with no mine, or a count not known", () => {
    const miners = (input, extra = {}) => SettingRows.miners(input, { ...tools, count: (n) => String(n), name: "Karak Dum", ...extra })?.value ?? null;
    assert.equal(miners({ kind: "underground", mine: { stopes: 10, miners: 120 } }), 'FILRODENSWMB.UI.MinersPlace{"count":"120","name":"Karak Dum"}');
    assert.match(miners({ kind: "miningTown", town: {}, mine: { stopes: 2, miners: 24 } }), /MinersPlace/);
    assert.match(miners({ kind: "mine", miners: 36 }), /MinersCountry\{"count":"36"/);
    assert.match(miners({ kind: "mine", miners: 36, heat: 0.56 }), /MinersCaverns/, "a mine below");
    assert.equal(miners({ kind: "mine" }), null, "placed by hand: no run counted them");
    assert.match(miners({ kind: "mine" }, { drawn: 48 }), /"count":"48"/, "but its workings, once drawn, do");
    assert.equal(miners({ kind: "underground", mine: null }, { drawn: 48 }), null);
    assert.equal(miners({ biome: "hills" }), null);
});

test("a mine's Setting: its way in; a mining town's, its town's; nothing for no input", () => {
    assert.deepEqual(SettingRows.of({ kind: "mine", adit: { bearing: 0 } }, tools).map((row) => row.value), ["FILRODENSWMB.UI.FromPinMineAdit"]);
    assert.deepEqual(SettingRows.of({ kind: "mine", adit: null }, tools).map((row) => row.value), ["FILRODENSWMB.UI.FromPinMineShafts"]);
    assert.deepEqual(ids(SettingRows.of({ kind: "miningTown", town: { biome: "hills", roads: [] } }, tools)), ["land", "water", "roads"]);
    assert.deepEqual(SettingRows.of(null, tools), []);
});
