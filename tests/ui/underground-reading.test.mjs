// U-surface U2b: what reads U2a's run. The run's fingerprint keeps the Geology map when the run
// read it (and only by what the run reads); Generate's guard refreshes the Geology map first while
// the run reads it, never asking; the worked deposits the Geology map rings; Inspect's rows for an underground place,
// a surface town's mine (only where its deposit is drawn) and a mine of its own; and on the
// Geology map a worked deposit's fold naming its mine and the place working it (board M5b).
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

const { RunInputs } = await import("../../src/studios/world/app/RunInputs.js");
const { GenerateGuard } = await import("../../src/studios/world/app/GenerateGuard.js");
const { GeneratedDetails } = await import("../../src/studios/world/app/GeneratedDetails.js");
const { GEOLOGY_INSPECT } = await import("../../src/studios/world/inspect/GeologyKinds.js");
const { GeologyTypes } = await import("../../src/studios/world/layers/GeologyTypes.js");
const { MineMarks } = await import("../../src/studios/world/app/MineMarks.js");

/** A Geology map as the studio holds one: made, its deposits shown, its file's strokes. */
function geologyOf(deposits, { madeFrom = "digest-1", strokes = [], stale = false } = {}) {
    return {
        exists: true,
        stale,
        busy: false,
        madeFrom,
        file: { strokes },
        made: { deposits },
        deposit(id) {
            return this.made.deposits.find((deposit) => deposit.id === id) ?? null;
        },
        rockAt: () => 0,
    };
}

/** A studio with no map items but its Geology map, cultures and Generate settings. */
function studioWith(geology, { cultures = [{ id: "deep", dwelling: "underground" }], underground = {}, filters = { all: true, gm: true, none: false } } = {}) {
    return {
        uiState: { cultures, generatorSettings: { underground }, customPinStyles: [], mapUnit: "km" },
        mapPins: [],
        mapRoutes: [],
        geology,
        viewFilters: filters,
        canvasEngine: { isDrawn: (visibility = "all") => (visibility === "all" && filters.all) || (visibility === "gm" && filters.gm) || (visibility === "none" && filters.none) },
    };
}

const deposits = () => [
    { id: "d1", x: 10, y: 20, kind: "ore", richness: 0.7, name: "Grey Crag", visibility: "all", made: "generated" },
    { id: "d2", x: 30, y: 40, kind: "gems", richness: 0.9, visibility: "gm", made: "generated" },
];

test("the run's fingerprint keeps the Geology map only when the run read it, and changes only with what the run reads of it", () => {
    const app = studioWith(geologyOf(deposits()));
    assert.equal(RunInputs.of(app).geology, undefined, "a run that didn't read it keeps none");
    app.modelRun = { inputs: RunInputs.of(app, { geology: true }) };
    assert.match(app.modelRun.inputs.geology, /^[0-9a-f]{8}$/);
    assert.deepEqual(RunInputs.changed(app), [], "the map as the run left it");

    const changedBy = (change) => {
        const before = structuredClone(app.geology.made.deposits);
        const strokes = app.geology.file.strokes;
        const madeFrom = app.geology.madeFrom;
        change(app.geology);
        const changed = RunInputs.changed(app);
        Object.assign(app.geology, { madeFrom, file: { strokes } });
        app.geology.made.deposits = before;
        return changed;
    };
    assert.deepEqual(changedBy((g) => (g.made.deposits[0].richness = 0.2)), ["geology"], "a deposit's richness");
    assert.deepEqual(changedBy((g) => (g.made.deposits[0].x = 11)), ["geology"], "a deposit moved");
    assert.deepEqual(changedBy((g) => g.made.deposits.pop()), ["geology"], "a deposit removed");
    assert.deepEqual(changedBy((g) => (g.file = { strokes: [{ rock: "granite", size: 4, points: [1, 2] }] })), ["geology"], "rock painted");
    assert.deepEqual(changedBy((g) => (g.madeFrom = "digest-2")), ["geology"], "refreshed from the surface");
    assert.deepEqual(changedBy((g) => Object.assign(g.made.deposits[0], { name: "Black Crag", visibility: "gm", description: "Old" })), [], "not a deposit's name, visibility or description");

    // A custom deposit type's behaviour is what the run reads it as
    GeologyTypes.from(() => ({ deposits: [{ id: 300, name: "Mithril", symbol: "circle", behavesLike: "gems" }] }));
    try {
        app.geology.made.deposits.push({ id: "hand", x: 5, y: 5, kind: GeologyTypes.customKey(300), richness: 1, made: "hand" });
        app.modelRun = { inputs: RunInputs.of(app, { geology: true }) };
        GeologyTypes.from(() => ({ deposits: [{ id: 300, name: "Mithril", symbol: "circle", behavesLike: "ore" }] }));
        assert.deepEqual(RunInputs.changed(app), ["geology"], "a custom type now behaving as another kind");
    } finally {
        GeologyTypes.from(null);
    }

    // An older run, or one that didn't read it, is never marked for it
    app.modelRun = { inputs: RunInputs.of(app) };
    app.geology.madeFrom = "digest-3";
    assert.deepEqual(RunInputs.changed(app), []);
});

