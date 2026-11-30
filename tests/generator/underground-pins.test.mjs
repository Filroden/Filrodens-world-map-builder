// U-surface's case B on the map (U2a): a run's places below ground and mines of their own written as
// pins on their reserved styles, at their gates and deposits, with their figures; the Output
// switches; a mine of its own taking its deposit's visibility; a place built on an underground pin;
// a surface town's mine; and the saved run's report below. On the synthetic island's run, its
// result given places below by hand (the run itself is checked on P0JBVA, underground.test.mjs).
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { FILRODENSWMB } from "../../src/config.js";
import { belowTier, materialise } from "../../src/studios/world/generator/Materialise.js";
import { encodeModelRun } from "../../src/studios/world/generator/ModelRun.js";
import { runGenerator } from "../../src/studios/world/generator/Pipeline.js";
import { MeshSession } from "../../src/studios/world/mesh/MeshSession.js";
import { Regeneration } from "../../src/studios/world/app/Regeneration.js";
import { RULES, clean, cleanContext } from "../../src/studios/world/data/MapRules.js";
import { MATERIALISE_NAMES, materialiseStyles } from "./helpers.mjs";
import { HEIGHT, WIDTH, syntheticMap } from "./synthetic.mjs";

let ids = 0;
const nextId = () => `id${String(++ids).padStart(14, "0")}`;
const NAMES = { ...MATERIALISE_NAMES, mines: { ore: "Ore mine", stone: "Quarry", gems: "Gem mine", salt: "Salt mine" } };

let built = null;
/** The island's session and a run on it, its first town working a mine and two places below by hand. */
async function island() {
    if (built) return built;
    const { mesh, buffers, rivers, makePayload } = syntheticMap();
    const riverMap = new Uint8Array(WIDTH * HEIGHT);
    for (const point of rivers.vectors[0].path) riverMap[point.y * WIDTH + point.x] = 1;
    const payload = makePayload();
    const aggregates = mesh.aggregate({ elevation: buffers.elevation, waterMask: buffers.waterMask, riverMap, seaLevel: payload.seaLevel });
    const session = new MeshSession({ mesh, meshBlock: { seed: 7, spacing: 4, cells: mesh.cellCount, width: WIDTH, height: HEIGHT, version: 1 }, layerSets: [], owners: {}, aggregates });
    const result = await runGenerator(payload, { pause: () => Promise.resolve() });
    const town = result.places.find((place) => place.kind === "town");
    town.mine = { deposit: "d1_1", kind: "ore", richness: 0.5, stopes: 14, households: 168, km: 3.2, seamBearing: null };
    const cell = town.cell;
    const at = (k) => ({ x: mesh.siteX(cell) + k, y: mesh.siteY(cell) });
    const place = (extra) => ({ kind: "underground", cell, ...at(2), name: "Khazad", tier: 0, population: 12000, underground: true, nearSurface: true, gateClearKm: 31.5, surfaceSetAside: 720, culture: null, cultures: [], security: 1, realm: 0, mine: null, ...extra });
    result.underground = {
        places: [place({ mine: { deposit: "d2_2", kind: "gems", richness: 0.9, stopes: 22, households: 264, km: 1, seamBearing: null } }), place({ name: "Dolgar", tier: 2, population: 900, ...at(4) }), place({ name: "Held", tier: 1, seat: ["pin-held"] })],
        ownMines: [
            { id: "mine/d3_3", ...at(6), cell, deposit: "d3_3", kind: "salt", richness: 0.7, stopes: 18, households: 216, km: null, seamBearing: null },
            { id: "mine/d4_4", ...at(8), cell, deposit: "d4_4", kind: "stone", richness: 0.8, stopes: 20, households: 240, km: null, seamBearing: null },
        ],
        demand: { ore: 10, stone: 7, salt: 10, gems: 1 },
        worked: { ore: 14, stone: 20, salt: 18, gems: 1 },
        mines: true,
        unplaced: [{ id: "deep", name: "Deepfolk", reason: "off" }],
        gatesClear: 66.7,
        people: 13800,
        rockCells: 40,
    };
    built = { session, result, town };
    return built;
}

const write = async (options = {}) => {
    const { session, result } = await island();
    return materialise(session, result, { runId: "run", idFactory: nextId, layerSets: [], names: NAMES, watersPx: 24, ...materialiseStyles(), ...options });
};

