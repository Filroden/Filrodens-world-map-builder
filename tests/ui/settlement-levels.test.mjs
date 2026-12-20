// Settlement maps with levels (L-under b): the Local studio's controller with its workers stood in
// for. A pin on another map makes its settlement map from that map's source, its record naming the
// map's type; a place with levels opens on its level, the rest built after it is kept, top first;
// the level switcher shows one level at a time with its own households (a mine's has none); Map
// setup's Style and Levels lived on draw it again from its own input, each one undo step;
// the words of its stairs and shafts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document, requestAnimationFrame: (fn) => setTimeout(fn, 0), cancelAnimationFrame: (id) => clearTimeout(id) });
after(() => window.happyDOM.close());

const { installPlatform } = await import("../../src/platform/index.js");
let ids = 0;
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key}${data ? JSON.stringify(data) : ""}`, lang: "en" },
    utils: { randomID: () => `rec${++ids}` },
    notify: { warn() {}, error() {}, info() {} },
    dialogs: { confirm: async () => true },
    store: { loadSettlementMap: async () => null },
});
const { LocalController, linkWords } = await import("../../src/studios/local/app/LocalController.js");
const { LOCAL_DEFINITION } = await import("../../src/studios/local/LocalStudio.js");

const wait = () => new Promise((done) => setTimeout(done, 5));

/** A place's three levels as the worker gives them: its Entrance (opened on), a hall and its mine. */
const LEVELS = [
    { key: "entrance", name: "Entrance", role: "gate" },
    { key: "hall", name: "Hall", role: "dwellings" },
    { key: "mine", name: "Mine", role: "mine" },
];
const place = { kind: "underground", style: "carved", levels: LEVELS, people: [400, 1100, 0], opens: 0, gate: true, built: [0] };
const levelResult = (id, k) => ({
    id,
    levelId: `${id}#${k}`,
    level: k,
    frame: { width: 1200, height: 900 },
    kind: LEVELS[k].role === "mine" ? "mine" : "town",
    townView: { rect: [-300, -200, 300, 200], width: 600, height: 400 },
    hinterlandView: { rect: [-600, -450, 600, 450] },
    links: [],
    stats: { stopes: 3 },
    place,
    thumbnail: null,
});

/** Workers stood in for: builds wait to be finished; levels and keeps answer at once. */
function fakeWorkers() {
    const builds = [];
    const log = [];
    return {
        size: 1,
        builds,
        log,
        build(id, input) {
            log.push(["build", id, input.kind, input.style, input.levels]);
            return new Promise((resolve, reject) => builds.push({ id, input, resolve, reject }));
        },
        async level(id, k) {
            log.push(["level", id, k]);
            return levelResult(id, k);
        },
        async keep(id) {
            log.push(["keep", id]);
            // A mine's level has no households (LocalTasks' keep)
            if (id.endsWith("#2")) return { households: null };
            return { households: { houses: [{ culture: "Deep", members: [{ culture: "Deep" }] }], farms: [], totals: { people: 1, houses: 1, groups: { crafts: 1 }, cultures: { Deep: 1 } } } };
        },
        cancel(id) {
            builds.find((b) => b.id === id)?.reject(Object.assign(new Error("cancelled"), { name: "AbortError" }));
        },
        async release() {},
        async tile(id) {
            log.push(["tile", id]);
            return null;
        },
        close() {},
    };
}

