// The one world table (FA5b; FA1 9.2, the visual audit's 1.17 to 1.21 and 4.23; Ken's answer 3 in
// the FA5 plan): every world page's table described by WorldTable and WorldTables and drawn by one
// partial; the world's own entries first, then the rest, by name; a header row for each group with
// its count and its add, drawn even while the group is empty; row actions always shown, a slot
// keeping a missing one's place; the user's own order kept where the user orders (Ages); Cultures by name.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const window = new Window({ url: "http://localhost/" });
for (const name of Object.getOwnPropertyNames(window)) {
    if (/^[A-Z]/.test(name) && !(name in globalThis)) globalThis[name] = window[name];
}
Object.assign(globalThis, { window, document: window.document });
const document = window.document;

const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const i18n = { localize: (key) => String(key).replace("FILRODENSWMB.UI.", ""), format: (key, data) => `${key.replace("FILRODENSWMB.UI.", "")} ${Object.values(data).join(",")}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
await templates.load(["world/parts/world-table.hbs", "world/parts/style-preview.hbs"]);
installPlatform({ i18n, templates, notify: { info: () => {}, warn: () => {}, error: () => {} }, utils: { ...platform.utils } });

const { WorldTable } = await import("../../src/studios/world/app/WorldTable.js");
const { WorldTables } = await import("../../src/studios/world/app/WorldTables.js");

const render = async (table) => {
    const box = document.createElement("div");
    box.innerHTML = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/parts/world-table.hbs", { table });
    return box;
};
const biome = (name, custom, extra = {}) => ({ name, isCustom: custom, id: custom ? name : undefined, key: custom ? undefined : name.toUpperCase(), hex: "#102030", kind: custom ? "Custom" : "Built-in", where: "Land", numbers: ["1", "2", "3", "4"], ...extra });
const biomes = (rows) => ({ rows, properties: [1, 2, 3, 4].map((n) => ({ label: `P${n}`, hint: null })) });

test("the order: the world's own first, then the rest, each by name as a reader sorts it", () => {
    const rows = [{ name: "Zeta", own: false }, { name: "map 10", own: true }, { name: "Alpha", own: false }, { name: "map 9", own: true }, { name: "éclair", own: true }];
    const { own, rest } = WorldTable.ownFirst(rows, (row) => row.own);
    assert.deepEqual(own.map((row) => row.name), ["éclair", "map 9", "map 10"], "accents aside, numbers by value");
    assert.deepEqual(rest.map((row) => row.name), ["Alpha", "Zeta"]);
});

test("a grouped table: a header row for each group, with its count and its add; the world's own group drawn while empty", async () => {
    const table = WorldTables.surfaceBiomes(biomes([biome("Tundra", false), biome("Grassland", false)]));
    assert.equal(table.grouped, true);
    assert.deepEqual(table.groups.map((group) => [group.title, group.count]), [["FILRODENSWMB.UI.WorldTableOwnBiomes", 0], ["FILRODENSWMB.UI.BiomeKindBuiltIn", 2]]);
    const box = await render(table);
    const heads = [...box.querySelectorAll("tr.fwmb-table-group")];
    assert.equal(heads.length, 2, "both headers, though the world has none of its own yet");
    assert.ok(heads[0].querySelector('.fwmb-table-add[data-action="addCustomBiome"]'), "the add at the own group's header");
    assert.equal(heads[1].querySelector(".fwmb-table-add"), null);
    assert.equal(heads[0].querySelector(".fwmb-badge--count").textContent, "0");
    assert.equal(box.querySelector("tr.fwmb-table-empty td").textContent.trim(), "WorldTableNoneOwn", "an empty group says so");
    assert.deepEqual([...box.querySelectorAll("tr[data-list-item] b")].map((b) => b.textContent), ["Grassland", "Tundra"], "by name");
});

test("row actions are always drawn; a delete is the row delete; a row without one keeps its place", async () => {
    const table = WorldTables.surfaceBiomes(biomes([biome("Witchwood", true), biome("Grassland", false)]));
    const box = await render(table);
    const [own, builtIn] = [...box.querySelectorAll("tr[data-list-item]")];
    assert.ok(own.querySelector('button.fwmb-btn--row-delete[data-action="deleteCustomBiome"]'));
    assert.match(own.querySelector(".fwmb-btn--row-delete").getAttribute("aria-label"), /Witchwood/, "the delete names its entry");
    assert.equal(builtIn.querySelectorAll("button").length, 0);
    assert.equal(builtIn.querySelectorAll(".fwmb-slot").length, 1, "a slot where the built-in has no delete");
    assert.equal(box.querySelectorAll("th.fwmb-table-actions").length, 1, "one actions column");
});

test("Biomes' two tables share their widths and numbers (B3b); a custom biome taking another's spans the numbers", async () => {
    const table = WorldTables.surfaceBiomes(biomes([biome("Moor", true, { numbers: undefined, behaves: "Behaves like taiga" })]));
    const under = WorldTables.undergroundBiomes({ ...biomes([biome("Fungus", false), biome("Glow", true, { numbers: undefined, behaves: "Behaves like “Fungus”" })]), full: false });
    assert.deepEqual([table.widths, under.widths], ["biomes", "biomes"]);
    assert.deepEqual([table.columns.length, under.columns.length], [7, 7], "the same columns, the four numbers the runs read last");
    const below = await render(under);
    assert.equal(below.querySelector('tr[data-list-item] td[colspan="4"]').textContent.trim(), "Behaves like “Fungus”");
    const box = await render(table);
    assert.ok(box.querySelector("table.fwmb-world-table--biomes colgroup col.fwmb-col--name"));
    assert.equal(box.querySelector('tr[data-list-item] td[colspan="4"]').textContent.trim(), "Behaves like taiga");
});

test("Rocks and deposits: one table, a group each, each adding at its header and off when full", async () => {
    const types = {
        rocks: [{ key: "granite", name: "Granite", hex: "#888888", kind: "Built-in", reads: "", made: "", custom: false }, { key: "c1", name: "Bluestone", hex: "#3344aa", kind: "Custom", reads: "", made: "", custom: true }],
        deposits: [{ key: "ore", name: "Ore", symbol: "◆", hex: "#aa7733", kind: "Built-in", reads: "", made: "", custom: false }],
        full: { rocks: true, deposits: false },
    };
    const table = WorldTables.geology(types);
    assert.deepEqual(table.groups.map((group) => [group.title, group.count, group.add.action, !!group.add.disabled]), [
        ["FILRODENSWMB.UI.GeologyRockTypes", 2, "addRockType", true],
        ["FILRODENSWMB.UI.GeologyDepositTypes", 1, "addDepositType", false],
    ]);
    assert.deepEqual(table.groups[0].rows.map((row) => row.data.key), ["c1", "granite"], "the world's own first");
    const box = await render(table);
    assert.equal(box.querySelector('[data-action="addRockType"]').getAttribute("aria-disabled"), "true");
    assert.equal(box.querySelector('[data-action="addRockType"]').dataset.tooltip, "GeologyTypesFull");
});

test("a table the user orders keeps its order and has no group header; its count and add are the section's", async () => {
    const ages = WorldTables.ages({ rows: [{ id: "b", label: "Second", era: "", strife: "", events: "", index: 1, canUp: true, canDown: false, canRemove: true }, { id: "a", label: "First", era: "", strife: "", events: "", index: 0, canUp: false, canDown: true, canRemove: true }] });
    assert.equal(ages.grouped, false);
    const box = await render(ages);
    assert.equal(box.querySelector("tr.fwmb-table-group"), null);
    assert.deepEqual([...box.querySelectorAll("tr[data-list-item] b")].map((b) => b.textContent), ["Second", "First"], "as given");
    assert.equal(box.querySelector('tr[data-list-item] [data-action="moveAgeDown"]').disabled, true, "an arrow it can't use is off, not gone");
});

test("Cultures: by name with no group header (Ken, 2026-12-13), a new culture's naming row first", async () => {
    const row = (id, name) => ({ id, name, color: "#808080", names: "Nordic", dwelling: "x", mining: "y" });
    const table = WorldTables.cultures({ rows: [row("w", "Woodfolk"), { naming: true, value: "", label: "x" }, row("a", "Ashfolk")] });
    assert.equal(table.grouped, false);
    const box = await render(table);
    assert.deepEqual([...box.querySelectorAll("tr[data-list-item] b")].map((b) => b.textContent), ["Ashfolk", "Woodfolk"]);
    assert.ok(box.querySelector("tbody > tr").classList.contains("fwmb-table-naming"), "the naming row at the top");
});

test("Styles and icons: a group a kind, a new style's naming row under its header, the reserved last without Delete", async () => {
    const lists = [{ type: "Pin", title: "FILRODENSWMB.UI.PinStyles", add: "FILRODENSWMB.UI.AddPinStyle", count: 3, empty: false, rows: [{ naming: true, value: "", label: "FILRODENSWMB.UI.NewStyleName" }, { id: "p2", name: "Mine", usageCount: 1 }], reserved: [{ id: "p1", name: "Capital", usageCount: 2, reserved: "Used for capitals" }] }];
    const table = WorldTables.styles(lists);
    const box = await render(table);
    const body = box.querySelector('tbody[data-style-list="Pin"]');
    const rows = [...body.querySelectorAll("tr")];
    assert.deepEqual(rows.map((row) => row.className.split(" ")[0] || "entry"), ["fwmb-table-group", "fwmb-table-naming", "entry", "fwmb-is-reserved"]);
    assert.equal(rows[3].querySelector('[data-action="deleteStyle"]'), null);
    assert.ok(rows[2].querySelector('[data-action="deleteStyle"]'));
    assert.ok(rows[0].querySelector('.fwmb-table-add[data-action="addStyle"][data-style-type="Pin"]'));
});

test("the custom pin icons: one group by name, its add at its header, and a note while there are none", async () => {
    const none = await render(WorldTables.pinIcons([]));
    assert.equal(none.querySelector("tr.fwmb-table-empty td").textContent.trim(), "NoCustomPinIcons");
    assert.ok(none.querySelector('tr.fwmb-table-group [data-action="addCustomPinIcon"]'));
    const some = await render(WorldTables.pinIcons([{ id: "2", name: "Tower", path: "t.svg" }, { id: "1", name: "Anchor", path: "a.svg" }]));
    assert.deepEqual([...some.querySelectorAll("tr[data-list-item]")].map((row) => row.dataset.id), ["1", "2"]);
});