test("places below are pins at their gates on the underground tiers' styles, with their figures; a mine of its own at its deposit", async () => {
    const { result, town } = await island();
    const made = await write({ depositVisibility: (id) => (id === "d3_3" ? "gm" : "all") });
    const below = made.pins.filter((pin) => pin.generated.kind === "underground");
    assert.deepEqual(below.map((pin) => pin.name), ["Khazad", "Dolgar"], "a place built on a pin gets no new one");
    assert.deepEqual(below.map((pin) => pin.generated.tier), ["undergroundCity", "undergroundTown"]);
    const [khazad] = below;
    assert.deepEqual([khazad.x, khazad.y], [result.underground.places[0].x, result.underground.places[0].y], "at its gate");
    assert.equal(khazad.icon, "cave");
    assert.equal(khazad.visibility, "all");
    assert.deepEqual(
        { underground: khazad.generated.underground, nearSurface: khazad.generated.nearSurface, gateClearKm: khazad.generated.gateClearKm, surfaceSetAside: khazad.generated.surfaceSetAside, population: khazad.generated.population, mine: khazad.generated.mine },
        { underground: true, nearSurface: true, gateClearKm: 31.5, surfaceSetAside: 720, population: 12000, mine: { kind: "gems", deposit: "d2_2", richness: 0.9, stopes: 22, households: 264 } },
    );
    const mines = made.pins.filter((pin) => pin.generated.kind === "mine");
    assert.deepEqual(mines.map((pin) => [pin.name, pin.icon, pin.visibility, pin.generated.tier]), [["Salt mine", "mineshaft_profile", "gm", "mine"], ["Quarry", "mineshaft_profile", "all", "mine"]], "a mine of its own takes its deposit's visibility");
    assert.deepEqual(mines[0].generated.mine, { kind: "salt", deposit: "d3_3", richness: 0.7, stopes: 18, households: 216 });
    // A surface town's mine on its pin, its place staying visible
    const pin = made.pins.find((each) => each.generated.kind === "town" && each.generated.sourceId === result.places.indexOf(town));
    assert.deepEqual(pin.generated.mine, { kind: "ore", deposit: "d1_1", richness: 0.5, stopes: 14, households: 168 });
    assert.equal(pin.visibility, "all");
    // The place built on an underground pin: its figures for the pin
    const seated = made.seated.find((entry) => entry.pins.includes("pin-held"));
    assert.equal(seated.figures.tier, "undergroundLargeTown");
    assert.equal(seated.figures.underground, true);
    assert.equal(belowTier({ tier: 9 }), "undergroundTown");
});

test("Output › Places' Underground settlements and Mines of their own switch their pins off", async () => {
    const made = await write({ output: { places: { underground: false, ownMines: false } } });
    assert.equal(made.pins.filter((pin) => ["underground", "mine"].includes(pin.generated.kind)).length, 0);
    const onlyMines = await write({ output: { places: { underground: false } } });
    assert.equal(onlyMines.pins.filter((pin) => pin.generated.kind === "mine").length, 2);
});

test("a kept pin holds its cell only for pins of its own family: places below and mines share cells with the surface's", async () => {
    const made = await write();
    const town = made.pins.find((pin) => pin.generated.kind === "town");
    const below = made.pins.filter((pin) => pin.generated.kind !== "town" && pin.generated.kind !== "castle");
    const app = { mapPins: [{ ...town, generated: { ...town.generated, locked: true } }], meshSession: (await island()).session };
    const kept = Regeneration.placesBeside(app, below);
    assert.equal(kept.length, below.length, "a kept surface town's cell takes no place below or mine");
    const again = Regeneration.placesBeside({ ...app, mapPins: [below[0]] }, [below[0]]);
    assert.equal(again.length, 0, "but a kept place below holds its cell against another");
});

test("the saved run keeps the report below in brief, and the map's rules keep it and the pins' figures", async () => {
    const { result } = await island();
    const saved = encodeModelRun(result, "run");
    assert.deepEqual(saved.underground, { places: 3, people: 13800, ownMines: 2, rockCells: 40, mines: true, gatesClear: 66.7, demand: { ore: 10, stone: 7, salt: 10, gems: 1 }, worked: { ore: 14, stone: 20, salt: 18, gems: 1 }, unplaced: [{ culture: "deep", name: "Deepfolk", reason: "off" }] });
    const made = await write();
    const pins = made.pins.filter((pin) => ["underground", "mine"].includes(pin.generated.kind) || pin.generated.mine);
    const context = cleanContext(nextId);
    for (const pin of pins) assert.deepEqual(clean(pin, RULES.pin, context).generated, pin.generated, `${pin.name}'s figures kept`);
    const run = clean({ ...saved, underground: { ...saved.underground, unplaced: [...saved.underground.unplaced, { culture: "x", name: "Bad", reason: "elsewhere" }] } }, RULES.modelRun, context);
    assert.deepEqual(run.underground, { ...saved.underground, unplaced: [...saved.underground.unplaced, { culture: "x", name: "Bad" }] }, "an unknown reason dropped");
    const bad = clean({ ...pins[0], generated: { ...pins[0].generated, mine: { kind: "gold", deposit: "<x>", richness: 4, stopes: 3 } } }, RULES.pin, context);
    assert.deepEqual(bad.generated.mine, { richness: 1, stopes: 3 }, "a mine's unknown kind and unsafe id dropped, its richness kept within 0 to 1");
});

test("the reserved styles: the four new tiers are default pin styles a run finds by tier", () => {
    const tiers = FILRODENSWMB.PINS.DEFAULT_STYLES.map((style) => style.tier);
    for (const tier of ["undergroundCity", "undergroundLargeTown", "undergroundTown", "mine"]) assert.ok(tiers.includes(tier), tier);
    const byTier = Object.fromEntries(FILRODENSWMB.PINS.DEFAULT_STYLES.map((style) => [style.tier, style]));
    assert.deepEqual(["undergroundCity", "undergroundLargeTown", "undergroundTown", "mine"].map((tier) => [byTier[tier].icon, byTier[tier].scale]), [["cave", 1.2], ["cave", 0.8], ["cave", 0.6], ["mineshaft_profile", 0.6]]);
    assert.deepEqual(Object.values(FILRODENSWMB.GENERATOR.PIN_TIERS).slice(-4), ["undergroundCity", "undergroundLargeTown", "undergroundTown", "mine"]);
});