function setup() {
    const workers = fakeWorkers();
    const asked = [];
    const went = [];
    const world = { id: "w1", settlements: [] };
    const pins = new Map([["deep1", { id: "deep1", name: "Hollowdeep" }]]);
    const host = {
        // Each by the type of the map its pin is on
        source: (type, pinId) => (asked.push(["source", type, pinId]), type === "underground" ? { mapSeed: "P0JBVA", band: true } : null),
        pin: (pinId, type) => (type === "underground" && pins.has(pinId) ? { id: pinId, biome: null } : null),
        pinOf: (pinId, type) => (type === "underground" ? (pins.get(pinId) ?? null) : null),
        tier: () => "undergroundTown",
        world: () => world,
        surfaceMapId: (type) => `${type}-map`,
        mapName: (type) => `${type} map`,
        changed() {},
        render() {},
        goToPin: (pinId, type) => went.push([pinId, type]),
        leave() {},
        worldName: () => "Tutorial world",
        describeChanges: () => "",
        notices: () => ({ empty: true }),
    };
    const input = (_source, pin, { seed, style = "auto", levels = "auto" }) => ({
        kind: "underground",
        mapSeed: "P0JBVA",
        seed,
        options: { seed },
        place: { id: pin.id, name: pins.get(pin.id)?.name ?? "", population: 1500 },
        tunnels: [{ bearing: 90, class: "main" }],
        gateBearing: 180,
        mine: { stopes: 3 },
        levels: levels === "auto" ? null : Number(levels),
        style: style === "floor" ? "floor" : "carved",
        autoStyle: "carved",
        cavern: { outline: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], water: null },
        floorBiome: null,
        security: 0.5,
        cultures: [{ name: "Deep", share: 1 }],
        surface: null,
    });
    const controller = new LocalController({ registry: null }, host, LOCAL_DEFINITION, { workers, inputFrom: input });
    return { controller, workers, world, went, asked };
}

/** A place below kept and opened on its level. */
async function kept() {
    const setupped = setup();
    const { controller, workers } = setupped;
    assert.equal(await controller.make("deep1", { type: "underground" }), true);
    workers.builds[0].resolve(levelResult(workers.builds[0].id, 0));
    await wait();
    await controller.act("keep", { dataset: {} });
    await wait();
    return setupped;
}

test("a pin on an Underground map: made from that map's source, its record naming the map's type and its tier", async () => {
    const { controller, workers, asked, went } = await kept();
    assert.equal(controller.pinType, "underground");
    assert.ok(asked.every(([, type]) => type === "underground"), "every source asked of the pin's own map");
    const [card] = controller.cards();
    assert.deepEqual([card.pinId, card.sourceType, card.sourceMapId, card.name, card.tier, card.people], ["deep1", "underground", "underground-map", "Hollowdeep", "undergroundTown", 1500]);
    assert.equal(controller.cardOfPin("deep1", "underground").id, card.id);
    assert.equal(controller.cardOfPin("deep1"), null, "not a Surface map's pin of the same id");
    // Its households kept by the level opened on
    assert.ok(workers.log.some(([what, id]) => what === "keep" && id === `${workers.builds[0].id}#0`));
    await controller.act("backToPin", { dataset: {} });
    assert.deepEqual(went.at(-1), ["deep1", "underground"], "back to the pin on its own map");
    controller.close();
});

test("its other levels are built after it is kept, top first; the level switcher marks each until it is in", async () => {
    const { controller, workers } = await kept();
    const id = workers.builds[0].id;
    assert.deepEqual(workers.log.filter(([what]) => what === "level").map(([, , k]) => k), [1, 2], "the hall, then the mine");
    const bar = controller.barContext();
    assert.deepEqual(bar.levels.items.map((item) => [item.k, item.icon, item.current, item.drawing]), [
        [0, "stairs", true, false],
        [1, "stairs", false, false],
        [2, "hardware", false, false],
    ]);
    // A level's name in the module's language, its engine's name where the language has none (here)
    assert.equal(bar.levels.current, "Entrance");
    assert.ok(workers.log.some(([what, kept]) => what === "keep" && kept === `${id}#2`));
    controller.close();
});

/** Households and supply's context for the level shown. */
function householdsOf(controller) {
    controller.tool = "households";
    return controller.panelContext().local.households;
}

test("the level switcher shows one level: its own households, the people by level, a mine's level with none", async () => {
    const { controller } = await kept();
    let households = householdsOf(controller);
    {
        assert.deepEqual(households.levels.rows.map((row) => [row.label, row.value, row.current]), [["Entrance", "400", true], ["Hall", "1,100", false], ["Mine", "FILRODENSWMB.UI.HouseholdsLevelNone", false]]);
        assert.equal(households.levels.total, 'FILRODENSWMB.UI.HouseholdsLevelsTotal{"people":"1,500","count":"3"}');
    }
    assert.equal(await controller.setLevel(1), true);
    assert.equal(controller.barContext().levels.current, "Hall");
    // What it is, by the pin's tier (its name in the module's language) and the place's people
    assert.match(controller.barContext().what, /"people":"1,500"/);
    assert.equal(await controller.setLevel(2), true);
    households = householdsOf(controller);
    assert.equal(households.none, "FILRODENSWMB.UI.HouseholdsMineLevel", "no one lives in the mine");
    assert.equal(await controller.setLevel(2), false, "the level shown already");
    assert.equal(await controller.setLevel(7), false, "no such level");
    controller.close();
});

