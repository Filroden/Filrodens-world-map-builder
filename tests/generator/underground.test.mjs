// U-surface's case B (U2a) on P0JBVA: the rock cells and the mines against the layers prototype's
// fingerprints (the same input gives the prototype's output, checked in U2a's session and kept
// here as baselines), and the run itself with cultures above and below: settings resolving to
// today's run, today's maps unchanged, the places in rock country with their set-asides and gates,
// the cultures left unplaced, the mines within demand and a people below holding more; then the
// Geology map's edits reaching the run, and the underground part's speed.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { FILRODENSWMB } from "../../src/config.js";
import { GENERATOR_SKIP, loadP0Generator } from "./helpers.mjs";
import { SURFACE_SKIP, fingerprintOf, loadP0Surface } from "../layers/helpers.mjs";

const { buildModelCells } = await import("../../src/studios/world/generator/CellValues.js");
const { modelBiomeRaster } = await import("../../src/studios/world/generator/ModelBiomes.js");
const { CellGraph } = await import("../../src/studios/world/generator/CellGraph.js");
const { resolveCultures, spreadCultures } = await import("../../src/studios/world/generator/Cultures.js");
const { engineCultures } = await import("../../src/studios/world/generator/CultureInput.js");
const { GeneratorRevision } = await import("../../src/studios/world/generator/GeneratorRevision.js");
const { runGenerator } = await import("../../src/studios/world/generator/Pipeline.js");
const { buildRockCells, delvable } = await import("../../src/studios/world/layers/RockCells.js");
const { assignMines, demandOf } = await import("../../src/studios/world/layers/Mines.js");
const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { Geology, ROCK } = await import("../../src/studios/world/layers/Geology.js");

const SKIP = GENERATOR_SKIP || SURFACE_SKIP;
const CI_SKIP = process.env.CI && !process.env.FWMB_PERF ? "speed is not checked on CI runners (set FWMB_PERF to run)" : false;
const quick = { pause: () => Promise.resolve() };

/** The prototype's fingerprints on this input (U2a, design/scratch/u2a/compare.mjs). */
const BASELINE = Object.freeze({ rockCells: 3155, rock: "f795136515e7d06a", mines: "32ed5d4a41357744" });
/** The prototype's rock cells' fields, which its fingerprint covers (the module's cells add the stages' cover, raiders and water share). */
const PROTOTYPE_FIELDS = ["count", "kmPerPx", "x", "y", "kind", "water", "landKm2", "temperature", "moisture", "heightM", "reliefM", "biome", "food", "density", "coastal", "shelter", "riverKm", "navigable", "mouthKm", "landCost", "neighbourStart", "neighbourList"];

const STONEFOLK = Object.freeze({ id: "stonefolk", name: "Stonefolk", color: "#b0794b", nameBase: "Dwarven", openness: 0.5, density: 1, dwelling: "underground", miningAffinity: 0.8, habitat: { coast: -0.3, river: 0 } });
const HILLFOLK = Object.freeze({ id: "hillfolk", name: "Hillfolk", color: "#4f7942", nameBase: "English", openness: 0.5, density: 1, dwelling: "both", miningAffinity: 0.3, habitat: {} });
const RIVERFOLK = Object.freeze({ id: "riverfolk", name: "Riverfolk", color: "#2d70b3", nameBase: "French", openness: 0.6, density: 1, habitat: { river: 0.6 } });