test("Generate's guard reads the Geology map while the run reads it, and refreshes it first without asking (Ken, 2026-11-30)", () => {
    const stale = studioWith(geologyOf(deposits(), { stale: true }));
    // Refreshed first (its read says so; FA3), with its notice for the Run section
    const [read] = GenerateGuard.readsOf(stale);
    assert.deepEqual({ ...read, notice: typeof read.notice }, { id: "geology", type: "geology", name: "FILRODENSWMB.UI.LayerGeologyFull", state: "stale", refreshFirst: true, notice: "function" });
    assert.equal(GenerateGuard.readsOf(studioWith(geologyOf(deposits())))[0].state, "current");
    assert.deepEqual(GenerateGuard.readsOf(studioWith(geologyOf(deposits(), { stale: true }), { underground: { settlements: false, mines: false } })), [], "nothing read with both Off");
    assert.equal(GenerateGuard.readsOf(studioWith(geologyOf(deposits(), { stale: true }), { cultures: [], underground: { mines: false } })).length, 0, "Mines Off and no one below");
    assert.equal(GenerateGuard.readsOf(studioWith(null)).length, 0, "a world with no Geology map");

    for (const preference of ["ask", "chain", "only"]) {
        const decision = GenerateGuard.decide({ reads: GenerateGuard.readsOf(stale), preference });
        assert.equal(decision.action, "chain", `refreshed first, whatever the kept answer (${preference})`);
        assert.deepEqual(decision.chain.map((map) => map.type), ["geology"]);
    }
    assert.equal(GenerateGuard.decide({ reads: GenerateGuard.readsOf(studioWith(geologyOf(deposits()))) }).action, "run", "an up-to-date Geology map: the run alone");
    assert.equal(GenerateGuard.decide({ reads: [{ id: "u", type: "underground", name: "U", state: "stale" }], preference: "ask" }).action, "ask", "another map is still asked about");
});

test("the deposits the Surface map's places work, for the Geology map to ring, only those whose place is drawn", () => {
    const app = studioWith(geologyOf(deposits()), { filters: { all: true, gm: false, none: false } });
    app.mapPins = [
        { id: "t", visibility: "all", generated: { kind: "town", mine: { kind: "ore", deposit: "d1" } } },
        { id: "m", visibility: "gm", generated: { kind: "mine", mine: { kind: "gems", deposit: "d2" } } },
        { id: "s", visibility: "all", modelled: { mine: { kind: "stone", deposit: "d3" } } },
        { id: "n", visibility: "all", generated: { kind: "town" } },
    ];
    assert.deepEqual([...MineMarks.workedDeposits(app)].sort(), ["d1", "d3"], "a seat's mine counts; a GM-only mine filtered out doesn't");
    app.viewFilters.gm = true;
    assert.deepEqual([...MineMarks.workedDeposits(app)].sort(), ["d1", "d2", "d3"]);
});

/** A row's value by its label's key. */
const value = (rows, label) => rows?.find((row) => row.label === label)?.value ?? null;