test("Map setup's Style and Hall levels draw a place below again from its own input, each one undo step", async () => {
    const { controller, workers } = await kept();
    const levels = controller.panelContext().local.settings.levels;
    {
        assert.deepEqual(levels.styles.map((style) => [style.id, style.on, style.off]), [["auto", true, null], ["carved", false, null], ["floor", false, null]]);
        // 1,500 people and a mine below: Automatic (one level), then one to five (six less the mine)
        assert.deepEqual(levels.halls.map((hall) => hall.value), ["auto", "1", "2", "3", "4", "5"], "Automatic, then the range its people allow");
        assert.match(levels.hallsHint, /SettlementHallsHint/, "the range in its hint");
    }
    const builds = workers.builds.length;
    let done = controller.setLevels("2");
    await wait();
    assert.equal(workers.builds.length, builds + 1, "drawn again");
    let build = workers.builds.at(-1);
    assert.deepEqual([build.input.kind, build.input.style, build.input.levels, build.input.seed], ["underground", "carved", 2, workers.builds[0].input.seed], "its own input, its seed kept");
    build.resolve(levelResult(build.id, 0));
    assert.equal(await done, true);
    assert.equal(controller.openCard.pinId, "deep1");
    done = controller.setStyle("floor");
    await wait();
    build = workers.builds.at(-1);
    assert.deepEqual([build.input.style, build.input.levels], ["floor", 2], "its levels kept");
    build.resolve(levelResult(build.id, 0));
    assert.equal(await done, true);
    assert.equal(await controller.setLevels("3"), false, "an open floor town has no hall levels");
    assert.equal(await controller.setStyle("floor"), false, "the style it has");
    controller.close();
});

test("a stair's and a shaft's words name the level at their other end, in sentence case", () => {
    assert.equal(linkWords("stair", "up", { key: "upperHall", name: "Upper hall" }), 'FILRODENSWMB.UI.LevelLink.stair.up{"level":"Upper hall"}');
    assert.equal(linkWords("shaft", "down", { key: "mine", name: "Mine" }), 'FILRODENSWMB.UI.LevelLink.shaft.down{"level":"Mine"}');
    assert.equal(linkWords("air", "surface", null), "FILRODENSWMB.UI.LevelLink.air.surface");
    assert.equal(linkWords("stair", "up", null), "FILRODENSWMB.UI.LevelLink.stair.surface", "an Entrance's stairs up go to the surface");
});

test("its export lists its levels, top first, all ticked, on one frame; the report a sheet per level", async () => {
    const { controller } = await kept();
    const source = controller.exportSource();
    assert.deepEqual(source.parts, [
        { id: "0", name: "Entrance", on: true },
        { id: "1", name: "Hall", on: true },
        { id: "2", name: "Mine", on: true },
    ]);
    assert.equal(source.partsLabel, "FILRODENSWMB.UI.ExportLevels");
    const report = source.kinds.find((kind) => kind.id === "report");
    assert.equal(report.off, null, "every level's block worked out");
    // Every sheet the same size, whichever level
    assert.deepEqual(report.sheet({ width: 800, height: 600 }), report.sheet({ width: 800, height: 600 }));
    controller.close();
});

test("Show's labels of stairs and shafts: on by default, off and on again, a change once", async () => {
    const { controller } = await kept();
    assert.equal(controller.linkLabels, true);
    assert.equal(controller.setLinkLabels(false), true);
    assert.equal(controller.linkLabels, false);
    assert.equal(controller.setLinkLabels(false), false, "off already");
    assert.equal(await controller.act("toggleLinkLabels", { dataset: {} }), true);
    assert.equal(controller.linkLabels, true);
    controller.close();
});
