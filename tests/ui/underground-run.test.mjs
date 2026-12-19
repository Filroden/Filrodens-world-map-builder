// U-surface's case B in the studio (U2a): what a run reads of the Geology map (its rock as built-in
// classes, its deposits as their kinds, only when the run reads them), underground pins as seats of
// the underground run, Results' rows below ground (board M4), an underground pin's Settlement map
// card, and Show › Mines' marks.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
    notify: { info() {}, warn() {}, error() {} },
    utils: { ...platform.utils, randomID: () => "g000000000000001", deepClone: (value) => structuredClone(value) },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { RunSources } = await import("../../src/studios/world/app/RunSources.js");
const { GeneratePanel } = await import("../../src/studios/world/app/GeneratePanel.js");
const { SettlementMaps } = await import("../../src/studios/world/app/SettlementMaps.js");
const { MineMarks } = await import("../../src/studios/world/app/MineMarks.js");
const { GeologyTypes } = await import("../../src/studios/world/layers/GeologyTypes.js");
const { ROCK } = await import("../../src/studios/world/layers/Geology.js");

test("a run reads the Geology map's rock only with Underground settlements on and a culture below, its deposits only with Mines on", () => {
    const app = (cultures) => ({ uiState: { cultures } });
    assert.deepEqual(RunSources.geologyReads(app([{ id: "a" }]), {}), { rock: false, deposits: true }, "today's map: Mines on by default");
    assert.deepEqual(RunSources.geologyReads(app([{ id: "a", dwelling: "both" }]), {}), { rock: true, deposits: true });
    assert.deepEqual(RunSources.geologyReads(app([{ id: "a", dwelling: "both" }]), { underground: { settlements: false, mines: false } }), { rock: false, deposits: false });
});

test("the rock as built-in classes, a custom type read as the class it behaves like; the deposits as their kinds, a custom type's its behaviour", () => {
    GeologyTypes.from(() => ({ rocks: [{ id: 40, name: "Marble", color: [1, 2, 3], behavesLike: "limestone" }], deposits: [{ id: 300, name: "Mithril", symbol: "circle", behavesLike: "gems" }] }));
    try {
        const raster = Uint8Array.of(0, ROCK.granite, 40, 99);
        assert.deepEqual([...RunSources.rockClasses(raster)], [0, ROCK.granite, ROCK.limestone, 0], "an unknown code reads as no rock");
        const shown = RunSources.depositsShown([
            { id: "d1_1", x: 1, y: 2, kind: "ore", richness: 0.4, made: "generated", visibility: "gm" },
            { id: "hand", x: 3, y: 4, kind: GeologyTypes.customKey(300), richness: 0.9, made: "hand" },
            { id: "gone", x: 5, y: 6, kind: "c999", richness: 1 },
        ]);
        assert.deepEqual(shown, [{ id: "d1_1", x: 1, y: 2, kind: "ore", richness: 0.4 }, { id: "hand", x: 3, y: 4, kind: "gems", richness: 0.9 }]);
    } finally {
        GeologyTypes.from(null);
    }
});

test("an underground tier's pin is a seat of the underground run, by its tier; the surface's seats are as they were", () => {
    const styles = FILRODENSWMB.PINS.DEFAULT_STYLES.map((style, index) => ({ id: `s${index}`, tier: style.tier }));
    const styleOf = (tier) => styles.find((style) => style.tier === tier).id;
    const app = {
        uiState: { customPinStyles: styles },
        mapPins: [
            { id: "under", x: 10, y: 10, pinStyle: styleOf("undergroundLargeTown"), userFigures: { population: 5000 } },
            { id: "town", x: 20, y: 20, pinStyle: styleOf("town") },
            { id: "mine", x: 30, y: 30, pinStyle: styleOf("mine") },
        ],
        meshSession: { mesh: { parentOf: [0, 1, 2, 3] }, cellAt: (x) => Math.floor(x / 10), aggregates: { land: [1, 1, 1, 1] } },
    };
    const seats = RunSources.seats(app);
    assert.deepEqual(seats.map(({ pin, kind, tier, target }) => ({ pin, kind, tier, target })), [
        { pin: "under", kind: "underground", tier: 1, target: 5000 },
        { pin: "town", kind: "town", tier: undefined, target: undefined },
    ], "a mine of its own is no seat");
});

