// The world's rock and deposit types (GeologyTypes, GeologyKeys): custom types' keys and codes,
// the types made from a world's settings (made again only when a list is replaced), custom rock
// painted and read through Behaves like, a deleted custom rock type's ground showing the generated
// rock, a deleted deposit type's placed deposits left out and dropped at the next save, the file's
// and the settings' rules, and World › Rocks and deposits' editor adding, changing and deleting
// types. On a stand-in studio, the jobs on the main thread.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

let next = 0;
let answer = "delete";
const asked = [];
installPlatform({
    ...platform,
    store: createWebStore(new MemoryRecords()),
    utils: { ...platform.utils, randomID: () => `r${++next}` },
    i18n: { localize: (key) => key, format: (key, values) => `${key}${JSON.stringify(values ?? {})}`, lang: "en" },
    templates: { render: async () => "<p>page</p>" },
    dialogs: {
        choose: async (options) => {
            asked.push(options);
            return answer;
        },
    },
});

const { GeologyMap } = await import("../../src/studios/world/layers/GeologyMap.js");
const { GeologyKeys, CUSTOM_ROCK } = await import("../../src/studios/world/layers/GeologyKeys.js");
const { GeologyTypes, depositSymbolPx, DEPOSIT_SYMBOL_PX } = await import("../../src/studios/world/layers/GeologyTypes.js");
const { Geology, ROCK, GEOLOGY } = await import("../../src/studios/world/layers/Geology.js");
const { GeologyFile } = await import("../../src/studios/world/layers/GeologyFile.js");
const { DepositEdits } = await import("../../src/studios/world/layers/DepositEdits.js");
const { DepositText } = await import("../../src/studios/world/layers/DepositText.js");
const { RockStrokes } = await import("../../src/studios/world/layers/RockStrokes.js");
const { WorldSettings } = await import("../../src/studios/world/data/WorldSettings.js");
const { typed, clean, RULES } = await import("../../src/studios/world/data/MapRules.js");
const { GeologyTypeEditor } = await import("../../src/studios/world/app/GeologyTypeEditor.js");
const { Inspector } = await import("../../src/studios/world/app/Inspector.js");

// The inspector is the shell's (its overlay and templates); here only what it is asked to open is kept
const opened = [];
Inspector.open = async (_app, kind, ref) => {
    opened.push([kind.id, ref.key]);
    return true;
};

const SIZE = 96;
const MARBLE = { id: 17, name: "Marble", color: [217, 210, 196], behavesLike: "metamorphic" };
const SILVER = { id: 1, name: "Silver lode", symbol: "circle", color: [207, 214, 221], behavesLike: "ore" };

/** A stand-in studio with a small surface: sea in the west, land rising to mountains in the east; its types its uiState's. */
function studio() {
    const count = SIZE * SIZE;
    const elevation = Float32Array.from({ length: count }, (_, i) => 0.2 + ((i % SIZE) / SIZE) * 0.75);
    const app = {
        surfaceMade: true,
        processingTasks: 0,
        world: null,
        mapWidth: SIZE,
        mapHeight: SIZE,
        uiState: { seaLevel: 0.35, latTop: 60, latBottom: -60, mapSeed: "TEST", world: null, customRocks: [MARBLE], customDeposits: [SILVER], nextCustomRockId: 18, nextCustomDepositId: 2, geologyColors: {} },
        currentElevationData: elevation,
        bufferWaterMask: Float32Array.from(elevation, (value) => (value < 0.35 ? 1 : 0)),
        bufferRiverMap: new Uint8Array(count),
        currentMoistureData: new Float32Array(count).fill(0.5),
        currentTemperatureData: new Float32Array(count).fill(0.5),
        tectonicFaults: [],
        plateModel: null,
        typesChanged: 0,
        geologyChanged() {},
        geologyTypesChanged() {
            this.typesChanged++;
            this.geology.retype();
        },
    };
    app.geology = new GeologyMap(app);
    GeologyTypes.from(() => ({ rocks: app.uiState.customRocks, deposits: app.uiState.customDeposits, colors: app.uiState.geologyColors }));
    return app;
}

async function made() {
    const app = studio();
    await app.geology.open(null);
    app.geology.surfaceChanged();
    app.geology.settle();
    await app.geology.ready();
    assert.ok(app.geology.exists);
    return app;
}

function paint(app, rock, size, points) {
    app.geology.beginStroke(rock, size);
    for (const { x, y } of points) app.geology.extendStroke(x, y);
    return app.geology.endStroke();
}

