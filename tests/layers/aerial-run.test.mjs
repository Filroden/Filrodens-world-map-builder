// The Aerial map's run (Layers 4b; AerialGeneration, SkyRun, AERIAL_RUN, AERIAL_INPUTS) and the
// culture's Lives field it reads.
//
// Checked: Lives (its ticks, an older culture's Dwelling read as ticks, the Surface map's run
// reading only the peoples of the ground, a band's those living below, the sky's those living
// there); the world's ages as the sky takes them, event by event (SkyRun.skyAges); the run itself
// on the synthetic island as the Aerial map's terrain (its places on land, its sea lanes, the
// events kept and dropped, a realm's event kept where a realm of the sky holds its place, found by
// a second pass; the same each time); its registration (states, steps, acts, its fingerprint's
// kinds, its revision); and the file's rules for what the run saves.
//
// The run on the Aerial map's own terrain (islands from Remake islands…, its people fed, air lanes
// between the islands, the islets rarely settled) is checked in the browser on P0JBVA (4b-check),
// where the terrain is made as the studio makes it.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";

installPlatform({
    ...platform,
    notify: { warn: () => {}, info: () => {}, error: () => {} },
    i18n: { localize: (key) => key, format: (key, values) => `${key} ${JSON.stringify(values ?? {})}`, lang: "en" },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { runGenerator } = await import("../../src/studios/world/generator/Pipeline.js");
const { skyAges } = await import("../../src/studios/world/generator/SkyRun.js");
const { livesOf, livesOn, dwellingOf, culturesOnGround, culturesInSky, culturesBelow, culturesByRun } = await import("../../src/studios/world/generator/GeneratorSettings.js");
const { syntheticMap, WIDTH } = await import("../generator/synthetic.mjs");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { AERIAL_INPUTS, RunInputs } = await import("../../src/studios/world/app/RunInputs.js");
const { RUN_REVISIONS } = await import("../../src/studios/world/app/RunRevisions.js");
const { MapKinds } = await import("../../src/studios/world/app/MapKinds.js");
const { typed } = await import("../../src/studios/world/data/MapRules.js");

const quiet = { pause: () => Promise.resolve() };
const SKY = FILRODENSWMB.GENERATOR.SKY;

test("Lives (Ken's §10 answer 5): a tick for each map kind registering one, Surface by default; an older culture's Dwelling read as its ticks; each run reads its own peoples", () => {
    assert.deepEqual(
        MapKinds.lives().map((kind) => kind.value),
        ["surface", "underground", "aerial"],
        "Surface, Below and Sky, in the kinds' order; the Geology map has none",
    );
    assert.deepEqual(livesOf({}), ["surface"], "a culture never set lives on the surface");
    assert.deepEqual(livesOf({ dwelling: "both" }), ["surface", "underground"]);
    assert.deepEqual(livesOf({ dwelling: "underground" }), ["underground"]);
    assert.deepEqual(livesOf({ dwelling: "underground", lives: ["aerial"] }), ["aerial"], "its ticks win over the Dwelling it had");
    assert.deepEqual(livesOf({ lives: [] }), ["surface"], "never none");
    assert.deepEqual(livesOf({ lives: ["aerial", "aerial", ""] }), ["aerial"]);
    assert.ok(livesOn({ lives: ["surface", "aerial"] }, "aerial"));
    // The Surface map's run reads Dwelling as before: from the ticks of the ground
    assert.equal(dwellingOf({ lives: ["surface", "underground", "aerial"] }), "both");
    assert.equal(dwellingOf({ lives: ["underground", "aerial"] }), "underground");
    assert.equal(dwellingOf({ lives: ["aerial"] }), "surface");
    const cultures = [
        { id: "ground", name: "Ground" },
        { id: "both", lives: ["surface", "underground"] },
        { id: "deep", dwelling: "underground" },
        { id: "high", lives: ["surface", "aerial"] },
        { id: "sky", lives: ["aerial"] },
    ];
    assert.deepEqual(culturesOnGround(cultures).map((culture) => culture.id), ["ground", "both", "deep", "high"], "a people of the sky alone is not the Surface map's");
    assert.deepEqual(culturesBelow(cultures).map((culture) => culture.id), ["both", "deep"]);
    assert.deepEqual(culturesInSky(cultures).map((culture) => culture.id), ["high", "sky"]);
    const byRun = culturesByRun(cultures, { settlements: true });
    assert.ok(![...byRun.surface, ...byRun.underground].some((culture) => culture.id === "sky"), "the Surface map's run never reads it");
    // Saved as a list of map types, each a string
    assert.deepEqual(typed("culture", { name: "x", lives: ["surface", "aerial"] }).lives, ["surface", "aerial"]);
});

test("the world's ages as the sky takes them (plan §8, question 6): each event kind's rule", () => {
    const livesInSky = new Set(["sky", "high"]);
    const onlyInSky = new Set(["sky"]);
    const landAt = (place) => place.x < 100;
    const ages = [
        {
            events: [
                { kind: "invasion", culture: "sky" },
                { kind: "invasion", culture: "high" },
                { kind: "migration", culture: "ground" },
                { kind: "arrival", culture: "high" },
                { kind: "arrival", culture: "ground" },
                { kind: "plague" },
            ],
        },
        {
            events: [
                { kind: "famine" },
                { kind: "tradeBoom" },
                { kind: "disaster", place: { x: 50, y: 10 } },
                { kind: "disaster", place: { x: 500, y: 10 } },
                { kind: "collapse", place: { x: 50, y: 10 } },
                { kind: "civilWar" },
            ],
        },
    ];
    const made = skyAges(ages, { livesInSky, onlyInSky, landAt });
    assert.deepEqual(
        made.ages.map((age) => age.events.map((event) => `${event.kind}${event.culture ? `:${event.culture}` : ""}`)),
        [["invasion:sky", "arrival:high", "plague"], ["famine", "tradeBoom", "disaster"]],
    );
    assert.deepEqual(made.ages[1].events[2].place, { x: 50, y: 10 }, "the disaster under an island");
    const why = (list) => list.map((entry) => `${entry.age}:${entry.kind}:${entry.why}`);
    assert.deepEqual(why(made.kept), ["0:invasion:onlyInSky", "0:arrival:livesInSky", "0:plague:always", "1:famine:always", "1:tradeBoom:always", "1:disaster:underIsland"]);
    assert.deepEqual(why(made.dropped), ["0:invasion:bothWorlds", "0:migration:livesBelow", "0:arrival:livesBelow", "1:disaster:notUnderIsland", "1:civilWar:noPlace"]);
    assert.deepEqual(made.pending.map((entry) => `${entry.age}:${entry.event.kind}`), ["1:collapse"], "a realm's event waits for the realms of the sky");
    assert.deepEqual(ages[0].events.length, 6, "the world's ages are left as they are");
    for (const kind of Object.values(FILRODENSWMB.GENERATOR.EVENTS.GROUPS).flat()) assert.ok(kind in SKY.EVENTS, `${kind} has a rule in the sky`);
});

/** The synthetic island as the Aerial map's terrain, its run as AerialGeneration hands it to the worker. */
function skyPayload(ages) {
    const payload = syntheticMap().makePayload({
        world: { realmSpacing: 0.4 },
        cultures: [
            { id: "sky", name: "Skyfolk", nameBase: "Elven", openness: 0.5, density: 1, lives: ["surface"], habitat: { coast: 0, river: 0 }, homelands: [] },
            { id: "high", name: "Highfolk", nameBase: "Dwarven", openness: 0.5, density: 1, lives: ["surface"], habitat: { coast: 0, river: 0 }, homelands: [] },
        ],
        ages,
    });
    payload.sky = { livesInSky: ["sky", "high"], onlyInSky: ["sky"] };
    return payload;
}

const site = (cell) => {
    const sites = syntheticMap().makePayload({}).modelSites;
    return { x: sites[2 * cell], y: sites[2 * cell + 1] };
};

test("the run on the Aerial map's terrain: places on land, the events the sky takes, a realm's event kept where a realm of the sky holds its place; the same each time", async () => {
    const plain = await runGenerator(skyPayload([{}, {}]), quiet);
    // A realm's event at a realm's seat (held), and one at sea (held by none)
    const seat = plain.places.find((place) => place.kind === "town" && place.capital) ?? plain.places.find((place) => place.kind === "town");
    const ages = [
        {},
        {
            era: "highMedieval",
            events: [
                { kind: "plague" },
                { kind: "invasion", culture: "high" },
                { kind: "collapse", place: site(seat.cell) },
                { kind: "tradeWar", place: { x: 2, y: 2 } },
            ],
        },
    ];
    const result = await runGenerator(skyPayload(ages), quiet);
    const why = (list) => list.map((entry) => `${entry.age}:${entry.kind}:${entry.why}`).sort();
    assert.deepEqual(why(result.sky.events.kept), ["1:collapse:held", "1:plague:always"]);
    assert.deepEqual(why(result.sky.events.dropped), ["1:invasion:bothWorlds", "1:tradeWar:notHeld"]);
    // The collapse acted on once the second pass found its realm; the invasion, not the sky's, never
    assert.ok(result.events[1].some((entry) => entry.kind === "collapse"));
    assert.ok(!result.events[1].some((entry) => entry.kind === "invasion"));
    // Its places stand on land (above its sea of cloud)
    const payload = skyPayload(ages);
    for (const place of result.places) {
        const { x, y } = site(place.cell);
        assert.ok(payload.elevation[Math.floor(y) * WIDTH + Math.floor(x)] > payload.seaLevel, `${place.kind} ${place.name} on land`);
    }
    assert.ok(result.places.length > 0);
    // The same each time
    const again = await runGenerator(skyPayload(ages), quiet);
    const { timings: _a, ...a } = result;
    const { timings: _b, ...b } = again;
    assert.deepEqual(b, a);
    // Without its sky, the ages as given (the Surface map's run)
    const ground = { ...skyPayload(ages), sky: undefined };
    const onGround = await runGenerator(ground, quiet);
    assert.equal(onGround.sky, undefined);
    assert.notDeepEqual(onGround.places, result.places, "the Surface map's run takes every event, so its places differ");
});

test("its registration (FA3, 8.1): could be done with peoples in the sky, quiet with none, Out of date by its climate or what its run read, Older by its revision; held, never run", () => {
    const AERIAL_RUN = WORLD_DEFINITION.runFor("aerial");
    assert.equal(AERIAL_RUN.inputs, AERIAL_INPUTS);
    assert.equal(AERIAL_RUN.revision, RUN_REVISIONS.aerial);
    assert.deepEqual(AERIAL_INPUTS.kinds, ["routes", "seats", "regions", "rivers", "features", "influences", "homelands", "cultures", "settings", "climate"]);
    const document = (extra = {}) => ({ modelRun: null, mapRoutes: [], mapPins: [], layerSets: [], ...extra });
    const sky = (extra = {}) => ({ id: "a1", names: { full: "Aerial map" }, file: { homelands: {}, madeFrom: "d1", settings: { warmth: 0.1 } }, document: document(), stale: false, ...extra });
    const app = (map, cultures = []) => {
        const out = { uiState: { cultures, generatorSettings: {} }, aerial: { made: map, leftOut: null, find: () => map }, document: map?.document ?? null };
        Object.defineProperty(out, "modelRun", { get: () => out.document?.modelRun ?? null });
        for (const field of ["mapRoutes", "mapPins", "layerSets"]) Object.defineProperty(out, field, { get: () => out.document?.[field] ?? [] });
        out.worldState = out.uiState;
        return out;
    };
    const inSky = [{ id: "c1", lives: ["aerial"] }];
    assert.deepEqual(AERIAL_RUN.maps(app(null)), [], "no Aerial map, nothing");
    assert.equal(AERIAL_RUN.maps(app(sky()))[0].state, "current", "no one lives in the sky: quiet");
    const could = AERIAL_RUN.maps(app(sky(), inSky))[0];
    assert.equal(could.state, "noRun", "could be done, never counted");
    assert.deepEqual(AERIAL_RUN.steps(could), ["run"]);
    assert.equal(AERIAL_RUN.act(could, app(sky(), inSky), "could").action, "goToMapTool");
    // Its climate out of date: refreshed first
    const climate = AERIAL_RUN.maps(app(sky({ stale: true }), inSky))[0];
    assert.equal(climate.state, "stale");
    assert.deepEqual(AERIAL_RUN.steps(climate), ["refresh"]);
    assert.equal(AERIAL_RUN.act(climate, app(sky()), "needs").action, "refreshFromSurface");
    assert.deepEqual(AERIAL_RUN.reads(app(sky({ stale: true }), inSky)).map((read) => [read.refreshOnly, read.refreshFirst]), [[true, true]], "its guard reads only its climate");
    // A run with its fingerprint: current, then Out of date by its homelands
    const map = sky();
    const world = app(map, inSky);
    map.document.modelRun = { run: "r1", aerialRevision: SKY.REVISION, inputs: RunInputs.of(world, { inputs: AERIAL_INPUTS }) };
    assert.equal(AERIAL_RUN.maps(world)[0].state, "current");
    map.file.homelands = { c1: [{ x: 1, y: 2 }] };
    const stale = AERIAL_RUN.maps(world)[0];
    assert.equal(stale.state, "stale");
    assert.deepEqual(stale.changed, ["homelands"]);
    assert.deepEqual(AERIAL_RUN.steps(stale), ["run"]);
    assert.match(AERIAL_RUN.reason(stale, "stale"), /NoticeSurfaceStale .*GenerateChangedHomelands/);
    // A sky culture changed reads as the cultures of the sky, its features as its islands
    map.file.homelands = {};
    world.uiState.cultures = [{ id: "c1", lives: ["aerial"], openness: 0.9 }];
    assert.match(AERIAL_RUN.reason(AERIAL_RUN.maps(world)[0], "stale"), /GenerateChangedSkyCultures/);
    // A culture of the ground changed leaves it as it is
    world.uiState.cultures = [{ id: "c1", lives: ["aerial"] }, { id: "c2" }];
    assert.equal(AERIAL_RUN.maps(world)[0].state, "current");
    // Older by its revision
    map.document.modelRun.aerialRevision = 0;
    assert.equal(AERIAL_RUN.revision.of(map.document.modelRun), 0);
    assert.equal(AERIAL_RUN.revision.of(null), null);
    assert.equal(AERIAL_RUN.revision.of({}), 1, "a run before aerialRevision was kept is the first");
    assert.equal(AERIAL_RUN.revision.current(), SKY.REVISION);
    // A held regional world's: never run
    assert.equal(AERIAL_RUN.maps(app(sky({ file: { carried: true } }), inSky))[0].state, "current");
    // Left out: Make it again
    const out = { uiState: { cultures: inSky }, aerial: { made: null, leftOut: { mapId: "a1", name: "" } } };
    const left = AERIAL_RUN.maps(out)[0];
    assert.equal(left.state, "leftOut");
    assert.equal(AERIAL_RUN.act(left, out, "needs").action, "remakeAerial");
});

test("the run's own fields in the saved run (MapRules): its revision and its report, kept in range", () => {
    const run = typed("modelRun", { run: "r", aerialRevision: 1, sky: { events: { kept: [{ age: 0, kind: "plague", why: "always" }], dropped: [] }, islands: 12, settled: 7, lanes: 5 } });
    assert.equal(run.aerialRevision, 1);
    assert.equal(run.sky.settled, 7);
    assert.equal(typed("modelRun", { run: "r", aerialRevision: -3 }).aerialRevision, 1, "a revision out of range kept in range");
});

test("the cut (plan §5, 4b step 5): a regional world's Aerial map carried, its climate on the crop, its run's copy kept; read back as carried", async () => {
    const { AerialCut } = await import("../../src/studios/world/layers/AerialCut.js");
    const { AerialFile } = await import("../../src/studios/world/layers/AerialFile.js");
    // The parent's climate: 4 by 2 samples of 10 pixels, each its own value
    const climate = { columns: 4, rows: 2, block: 10, values: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]) };
    // The crop: from (10, 0), 20 by 20 of the parent's pixels, twice as fine
    const cut = AerialCut.climate(climate, { cropBox: { x: 10, y: 0, width: 20, height: 20 }, zoomScale: 2, targetWidth: 40, targetHeight: 40 });
    assert.deepEqual([cut.columns, cut.rows, cut.block], [2, 2, 20], "a sample covers as much of the world as before");
    assert.deepEqual([...cut.values], [1, 2, 5, 6], "the parent's samples under the crop");
    assert.equal(AerialCut.climate(null, { cropBox: { x: 0, y: 0 }, zoomScale: 2, targetWidth: 4, targetHeight: 4 }), null);
    // Nothing to take from a map not made
    assert.equal(AerialCut.taken(null, { cropBox: { x: 0, y: 0, width: 1, height: 1 } }), null);
    assert.equal(AerialCut.print({ aerial: { made: null } }, { cropBox: { x: 0, y: 0, width: 1, height: 1 } }), null, "a world without one keeps its fingerprints");
    // A carried file keeps its flag and its run's copy; a file not carried has neither
    const base = AerialFile.create({ seed: "s", band: { base: 4, top: 7 } });
    const parentRun = { version: 1, origin: "parent", run: "r1", revision: 1, cellCount: 2, cultures: [], cells: {}, sites: {}, spacingKm: 25, spacingPx: 10 };
    const carried = AerialFile.read({ ...base, madeAt: "2026-12-17T00:00:00.000Z", carried: true, parentRun });
    assert.equal(carried.carried, true);
    assert.equal(carried.parentRun.run, "r1");
    const own = AerialFile.read({ ...base, carried: "yes", parentRun });
    assert.ok(!("carried" in own) && !("parentRun" in own), "a run's copy only with the flag");
});

test("no fishing on a sea of cloud (Ken's 4b tests): world.fishing false feeds a coastal cell its land's food alone", async () => {
    const { buildModelCells } = await import("../../src/studios/world/generator/CellValues.js");
    const { modelBiomeRaster } = await import("../../src/studios/world/generator/ModelBiomes.js");
    const { syntheticMap } = await import("../generator/synthetic.mjs");
    const payload = syntheticMap().makePayload({});
    const input = { ...payload, biome: modelBiomeRaster(payload) };
    const withFish = buildModelCells(input, {});
    const without = buildModelCells(input, { fishing: false });
    const coastal = [...withFish.coastal.keys()].filter((cell) => withFish.coastal[cell] === 1 && withFish.landKm2[cell] > 0);
    assert.ok(coastal.length > 0, "a coastal cell");
    for (const cell of coastal) assert.ok(without.food[cell] < withFish.food[cell], `cell ${cell} fed less`);
    const inland = [...withFish.coastal.keys()].filter((cell) => withFish.coastal[cell] === 0);
    for (const cell of inland) assert.equal(without.food[cell], withFish.food[cell]);
});