test("Results below ground (board M4): places by tier, people and gates clear; mines against demand and who works them; cultures with nowhere to live", () => {
    const pin = (generated) => ({ id: `p${Math.random()}`, name: "", generated: { run: "r", ...generated } });
    const pins = [
        pin({ kind: "underground", tier: "undergroundCity", mine: { kind: "gems" }, population: 3000, mix: [{ culture: "deep", share: 1 }] }),
        pin({ kind: "underground", tier: "undergroundTown", population: 1000, mix: [{ culture: "deep", share: 0.5 }, { culture: "human", share: 0.5 }] }),
        pin({ kind: "town", tier: "town", mine: { kind: "ore" } }),
        pin({ kind: "mine", tier: "mine", mine: { kind: "salt" } }),
    ];
    const app = {
        uiState: { cultures: [{ id: "deep", name: "Deepfolk", color: "#806040" }, { id: "human", name: "Humans" }] },
        layerSets: [],
        mapRoutes: [],
        mapPins: pins,
        modelRun: { run: "r", stats: { population: 1000 }, underground: { places: 2, people: 4200, ownMines: 1, rockCells: 30, mines: true, gatesClear: 87.5, demand: { ore: 10, stone: 7, salt: 10, gems: 1 }, worked: { ore: 12, stone: 0, salt: 4, gems: 1 }, unplaced: [{ culture: "deep", name: "Old name", reason: "noRock" }] } },
    };
    const { below, notices } = GeneratePanel.results(app);
    assert.deepEqual(below.places.map((row) => [row.label.split(".").at(-1), row.value]), [["GenerateResultUndergroundCities", "1"], ["GenerateResultUndergroundLargeTowns", "0"], ["GenerateResultUndergroundTowns", "1"], ["GenerateResultUndergroundPeople", "4,200"], ["GenerateResultGatesClear", 'FILRODENSWMB.UI.GeneratePercent {"value":88}']]);
    assert.deepEqual(below.mines.map((row) => [row.label.split(".").at(-1), row.value]), [
        ["GenerateResultMinesOre", 'FILRODENSWMB.UI.GenerateResultMinesValue {"worked":"12","demand":"10"}'],
        ["GenerateResultMinesStone", 'FILRODENSWMB.UI.GenerateResultMinesValue {"worked":"0","demand":"7"}'],
        ["GenerateResultMinesSalt", 'FILRODENSWMB.UI.GenerateResultMinesValue {"worked":"4","demand":"10"}'],
        ["GenerateResultMinesGems", 'FILRODENSWMB.UI.GenerateResultMinesValue {"worked":"1","demand":"1"}'],
        ["GenerateResultMinesSurface", "1"],
        ["GenerateResultMinesBelow", "1"],
        ["GenerateResultMinesOwn", "1"],
    ]);
    // The people below by culture, as the surface's shares: each place's mix weighted by its people
    assert.deepEqual(below.cultures.map(({ name, color, share }) => [name, color, share]), [["Deepfolk", "#806040", 'FILRODENSWMB.UI.GeneratePercent {"value":88}'], ["Humans", null, 'FILRODENSWMB.UI.GeneratePercent {"value":13}']]);
    const unplaced = notices.find((notice) => notice.text === "FILRODENSWMB.UI.GenerateUnplacedHeading");
    assert.deepEqual(unplaced.items, ["Deepfolk"], "named as the culture is named now");
    // A run with nothing below has none of it
    assert.equal(GeneratePanel.results({ ...app, mapPins: [], modelRun: { run: "r", stats: {} } }).below, null);
    // Mines off: no mine rows
    assert.equal(GeneratePanel.results({ ...app, modelRun: { ...app.modelRun, underground: { ...app.modelRun.underground, mines: false } } }).below.mines, null);
});

test("an underground pin's Settlement map card offers Make settlement map (L-under b; board M5's line gone)", () => {
    const app = { uiState: { customPinStyles: [{ id: "s", tier: "undergroundTown" }] }, mapPins: [], meshSession: { mesh: {} }, world: { id: "w" }, shell: { registry: { get: () => ({ create() {} }) } } };
    const card = SettlementMaps.pinCard(app, { id: "p", x: 1, y: 1, pinStyle: "s" });
    assert.equal(card.none, true);
    assert.equal(card.off, null);
    assert.equal(card.hint, 'FILRODENSWMB.UI.SettlementCardNoPopulation {"name":"FILRODENSWMB.UI.UnnamedPin"}', "its population asked for first, as a town's");
});

test("Show › Mines marks a settlement working a mine only where its deposit is drawn; a mine of its own has no mark", () => {
    const deposits = { d1: { id: "d1", visibility: "all" }, d2: { id: "d2", visibility: "gm" } };
    const filters = { all: true, gm: false };
    const app = { geology: { deposit: (id) => deposits[id] ?? null }, canvasEngine: { isDrawn: (visibility) => filters[visibility ?? "all"] !== false } };
    const town = (deposit, kind = "town") => ({ generated: { kind, mine: { deposit } } });
    assert.equal(MineMarks.marked(app, town("d1")), true);
    assert.equal(MineMarks.marked(app, town("d2")), false, "a GM-only deposit's mark only with GM only shown");
    filters.gm = true;
    assert.equal(MineMarks.marked(app, town("d2")), true);
    assert.equal(MineMarks.marked(app, town("gone")), false, "a deposit removed since is drawn nowhere");
    assert.equal(MineMarks.marked(app, town("d1", "mine")), false, "a mine of its own has its own pin");
    assert.equal(MineMarks.marked(app, { modelled: { mine: { deposit: "d1" } } }), true, "a seat's mine too");
    assert.equal(MineMarks.marked(app, { generated: { kind: "town" } }), false);
});