/** Every land pixel across the map's eastern half, row by row, as one stroke's points. */
const ACROSS = Array.from({ length: 12 }, (_, k) => ({ x: 50 + (k % 2) * 40, y: 4 + k * 8 }));

test("custom keys and codes: a custom rock type's id is its raster code, a deposit type's its own; anything else names nothing", () => {
    assert.equal(GeologyKeys.codeOf("granite"), ROCK.granite);
    assert.equal(GeologyKeys.codeOf("c17"), 17);
    assert.equal(GeologyKeys.keyOfCode(17), "c17");
    assert.equal(GeologyKeys.keyOfCode(ROCK.volcanic), "volcanic");
    for (const key of ["water", "c15", "c256", "C17", "c17x", null, 17]) assert.equal(GeologyKeys.codeOf(key), 0, String(key));
    assert.equal(GeologyKeys.keyOfCode(0), null);
    assert.equal(GeologyKeys.keyOfCode(10), null, "between the built-in classes and the custom range");
    assert.ok(GeologyKeys.isCustomDepositKey("c1") && !GeologyKeys.isCustomDepositKey("c0") && !GeologyKeys.isCustomDepositKey("ore"));
    assert.equal(CUSTOM_ROCK.FIRST_ID, 16);
});

test("a world's types: the built-in ones first, then its own; read through Behaves like; what can't be read dropped", () => {
    const types = GeologyTypes.of({
        rocks: [MARBLE, { id: 17, name: "Again", behavesLike: "granite" }, { id: 3, name: "Too low" }, { id: 40, name: "Odd", color: "red", behavesLike: "water" }],
        deposits: [SILVER, { id: 1, name: "Twice" }, { id: 2, name: "Star", symbol: "nonsense" }],
        colors: { granite: [1, 2, 3] },
    });
    assert.deepEqual(types.rocks.map((rock) => rock.key), ["sedimentary", "limestone", "metamorphic", "granite", "volcanic", "alluvium", "c17", "c40"]);
    assert.equal(types.rock("c17").name, "Marble");
    assert.equal(types.rock("c17").hex, "#d9d2c4");
    assert.equal(types.behaves[17], ROCK.metamorphic);
    // A colour or Behaves like that can't be read falls back; a built-in's changed colour is the world's
    assert.deepEqual([types.rock("c40").hex, types.rock("c40").behavesLike], ["#808080", "sedimentary"]);
    assert.equal(types.rock("granite").hex, "#010203");
    assert.equal(types.rock("granite").defaultHex, "#b07a6a");
    assert.deepEqual(types.deposits.map((deposit) => deposit.key), ["ore", "stone", "gems", "salt", "c1", "c2"]);
    assert.deepEqual([types.deposit("c2").shape, types.deposit("c1").symbol, types.deposit("ore").symbol], ["circle", "●", "◆"]);
    assert.equal(types.behaves[18], 0, "a code no type has");
});

test("the types in use are made again only when one of the settings' lists is replaced", () => {
    const app = studio();
    const first = GeologyTypes.current;
    assert.equal(GeologyTypes.current, first);
    app.uiState.customRocks = [...app.uiState.customRocks];
    assert.notEqual(GeologyTypes.current, first);
    assert.equal(DepositText.rockName("c17"), "Marble");
    assert.equal(DepositText.kindName("c1"), "Silver lode");
    assert.equal(DepositText.kindName("c9"), "", "a type the world doesn't have is named by nothing");
    // A deposit placed by hand is drawn larger, of any type, so its fill shows past the outline
    assert.ok(DEPOSIT_SYMBOL_PX.PLACED_RADIUS > DEPOSIT_SYMBOL_PX.RADIUS);
    assert.deepEqual([depositSymbolPx({ kind: "c1", made: "hand" }), depositSymbolPx({ kind: "ore", made: "hand" }), depositSymbolPx({ kind: "ore", made: "generated" })], [DEPOSIT_SYMBOL_PX.PLACED_RADIUS, DEPOSIT_SYMBOL_PX.PLACED_RADIUS, DEPOSIT_SYMBOL_PX.RADIUS]);
});