let p0 = null;
/** P0JBVA's payload with its Geology map (as Generation.belowReads gives a run it), its model cells, and the runs compared. */
async function setup() {
    if (p0) return p0;
    const { mapData, surface } = loadP0Surface();
    const digest = Digest.build(surface, surface.seaLevel);
    const record = Digest.record(digest, { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    const seed = Geology.seedOf(mapData.seed);
    const geology = Geology.make({ digest: Digest.unpack(record), frame: Frame.of(mapData), seed });
    const { makePayload } = loadP0Generator();
    const deposits = geology.deposits.map(({ id, x, y, kind, richness }) => ({ id, x, y, kind, richness }));
    const payloadOf = (settings, { rock = true, mines = true, edit = null } = {}) => {
        const payload = makePayload(settings);
        if (rock) payload.rock = Uint8Array.from(geology.raster);
        if (mines) payload.deposits = (edit ? edit(deposits) : deposits).map((deposit) => ({ ...deposit }));
        payload.geologySeed = seed;
        return payload;
    };
    const plain = makePayload({});
    const cells = buildModelCells({ ...plain, biome: modelBiomeRaster(plain, null) }, {});
    p0 = { geology, seed, deposits, payloadOf, cells, makePayload };
    return p0;
}

let runs = null;
before(async () => {
    if (SKIP) return;
    const { payloadOf, makePayload } = await setup();
    const cultures = [HILLFOLK, RIVERFOLK, STONEFOLK];
    const legacy = { ...GeneratorRevision.rules(FILRODENSWMB.GENERATOR.REVISION), underground: false };
    runs = {
        // Today's map: no Dwelling, and the run as it was before U-surface (its rule off)
        before: await runGenerator(makePayload({}), { ...quick, rules: legacy }),
        minesOff: await runGenerator(payloadOf({ underground: { mines: false } }), quick),
        minesOn: await runGenerator(payloadOf({}), quick),
        caseB: await runGenerator(payloadOf({ cultures }), quick),
        settlementsOff: await runGenerator(payloadOf({ cultures, underground: { settlements: false } }), quick),
    };
});

test("the rock cells and the mines give the layers prototype's output on the same input", { skip: SKIP }, async () => {
    const { payloadOf, cells, deposits, seed } = await setup();
    const payload = payloadOf({});
    const rock = buildRockCells(payload, cells, payload.rock);
    assert.equal(rock.cells.count, BASELINE.rockCells);
    const picked = Object.fromEntries(PROTOTYPE_FIELDS.map((key) => [key, rock.cells[key]]));
    assert.equal(fingerprintOf({ cells: picked, modelOf: rock.modelOf, nodeOf: rock.nodeOf, suitability: rock.suitability }), BASELINE.rock);
    // Every seventh land cell's site as a place (affinities -1 to 1), every eleventh cell's as a route point
    const places = [];
    for (let c = 0; c < cells.count; c += 7) if (!cells.water[c]) places.push({ id: `p${c}`, x: cells.x[c], y: cells.y[c], affinity: ((c % 5) - 2) / 2 });
    const routePoints = [];
    for (let c = 0; c < cells.count; c += 11) routePoints.push({ x: cells.x[c], y: cells.y[c] });
    const mines = assignMines({ deposits, places, routePoints, kmPerPx: payload.kmPerPx, people: 122252371, enabled: true, seed });
    assert.equal(fingerprintOf({ byPlace: [...mines.byPlace], own: mines.own, demand: mines.demand, worked: mines.worked }), BASELINE.mines);
});

test("no Dwelling and Mines off give today's run exactly; Mines on adds only the mines", { skip: SKIP }, () => {
    const strip = (result) => ({ ...result, revision: 0, timings: null });
    assert.deepEqual(strip(runs.minesOff), strip(runs.before), "the run as before U-surface, byte for byte");
    assert.ok(!("underground" in runs.minesOff));
    // Mines on: the places, realms, routes and people are today's; places gain `mine` and the run its report below
    const unmined = { ...runs.minesOn, places: runs.minesOn.places.map(({ mine: _mine, ...place }) => place) };
    delete unmined.underground;
    assert.deepEqual(strip(unmined), strip(runs.before));
    assert.equal(runs.minesOn.underground.places.length, 0, "no one lives below");
    assert.ok(runs.minesOn.places.some((place) => place.mine), "surface towns work mines");
});

test("case B: places in rock country, each at its gate with its set-aside, most gates clear, counting towards the realm round its gate", { skip: SKIP }, async () => {
    const { geology, payloadOf } = await setup();
    const below = runs.caseB.underground;
    assert.ok(below.places.length > 100, `${below.places.length} places below`);
    assert.deepEqual([0, 1, 2].map((tier) => below.places.filter((place) => place.tier === tier).length > 0), [true, true, true], "every tier");
    const payload = payloadOf({});
    const width = payload.width;
    let cut = 0;
    for (const place of below.places) {
        assert.ok(place.underground && place.nearSurface);
        const pixel = Math.floor(place.y) * width + Math.floor(place.x);
        assert.equal(payload.modelOf[pixel], place.cell, `${place.name}'s gate stands in its own cell`);
        if (delvable(geology.raster[pixel])) cut++;
        assert.equal(place.surfaceSetAside, Math.round(place.population * FILRODENSWMB.GENERATOR.UNDERGROUND.SET_ASIDE));
        assert.ok(place.name, "named");
    }
    // A gate is cut into rock a hold can be cut into, unless its cell has none (then it stands at the cell's site)
    assert.ok(cut >= below.places.length * 0.95, `${cut} of ${below.places.length} gates cut into rock`);
    assert.ok(below.gatesClear >= 85, `${below.gatesClear}% of gates clear`);
    // The set-aside: each place's surface cell feeds less than it would with no one below
    const fed = runs.settlementsOff.modelCells.capacity;
    const lessFed = below.places.filter((place) => runs.caseB.modelCells.capacity[place.cell] < fed[place.cell]).length;
    assert.ok(lessFed > below.places.length * 0.9, `${lessFed} of ${below.places.length} surface cells set food aside`);
    // No name used twice, above or below
    const names = [...runs.caseB.places.map((place) => place.name), ...below.places.map((place) => place.name)];
    assert.equal(new Set(names).size, names.length);
    // Each counts towards the surface realm its gate stands in
    const realmPeople = runs.caseB.realms.reduce((sum, realm) => sum + realm.population, 0);
    const counted = below.places.filter((place) => place.realm !== null).reduce((sum, place) => sum + place.population, 0);
    assert.ok(counted > 0);
    assert.ok(realmPeople >= counted);
    // The surface run took Riverfolk and Hillfolk only
    assert.deepEqual(runs.caseB.cultures.map((culture) => culture.id), ["hillfolk", "riverfolk"]);
    assert.deepEqual([...new Set(below.places.map((place) => place.culture))].sort(), ["hillfolk", "stonefolk"]);
});

test("a culture living only below with nowhere to live is reported, not dropped", { skip: SKIP }, async () => {
    assert.deepEqual(runs.settlementsOff.underground.unplaced, [{ id: "stonefolk", name: "Stonefolk", reason: "off" }]);
    assert.equal(runs.settlementsOff.underground.places.length, 0);
    const { payloadOf } = await setup();
    const noRock = await runGenerator(payloadOf({ cultures: [HILLFOLK, STONEFOLK] }, { rock: false }), quick);
    assert.deepEqual(noRock.underground.unplaced, [{ id: "stonefolk", name: "Stonefolk", reason: "noRock" }]);
});

test("mines: capped by demand from everyone above and below, a place working one at most and a deposit worked once", { skip: SKIP }, () => {
    const below = runs.caseB.underground;
    const people = runs.caseB.stats.population + below.people;
    const demand = demandOf(people);
    const { MORE_STOPES, FEW_STOPES } = FILRODENSWMB.GENERATOR.UNDERGROUND.MINE;
    for (const kind of ["ore", "stone", "salt"]) assert.ok(below.worked[kind] < demand[kind] + FEW_STOPES + MORE_STOPES, `${kind}: ${below.worked[kind]} within ${demand[kind]}`);
    assert.ok(below.worked.gems <= Math.ceil(demand.gems));
    const worked = [...runs.caseB.places, ...below.places].filter((place) => place.mine).map((place) => place.mine.deposit);
    const all = [...worked, ...below.ownMines.map((mine) => mine.deposit)];
    assert.equal(new Set(all).size, all.length, "each deposit worked once");
    assert.ok(below.places.some((place) => place.mine) && runs.caseB.places.some((place) => place.mine) && below.ownMines.length > 0, "places below, surface towns and mines of their own");
    for (const mine of below.ownMines) assert.ok(mine.richness >= FILRODENSWMB.GENERATOR.UNDERGROUND.MINE.OWN_RICHNESS);
});

test("below ground, a people living only below holds more than it would on equal terms", { skip: SKIP }, async () => {
    const { payloadOf, cells } = await setup();
    const payload = payloadOf({});
    const rock = buildRockCells(payload, cells, payload.rock);
    const graph = new CellGraph(rock.cells);
    const list = resolveCultures(engineCultures([HILLFOLK, STONEFOLK].map((culture) => ({ ...culture, homelands: [] })), payload));
    const held = (data) => Array.from(data.dominant).filter((culture) => culture === 1).length;
    const equal = held(spreadCultures(graph, list));
    const ruled = held(spreadCultures(graph, list, { below: true }));
    assert.ok(ruled > equal, `${ruled} cells held with the rule, ${equal} without`);
    // With one kind only below, the rule changes nothing
    const alone = resolveCultures(engineCultures([{ ...STONEFOLK, homelands: [] }], payload));
    assert.deepEqual(spreadCultures(graph, alone, { below: true }).dominant, spreadCultures(graph, alone).dominant);
});

test("the Geology map's edits reach the mines: a removed deposit is never mined, a hand-placed one can be, with its own richness", { skip: SKIP }, async () => {
    const { deposits, seed, payloadOf } = await setup();
    const kmPerPx = payloadOf({}, { rock: false, mines: false }).kmPerPx;
    const target = deposits.find((deposit) => deposit.kind === "ore");
    const place = { id: "town", x: target.x + 1, y: target.y, affinity: 1 };
    const spec = { places: [place], routePoints: [], kmPerPx, people: 1e7, enabled: true, seed };
    assert.equal(assignMines({ ...spec, deposits: [target] }).byPlace.get("town")?.deposit, target.id);
    assert.equal(assignMines({ ...spec, deposits: [] }).byPlace.size, 0, "removed: not shown, never mined");
    const hand = { id: "hand-1", x: target.x + 2, y: target.y, kind: "salt", richness: 1 };
    const mine = assignMines({ ...spec, deposits: [target, hand] }).byPlace.get("town");
    assert.equal(mine.deposit, "hand-1", "a rich hand-placed deposit is worked first");
    assert.equal(mine.richness, 1);
    assert.equal(mine.stopes, Math.round(FILRODENSWMB.GENERATOR.UNDERGROUND.MINE.FEW_STOPES + FILRODENSWMB.GENERATOR.UNDERGROUND.MINE.MORE_STOPES));
});

test("the Geology map's edits reach the rock cells: painted rock changes them", { skip: SKIP }, async () => {
    const { payloadOf, cells } = await setup();
    const payload = payloadOf({});
    const before = buildRockCells(payload, cells, payload.rock);
    // Limestone painted over the whole map's land: every hill cell suits now
    const painted = Uint8Array.from(payload.rock, (rock) => (rock === ROCK.water ? rock : ROCK.limestone));
    const after = buildRockCells(payload, cells, painted);
    assert.ok(after.cells.count > before.cells.count, `${after.cells.count} rock cells, ${before.cells.count} before`);
});

test("speed: the underground part of a run on P0JBVA within 2 s", { skip: SKIP || CI_SKIP }, () => {
    const { underground = 0, gates = 0, mines = 0 } = runs.caseB.timings;
    assert.ok(underground + gates + mines < 2000, `rock cells and the underground run ${underground} ms, gates ${gates} ms, mines ${mines} ms`);
});