test("Inspect's rows (boards M5, M5b): an underground place's gate and mine, a surface town's mine only where its deposit is drawn, a mine of its own", () => {
    const app = studioWith(geologyOf(deposits()), { filters: { all: true, gm: false, none: false } });
    app.uiState.world = null;
    const under = { id: "u", x: 1, y: 1, generated: { run: "r", kind: "underground", tier: "undergroundTown", population: 900, underground: true, nearSurface: true, gateClearKm: 31.4, mine: { kind: "ore", deposit: "d1", richness: 0.7, stopes: 3, households: 120 } } };
    const rows = GeneratedDetails.forPin(app, under);
    assert.equal(value(rows, "FILRODENSWMB.UI.GeneratedPlace"), "FILRODENSWMB.UI.PinStyleUndergroundTown");
    assert.match(value(rows, "FILRODENSWMB.UI.GeneratedGate"), /GeneratedGateClear.*InspectLength.*\\"distance\\":\\"31\\",\\"unit\\":\\"km\\"/, "in the map's unit");
    assert.match(value(rows, "FILRODENSWMB.UI.GeneratedMine"), /"deposit":"Grey Crag".*GeneratedStopes .*count\\":\\"3/);

    const town = { id: "t", x: 2, y: 2, generated: { run: "r", kind: "town", tier: "town", population: 2000, mine: { kind: "gems", deposit: "d2", richness: 0.9, stopes: 1, households: 40 } } };
    assert.equal(value(GeneratedDetails.forPin(app, town), "FILRODENSWMB.UI.GeneratedMine"), null, "a GM-only deposit's mine, the GM-only filter off");
    app.viewFilters.gm = true;
    assert.match(value(GeneratedDetails.forPin(app, town), "FILRODENSWMB.UI.GeneratedMine"), /GeneratedGemMine/, "shown once the deposit is drawn");
    assert.equal(value(GeneratedDetails.forPin(app, town), "FILRODENSWMB.UI.GeneratedGate"), null, "a surface town has no gate");

    const own = { id: "m", x: 3, y: 3, visibility: "gm", generated: { run: "r", kind: "mine", tier: "mine", population: null, mine: { kind: "gems", deposit: "d2", richness: 0.9, stopes: 1, households: 40 } } };
    const mine = GeneratedDetails.forPin(app, own);
    assert.equal(value(mine, "FILRODENSWMB.UI.GeneratedPlace"), "FILRODENSWMB.UI.PinStyleMine");
    assert.equal(value(mine, "FILRODENSWMB.UI.GeneratedDeposit"), "FILRODENSWMB.UI.DepositOf.gems", "named by its type when the deposit has no name");
    assert.equal(value(mine, "FILRODENSWMB.UI.GeneratedHouseholds"), "40");
    assert.equal(value(mine, "FILRODENSWMB.UI.GeneratedPopulation"), null, "no people of its own");
    // A deposit removed from the Geology map since: named by its kind
    app.geology.made.deposits = [];
    assert.equal(value(GeneratedDetails.forPin(app, own), "FILRODENSWMB.UI.GeneratedDeposit"), "FILRODENSWMB.UI.DepositOf.gems");
});

test("on the Geology map, a worked deposit's fold names its mine and the place working it, with Show on the Surface map (board M5b)", () => {
    const app = studioWith(geologyOf(deposits()));
    const town = { id: "t", name: "Coldwell", x: 2, y: 2, visibility: "all", generated: { run: "r", kind: "town", tier: "town", mine: { kind: "ore", deposit: "d1", richness: 0.7, stopes: 2, households: 75 } } };
    const own = { id: "m", name: "Gem mine", x: 3, y: 3, visibility: "gm", generated: { run: "r", kind: "mine", tier: "mine", mine: { kind: "gems", deposit: "d2", richness: 0.9, stopes: 1, households: 40 } } };
    app.mapPins = [town, own];
    const kind = GEOLOGY_INSPECT.kinds[0];
    const fold = (deposit) => kind.fold(app, { deposit });

    const worked = fold(app.geology.made.deposits[0]);
    assert.equal(worked.surfacePin, "t");
    assert.match(value(worked.rows, "FILRODENSWMB.UI.GeneratedMine"), /GeneratedStopes .*count\\":\\"2.*"households":"75"/);
    assert.match(value(worked.rows, "FILRODENSWMB.UI.GeneratedWorkedBy"), /"name":"Coldwell","kind":"FILRODENSWMB.UI.PinStyleTown"/);

    const ownFold = fold(app.geology.made.deposits[1]);
    assert.equal(ownFold.surfacePin, "m");
    assert.equal(value(ownFold.rows, "FILRODENSWMB.UI.GeneratedWorkedBy"), "FILRODENSWMB.UI.GeneratedWorkedOwn");

    // The place's pin not drawn (GM-only filtered out): not named
    app.viewFilters.gm = false;
    const hidden = fold(app.geology.made.deposits[1]);
    assert.equal(hidden.surfacePin, null);
    assert.equal(value(hidden.rows, "FILRODENSWMB.UI.GeneratedWorkedBy"), null);

    // An unworked deposit has neither
    app.mapPins = [];
    assert.equal(fold(app.geology.made.deposits[0]).surfacePin, null);
});