test("custom rock is painted with its own code, read through Behaves like, and shows the generated rock again once its type is deleted", async () => {
    const app = await made();
    const { generated } = app.geology.made;
    paint(app, "c17", 30, ACROSS);
    const raster = app.geology.made.raster;
    const painted = raster.filter((code) => code === 17).length;
    assert.ok(painted > 0, "the raster holds the custom type's code");
    for (let pixel = 0; pixel < raster.length; pixel++) if (generated[pixel] === ROCK.water) assert.equal(raster[pixel], ROCK.water);
    // Its deposits are a metamorphic rock's, their rock its key
    const onIt = app.geology.made.generatedDeposits.filter((deposit) => deposit.rock === "c17");
    assert.ok(onIt.length > 0);
    assert.ok(onIt.every((deposit) => GEOLOGY.WEIGHTS[ROCK.metamorphic][["ore", "stone", "gems", "salt"].indexOf(deposit.kind)] > 0));
    assert.equal(app.geology.paintedRock[0].rock, "c17");
    assert.ok(app.geology.summary.shares.c17 > 0);

    // Deleted: its strokes stay, but the ground shows the generated rock and nothing reads as painted
    app.uiState.customRocks = [];
    app.geology.retype();
    assert.deepEqual(app.geology.made.raster, generated);
    assert.deepEqual(app.geology.paintedRock, []);
    assert.equal(app.geology.file.strokes.length, 1);
    assert.ok(!app.geology.made.generatedDeposits.some((deposit) => deposit.rock === "c17"));

    // Back (Revert changes): the paint shows again
    app.uiState.customRocks = [MARBLE];
    app.geology.retype();
    assert.equal(app.geology.made.raster.filter((code) => code === 17).length, painted);
});

test("a deleted deposit type's placed deposits are left out at once and dropped from the file at the next save", async () => {
    const app = await made();
    const placed = DepositEdits.place(app.geology.depositEdits, { id: "hsilver", x: 80, y: 40, kind: "c1", rock: "granite" });
    assert.ok(placed, "a custom type can be placed");
    app.geology.setDepositEdits(placed.edits);
    assert.equal(app.geology.deposit("hsilver")?.kind, "c1");
    assert.equal(app.geology.summary.kinds.c1, 1);

    app.uiState.customDeposits = [];
    app.geology.retype();
    assert.equal(app.geology.deposit("hsilver"), null, "left out of the map");
    assert.equal(app.geology.depositEdits.hand.length, 1, "still in the file until it is saved");
    assert.equal(DepositEdits.place(app.geology.depositEdits, { id: "hx", x: 1, y: 1, kind: "c1" }), null, "a type the world doesn't have can't be placed");

    const entry = await app.geology.saveEntry({ asNew: false });
    assert.deepEqual(entry.data.deposits.hand, []);
    assert.deepEqual(app.geology.depositEdits.hand, []);
    assert.ok(entry.changed);
});

test("the file keeps custom keys, and drops what is not one", () => {
    const file = GeologyFile.read({
        version: 1,
        strokes: [
            { rock: "c17", size: 5, points: [{ x: 1, y: 1 }] },
            { rock: "c3", size: 5, points: [{ x: 1, y: 1 }] },
            { rock: "basalt", size: 5, points: [{ x: 1, y: 1 }] },
        ],
        deposits: {
            hand: [
                { id: "h1", x: 1, y: 2, kind: "c1", rock: "c17" },
                { id: "h2", x: 1, y: 2, kind: "c0" },
                { id: "h3", x: 1, y: 2, kind: "ore", rock: "c999" },
            ],
        },
    });
    assert.deepEqual(file.strokes.map((stroke) => stroke.rock), ["c17"]);
    assert.deepEqual(file.deposits.hand.map((deposit) => [deposit.id, deposit.kind, deposit.rock ?? null]), [
        ["h1", "c1", "c17"],
        ["h3", "ore", null],
    ]);
    assert.equal(RockStrokes.start("c17", 5).stroke.rock, "c17");
});

test("the types are the world's: their own settings group, kept through a split and merge, and checked by the map's rules", () => {
    const payload = { customRocks: [MARBLE], customDeposits: [SILVER], nextCustomRockId: 18, nextCustomDepositId: 2, geologyColors: { granite: [1, 2, 3] } };
    const { settings, mapData } = WorldSettings.split(payload);
    assert.deepEqual(settings.geology, { rocks: [MARBLE], deposits: [SILVER], nextRockId: 18, nextDepositId: 2, colors: { granite: [1, 2, 3] } });
    assert.equal(mapData.customRocks, undefined);
    assert.deepEqual(WorldSettings.merge(settings, mapData).customRocks, [MARBLE]);
    // A held regional world reads its parent's
    assert.deepEqual(WorldSettings.linked({ setup: {} }, settings).geology, settings.geology);

    const cleaned = clean({ customRocks: [MARBLE, { id: 9, name: "Low" }], customDeposits: [{ ...SILVER, symbol: "skull" }], geologyColors: { granite: [1, 2, 3], water: [0, 0, 0] } }, RULES.map, { newId: () => "x" });
    assert.deepEqual(cleaned.customRocks.map((rock) => rock.id), [17, CUSTOM_ROCK.FIRST_ID], "an id out of range is brought into it");
    assert.equal(cleaned.customDeposits[0].symbol, undefined, "a symbol it doesn't know is dropped");
    assert.deepEqual(Object.keys(cleaned.geologyColors), ["granite"]);
    assert.deepEqual(typed("customRock", { behavesLike: "water" }, MARBLE), { behavesLike: "metamorphic" });
});

