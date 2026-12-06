// The world's underground biome table (Sub B2b2; see UndergroundBiomes; Ken, 2026-12-05: three axes
// as the surface's rules, Depth, Wetness and Floor height, and where a biome lies, dry floor or
// shore): the world's own first, in the order added, then the built-in rows with the world's
// colours; the first that lies there and whose rule holds the point takes it; a biome with no rules
// is never placed; a point no row holds takes Bare floor. Then the world setting's rules: what a
// file may hold of it (see MapRules), so a bad or hostile file cannot reach the floor.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, worldLocks: undefined, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { UNDERGROUND_AXES, UNDERGROUND_WHERE, UndergroundBiomes } = await import("../../src/studios/world/layers/UndergroundBiomes.js");
const { RULES, clean, cleanContext, typed } = await import("../../src/studios/world/data/MapRules.js");

const at = (values) => ({ where: "floor", beside: null, depth: 0.5, wetness: 0.5, height: 0.5, ...values });
const keyAt = (table, values) => table[UndergroundBiomes.pick(UndergroundBiomes.compile(table), at(values))].key;
const ANY = [[0, 1, true, true]];

test("the axes and places as the editor shows them; twelve built-in rows (one Shore for both waters since 2026-12-06), Bare floor last as the fallback", () => {
    assert.deepEqual(UNDERGROUND_AXES, ["depth", "wetness", "height"]);
    assert.deepEqual(UNDERGROUND_WHERE, ["floor", "shore"]);
    const builtIn = FILRODENSWMB.UNDERGROUND.BIOMES;
    assert.equal(builtIn.length, 12);
    assert.equal(builtIn.at(-1).key, FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME);
    for (const row of builtIn) {
        assert.match(row.colour, /^#[0-9a-f]{6}$/, row.key);
        assert.ok(UNDERGROUND_WHERE.includes(row.where), row.key);
        for (const rule of row.rules) for (const axis of Object.keys(rule)) assert.ok(UNDERGROUND_AXES.includes(axis), `${row.key}: ${axis}`);
    }
    assert.equal(FILRODENSWMB.UNDERGROUND.WATER.lake.colour, FILRODENSWMB.UNDERGROUND.WATER.sea.colour, "a dark lake and the sea one colour (Ken)");
});

test("the table: the world's own first, keyed u<id>, then the built-in rows with the world's colours", () => {
    const table = UndergroundBiomes.table({ custom: [{ id: 3, name: "Bone field", color: [200, 190, 170], where: "floor", rules: [{ depth: [[0.6, 1, false, true]] }] }], colors: { scree: [1, 2, 3] } });
    assert.equal(table.length, 13);
    assert.deepEqual([table[0].key, table[0].name, table[0].colour, table[0].custom], ["u3", "Bone field", "#c8beaa", true]);
    assert.equal(table.find((row) => row.key === "scree").colour, "#010203");
    assert.equal(UndergroundBiomes.idOf("u3"), 3);
    assert.equal(UndergroundBiomes.idOf("scree"), null);
    // A colour that is not one is not taken
    assert.equal(UndergroundBiomes.table({ colors: { scree: "red" } }).find((row) => row.key === "scree").colour, FILRODENSWMB.UNDERGROUND.BIOMES.find((row) => row.key === "scree").colour);
});

test("the first row that lies there and whose rule holds the point takes it; the world's own before the built-in", () => {
    const built = UndergroundBiomes.table();
    const custom = UndergroundBiomes.table({ custom: [{ id: 1, name: "Deep", color: [9, 9, 9], where: "floor", rules: [{ depth: [[0.6, 1, false, true]] }] }] });
    for (const values of [{ depth: 0.05 }, { depth: 0.5, wetness: 0.9 }, { depth: 0.9, wetness: 0.1, height: 0.9 }]) {
        const key = keyAt(built, values);
        assert.ok(FILRODENSWMB.UNDERGROUND.BIOMES.some((row) => row.key === key && row.where === "floor"), `${JSON.stringify(values)}: ${key}`);
    }
    assert.equal(keyAt(custom, { depth: 0.8 }), "u1", "deep enough for the world's own");
    assert.notEqual(keyAt(custom, { depth: 0.3 }), "u1", "too shallow");
    // Hot springs lies only beside a dark lake, deep enough; the one Shore beside either water
    const shoreKey = (beside, depth) => keyAt(built, { where: "shore", beside, depth });
    assert.deepEqual([shoreKey("lake", 0.8), shoreKey("sea", 0.8), shoreKey("lake", 0.1), shoreKey("sea", 0.1)], ["hotSprings", "shore", "shore", "shore"]);
});

test("a rule's axis left out holds every value; ranges on an axis are any one of them; open ends hold past them", () => {
    const table = UndergroundBiomes.table({ custom: [{ id: 2, name: "Bands", color: [1, 1, 1], where: "floor", rules: [{ wetness: [[0, 0.1, true, false], [0.9, 1, false, true]] }] }] });
    assert.equal(keyAt(table, { wetness: 0.05, depth: 0.9 }), "u2");
    assert.equal(keyAt(table, { wetness: 0.95, height: 0 }), "u2");
    assert.notEqual(keyAt(table, { wetness: 0.5 }), "u2");
    assert.ok(UndergroundBiomes.holds([0.2, 0.4, true, false], -5));
    assert.ok(!UndergroundBiomes.holds([0.2, 0.4, false, false], 0.5));
});

test("a biome with no rules is never placed; a point no row holds takes the fallback", () => {
    const table = UndergroundBiomes.table({ custom: [{ id: 4, name: "Chosen only", color: [5, 5, 5], where: "floor", rules: [] }] });
    for (const depth of [0, 0.5, 1]) assert.notEqual(keyAt(table, { depth }), "u4");
    const none = [{ key: "a", where: "floor", rules: [{ depth: [[2, 3, false, false]] }] }, { key: FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME, where: "shore", rules: [{ depth: ANY }] }];
    assert.equal(keyAt(none, {}), FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME);
});

test("what a file may hold: the world's own biomes' ids, names, colours, places and ranges checked; unknown built-in keys dropped", () => {
    const payload = {
        undergroundBiomes: [
            { id: 1, name: "Fine", color: [1, 2, 3], where: "shore", rules: [{ depth: [[0.1, 0.5, false, false]], wetness: [], height: [[0, 1, true, true]] }] },
            { id: 9999, name: "Too far", color: [1, 2, 3], where: "floor", rules: [] },
            { id: 2, name: "<img src=x onerror=alert(1)>", color: [300, -1, "x"], where: "ceiling", rules: [{ depth: [["a", 2]] }], __proto__: { polluted: true } },
        ],
        undergroundBiomeColors: { scree: [10, 20, 30], notABiome: [1, 1, 1], ["__proto__"]: [1, 1, 1] },
    };
    const context = cleanContext(() => "x");
    const out = {
        undergroundBiomes: clean(payload.undergroundBiomes, RULES.map.fields.undergroundBiomes, context),
        undergroundBiomeColors: clean(payload.undergroundBiomeColors, RULES.map.fields.undergroundBiomeColors, context),
    };
    const biomes = out.undergroundBiomes ?? [];
    const fine = biomes.find((biome) => biome.id === 1);
    assert.deepEqual(fine && { name: fine.name, color: fine.color, where: fine.where }, { name: "Fine", color: [1, 2, 3], where: "shore" });
    assert.ok(!biomes.some((biome) => biome.id === 9999), "an id past the most a world holds is dropped");
    for (const biome of biomes) {
        assert.ok(UNDERGROUND_WHERE.includes(biome.where ?? "floor"));
        if (biome.color) assert.ok(biome.color.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
    }
    assert.deepEqual(Object.keys(out.undergroundBiomeColors ?? {}), ["scree"]);
    assert.equal({}.polluted, undefined);
    // The inspector's fields as a file's
    assert.deepEqual(typed("undergroundBiome", { where: "ceiling" }, { where: "floor" }).where, "floor");
});

test("World › Biomes' Underground group: a row a biome in the order tried, its rules in short; the world's own added, changed and deleted as new lists", async () => {
    const { UndergroundBiomeEditor } = await import("../../src/studios/world/app/UndergroundBiomeEditor.js");
    const app = { uiState: { undergroundBiomes: [{ id: 1, name: "Bone field", color: [200, 190, 170], where: "floor", rules: [{ depth: [[0.6, 1, false, true]], wetness: [[0, 1, true, true]] }] }], undergroundBiomeColors: {} }, root: null, view: null, markDirty() {}, undergroundChanged() {} };
    const table = UndergroundBiomeEditor.table(app);
    assert.equal(table.rows.length, 13);
    assert.deepEqual([table.rows[0].name, table.rows[0].isCustom, table.rows[0].hasRules], ["Bone field", true, true]);
    assert.ok(table.rows.slice(1).every((row) => !row.hasRules), "the mark is for the world's own, as the surface table's");
    assert.deepEqual(UndergroundBiomeEditor.rulesText([{ depth: [[0.6, 1, false, true]], wetness: [[0, 1, true, true]] }]), ["FILRODENSWMB.UI.UndergroundAxisDepth 0.6–1"], "an axis over its whole range is left out");
    assert.equal(table.rows.at(-1).key, FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME);
    assert.deepEqual(UndergroundBiomeEditor.rulesText([]), ["FILRODENSWMB.UI.UndergroundRulesNone"]);
    assert.deepEqual(UndergroundBiomeEditor.rulesText([{}]), ["FILRODENSWMB.UI.UndergroundRulesAnywhere"]);
    // Hot springs names its water; the one Shore lies beside either (Ken, 2026-12-06)
    const shores = FILRODENSWMB.UNDERGROUND.BIOMES.filter((row) => row.where === "shore");
    assert.deepEqual(shores.map((row) => [row.key, UndergroundBiomeEditor.whereText(row)]), [["hotSprings", "FILRODENSWMB.UI.UndergroundWhereLakeShore"], ["shore", "FILRODENSWMB.UI.UndergroundWhereShore"]]);
    // Added: the next free id, a new list (so the map reads its floor again)
    const before = app.uiState.undergroundBiomes;
    await UndergroundBiomeEditor.add(app);
    assert.notEqual(app.uiState.undergroundBiomes, before);
    assert.deepEqual(app.uiState.undergroundBiomes.map((biome) => biome.id), [1, 2]);
    assert.equal(table.full, false);
});