test("Rocks and deposits: a type added with a new id, changed as a new list, and deleted after asking what it changes", async () => {
    const app = await made();
    const table = GeologyTypeEditor.table(app);
    assert.deepEqual([table.rocks.length, table.deposits.length], [7, 5]);
    assert.ok(table.rocks.find((rock) => rock.key === "c17").custom);

    // Added: the next id, never one in use, and the types made again
    const key = await GeologyTypeEditor.addRock(app);
    assert.equal(key, "c18");
    assert.deepEqual(opened.at(-1), ["rockType", "c18"]);
    assert.equal(app.uiState.nextCustomRockId, 19);
    assert.ok(GeologyTypes.current.rock("c18"));

    // Changed: a new list, checked as an import is
    const before = app.uiState.customRocks;
    const changed = GeologyTypeEditor.applyRock(app, GeologyTypes.current.rock("c18"), { rockName: { value: "Ashstone" }, rockColor: { value: "#4a4a52" }, rockBehavesLike: { value: "volcanic" } });
    assert.ok(changed);
    assert.notEqual(app.uiState.customRocks, before);
    assert.deepEqual(GeologyTypes.current.rock("c18").behavesLike, "volcanic");
    assert.equal(GeologyTypes.current.behaves[18], ROCK.volcanic);

    // A built-in's colour, and back to its default
    GeologyTypeEditor.applyBuiltInRock(app, GeologyTypes.current.rock("granite"), { rockColor: { value: "#112233" } });
    assert.deepEqual(app.uiState.geologyColors, { granite: [17, 34, 51] });
    GeologyTypeEditor.defaultColour(app, GeologyTypes.current.rock("granite"));
    assert.deepEqual(app.uiState.geologyColors, {});

    // Deleted: asked first, naming its strokes; Cancel keeps it
    paint(app, "c17", 10, ACROSS.slice(0, 3));
    answer = "cancel";
    assert.equal(await GeologyTypeEditor.deleteRock(app, "c17"), false);
    assert.ok(GeologyTypes.current.rock("c17"));
    answer = "delete";
    assert.equal(await GeologyTypeEditor.deleteRock(app, "c17"), true);
    assert.ok(asked.at(-1).content.includes("GeologyDeleteRockStrokesOne"));
    assert.equal(GeologyTypes.current.rock("c17"), null);
    assert.equal(app.geology.file.strokes.length, 1, "its stroke stays");

    // A deposit type with deposits placed: the question and its button say how many go
    const placed = DepositEdits.place(app.geology.depositEdits, { id: "hs", x: 80, y: 40, kind: "c1" });
    app.geology.setDepositEdits(placed.edits);
    assert.equal(await GeologyTypeEditor.deleteDeposit(app, "c1"), true);
    assert.ok(asked.at(-1).content.includes("GeologyDeleteDepositPlacedOne"));
    assert.ok(asked.at(-1).buttons[1].label.includes("GeologyDeleteTypeAndOne"));
    assert.equal(app.geology.deposit("hs"), null);
    // Built-in types can't be deleted
    assert.equal(await GeologyTypeEditor.deleteRock(app, "granite"), false);
    assert.equal(await GeologyTypeEditor.deleteDeposit(app, "ore"), false);
});

test("Rocks and deposits is read only on a held regional world", async () => {
    const app = await made();
    app.world = { held: true };
    assert.equal(await GeologyTypeEditor.addRock(app), null);
    assert.equal(await GeologyTypeEditor.deleteRock(app, "c17"), false);
    assert.equal(GeologyTypeEditor.applyRock(app, GeologyTypes.current.rock("c17"), { rockName: { value: "New" } }), false);
    assert.ok(GeologyTypes.current.rock("c17"));
});

test("Geology's built-in reading is unchanged with no custom types", () => {
    const generated = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 4]);
    const paintCodes = Uint8Array.from([5, 0, 6, 17, 0, 0, 0, 2]);
    // Built-in classes paint over, water never; a code no type has shows the generated rock
    assert.deepEqual([...Geology.painted(generated, paintCodes)], [0, 1, 6, 3, 4, 5, 6, 2]);
});
